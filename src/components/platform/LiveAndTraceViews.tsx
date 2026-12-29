"use client";

import React, { useMemo, useState } from "react";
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
  ChevronDown,
  ChevronRight,
  FileText,
  Filter,
  OctagonX,
  Radio,
  ShieldCheck,
} from "lucide-react";
import type {
  DashboardView,
  ExecutionEventItem,
  ExperimentDetailPayload,
  ExperimentItem,
} from "@/lib/platform/types";
import { EventStatusBadge, VerdictBadge } from "./LabBadges";

export function LiveExecutionSection({
  detail,
  wsConnected,
  onCancelExperiment,
  onNavigate,
}: {
  detail: ExperimentDetailPayload | null;
  wsConnected: boolean;
  onCancelExperiment: (expId: string) => Promise<void>;
  onNavigate: (view: DashboardView) => void;
}) {
  const [showContracts, setShowContracts] = useState(false);

  if (!detail) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#0b0f1c] p-10 text-center">
        <p className="text-sm font-semibold text-slate-200">
          No Active Experiment Selected
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Launch a demonstration from Overview or configure an experiment in Experiment Lab to watch real-time execution.
        </p>
      </div>
    );
  }

  const { experiment, runs, events, reliability_score } = detail;
  const isRunning = ["queued", "planning", "running", "evaluating"].includes(
    experiment.status
  );
  const contracts = experiment.contract_snapshot?.contracts || [];

  const dimChartData = Object.entries(
    reliability_score?.dimension_status || {}
  ).map(([key, meta]) => ({
    name: key.replace(/_/g, " "),
    score: meta.score ?? 0,
    status: meta.status,
    weightPct: Math.round(meta.weight * 100),
    reason: meta.reason,
  }));

  return (
    <div className="space-y-6">
      {/* Header Telemetry Bar */}
      <div className="rounded-2xl border border-slate-800 bg-[#0b0f1c] p-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-xs font-bold text-sky-400">
                {experiment.experiment_code}
              </span>
              <VerdictBadge verdict={experiment.verdict || experiment.status} />
              <span
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] ${
                  wsConnected
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                <Radio className="h-3 w-3" />
                {wsConnected ? "WEBSOCKET LIVE" : "HTTP SYNC"}
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                Mode: {experiment.execution_mode}
              </span>
            </div>
            <h2 className="mt-1.5 text-lg font-semibold text-white">
              {experiment.name}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Target Agent:{" "}
              <span className="font-semibold text-slate-200">
                {experiment.agent_name}
              </span>{" "}
              ({experiment.adapter_format})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isRunning && (
              <button
                type="button"
                onClick={() => onCancelExperiment(experiment.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
              >
                <OctagonX className="h-3.5 w-3.5" />
                Cancel Run
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowContracts((v) => !v)}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-600"
            >
              {showContracts ? "Hide" : "Inspect"} Immutable Contracts ({contracts.length})
            </button>
            <button
              type="button"
              onClick={() => onNavigate("trace")}
              className="rounded-xl border border-blue-500/40 bg-blue-600/20 px-3.5 py-2 text-xs font-semibold text-blue-300 hover:bg-blue-600/30"
            >
              Open Trace Explorer ({events.length})
            </button>
            <button
              type="button"
              onClick={() => onNavigate("recovery")}
              className="rounded-xl border border-violet-500/40 bg-violet-600/20 px-3.5 py-2 text-xs font-semibold text-violet-300 hover:bg-violet-600/30"
            >
              Recovery Integrity
            </button>
            {experiment.status === "completed" && (
              <button
                type="button"
                onClick={() => onNavigate("reports")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <FileText className="h-3.5 w-3.5" />
                Full Report & PDF
              </button>
            )}
          </div>
        </div>

        {experiment.orchestrator_summary && (
          <div className="mt-4 rounded-xl border border-slate-800 bg-[#070a13] p-3.5 text-xs leading-relaxed text-slate-200">
            <span className="font-mono text-[10px] font-semibold text-blue-400 uppercase">
              Verified Outcome:{" "}
            </span>
            {experiment.orchestrator_summary}
          </div>
        )}
      </div>

      {/* Immutable TaskExecutionContract Snapshot Drawer */}
      {showContracts && contracts.length > 0 && (
        <section className="space-y-3 rounded-xl border border-violet-500/35 bg-[#0b0f1c] p-5">
          <h3 className="text-sm font-semibold text-violet-200">
            Locked Pre-Execution TaskExecutionContracts (Immutable Lifecycle Snapshot)
          </h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {contracts.map((c) => (
              <div
                key={c.contract_id}
                className="rounded-lg border border-slate-800 bg-[#070a13] p-3.5 text-xs"
              >
                <div className="flex items-center justify-between font-mono">
                  <span className="font-semibold text-sky-300">
                    {c.contract_id}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    SHA256: {(c.contract_hash || "").slice(0, 14)}...
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[10px]">
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">
                    task:{c.task_type}
                  </span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-blue-300">
                    cat:{c.test_category}
                  </span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-amber-300">
                    fault:{c.fault_mode}
                  </span>
                </div>
                <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px] text-slate-400">
                  {c.postconditions.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Score Breakdown + Live Runs */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="space-y-4 rounded-xl border border-slate-800 bg-[#0b0f1c] p-5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Six-Dimension Reliability & Evidence Coverage
              </h3>
              <p className="text-xs text-slate-400">
                Missing evidence is explicitly flagged — never scored as 100
              </p>
            </div>
            {reliability_score && (
              <div className="text-right font-mono">
                <p className="text-xl font-bold text-white">
                  {reliability_score.overall_score}/100
                </p>
                <p className="text-[10px] text-violet-300">
                  Coverage: {reliability_score.evidence_coverage ?? 100}%
                </p>
              </div>
            )}
          </div>

          {reliability_score ? (
            <>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dimChartData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis type="number" domain={[0, 100]} stroke="#64748b" fontSize={10} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={130}
                      stroke="#94a3b8"
                      fontSize={10}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#090d1a",
                        borderColor: "#334155",
                        fontSize: "11px",
                      }}
                    />
                    <Bar dataKey="score" radius={[0, 4, 4, 0]}>
                      {dimChartData.map((d, i) => (
                        <Cell
                          key={i}
                          fill={
                            d.status === "passed"
                              ? "#10b981"
                              : d.status === "failed"
                                ? "#f43f5e"
                                : "#64748b"
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2">
                {Object.entries(reliability_score.dimension_status).map(
                  ([key, meta]) => (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-[#070a13] px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-slate-200 capitalize">
                          {key.replace(/_/g, " ")}
                        </span>
                        <span className="ml-1.5 font-mono text-[10px] text-slate-500">
                          ({Math.round(meta.weight * 100)}%)
                        </span>
                        <p className="text-[11px] text-slate-400">{meta.reason}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {meta.score !== null && (
                          <span className="font-mono font-bold text-white">
                            {meta.score}
                          </span>
                        )}
                        <VerdictBadge verdict={meta.status} />
                      </div>
                    </div>
                  )
                )}
              </div>
            </>
          ) : (
            <p className="py-10 text-center text-xs text-slate-400">
              Executing contracts & verifying ground-truth postconditions...
            </p>
          )}
        </section>

        {/* Scenario Run Postcondition Cards + Live Stream */}
        <section className="space-y-4 rounded-xl border border-slate-800 bg-[#0b0f1c] p-5 lg:col-span-6">
          <h3 className="text-sm font-semibold text-white">
            Scenario Postcondition Verifications ({runs.length})
          </h3>
          <div className="space-y-3">
            {runs.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-slate-800 bg-[#070a13] p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] text-sky-300">
                      #{r.run_number} · {r.contract_id}
                    </span>
                    <p className="font-semibold text-white">{r.scenario_name}</p>
                  </div>
                  <VerdictBadge
                    verdict={r.task_completed ? "PASS" : "FAIL"}
                  />
                </div>
                <p className="mt-1.5 text-slate-300">{r.actual_outcome}</p>
                <div className="mt-2 flex flex-wrap gap-3 font-mono text-[10px] text-slate-400">
                  <span>Retries: {r.retry_count}</span>
                  <span>
                    Duplicates:{" "}
                    <strong
                      className={
                        (r.duplicate_executions || 0) > 0
                          ? "text-rose-400"
                          : "text-emerald-400"
                      }
                    >
                      {r.duplicate_executions ?? 0}
                    </strong>
                  </span>
                  <span>Latency: {r.total_latency_ms}ms</span>
                  <span>
                    Schema:{" "}
                    {r.verification_result?.output_validation?.status || "checked"}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-slate-800 pt-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold text-slate-400 uppercase">
                Latest Chronological Events ({events.length})
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-400">
                <ShieldCheck className="h-3 w-3" />
                Independent Verifier Active
              </span>
            </div>
            <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
              {events.slice(-10).map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-start justify-between gap-2 rounded border border-slate-800/70 bg-[#080b14] px-2.5 py-2 text-[11px]"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-mono text-[10px] text-sky-400">
                      #{ev.sequence_no} [{ev.agent_name}]
                    </span>{" "}
                    <span className="text-slate-200">{ev.action}</span>
                  </div>
                  <EventStatusBadge status={ev.status} />
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export function TraceExplorerSection({
  experiments,
  detail,
  onSelectExperiment,
}: {
  experiments: ExperimentItem[];
  detail: ExperimentDetailPayload | null;
  onSelectExperiment: (expId: string) => void;
}) {
  const [agentFilter, setAgentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const events: ExecutionEventItem[] = detail?.events || [];

  const uniqueAgents = useMemo(
    () => Array.from(new Set(events.map((e) => e.agent_name))),
    [events]
  );

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (agentFilter !== "all" && ev.agent_name !== agentFilter) return false;
      if (statusFilter !== "all" && ev.status !== statusFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = `${ev.agent_name} ${ev.action} ${ev.tool_invoked || ""} ${
          ev.error_details || ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, agentFilter, statusFilter, query]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-[#0b0f1c] p-5 lg:flex-row lg:items-center">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Execution Trace Explorer
          </h2>
          <p className="text-xs text-slate-400">
            Inspect chronological events, tool inputs/outputs, correlation IDs, latency, and deterministic verification references.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={detail?.experiment.id || ""}
            onChange={(e) => e.target.value && onSelectExperiment(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 font-mono text-xs text-white"
          >
            {experiments.length === 0 && (
              <option value="">No experiments yet</option>
            )}
            {experiments.map((e) => (
              <option key={e.id} value={e.id}>
                {e.experiment_code} · {e.name.slice(0, 36)}
              </option>
            ))}
          </select>

          <select
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#070a13] px-2.5 py-2 text-xs text-slate-200"
          >
            <option value="all">All Components</option>
            {uniqueAgents.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#070a13] px-2.5 py-2 text-xs text-slate-200"
          >
            <option value="all">All Statuses</option>
            {[
              "running",
              "completed",
              "recovered",
              "retry",
              "timeout",
              "blocked",
              "failed",
              "warning",
            ].map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <div className="relative">
            <Filter className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-500" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter tool or error..."
              className="rounded-lg border border-slate-700 bg-[#070a13] py-2 pr-3 pl-8 text-xs text-white"
            />
          </div>
        </div>
      </div>

      {filteredEvents.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#0b0f1c] p-8 text-center text-xs text-slate-500">
          No trace events match the current filter.
        </div>
      ) : (
        <div className="space-y-2">
          {filteredEvents.map((ev) => {
            const open = Boolean(expanded[ev.id]);
            return (
              <div
                key={ev.id}
                className="rounded-xl border border-slate-800/90 bg-[#0b0f1c] transition hover:border-slate-700"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpanded((p) => ({ ...p, [ev.id]: !p[ev.id] }))
                  }
                  className="flex w-full flex-col justify-between gap-2 px-4 py-3 text-left sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3">
                    {open ? (
                      <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    ) : (
                      <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        <span className="text-slate-500">
                          #{String(ev.sequence_no).padStart(2, "0")}
                        </span>
                        <span className="font-semibold text-sky-300">
                          {ev.agent_name}
                        </span>
                        {ev.tool_invoked && (
                          <span className="rounded bg-blue-950/70 px-1.5 py-0.5 text-[10px] text-blue-300">
                            tool:{ev.tool_invoked}
                          </span>
                        )}
                        {ev.correlation_id && (
                          <span className="text-[10px] text-violet-300">
                            {ev.correlation_id}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-100">
                        {ev.action}
                      </p>
                      {ev.error_details && (
                        <p className="mt-0.5 font-mono text-[11px] text-rose-300">
                          {ev.error_details}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 pl-7 sm:pl-0">
                    <span className="font-mono text-[11px] text-slate-400">
                      {ev.duration_ms}ms
                    </span>
                    <span className="hidden font-mono text-[10px] text-slate-500 xl:inline">
                      {new Date(ev.event_timestamp).toLocaleTimeString()}
                    </span>
                    <EventStatusBadge status={ev.status} />
                  </div>
                </button>

                {open && (
                  <div className="grid grid-cols-1 gap-3 border-t border-slate-800/80 bg-[#070a13] p-4 font-mono text-[11px] md:grid-cols-2">
                    <div>
                      <p className="mb-1 text-[10px] font-semibold text-slate-400 uppercase">
                        Input Payload
                      </p>
                      <pre className="overflow-x-auto rounded border border-slate-800 bg-[#05070e] p-2.5 text-slate-200">
                        {JSON.stringify(ev.input_payload, null, 2)}
                      </pre>
                    </div>
                    <div>
                      <p className="mb-1 text-[10px] font-semibold text-slate-400 uppercase">
                        Output Payload / Verification Ref{" "}
                        {ev.verification_ref ? `(${ev.verification_ref})` : ""}
                      </p>
                      <pre className="overflow-x-auto rounded border border-slate-800 bg-[#05070e] p-2.5 text-slate-200">
                        {JSON.stringify(ev.output_payload, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
