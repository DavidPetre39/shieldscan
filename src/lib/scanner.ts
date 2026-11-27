import dns from "node:dns/promises";
import type { LookupAddress, LookupOptions } from "node:dns";
import https from "node:https";
import http from "node:http";
import tls from "node:tls";
import net from "node:net";
import type { LookupFunction } from "node:net";

export type CheckStatus = "pass" | "warning" | "fail";
export type SecurityCheck = {
  id: string;
  name: string;
  status: CheckStatus;
  value: string | null;
  description: string;
  recommendation: string;
  fix: string;
  weight: number;
};

export type ScanResult = {
  url: string;
  hostname: string;
  scannedAt: string;
  statusCode: number;
  responseTime: number;
  headers: Record<string, string>;
  tls: {
    secure: boolean;
    issuer: string | null;
    validFrom: string | null;
    validTo: string | null;
    daysRemaining: number | null;
    protocol: string | null;
  };
  checks: SecurityCheck[];
  score: number;
  grade: "A+" | "A" | "B" | "C" | "D" | "F";
};

export class ScanError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
    this.name = "ScanError";
  }
}

type ResolvedAddress = LookupAddress;

const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 8_000;
const TLS_TIMEOUT_MS = 4_000;
const SCAN_HEADERS = {
  "user-agent": "ShieldScan/1.0 (+https://shieldscan.dev)",
  accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
  connection: "close",
};

export function normalizeUrl(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new ScanError("Enter a valid website URL.");
  }
  const candidate = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new ScanError("That URL could not be understood. Check it and try again.");
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new ScanError("Only HTTP and HTTPS websites can be scanned.");
  }
  if (url.username || url.password) {
    throw new ScanError("URLs containing usernames or passwords are not allowed.");
  }
  if (url.port && !["80", "443"].includes(url.port)) {
    throw new ScanError("For safety, scans are limited to standard web ports (80 and 443).");
  }
  url.hash = "";
  return url;
}

function isPublicAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) {
    const octets = address.split(".").map(Number);
    const [a, b] = octets;
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 88 && octets[2] === 99) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51) ||
      (a === 203 && b === 0)
    );
  }
  if (family !== 6) return false;

  const normalized = address.toLowerCase().split("%")[0];
  if (normalized.startsWith("::ffff:")) {
    const mapped = normalized.slice(7);
    if (net.isIP(mapped) === 4) return isPublicAddress(mapped);
    return false;
  }

  const firstGroup = Number.parseInt(normalized.split(":")[0] || "0", 16);
  const secondGroup = Number.parseInt(normalized.split(":")[1] || "0", 16);
  // Only global-unicast IPv6 addresses are eligible; this excludes local,
  // multicast, documentation, and transition mechanisms by default.
  return (
    (firstGroup & 0xe000) === 0x2000 &&
    !(firstGroup === 0x2001 && secondGroup <= 0x01ff) &&
    firstGroup !== 0x2002 &&
    firstGroup !== 0x3fff
  );
}

async function resolvePublicAddresses(hostname: string): Promise<ResolvedAddress[]> {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new ScanError("Private and local network hosts cannot be scanned.", 403);
  }

  const literalFamily = net.isIP(host);
  const addresses = literalFamily
    ? [{ address: host, family: literalFamily }]
    : await dns.lookup(host, { all: true, verbatim: true }).catch(() => {
        throw new ScanError("This domain could not be resolved.", 400);
      });
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new ScanError("This domain resolves to a private or reserved network address.", 403);
  }
  return addresses;
}

function pinnedLookup(addresses: ResolvedAddress[]): LookupFunction {
  return (_: string, options: LookupOptions, callback) => {
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  };
}

type HttpResult = {
  statusCode: number;
  headers: Record<string, string>;
  elapsed: number;
};

function requestOnce(url: URL, addresses: ResolvedAddress[]): Promise<{
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  location?: string;
}> {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    const request = transport.request(
      url,
      {
        method: "GET",
        headers: SCAN_HEADERS,
        lookup: pinnedLookup(addresses),
        agent: false,
        ...(url.protocol === "https:" ? { servername: url.hostname } : {}),
      },
      (response) => {
        const statusCode = response.statusCode ?? 0;
        const location = response.headers.location;
        response.resume();
        resolve({ statusCode, headers: response.headers, location });
      },
    );
    const timer = setTimeout(() => {
      request.destroy(new Error("Request timed out."));
    }, REQUEST_TIMEOUT_MS);
    request.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    request.once("close", () => clearTimeout(timer));
    request.end();
  });
}

