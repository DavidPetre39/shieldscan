"use client";

import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  FileJson2,
  Globe2,
  History,
  LockKeyhole,
  Radar,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ScanResult, SecurityCheck } from "@/lib/scanner";

type RecentScan = { url: string; score: number; grade: string; at: string };
const DEMOS = ["github.com", "stripe.com", "example.com"];
const HISTORY_KEY = "shieldscan.recent.v1";

function hostnameFrom(input: string) {
  try {
    return new URL(/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(input) ? input : `https://${input}`).hostname;
  } catch {
    return input;
  }
}

function ScoreRing({ score, grade }: { score: number; grade: string }) {
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const color = score >= 85 ? "#34d399" : score >= 60 ? "#fbbf24" : "#fb7185";
  return (
    <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
      <svg className="absolute inset-0 -rotate-90" viewBox="0 0 120 120" aria-label={`Security score ${score} out of 100`}>
        <circle cx="60" cy="60" r={radius} fill="none" stroke="#27272a" strokeWidth="7" />
        <circle
          cx="60" cy="60" r={radius} fill="none" stroke={color} strokeWidth="7"
          strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-1000 ease-out"
        />
      </svg>
      <div className="text-center">
        <div className="text-4xl font-semibold tracking-tight text-white">{score}</div>
        <div className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.2em] text-zinc-500">Score</div>
      </div>
      <span className="absolute right-0 top-1 flex h-9 min-w-9 items-center justify-center rounded-full border border-white/10 bg-zinc-900 px-2 text-sm font-bold text-emerald-300 shadow-lg">
        {grade}
      </span>
    </div>
  );
}

