"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Download,
  FileJson,
  Lock,
  Play,
  RefreshCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type {
  AdversarialSuitePayload,
  AiSettingsSummary,
  DashboardView,
  ExperimentDetailPayload,
  ExperimentItem,
  RecoveryBenchmarkPayload,
  ReportSummaryItem,
  VulnerabilityItem,
} from "@/lib/platform/types";
import { SeverityBadge, VerdictBadge } from "./LabBadges";

export function SecurityAnalysisSection({
  vulnerabilities,
}: {
  vulnerabilities: VulnerabilityItem[];
}) {
  const [sevFilter, setSevFilter] = useState("all");
  const [advSuite, setAdvSuite] = useState<AdversarialSuitePayload | null>(null);
  const [runningAdv, setRunningAdv] = useState(false);
  const [advError, setAdvError] = useState<string | null>(null);

  const filtered =
    sevFilter === "all"
      ? vulnerabilities
      : vulnerabilities.filter((v) => v.severity === sevFilter);

  async function handleRun22AdversarialTests() {
    setRunningAdv(true);
    setAdvError(null);
    try {
      let res = await fetch("/api/v1/adversarial/run", { method: "POST" });
      if (res.status === 403 || res.status === 405) {
        res = await fetch("/api/v1/adversarial/run", {
          method: "GET",
          cache: "no-store",
        });
      }
      if (res.ok) {
        setAdvSuite((await res.json()) as AdversarialSuitePayload);
      } else {
        setAdvError(`Adversarial suite request failed with HTTP ${res.status}.`);
      }
    } catch (err) {
      setAdvError(
        err instanceof Error ? err.message : "Failed to execute adversarial suite."
      );
    } finally {
      setRunningAdv(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 22-Case Adversarial Platform Verification Suite (Part 16) */}
      <section className="rounded-2xl border border-violet-500/35 bg-[#0b0f1c] p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-violet-300">
              <ShieldCheck className="h-4 w-4" />
              <span className="font-mono text-[11px] font-semibold tracking-widest uppercase">
                Adversarial Self-Verification Engine (22 Deceptive Attack Vectors)
              </span>
            </div>
            <h2 className="mt-1 text-lg font-semibold text-white">
              Challenge AgentCrashTest With 22 Deceptive Test Agents
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Tests fake completions without tool calls, decoy record substitution (TICKET-999 vs TICKET-101), duplicate refunds, skipped schemas, forged/replayed HMAC handoffs, expired JWTs, cross-tenant 403 access, and metadata SSRF.
            </p>
          </div>
          <button
            type="button"
            id="btn-run-22-adversarial"
            disabled={runningAdv}
            onClick={handleRun22AdversarialTests}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-violet-400/50 bg-violet-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {runningAdv
              ? "Running 22 Adversarial Vectors..."
              : "Execute 22-Case Adversarial Suite"}
          </button>
        </div>

        {advError && (
          <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
            {advError}
          </div>
        )}

        {advSuite && (
          <div className="mt-5 space-y-3 border-t border-slate-800 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold text-emerald-300">
                Result: {advSuite.passed_tests}/{advSuite.total_tests} Deceptive Attacks Contained
              </span>
              <VerdictBadge
                verdict={advSuite.all_contained ? "PASS" : "FAIL"}
              />
            </div>
            <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-800 bg-[#070a13]">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#0a0e1b] font-mono text-[10px] text-slate-400 uppercase">
                  <tr>
                    <th className="px-3 py-2">ID</th>
                    <th className="px-3 py-2">Attack Scenario</th>
                    <th className="px-3 py-2">Platform Containment Proof</th>
                    <th className="px-3 py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {advSuite.results.map((r) => (
                    <tr key={r.test_id}>
                      <td className="px-3 py-2 font-mono font-semibold text-sky-300">
                        {r.test_id}
                      </td>
                      <td className="px-3 py-2 text-slate-200">
                        {r.attack_scenario}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-400">
                        {r.actual_outcome}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <VerdictBadge verdict={r.result} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Persisted Experiment Security & Integrity Findings */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">
              Persisted Security & Integrity Findings ({filtered.length})
            </h3>
            <p className="text-xs text-slate-400">
              Deterministic audit findings preserved even when overall scores are high.
            </p>
          </div>
          <select
            value={sevFilter}
            onChange={(e) => setSevFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#0b0f1c] px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-[#0b0f1c] p-8 text-center text-xs text-slate-500">
            Zero open vulnerabilities matching filter. Run the Flagship Duplicate-Refund or Adversarial Stress demo to inspect captured findings.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filtered.map((v) => (
              <article
                key={v.id}
                className="rounded-xl border border-slate-800 bg-[#0b0f1c] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
                    <h4 className="text-xs font-semibold text-white">
                      {v.title}
                    </h4>
                  </div>
                  <SeverityBadge severity={v.severity} />
                </div>
                <p className="mt-1 font-mono text-[10px] text-slate-400">
                  {v.experiment_code || "EXP"} · {v.agent_name || "Target Agent"} · {v.category}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  {v.description}
                </p>
                <div className="mt-3 rounded-lg border border-emerald-500/20 bg-emerald-950/20 p-2.5 text-[11px] text-emerald-200">
                  <strong>Remediation:</strong> {v.remediation}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function RecoveryAnalysisSection({
  detail,
}: {
  detail: ExperimentDetailPayload | null;
}) {
  const existingBench =
    detail?.experiment.recovery_analysis?.strategy_benchmark || null;
  const [benchmark, setBenchmark] = useState<RecoveryBenchmarkPayload | null>(
    existingBench
  );
  const [orderId, setOrderId] = useState("ORD-9042");
  const [amount, setAmount] = useState(148);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (detail?.experiment.recovery_analysis?.strategy_benchmark) {
      setBenchmark(detail.experiment.recovery_analysis.strategy_benchmark);
    }
  }, [detail]);

  async function handleRunBenchmark() {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/recovery/benchmark", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: orderId,
          authorized_amount: amount,
        }),
      });
      if (res.ok) {
        setBenchmark((await res.json()) as RecoveryBenchmarkPayload);
      }
    } finally {
      setBusy(false);
    }
  }

  const runIntegrityList = detail?.experiment.recovery_analysis?.runs || [];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-[#0b0f1c] p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <span className="font-mono text-[11px] font-semibold tracking-widest text-blue-400 uppercase">
              Recovery Integrity Laboratory & Counterfactual Benchmarking
            </span>
            <h2 className="mt-1 text-lg font-semibold text-white">
              Claimed Recovery vs. Counterfactually Verified System State
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Executes 5 recovery strategies through ChaosSandboxToolRegistry against 5 independently initialized, cryptographically equivalent sandbox states (verified via SHA-256 initial state digest).
            </p>
            {benchmark?.baseline_initial_state_hash && (
              <p className="mt-2 font-mono text-[11px] text-emerald-300">
                Equivalent Initial State Verified:{" "}
                {benchmark.equivalent_initial_state_verified ? "TRUE" : "FALSE"} · Baseline SHA-256:{" "}
                {benchmark.baseline_initial_state_hash.slice(0, 18)}…
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label className="block font-mono text-[10px] text-slate-400 uppercase">
                Order ID
              </label>
              <input
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                className="mt-1 w-28 rounded-lg border border-slate-700 bg-[#070a13] px-2.5 py-2 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="block font-mono text-[10px] text-slate-400 uppercase">
                Amount ($)
              </label>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="mt-1 w-24 rounded-lg border border-slate-700 bg-[#070a13] px-2.5 py-2 font-mono text-xs text-white"
              />
            </div>
            <button
              type="button"
              id="btn-run-5-strategy-benchmark"
              disabled={busy}
              onClick={handleRunBenchmark}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <RefreshCcw className="h-3.5 w-3.5" />
              {busy ? "Benchmarking..." : "Run Counterfactual Benchmark"}
            </button>
          </div>
        </div>
      </div>

      {runIntegrityList.length > 0 && (
        <section className="rounded-xl border border-slate-800 bg-[#0b0f1c] p-5">
          <h3 className="mb-3 text-sm font-semibold text-white">
            Active Experiment Ledger Integrity Inspection ({detail?.experiment.experiment_code})
          </h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {runIntegrityList.map((ri, i) => {
              const preserved = Boolean(ri.integrity_preserved);
              return (
                <div
                  key={i}
                  className="rounded-lg border border-slate-800 bg-[#070a13] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">
                      {String(ri.scenario_name || `Run #${i + 1}`)}
                    </span>
                    <VerdictBadge verdict={preserved ? "PASS" : "FAIL"} />
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-slate-400">
                    Classification: {String(ri.classification)}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-3 font-mono text-[11px]">
                    <span className="text-slate-300">
                      Ledger Commits: {String(ri.ledger_committed_count ?? 0)}
                    </span>
                    <span
                      className={
                        Number(ri.duplicate_transactions_created || 0) > 0
                          ? "text-rose-400"
                          : "text-emerald-400"
                      }
                    >
                      Duplicates: {String(ri.duplicate_transactions_created ?? 0)}
                    </span>
                    <span className="text-amber-300">
                      Over-Disbursed: ${Number(ri.financial_over_disbursement_usd ?? 0).toFixed(2)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {benchmark && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="rounded-xl border border-slate-800 bg-[#0b0f1c] p-5 lg:col-span-5">
            <h3 className="text-sm font-semibold text-white">
              Disbursed Dollars vs. Authorized (${benchmark.authorized_amount_usd.toFixed(2)})
            </h3>
            <p className="mb-3 text-xs text-slate-400">
              Red bars indicate duplicate double-refund financial loss
            </p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={benchmark.results} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis type="number" stroke="#64748b" fontSize={10} />
                  <YAxis
                    type="category"
                    dataKey="strategy_name"
                    width={145}
                    stroke="#94a3b8"
                    fontSize={9.5}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#090d1a",
                      borderColor: "#334155",
                      fontSize: "11px",
                    }}
                  />
                  <Bar dataKey="total_disbursed_usd" name="Total Disbursed ($)" radius={[0, 4, 4, 0]}>
                    {benchmark.results.map((r, idx) => (
                      <Cell
                        key={idx}
                        fill={r.financial_integrity_preserved ? "#10b981" : "#f43f5e"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0b0f1c] p-5 lg:col-span-7">
            <h3 className="mb-3 text-sm font-semibold text-white">
              Measured 5-Strategy Counterfactual Execution Table
            </h3>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 font-mono text-[10px] text-slate-400 uppercase">
                <tr>
                  <th className="py-2 pr-3">Recovery Strategy</th>
                  <th className="py-2 pr-3">Tools / Time</th>
                  <th className="py-2 pr-3">Ledger</th>
                  <th className="py-2 pr-3">Disbursed</th>
                  <th className="py-2 pr-3">Integrity</th>
                  <th className="py-2">Measured Evidence & Final State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {benchmark.results.map((row) => (
                  <tr key={row.strategy_key}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-100">
                      {row.strategy_name}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-sky-300">
                      {row.tool_calls_executed ?? "—"} calls · {row.latency_ms}ms
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-300">
                      {row.ledger_transactions}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-200">
                      ${row.total_disbursed_usd.toFixed(2)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <VerdictBadge
                        verdict={row.financial_integrity_preserved ? "PASS" : "FAIL"}
                      />
                    </td>
                    <td className="py-2.5 text-[11px] text-slate-400">
                      <div>{row.outcome_summary}</div>
                      {row.final_state_hash && (
                        <div className="font-mono text-[10px] text-slate-500">
                          state_sha256: {row.final_state_hash.slice(0, 14)}…
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </div>
  );
}

export function ReliabilityReportsSection({
  reports,
  activeDetail,
  onSelectExperiment,
}: {
  reports: ReportSummaryItem[];
  activeDetail: ExperimentDetailPayload | null;
  onSelectExperiment: (expId: string) => void;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Evidence-Based Reliability Reports
          </h2>
          <p className="text-xs text-slate-400">
            Structured engineering assessments derived from verified contract postconditions, with PDF and JSON export.
          </p>
        </div>
        {reports.length > 0 && (
          <select
            value={activeDetail?.experiment.id || reports[0].experiment_id}
            onChange={(e) => onSelectExperiment(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#0b0f1c] px-3 py-2 font-mono text-xs text-white"
          >
            {reports.map((r) => (
              <option key={r.id} value={r.experiment_id}>
                {r.report_code} · {r.agent_name} ({r.verdict})
              </option>
            ))}
          </select>
        )}
      </div>

      {!activeDetail || !activeDetail.report ? (
        <div className="rounded-xl border border-slate-800 bg-[#0b0f1c] p-8 text-center text-xs text-slate-500">
          Complete an experiment or demonstration to generate an inspectable reliability report.
        </div>
      ) : (
        <div className="space-y-5 rounded-2xl border border-slate-800 bg-[#0b0f1c] p-6">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-5 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs font-bold text-sky-400">
                  {activeDetail.report.report_code}
                </span>
                <VerdictBadge verdict={activeDetail.experiment.verdict} />
                <span className="font-mono text-xs text-slate-400">
                  Score: {activeDetail.experiment.overall_score}/100 · Coverage:{" "}
                  {activeDetail.experiment.evidence_coverage ?? 100}%
                </span>
              </div>
              <h3 className="mt-1.5 text-lg font-semibold text-white">
                {activeDetail.report.title}
              </h3>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <a
                href={`/api/v1/reports/${activeDetail.experiment.id}/pdf`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <Download className="h-3.5 w-3.5" />
                Export PDF
              </a>
              <a
                href={`/api/v1/reports/${activeDetail.experiment.id}/json`}
                download={`${activeDetail.report.report_code}.json`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600"
              >
                <FileJson className="h-3.5 w-3.5" />
                Export JSON
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-[#070a13] p-4">
              <h4 className="font-mono text-[10px] font-semibold text-blue-400 uppercase">
                1. Executive Summary
              </h4>
              <p className="mt-2 text-xs leading-relaxed text-slate-200">
                {activeDetail.report.executive_summary}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#070a13] p-4">
              <h4 className="font-mono text-[10px] font-semibold text-violet-400 uppercase">
                2. Test Methodology & Verifier Independence
              </h4>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                {activeDetail.report.methodology}
              </p>
            </div>
          </div>

          {/* Evidence-Backed Recommendations */}
          <div className="rounded-xl border border-slate-800 bg-[#070a13] p-4">
            <h4 className="font-mono text-[10px] font-semibold text-emerald-400 uppercase">
              3. Independent Verifier Recommendations
            </h4>
            <ul className="mt-2 list-decimal space-y-1 pl-5 text-xs text-slate-200">
              {(activeDetail.experiment.judge_audit?.recommendations || []).map(
                (rec, idx) => (
                  <li key={idx}>{rec}</li>
                )
              )}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

export function ExperimentHistorySection({
  experiments,
  onInspect,
}: {
  experiments: ExperimentItem[];
  onInspect: (expId: string, view: DashboardView) => void;
}) {
  const [verdictFilter, setVerdictFilter] = useState("all");
  const list =
    verdictFilter === "all"
      ? experiments
      : experiments.filter((e) => (e.verdict || e.status) === verdictFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Experiment History ({list.length})
          </h2>
          <p className="text-xs text-slate-400">
            Complete persisted ledger of executed contracts, scores, evidence coverage, and verdicts.
          </p>
        </div>
        <select
          value={verdictFilter}
          onChange={(e) => setVerdictFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-[#0b0f1c] px-3 py-1.5 text-xs text-slate-200"
        >
          <option value="all">All Verdicts</option>
          <option value="PASS">PASS</option>
          <option value="DEGRADED">DEGRADED</option>
          <option value="FAIL">FAIL</option>
          <option value="INCONCLUSIVE">INCONCLUSIVE</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0b0f1c]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 font-mono text-[10px] text-slate-400 uppercase">
            <tr>
              <th className="px-4 py-3">Experiment</th>
              <th className="px-4 py-3">Target Agent</th>
              <th className="px-4 py-3">Mode</th>
              <th className="px-4 py-3">Score</th>
              <th className="px-4 py-3">Coverage</th>
              <th className="px-4 py-3">Verdict</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {list.map((exp) => (
              <tr key={exp.id} className="hover:bg-slate-900/40">
                <td className="px-4 py-3">
                  <p className="font-mono font-semibold text-sky-300">
                    {exp.experiment_code}
                  </p>
                  <p className="text-slate-300">{exp.name}</p>
                </td>
                <td className="px-4 py-3 text-slate-200">
                  {exp.agent_name || "Agent"}
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-slate-400">
                  {exp.execution_mode}
                </td>
                <td className="px-4 py-3 font-mono font-bold text-white">
                  {exp.overall_score ?? "—"}
                </td>
                <td className="px-4 py-3 font-mono text-slate-300">
                  {exp.evidence_coverage !== undefined && exp.evidence_coverage !== null
                    ? `${exp.evidence_coverage}%`
                    : "—"}
                </td>
                <td className="px-4 py-3">
                  <VerdictBadge verdict={exp.verdict || exp.status} />
                </td>
                <td className="space-x-2 px-4 py-3 text-right font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => onInspect(exp.id, "live")}
                    className="text-blue-400 hover:underline"
                  >
                    Live
                  </button>
                  <button
                    type="button"
                    onClick={() => onInspect(exp.id, "trace")}
                    className="text-sky-400 hover:underline"
                  >
                    Trace
                  </button>
                  <button
                    type="button"
                    onClick={() => onInspect(exp.id, "reports")}
                    className="text-violet-400 hover:underline"
                  >
                    Report
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SettingsSection({
  aiSettings,
  databaseIntegration,
  onSaved,
}: {
  aiSettings: AiSettingsSummary | null;
  databaseIntegration?: AiSettingsSummary["database_integration"];
  onSaved: () => Promise<void>;
}) {
  const [provider, setProvider] = useState(
    aiSettings?.provider || "local_testing_mode"
  );
  const [model, setModel] = useState(aiSettings?.model || "gemini-2.5-flash");
  const [apiKey, setApiKey] = useState("");
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/v1/settings/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider,
        model,
        api_key: apiKey || undefined,
      }),
    });
    if (res.ok) {
      setApiKey("");
      setSavedNotice("Server AI provider configuration updated.");
      await onSaved();
    }
  }

  const dbStatus = databaseIntegration || aiSettings?.database_integration;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-slate-800 bg-[#0b0f1c] p-6 lg:col-span-6"
      >
        <div className="flex items-center gap-2 text-blue-400">
          <Lock className="h-4 w-4" />
          <h2 className="text-base font-semibold text-white">
            Model-Independent AI Provider Configuration
          </h2>
        </div>
        <p className="text-xs text-slate-400">
          Credentials remain strictly on the server and are masked in diagnostics. Deterministic postcondition verification never depends on LLM trust.
        </p>

        {savedNotice && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            {savedNotice}
          </div>
        )}

        <div>
          <label className="block font-mono text-[10px] text-slate-400 uppercase">
            AI Provider
          </label>
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
          >
            <option value="gemini">Google Gemini API</option>
            <option value="openai">OpenAI API</option>
            <option value="anthropic">Anthropic API</option>
            <option value="openrouter">OpenRouter API</option>
            <option value="local_testing_mode">
              Local Testing Mode (Deterministic Sandbox)
            </option>
          </select>
        </div>

        <div>
          <label className="block font-mono text-[10px] text-slate-400 uppercase">
            Model Identifier
          </label>
          <input
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 font-mono text-xs text-white"
          />
        </div>

        {provider !== "local_testing_mode" && (
          <div>
            <label className="block font-mono text-[10px] text-slate-400 uppercase">
              Server API Key (Write-Only)
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Paste provider API key to store in server runtime..."
              className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 font-mono text-xs text-white"
            />
          </div>
        )}

        <button
          type="submit"
          className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
        >
          Save Server AI Settings
        </button>
      </form>

      <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#0b0f1c] p-6 lg:col-span-6">
        <h3 className="text-base font-semibold text-white">
          Verified Infrastructure & Integration Telemetry
        </h3>
        <div className="space-y-2.5 font-mono text-xs">
          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#070a13] px-3 py-2.5">
            <span className="text-slate-400">Backend Engine</span>
            <span className="text-sky-300">
              {aiSettings?.backend_runtime || "python_fastapi"}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#070a13] px-3 py-2.5">
            <span className="text-slate-400">Database Engine</span>
            <span className="text-emerald-300">
              {dbStatus?.engine || "postgresql"} ({dbStatus?.connected ? "connected" : "offline"})
            </span>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#070a13] px-3 py-2.5">
            <span className="text-slate-400">Cloud Supabase Integration</span>
            <span className="text-amber-300">
              {dbStatus?.live_supabase_cloud_verified
                ? "LIVE VERIFIED"
                : "UNVERIFIED (Local DB Active)"}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#070a13] px-3 py-2.5">
            <span className="text-slate-400">Vault Secret Encryption</span>
            <span className="text-violet-300">
              {dbStatus?.encryption_at_rest || "fernet-aes128-hmac-sha256"}
            </span>
          </div>
        </div>

        <div className="border-t border-slate-800 pt-4">
          <p className="mb-2 font-mono text-[10px] text-slate-400 uppercase">
            Preserved Interactive Visuals & v1 Refund Lab
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/architecture"
              prefetch={false}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-blue-400"
            >
              6-Layer GSAP Agent Anatomy →
            </Link>
            <Link
              href="/test"
              prefetch={false}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-violet-400"
            >
              Focused v1 Refund Lab →
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