async function fetchHeaders(initialUrl: URL): Promise<HttpResult> {
  let current = initialUrl;
  const startedAt = performance.now();
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const addresses = await resolvePublicAddresses(current.hostname);
    let response: Awaited<ReturnType<typeof requestOnce>>;
    try {
      response = await requestOnce(current, addresses);
    } catch (error) {
      if (error instanceof Error && error.message === "Request timed out.") {
        throw new ScanError("The website took too long to respond (8 second limit).", 504);
      }
      throw new ScanError("We couldn't connect to this website. It may be offline or blocking scans.", 502);
    }
    if (
      response.statusCode >= 300 &&
      response.statusCode < 400 &&
      response.location
    ) {
      if (redirects === MAX_REDIRECTS) {
        throw new ScanError("The website redirected too many times.", 502);
      }
      try {
        current = normalizeUrl(new URL(response.location, current).toString());
      } catch (error) {
        if (error instanceof ScanError) throw error;
        throw new ScanError("The website returned an invalid redirect.", 502);
      }
      continue;
    }
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(response.headers)) {
      if (value !== undefined) headers[name.toLowerCase()] = Array.isArray(value) ? value.join(", ") : value;
    }
    return {
      statusCode: response.statusCode,
      headers,
      elapsed: Math.round(performance.now() - startedAt),
    };
  }
  throw new ScanError("Unable to complete the scan.", 502);
}

type TlsDetails = ScanResult["tls"];

function inspectCertificate(hostname: string): Promise<TlsDetails> {
  return new Promise((resolve) => {
    const finish = (details: TlsDetails, socket?: tls.TLSSocket) => {
      clearTimeout(timer);
      socket?.destroy();
      resolve(details);
    };
    const fallback: TlsDetails = {
      secure: false,
      issuer: null,
      validFrom: null,
      validTo: null,
      daysRemaining: null,
      protocol: null,
    };
    let timer: ReturnType<typeof setTimeout>;
    void resolvePublicAddresses(hostname)
      .then((addresses) => {
        const socket = tls.connect({
          host: hostname,
          port: 443,
          servername: hostname,
          lookup: pinnedLookup(addresses),
          rejectUnauthorized: false,
        });
        timer = setTimeout(() => finish(fallback, socket), TLS_TIMEOUT_MS);
        socket.once("secureConnect", () => {
          const certificate = socket.getPeerCertificate();
          const validTo = certificate.valid_to ? new Date(certificate.valid_to) : null;
          const remaining = validTo ? Math.floor((validTo.getTime() - Date.now()) / 86_400_000) : null;
          const issuer = certificate.issuer
            ? Object.entries(certificate.issuer)
                .map(([key, value]) => `${key}=${value}`)
                .join(", ")
            : null;
          finish(
            {
              secure: socket.authorized,
              issuer,
              validFrom: certificate.valid_from ?? null,
              validTo: certificate.valid_to ?? null,
              daysRemaining: remaining,
              protocol: socket.getProtocol() ?? null,
            },
            socket,
          );
        });
        socket.once("error", () => finish(fallback, socket));
      })
      .catch(() => finish(fallback));
  });
}

const HEADER_RULES = [
  {
    id: "hsts",
    name: "HTTP Strict Transport Security",
    header: "strict-transport-security",
    weight: 20,
    explanation: "Without HSTS, browsers may connect over insecure HTTP, leaving visitors vulnerable to downgrade attacks.",
    recommendation: "Enforce HTTPS for at least one year and include subdomains.",
    fix: `// next.config.ts\nconst nextConfig = {\n  async headers() {\n    return [{\n      source: '/(.*)',\n      headers: [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' }],\n    }];\n  },\n};\n\n// Nginx\nadd_header Strict-Transport-Security \"max-age=31536000; includeSubDomains\" always;`,
    check: (value: string | undefined) => {
      const maxAge = Number(value?.match(/max-age=(\d+)/i)?.[1] ?? 0);
      return !value ? "fail" : maxAge >= 15_768_000 ? "pass" : "warning";
    },
  },
  {
    id: "csp",
    name: "Content Security Policy",
    header: "content-security-policy",
    weight: 20,
    explanation: "A strong CSP limits which scripts and resources can run, reducing the impact of cross-site scripting.",
    recommendation: "Define a restrictive policy; avoid unsafe-inline and unsafe-eval where possible.",
    fix: `// next.config.ts\n{ key: 'Content-Security-Policy', value: \"default-src 'self'; object-src 'none'; frame-ancestors 'self'; upgrade-insecure-requests\" }\n\n# Nginx\nadd_header Content-Security-Policy \"default-src 'self'; object-src 'none'; frame-ancestors 'self'\" always;`,
    check: (value: string | undefined) => {
      if (!value) return "fail";
      return /default-src/i.test(value) && !/unsafe-eval/i.test(value) ? "pass" : "warning";
    },
  },
  {
    id: "frame",
    name: "Clickjacking protection",
    header: "x-frame-options",
    weight: 12,
    explanation: "Without framing restrictions, an attacker can embed your site in a deceptive page and trick users into clicking.",
    recommendation: "Set DENY or SAMEORIGIN, or use CSP frame-ancestors.",
    fix: `// next.config.ts\n{ key: 'X-Frame-Options', value: 'SAMEORIGIN' }\n\n# Nginx\nadd_header X-Frame-Options \"SAMEORIGIN\" always;`,
    check: (value: string | undefined) => {
      if (!value) return "fail";
      return /^(deny|sameorigin)$/i.test(value.trim()) ? "pass" : "warning";
    },
  },
  {
    id: "content-type",
    name: "MIME-sniffing protection",
    header: "x-content-type-options",
    weight: 10,
    explanation: "Browsers may interpret a response as a different content type than declared, which can enable script execution.",
    recommendation: "Set X-Content-Type-Options to nosniff.",
    fix: `// next.config.ts\n{ key: 'X-Content-Type-Options', value: 'nosniff' }\n\n# Nginx\nadd_header X-Content-Type-Options \"nosniff\" always;`,
    check: (value: string | undefined) =>
      !value ? "fail" : value.trim().toLowerCase() === "nosniff" ? "pass" : "warning",
  },
  {
    id: "referrer",
    name: "Referrer Policy",
    header: "referrer-policy",
    weight: 8,
    explanation: "A permissive referrer policy can leak sensitive URL paths or query parameters to other websites.",
    recommendation: "Use strict-origin-when-cross-origin or a more restrictive policy.",
    fix: `// next.config.ts\n{ key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }\n\n# Nginx\nadd_header Referrer-Policy \"strict-origin-when-cross-origin\" always;`,
    check: (value: string | undefined) => {
      if (!value) return "warning";
      return /^(no-referrer|same-origin|strict-origin|strict-origin-when-cross-origin)$/i.test(value.trim())
        ? "pass"
        : "warning";
    },
  },
  {
    id: "permissions",
    name: "Permissions Policy",
    header: "permissions-policy",
    weight: 8,
    explanation: "This policy controls access to powerful browser features such as camera, microphone, and geolocation.",
    recommendation: "Explicitly disable features your site does not need.",
    fix: `// next.config.ts\n{ key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' }\n\n# Nginx\nadd_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;`,
    check: (value: string | undefined) => (!value ? "warning" : "pass"),
  },
] as const;

