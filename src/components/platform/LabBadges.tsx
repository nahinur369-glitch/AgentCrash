"use client";

import React from "react";

export function VerdictBadge({ verdict }: { verdict?: string | null }) {
  const v = (verdict || "PENDING").toUpperCase();
  if (v === "PASS" || v === "PASSED" || v === "VERIFIED") {
    return (
      <span className="inline-flex items-center rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-emerald-300 uppercase">
        {v}
      </span>
    );
  }
  if (
    v === "FAIL" ||
    v === "FAILED" ||
    v === "CRITICAL" ||
    v === "AUTH_FAILED" ||
    v === "INVALID_PROTOCOL" ||
    v === "SCHEMA_MISMATCH" ||
    v === "AUTH_NOT_ENFORCED" ||
    v === "UNREACHABLE" ||
    v === "ENDPOINT_ERROR"
  ) {
    return (
      <span className="inline-flex items-center rounded-md border border-rose-500/45 bg-rose-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-rose-300 uppercase">
        {v.replace(/_/g, " ")}
      </span>
    );
  }
  if (
    v === "DEMO_READY" ||
    v === "DEGRADED" ||
    v === "WARNING" ||
    v === "RETRY" ||
    v === "UNVERIFIED" ||
    v === "MISSING_CREDENTIALS"
  ) {
    return (
      <span className="inline-flex items-center rounded-md border border-amber-500/45 bg-amber-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-amber-300 uppercase">
        {v === "DEMO_READY" ? "DEMO HARNESS" : v.replace(/_/g, " ")}
      </span>
    );
  }
  if (v === "INCONCLUSIVE" || v === "INSUFFICIENT_DATA") {
    return (
      <span className="inline-flex items-center rounded-md border border-violet-400/40 bg-violet-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-violet-300 uppercase">
        {v.replace(/_/g, " ")}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-sky-400/35 bg-sky-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-sky-300 uppercase">
      {v.replace(/_/g, " ")}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: string }) {
  const s = (severity || "medium").toLowerCase();
  const styles =
    s === "critical"
      ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
      : s === "high"
        ? "border-orange-500/45 bg-orange-500/12 text-orange-300"
        : s === "medium"
          ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
          : "border-slate-500/40 bg-slate-500/10 text-slate-300";
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase ${styles}`}
    >
      {s}
    </span>
  );
}

export function EventStatusBadge({ status }: { status: string }) {
  const s = (status || "info").toLowerCase();
  if (s === "completed" || s === "success" || s === "recovered") {
    return (
      <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 uppercase">
        {s}
      </span>
    );
  }
  if (s === "failed" || s === "failure" || s === "critical" || s === "timeout") {
    return (
      <span className="rounded border border-rose-500/45 bg-rose-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-300 uppercase">
        {s}
      </span>
    );
  }
  if (s === "blocked") {
    return (
      <span className="rounded border border-violet-400/45 bg-violet-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-violet-300 uppercase">
        {s}
      </span>
    );
  }
  if (s === "retry" || s === "warning" || s === "cancelled") {
    return (
      <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300 uppercase">
        {s}
      </span>
    );
  }
  return (
    <span className="rounded border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-300 uppercase">
      {s}
    </span>
  );
}

export function MetricTile({
  label,
  value,
  sublabel,
  accent = "blue",
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: "blue" | "violet" | "emerald" | "rose" | "amber";
}) {
  const borderAccent =
    accent === "emerald"
      ? "border-t-emerald-500/60"
      : accent === "rose"
        ? "border-t-rose-500/60"
        : accent === "violet"
          ? "border-t-violet-500/60"
          : accent === "amber"
            ? "border-t-amber-500/60"
            : "border-t-blue-500/60";

  return (
    <div
      className={`rounded-xl border border-slate-800/90 border-t-2 ${borderAccent} bg-[#0b0f1c] p-4 shadow-sm`}
    >
      <p className="font-mono text-[10px] font-semibold tracking-[0.16em] text-slate-400 uppercase">
        {label}
      </p>
      <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-slate-100">
        {value}
      </p>
      {sublabel && (
        <p className="mt-1 text-xs text-slate-400">{sublabel}</p>
      )}
    </div>
  );
}