function StatusPill({ status }: { status: SecurityCheck["status"] }) {
  const styles = {
    pass: "border-emerald-400/15 bg-emerald-400/[0.08] text-emerald-300",
    warning: "border-amber-400/15 bg-amber-400/[0.08] text-amber-300",
    fail: "border-rose-400/15 bg-rose-400/[0.08] text-rose-300",
  };
  const Icon = status === "pass" ? CheckCircle2 : status === "warning" ? AlertCircle : X;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize ${styles[status]}`}>
      <Icon size={12} strokeWidth={2.2} />
      {status}
    </span>
  );
}

function Metric({ icon: Icon, label, value, detail, tone = "neutral" }: {
  icon: typeof LockKeyhole; label: string; value: string; detail: string; tone?: "good" | "warn" | "neutral";
}) {
  const toneClass = tone === "good" ? "text-emerald-300" : tone === "warn" ? "text-amber-300" : "text-white";
  return (
    <div className="flex min-w-0 items-start gap-3 border-l border-white/[0.07] px-5 py-2 first:border-l-0 first:pl-0">
      <div className="mt-0.5 rounded-lg border border-white/[0.07] bg-white/[0.03] p-2 text-zinc-400"><Icon size={16} /></div>
      <div className="min-w-0">
        <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">{label}</div>
        <div className={`mt-1 truncate text-lg font-semibold ${toneClass}`}>{value}</div>
        <div className="mt-0.5 truncate text-xs text-zinc-500">{detail}</div>
      </div>
    </div>
  );
}

function CheckCard({ check }: { check: SecurityCheck }) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(check.fix);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <article className="group rounded-xl border border-white/[0.07] bg-[#111214]/80 transition duration-200 hover:border-white/[0.13] hover:bg-[#141518]">
      <button onClick={() => setExpanded(!expanded)} className="flex w-full items-center gap-3 px-4 py-4 text-left sm:px-5">
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
          check.status === "pass" ? "border-emerald-300/10 bg-emerald-300/[0.06] text-emerald-300" :
          check.status === "warning" ? "border-amber-300/10 bg-amber-300/[0.06] text-amber-300" :
          "border-rose-300/10 bg-rose-300/[0.06] text-rose-300"
        }`}>
          {check.status === "pass" ? <Check size={17} /> : check.status === "warning" ? <AlertCircle size={17} /> : <ShieldAlert size={17} />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-sm font-medium text-zinc-100">{check.name}</h3>
            <span className="rounded border border-white/[0.07] bg-white/[0.025] px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">{check.id}</span>
          </div>
          <p className="mt-1 truncate font-mono text-xs text-zinc-500">{check.value ?? "Header not set"}</p>
        </div>
        <StatusPill status={check.status} />
        <ChevronDown size={16} className={`ml-1 shrink-0 text-zinc-500 transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded && (
        <div className="border-t border-white/[0.06] px-4 pb-4 pt-3 sm:px-5">
          <p className="max-w-3xl text-sm leading-6 text-zinc-400">{check.description}</p>
          <p className="mt-2 text-xs text-zinc-500"><span className="font-medium text-zinc-300">Recommendation:</span> {check.recommendation}</p>
          <div className="mt-4 overflow-hidden rounded-lg border border-white/[0.07] bg-[#09090b]">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-zinc-600">Suggested fix</span>
              <button onClick={(event) => { event.stopPropagation(); void copy(); }} className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs text-zinc-400 transition hover:bg-white/[0.06] hover:text-white">
                {copied ? <Check size={13} className="text-emerald-300" /> : <Copy size={13} />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="overflow-x-auto p-3 text-[11px] leading-5 text-emerald-100/70"><code>{check.fix}</code></pre>
          </div>
        </div>
      )}
    </article>
  );
}

export default function ScanDashboard() {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showHeaders, setShowHeaders] = useState(false);
  const [copiedHeaders, setCopiedHeaders] = useState(false);
  const [history, setHistory] = useState<RecentScan[]>([]);
  const [filter, setFilter] = useState<"all" | "issues">("all");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      if (saved) setHistory(JSON.parse(saved) as RecentScan[]);
    } catch {
      localStorage.removeItem(HISTORY_KEY);
    }
  }, []);

  const saveHistory = useCallback((scan: ScanResult) => {
    setHistory((previous) => {
      const next = [
        { url: scan.url, score: scan.score, grade: scan.grade, at: scan.scannedAt },
        ...previous.filter((item) => item.url !== scan.url),
      ].slice(0, 6);
      try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch { /* Storage is optional. */ }
      return next;
    });
  }, []);

  const runScan = useCallback(async (target = input) => {
    if (!target.trim()) {
      setError("Enter a website URL to begin your scan.");
      return;
    }
    setInput(target);
    setBusy(true);
    setError("");
    setResult(null);
    setShowHeaders(false);
    try {
      const response = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: target }),
      });
      const body = await response.json() as ScanResult | { error?: string };
      if (!response.ok) throw new Error("error" in body ? body.error : "Scan could not be completed.");
      const scan = body as ScanResult;
      setResult(scan);
      saveHistory(scan);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong while scanning. Try again.");
    } finally {
      setBusy(false);
    }
  }, [input, saveHistory]);

  const checks = useMemo(() => result?.checks.filter((check) => filter === "all" || check.status !== "pass") ?? [], [result, filter]);
  const passed = result?.checks.filter((check) => check.status === "pass").length ?? 0;
  const failed = result?.checks.filter((check) => check.status !== "pass").length ?? 0;
  const copyHeaders = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(JSON.stringify(result.headers, null, 2));
    setCopiedHeaders(true);
    window.setTimeout(() => setCopiedHeaders(false), 1600);
  };
  const exportReport = () => {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `shieldscan-${result.hostname}-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#09090b]">
      <div className="grid-glow pointer-events-none absolute inset-x-0 top-0 h-[640px]" />
      <div className="pointer-events-none absolute left-1/2 top-[-260px] h-[560px] w-[760px] -translate-x-1/2 rounded-full bg-emerald-500/[0.065] blur-[120px]" />
      <div className="relative mx-auto max-w-[1440px] px-4 pb-16 sm:px-7 lg:px-10">
        <header className="flex h-[76px] items-center justify-between border-b border-white/[0.07]">
          <a href="#" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-emerald-300/20 bg-emerald-300/[0.09] text-emerald-300">
              <Shield size={17} strokeWidth={2.2} />
            </div>
            <span className="text-[15px] font-semibold tracking-tight text-zinc-100">shield<span className="text-emerald-300">scan</span></span>
            <span className="ml-1 rounded border border-white/[0.08] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.13em] text-zinc-500">Beta</span>
          </a>
          <div className="hidden items-center gap-2 text-xs text-zinc-500 sm:flex">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-30" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            All systems operational
            <span className="ml-3 h-4 w-px bg-white/[0.1]" />
            <a href="https://github.com" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 transition hover:text-zinc-200">Made for the web <ExternalLink size={12} /></a>
          </div>
          <button onClick={() => result && void runScan(result.url)} disabled={!result || busy} className="inline-flex items-center gap-2 rounded-lg border border-white/[0.1] bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/[0.06] disabled:opacity-40">
            <RefreshCw size={13} className={busy ? "animate-spin" : ""} /> Re-scan
          </button>
        </header>

        <section className="mx-auto max-w-[860px] pb-10 pt-14 text-center sm:pt-[72px]">
          <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-300/15 bg-emerald-300/[0.05] px-3 py-1.5 text-[11px] font-medium tracking-wide text-emerald-200/90">
            <Sparkles size={13} /> WEB SECURITY, AT A GLANCE
          </div>
          <h1 className="text-[38px] font-semibold leading-[1.12] tracking-[-0.045em] text-white sm:text-[54px]">
            Know where your site <span className="bg-gradient-to-r from-emerald-300 via-teal-200 to-cyan-300 bg-clip-text text-transparent">stands.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-[590px] text-sm leading-6 text-zinc-400 sm:text-[15px]">
            A clear, real-time audit of your security headers, TLS certificate, and response health. No account. No guesswork.
          </p>

          <form onSubmit={(event) => { event.preventDefault(); void runScan(); }} className="mx-auto mt-8 max-w-[720px]">
            <div className={`relative flex items-center rounded-xl border bg-[#111214]/90 p-1.5 shadow-2xl shadow-black/30 transition ${
              busy ? "border-emerald-300/35" : "border-white/[0.12] focus-within:border-emerald-300/35 focus-within:shadow-emerald-950/20"
            }`}>
              <Globe2 size={17} className="ml-3 shrink-0 text-zinc-500" />
              <input
                type="text" value={input} onChange={(event) => setInput(event.target.value)}
                placeholder="Enter a domain or URL — e.g. yoursite.com"
                aria-label="Website URL to scan"
                className="h-11 min-w-0 flex-1 bg-transparent px-3 text-sm text-zinc-100 outline-none placeholder:text-zinc-600"
                disabled={busy}
              />
              <button type="submit" disabled={busy} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-emerald-300 px-4 text-xs font-semibold text-[#07120f] shadow-lg shadow-emerald-950/25 transition hover:bg-emerald-200 disabled:cursor-wait disabled:opacity-80 sm:px-5">
                {busy ? <><span className="h-3.5 w-3.5 rounded-full border-2 border-emerald-950/30 border-t-emerald-950 spin-slow" />Scanning</> : <><Radar size={15} />Scan website<ArrowRight size={14} /></>}
              </button>
              {busy && <div className="absolute inset-x-0 bottom-0 h-px overflow-hidden rounded-full"><div className="scan-line h-full w-1/4 bg-emerald-300 shadow-[0_0_10px_2px_rgba(52,211,153,0.6)]" /></div>}
            </div>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <span className="mr-1 text-[11px] text-zinc-600">Try a demo</span>
            {DEMOS.map((demo) => (
              <button key={demo} onClick={() => { setInput(demo); void runScan(demo); }} disabled={busy} className="rounded-full border border-white/[0.08] bg-white/[0.025] px-3 py-1.5 text-[11px] font-medium text-zinc-400 transition hover:border-emerald-300/25 hover:bg-emerald-300/[0.05] hover:text-emerald-200 disabled:opacity-50">{demo}</button>
            ))}
          </div>
          {busy && <p className="mt-5 flex items-center justify-center gap-2 text-xs text-zinc-500"><Activity size={13} className="text-emerald-300" /> Establishing a secure connection to {hostnameFrom(input)}...</p>}
          {error && <div role="alert" className="mx-auto mt-5 flex max-w-[720px] items-start gap-2 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-4 py-3 text-left text-sm text-rose-200"><AlertCircle size={16} className="mt-0.5 shrink-0" /><span>{error}</span></div>}
        </section>

        <div className="mx-auto max-w-[1240px]">
          {!result && !busy && (
            <section className="fade-up grid gap-4 md:grid-cols-3">
              {[
                { icon: ShieldCheck, title: "Header-by-header", text: "Understand exactly which protections you have and what to improve.", color: "text-emerald-300" },
                { icon: LockKeyhole, title: "TLS certificate health", text: "Check certificate issuer, validity, expiry window, and TLS version.", color: "text-cyan-300" },
                { icon: Zap, title: "Fast, actionable results", text: "Get a weighted score and copy-ready fixes for Next.js and Nginx.", color: "text-amber-300" },
              ].map(({ icon: Icon, title, text, color }) => (
                <div key={title} className="glass rounded-xl border border-white/[0.07] p-5 transition hover:border-white/[0.12]">
                  <div className={`mb-4 flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.025] ${color}`}><Icon size={18} /></div>
                  <h2 className="text-sm font-medium text-zinc-100">{title}</h2>
                  <p className="mt-2 text-xs leading-5 text-zinc-500">{text}</p>
                </div>
              ))}
            </section>
          )}

          {busy && (
            <div className="grid animate-pulse gap-4 lg:grid-cols-[1fr_270px]">
              <div className="space-y-4">
                <div className="h-[190px] rounded-xl border border-white/[0.06] bg-white/[0.025]" />
                <div className="h-[300px] rounded-xl border border-white/[0.06] bg-white/[0.025]" />
              </div>
              <div className="h-[310px] rounded-xl border border-white/[0.06] bg-white/[0.025]" />
            </div>
          )}

          {result && !busy && (
            <div className="fade-up grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_270px]">
              <div className="min-w-0 space-y-5">
                <section className="glass rounded-2xl border border-white/[0.08] p-5 sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-300/10 bg-emerald-300/[0.06] text-emerald-300"><Globe2 size={18} /></div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-base font-semibold text-zinc-100">{result.hostname}</h2>
                          <span className="rounded border border-white/[0.08] bg-white/[0.025] px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">HTTP {result.statusCode}</span>
                        </div>
                        <a href={result.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-xs text-zinc-500 transition hover:text-emerald-200">{result.url}<ExternalLink size={11} /></a>
                      </div>
                    </div>
                    <button onClick={exportReport} className="inline-flex items-center gap-2 rounded-lg border border-white/[0.09] bg-white/[0.025] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/[0.06]"><Download size={14} />Export JSON report</button>
                  </div>
                  <div className="grid items-center gap-6 py-6 sm:grid-cols-[150px_minmax(0,1fr)]">
                    <div className="flex justify-center sm:justify-start"><ScoreRing score={result.score} grade={result.grade} /></div>
                    <div className="grid gap-y-5 sm:grid-cols-2">
                      <Metric icon={LockKeyhole} label="TLS certificate" value={result.tls.secure ? "Valid & secure" : "Not verified"} detail={result.tls.daysRemaining === null ? "Certificate details unavailable" : `${result.tls.daysRemaining} days until expiry`} tone={result.tls.secure && (result.tls.daysRemaining ?? 0) > 30 ? "good" : "warn"} />
                      <Metric icon={Clock3} label="Response time" value={`${result.responseTime} ms`} detail="Time to first response" tone={result.responseTime < 500 ? "good" : result.responseTime > 1500 ? "warn" : "neutral"} />
                      <Metric icon={CheckCircle2} label="Passed checks" value={`${passed} / ${result.checks.length}`} detail={`${Math.round((passed / result.checks.length) * 100)}% passing`} tone="good" />
                      <Metric icon={ShieldAlert} label="Needs attention" value={`${failed} checks`} detail="Warnings and missing headers" tone={failed ? "warn" : "good"} />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-4 text-[11px] text-zinc-500">
                    <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />Scan completed {new Date(result.scannedAt).toLocaleTimeString()}</span>
                    <span>{result.tls.protocol ?? "TLS details unavailable"}{result.tls.issuer ? ` · ${result.tls.issuer}` : ""}</span>
                  </div>
                </section>

                <section>
                  <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2"><h2 className="text-base font-semibold text-zinc-100">Security breakdown</h2><span className="rounded-full border border-white/[0.08] px-2 py-0.5 text-[10px] text-zinc-500">{result.checks.length} checks</span></div>
                      <p className="mt-1 text-xs text-zinc-500">Review each response header and apply the suggested fixes.</p>
                    </div>
                    <div className="inline-flex rounded-lg border border-white/[0.08] bg-white/[0.025] p-0.5">
                      {(["all", "issues"] as const).map((item) => <button key={item} onClick={() => setFilter(item)} className={`rounded-md px-3 py-1.5 text-[11px] font-medium capitalize transition ${filter === item ? "bg-white/[0.09] text-zinc-100" : "text-zinc-500 hover:text-zinc-300"}`}>{item === "all" ? "All checks" : "Needs attention"}</button>)}
                    </div>
                  </div>
                  <div className="space-y-2">{checks.length ? checks.map((check) => <CheckCard check={check} key={check.id} />) : <div className="rounded-xl border border-emerald-300/15 bg-emerald-300/[0.04] px-4 py-8 text-center text-sm text-emerald-200">Everything looks good — no checks need attention.</div>}</div>
                </section>

                <section className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#111214]/70">
                  <button onClick={() => setShowHeaders(!showHeaders)} className="flex w-full items-center gap-2.5 px-4 py-4 text-left transition hover:bg-white/[0.02]">
                    <FileJson2 size={16} className="text-zinc-500" /><span className="flex-1 text-sm font-medium text-zinc-200">Raw HTTP headers</span><span className="mr-1 text-[11px] text-zinc-600">{Object.keys(result.headers).length} headers</span>{showHeaders ? <ChevronDown size={15} className="text-zinc-500" /> : <ChevronRight size={15} className="text-zinc-500" />}
                  </button>
                  {showHeaders && <div className="border-t border-white/[0.06]">
                    <div className="flex items-center justify-between px-4 py-2.5"><span className="text-[10px] uppercase tracking-[0.15em] text-zinc-600">Response headers · JSON</span><button onClick={() => void copyHeaders()} className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white">{copiedHeaders ? <Check size={13} className="text-emerald-300" /> : <Copy size={13} />}{copiedHeaders ? "Copied" : "Copy"}</button></div>
                    <pre className="max-h-[320px] overflow-auto border-t border-white/[0.05] bg-[#09090b] p-4 text-[11px] leading-5 text-zinc-400"><code>{JSON.stringify(result.headers, null, 2)}</code></pre>
                  </div>}
                </section>
              </div>

              <aside className="space-y-4 lg:sticky lg:top-5">
                <section className="rounded-xl border border-white/[0.08] bg-[#111214]/80 p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-medium text-zinc-200"><History size={15} className="text-zinc-500" />Recent scans</div>
                    <span className="text-[10px] text-zinc-600">{history.length}/6</span>
                  </div>
                  <div className="mt-3 space-y-1">
                    {history.length ? history.map((item) => (
                      <button key={`${item.url}-${item.at}`} onClick={() => void runScan(item.url)} disabled={busy} className="group flex w-full items-center gap-2.5 rounded-lg px-2 py-2.5 text-left transition hover:bg-white/[0.04] disabled:opacity-50">
                        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs font-semibold ${item.score >= 85 ? "border-emerald-300/15 bg-emerald-300/[0.06] text-emerald-300" : item.score >= 55 ? "border-amber-300/15 bg-amber-300/[0.06] text-amber-300" : "border-rose-300/15 bg-rose-300/[0.06] text-rose-300"}`}>{item.grade}</div>
                        <div className="min-w-0 flex-1"><div className="truncate text-xs font-medium text-zinc-300">{hostnameFrom(item.url)}</div><div className="mt-1 text-[10px] text-zinc-600">{new Date(item.at).toLocaleDateString()} · Score {item.score}</div></div>
                        <ArrowUpRight size={13} className="text-zinc-700 transition group-hover:text-zinc-300" />
                      </button>
                    )) : <p className="px-2 py-6 text-center text-xs leading-5 text-zinc-600">Your recent scans will show up here.</p>}
                  </div>
                </section>
                <section className="relative overflow-hidden rounded-xl border border-emerald-300/10 bg-gradient-to-br from-emerald-300/[0.06] via-[#111214] to-cyan-300/[0.025] p-4">
                  <div className="pointer-events-none absolute -right-7 -top-8 h-28 w-28 rounded-full bg-emerald-300/[0.06] blur-2xl" />
                  <div className="relative flex items-center gap-2 text-xs font-medium text-emerald-200"><ShieldCheck size={15} />Keep your edge</div>
                  <p className="relative mt-2 text-xs leading-5 text-zinc-500">Security headers are one layer of defense. Keep your dependencies patched and review your app regularly.</p>
                  <div className="relative mt-3 flex items-center gap-1.5 text-[10px] text-zinc-600"><LockKeyhole size={11} /> Your scan data stays in this browser</div>
                </section>
                <div className="flex items-center justify-between px-1 text-[10px] text-zinc-700"><span>ShieldScan · v1.0</span><span className="inline-flex items-center gap-1"><ArrowDownRight size={11} />Client-side history</span></div>
              </aside>
            </div>
          )}
        </div>
        <footer className="mx-auto mt-14 flex max-w-[1240px] flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-5 text-[10px] text-zinc-700">
          <span>© 2026 ShieldScan. Built for a safer web.</span>
          <span className="inline-flex items-center gap-1.5"><Shield size={11} /> Use only on websites you own or have permission to test.</span>
        </footer>
      </div>
    </main>
  );
}