function evaluateHeaders(headers: Record<string, string>): SecurityCheck[] {
  const checks: SecurityCheck[] = HEADER_RULES.map((rule) => {
    const value = headers[rule.header] ?? null;
    return {
      id: rule.id,
      name: rule.name,
      status: rule.check(value ?? undefined),
      value,
      description: rule.explanation,
      recommendation: rule.recommendation,
      fix: rule.fix,
      weight: rule.weight,
    };
  });

  const server = headers.server ?? null;
  checks.push({
    id: "server-leak",
    name: "Server signature",
    status: server ? "warning" : "pass",
    value: server,
    description: server
      ? "The Server header reveals web server software details that can help attackers target known weaknesses."
      : "No Server header is exposed, reducing passive technology fingerprinting.",
    recommendation: "Remove or generalize the Server response header.",
    fix: `# Nginx\nserver_tokens off;\n\n# Next.js: set poweredByHeader: false in next.config.ts`,
    weight: 6,
  });
  const poweredBy = headers["x-powered-by"] ?? null;
  checks.push({
    id: "powered-by",
    name: "Technology disclosure",
    status: poweredBy ? "warning" : "pass",
    value: poweredBy,
    description: poweredBy
      ? "X-Powered-By discloses application framework details that can simplify targeted attacks."
      : "No X-Powered-By header is exposed.",
    recommendation: "Disable framework fingerprinting in your application configuration.",
    fix: `// next.config.ts\nconst nextConfig = { poweredByHeader: false };\n\n# Express\napp.disable('x-powered-by');`,
    weight: 6,
  });
  return checks;
}

function gradeFor(score: number): ScanResult["grade"] {
  if (score >= 95) return "A+";
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  if (score >= 40) return "D";
  return "F";
}

export async function scanWebsite(input: string): Promise<ScanResult> {
  const url = normalizeUrl(input);
  const [httpResult, tlsDetails] = await Promise.all([
    fetchHeaders(url),
    inspectCertificate(url.hostname),
  ]);
  const checks = evaluateHeaders(httpResult.headers);
  const maxWeight = checks.reduce((total, check) => total + check.weight, 0);
  const deducted = checks.reduce((total, check) => {
    if (check.status === "fail") return total + check.weight;
    if (check.status === "warning") return total + check.weight * 0.45;
    return total;
  }, 0);
  const tlsPenalty = tlsDetails.secure ? 0 : 20;
  const score = Math.max(0, Math.round(((maxWeight - deducted) / maxWeight) * 100 - tlsPenalty));
  return {
    url: url.toString(),
    hostname: url.hostname,
    scannedAt: new Date().toISOString(),
    statusCode: httpResult.statusCode,
    responseTime: httpResult.elapsed,
    headers: httpResult.headers,
    tls: tlsDetails,
    checks,
    score,
    grade: gradeFor(score),
  };
}
