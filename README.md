# ShieldScan: Web Security Scanner

A web app that audits a website's **HTTP security headers** and **TLS certificate**, gives it a **weighted security score (A+ to F)**, and shows copy-ready fixes for **Next.js** and **Nginx**.

Built with **Next.js 15 (App Router), React 19, TypeScript and Tailwind CSS**. No external scanning APIs: all checks run in a Node.js API route.

---

## Features

- **Security header analysis:** checks 8 protections and explains why each one matters.
- **TLS certificate inspection:** issuer, validity period, days until expiry, TLS protocol version, and whether the certificate chain is trusted.
- **Weighted score and grade:** each check has a weight based on its security impact.
- **Copy-ready fixes:** every failed check shows the exact `next.config.ts` or Nginx config needed.
- **Raw response headers** shown as JSON, with a copy button.
- **Export the full report** as a JSON file.
- **Recent scans history** (last 6), stored in the browser's `localStorage`.
- **Issues-only filter** to hide passing checks.

## Security checks

| Check | Header | Weight | Pass condition |
|---|---|---|---|
| HTTP Strict Transport Security | `Strict-Transport-Security` | 20 | present, `max-age` ≥ 6 months |
| Content Security Policy | `Content-Security-Policy` | 20 | has `default-src`, no `unsafe-eval` |
| Clickjacking protection | `X-Frame-Options` | 12 | `DENY` or `SAMEORIGIN` |
| MIME-sniffing protection | `X-Content-Type-Options` | 10 | `nosniff` |
| Referrer Policy | `Referrer-Policy` | 8 | a strict policy (e.g. `strict-origin-when-cross-origin`) |
| Permissions Policy | `Permissions-Policy` | 8 | present |
| Server signature | `Server` | 6 | not exposed |
| Technology disclosure | `X-Powered-By` | 6 | not exposed |

### Scoring

```
score = (maxWeight − deductions) / maxWeight × 100 − tlsPenalty
```
- a **failed** check deducts its full weight, a **warning** deducts 45% of its weight
- an untrusted or missing TLS certificate subtracts a further **20 points**
- grades: **A+** ≥ 95 · **A** ≥ 85 · **B** ≥ 70 · **C** ≥ 55 · **D** ≥ 40 · **F** below 40

## SSRF protection

A tool that makes server-side requests to user-supplied URLs can be abused to reach internal services (**Server-Side Request Forgery**). The scanner defends against this in several layers:

- Only `http`/`https` URLs on ports **80 and 443**. URLs containing credentials are rejected.
- `localhost`, `*.local`, `*.internal` and `*.localhost` hostnames are blocked.
- Every resolved IP is checked against **private and reserved ranges**, IPv4 and IPv6: `10.0.0.0/8`, `127.0.0.0/8`, `169.254.0.0/16` (cloud metadata), `172.16.0.0/12`, `192.168.0.0/16`, CGNAT, multicast, documentation ranges, IPv4-mapped IPv6, and only global-unicast IPv6 is allowed.
- **DNS pinning:** the HTTP and TLS connections use the exact IPs that were validated (a custom `lookup` function). This prevents **DNS rebinding** attacks, where a domain resolves to a public IP during validation and to a private one at connection time.
- **Each redirect is re-validated** (maximum 5 redirects), so a public site can't redirect the scanner into the internal network.
- Timeouts: 8 s for the HTTP request, 4 s for the TLS handshake.

```bash
$ curl -X POST localhost:3000/api/scan -d '{"url":"http://169.254.169.254"}'
{"error":"This domain resolves to a private or reserved network address."}
```

## Getting started

Requires **Node.js 18.18+**.

```bash
npm install
npm run dev        # http://localhost:3000
```

Production build:

```bash
npm run build
npm start
```

## API

`POST /api/scan`

```json
{ "url": "example.com" }
```

The response includes the final URL, status code, response time, all response headers, TLS details, each check with its status (`pass` / `warning` / `fail`), the score and the grade.

## Project structure

```
src/
├── app/
│   ├── api/scan/route.ts      # POST endpoint: input validation + error handling
│   ├── layout.tsx             # root layout, fonts, metadata
│   ├── page.tsx
│   └── globals.css
├── components/
│   └── scan-dashboard.tsx     # UI: scan form, score ring, check cards, history, export
└── lib/
    └── scanner.ts             # scanning engine: URL normalisation, SSRF guards,
                               # HTTP fetch with redirects, TLS inspection, scoring
```

## Disclaimer

ShieldScan only performs passive checks: it sends one normal `GET` request and reads the response headers and the certificate, the same as a browser. Only scan websites you own or have permission to test.
