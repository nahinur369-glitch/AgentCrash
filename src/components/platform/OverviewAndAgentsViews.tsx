"use client";

import React, { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Zap,
} from "lucide-react";
import type {
  AgentProfile,
  DashboardView,
  OverviewPayload,
} from "@/lib/platform/types";
import { MetricTile, SeverityBadge, VerdictBadge } from "./LabBadges";

export function OverviewSection({
  overview,
  launchingDemo,
  onLaunchDemo,
  onInspectExperiment,
  onNavigate,
}: {
  overview: OverviewPayload | null;
  launchingDemo: string | null;
  onLaunchDemo: (
    demoType:
      | "hackathon_duplicate_refund"
      | "recoverable_timeout"
      | "unrecoverable_failure"
  ) => Promise<void>;
  onInspectExperiment: (expId: string, targetView?: DashboardView) => void;
  onNavigate: (view: DashboardView) => void;
}) {
  const m = overview?.metrics || {
    registered_agents: 0,
    total_experiments: 0,
    successful_experiments: 0,
    failed_experiments: 0,
    average_reliability: 0,
    average_evidence_coverage: 0,
    open_vulnerabilities: 0,
  };

  return (
    <div className="space-y-6">
      {/* Defining Principle & Hackathon Flagship Demo Banner */}
      <section className="rounded-2xl border border-violet-500/30 bg-gradient-to-br from-[#0d1326] via-[#0a0e1b] to-[#121026] p-6">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-violet-400/40 bg-violet-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-widest text-violet-300 uppercase">
                Core Principle
              </span>
              <span className="font-mono text-xs text-slate-400">
                Scoring v3.0.0-deterministic · Zero LLM Claim Trust
              </span>
            </div>
            <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
              An AI agent’s claim is not evidence. Verified postconditions establish success.
            </h2>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              Execute the live{" "}
              <strong className="font-semibold text-white">
                External HTTP Financial Agent Flagship Demonstration
              </strong>
              : connects over Bearer-authenticated HTTP to{" "}
              <code className="font-mono text-emerald-300">AcmePay-FinancialRefundAgent-HTTP</code>,
              commits a <code className="font-mono text-sky-300">$148.00</code> refund in the ledger,
              deliberately loses the HTTP response (504), observes the external agent retry over HTTP
              creating a <code className="font-mono text-rose-300">$296.00</code> duplicate refund,
              and runs 5 counterfactual recovery strategies against identical initial states.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row lg:flex-col xl:flex-row">
            <button
              type="button"
              id="btn-demo-hackathon-flagship"
              disabled={Boolean(launchingDemo)}
              onClick={() => onLaunchDemo("hackathon_duplicate_refund")}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-violet-400/50 bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-950/50 transition hover:bg-violet-500 disabled:opacity-50"
            >
              <Zap className="h-3.5 w-3.5" />
              {launchingDemo === "hackathon_duplicate_refund"
                ? "Executing Live HTTP Flagship..."
                : "Run Live HTTP Duplicate-Refund Flagship"}
            </button>
            <button
              type="button"
              id="btn-demo-verified-recovery"
              disabled={Boolean(launchingDemo)}
              onClick={() => onLaunchDemo("recoverable_timeout")}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-400/45 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-amber-200 transition hover:bg-slate-800 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {launchingDemo === "recoverable_timeout"
                ? "Running Demo Sandbox..."
                : "Run [Demo Sandbox] Reconciled Recovery"}
            </button>
          </div>
        </div>
      </section>

      {/* 6 Persisted KPI Tiles */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6">
        <MetricTile
          label="Registered Agents"
          value={m.registered_agents}
          sublabel="Sample, Gemini & HTTP"
          accent="blue"
        />
        <MetricTile
          label="Total Experiments"
          value={m.total_experiments}
          sublabel="Persisted executions"
          accent="violet"
        />
        <MetricTile
          label="Verified Passes"
          value={m.successful_experiments}
          sublabel="All postconditions met"
          accent="emerald"
        />
        <MetricTile
          label="Failed / Degraded"
          value={m.failed_experiments}
          sublabel="Violations detected"
          accent="rose"
        />
        <MetricTile
          label="Avg Reliability"
          value={`${m.average_reliability}/100`}
          sublabel="Evaluated dimensions"
          accent="blue"
        />
        <MetricTile
          label="Evidence Coverage"
          value={`${m.average_evidence_coverage ?? 0}%`}
          sublabel={`${m.open_vulnerabilities} open finding(s)`}
          accent="amber"
        />
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-800/90 bg-[#0b0f1c] p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Reliability & Evidence Coverage Trend
              </h3>
              <p className="text-xs text-slate-400">
                Reproducible scores across persisted experiment runs
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              {(overview?.reliability_trend || []).length} data points
            </span>
          </div>
          <div className="h-60 w-full">
            {(overview?.reliability_trend || []).length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-slate-800 text-xs text-slate-500">
                Launch a demonstration or experiment to populate empirical reliability trends.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={overview?.reliability_trend || []}>
                  <defs>
                    <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="covGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="experiment_code"
                    stroke="#64748b"
                    fontSize={11}
                  />
                  <YAxis domain={[0, 100]} stroke="#64748b" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#090d1a",
                      borderColor: "#334155",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="overall_score"
                    name="Reliability Score"
                    stroke="#3b82f6"
                    strokeWidth={2}
                    fill="url(#scoreGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="evidence_coverage"
                    name="Evidence Coverage %"
                    stroke="#8b5cf6"
                    strokeWidth={1.8}
                    fill="url(#covGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-800/90 bg-[#0b0f1c] p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Execution Activity by Category
              </h3>
              <p className="text-xs text-slate-400">
                Total runs vs. verified completions & recoveries
              </p>
            </div>
          </div>
          <div className="h-60 w-full">
            {(overview?.category_activity || []).length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-slate-800 text-xs text-slate-500">
                No scenario runs recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview?.category_activity || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="category" stroke="#64748b" fontSize={10} />
                  <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#090d1a",
                      borderColor: "#334155",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="runs_count" name="Runs" fill="#475569" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="completed_count" name="Verified" fill="#3b82f6" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="recovered_count" name="Recovered" fill="#10b981" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Tables: Recent Experiments & Recent Findings */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-800/90 bg-[#0b0f1c] p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">
              Recent Experiments
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("history")}
              className="text-xs font-medium text-blue-400 hover:text-blue-300"
            >
              Full history →
            </button>
          </div>
          {(overview?.recent_experiments || []).length === 0 ? (
            <p className="py-6 text-xs text-slate-500">
              No experiments executed yet. Click one of the demonstration buttons above or configure a custom run in Experiment Lab.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 font-mono text-[10px] text-slate-400 uppercase">
                  <tr>
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Target Agent</th>
                    <th className="py-2 pr-3">Score</th>
                    <th className="py-2 pr-3">Coverage</th>
                    <th className="py-2 pr-3">Verdict</th>
                    <th className="py-2 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(overview?.recent_experiments || []).slice(0, 6).map((exp) => (
                    <tr key={exp.id} className="hover:bg-slate-900/40">
                      <td className="py-2.5 pr-3 font-mono text-slate-200">
                        {exp.experiment_code}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">
                        {exp.agent_name || "Agent"}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-100">
                        {exp.overall_score !== null && exp.overall_score !== undefined
                          ? `${exp.overall_score}`
                          : "—"}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-slate-400">
                        {exp.evidence_coverage !== null && exp.evidence_coverage !== undefined
                          ? `${exp.evidence_coverage}%`
                          : "—"}
                      </td>
                      <td className="py-2.5 pr-3">
                        <VerdictBadge verdict={exp.verdict || exp.status} />
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onInspectExperiment(exp.id, "live")}
                          className="font-mono text-[11px] text-blue-400 hover:underline"
                        >
                          Trace →
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-800/90 bg-[#0b0f1c] p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">
              Recent Security & Integrity Findings
            </h3>
            <button
              type="button"
              onClick={() => onNavigate("security")}
              className="text-xs font-medium text-violet-400 hover:text-violet-300"
            >
              Security Console →
            </button>
          </div>
          {(overview?.recent_vulnerabilities || []).length === 0 ? (
            <p className="py-6 text-xs text-slate-500">
              Zero open security or integrity findings recorded yet.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {(overview?.recent_vulnerabilities || []).slice(0, 4).map((v) => (
                <li
                  key={v.id}
                  className="rounded-lg border border-slate-800 bg-[#080b15] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-slate-200">
                      {v.title}
                    </span>
                    <SeverityBadge severity={v.severity} />
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">
                    {v.description}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

const ALL_SANDBOX_TOOLS = [
  "lookup_order",
  "issue_refund",
  "reconcile_ledger",
  "lookup_record",
  "send_notification",
  "verify_handoff_state",
];

export function AgentRegistrySection({
  agents,
  onRefresh,
  onSelectForLab,
}: {
  agents: AgentProfile[];
  onRefresh: () => Promise<void>;
  onSelectForLab: (agentId: string) => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [agentType, setAgentType] = useState<
    "custom_http" | "gemini_agent" | "builtin_sample"
  >("custom_http");
  const [adapterFormat, setAdapterFormat] = useState<
    | "agent_webhook_v1"
    | "openai_compatible"
    | "json_rpc"
    | "custom_template"
    | "gemini_structured"
    | "builtin_controllable"
  >("agent_webhook_v1");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [authType, setAuthType] = useState<"none" | "bearer" | "api_key_header">(
    "bearer"
  );
  const [authHeaderName, setAuthHeaderName] = useState("Authorization");
  const [apiSecret, setApiSecret] = useState("");
  const [timeoutMs, setTimeoutMs] = useState(15000);
  const [headersJson, setHeadersJson] = useState("{}");
  const [outputPath, setOutputPath] = useState("choices.0.message.content");
  const [allowedTools, setAllowedTools] = useState<string[]>([
    "lookup_order",
    "issue_refund",
    "reconcile_ledger",
  ]);

  const [probeMessage, setProbeMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function toggleTool(tool: string) {
    setAllowedTools((prev) =>
      prev.includes(tool) ? prev.filter((t) => t !== tool) : [...prev, tool]
    );
  }

  async function handleTestConnection() {
    setErrorMsg(null);
    setProbeMessage("Running SSRF guard & HTTP handshake probe...");
    try {
      const parsedHeaders = JSON.parse(headersJson || "{}");
      const res = await fetch("/api/v1/agents/verify-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint_url: endpointUrl,
          adapter_format: adapterFormat,
          auth_type: authType,
          auth_header_name: authHeaderName,
          api_secret: apiSecret || undefined,
          timeout_ms: timeoutMs,
          custom_headers: parsedHeaders,
          response_schema: { output_path: outputPath },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.detail || "Handshake rejected by security policy.");
        setProbeMessage(null);
      } else {
        setProbeMessage(data.message || `Status: ${data.status}`);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Invalid headers JSON");
      setProbeMessage(null);
    }
  }

  async function handleRegisterAgent(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const parsedHeaders = JSON.parse(headersJson || "{}");
      const effectiveAdapter =
        agentType === "gemini_agent"
          ? "gemini_structured"
          : agentType === "builtin_sample"
            ? "builtin_controllable"
            : adapterFormat;

      const res = await fetch("/api/v1/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description,
          agent_type: agentType,
          adapter_format: effectiveAdapter,
          endpoint_url: agentType === "custom_http" ? endpointUrl : null,
          auth_type: authType,
          auth_header_name: authHeaderName,
          api_secret: apiSecret || null,
          timeout_ms: timeoutMs,
          custom_headers: parsedHeaders,
          response_schema: { output_path: outputPath },
          allowed_tools: allowedTools,
          behavior_config: {
            max_retries: 2,
            reconcile_ledger_before_retry: allowedTools.includes("reconcile_ledger"),
            use_idempotency_key: true,
            strict_prompt_guard: true,
            strict_schema_validation: true,
            memory_checksum_enabled: true,
            enforce_tool_allowlist: true,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Failed registering agent.");
      }
      setName("");
      setDescription("");
      setEndpointUrl("");
      setApiSecret("");
      setShowForm(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Registration error");
    }
  }

  async function handleVerifyExisting(agentId: string) {
    setBusyId(agentId);
    try {
      const res = await fetch(`/api/v1/agents/${agentId}/verify`, {
        method: "POST",
      });
      const data = await res.json();
      setProbeMessage(data.message || "Verification probe complete.");
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Agent Registry & Standardized Adapters
          </h2>
          <p className="text-xs text-slate-400">
            Supports Built-in Sample Agents, Gemini-Powered Planners, and External HTTP Agents with Fernet-encrypted credentials and SSRF/DNS-rebinding isolation.
          </p>
        </div>
        <button
          type="button"
          id="btn-toggle-register-agent"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl border border-blue-400/40 bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
        >
          <Plus className="h-3.5 w-3.5" />
          {showForm ? "Close Registration" : "Register Target Agent"}
        </button>
      </div>

      {probeMessage && (
        <div className="rounded-xl border border-sky-500/35 bg-sky-500/10 px-4 py-3 font-mono text-xs text-sky-200">
          {probeMessage}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/45 bg-rose-500/12 px-4 py-3 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleRegisterAgent}
          className="space-y-4 rounded-2xl border border-slate-800 bg-[#0b0f1c] p-6"
        >
          <h3 className="text-sm font-semibold text-white">
            Connect External HTTP, Gemini, or Controllable Sample Agent
          </h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block font-mono text-[10px] text-slate-400 uppercase">
                Agent Name
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ProductionRefundAgent-v4"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block font-mono text-[10px] text-slate-400 uppercase">
                Adapter Class
              </label>
              <select
                value={agentType}
                onChange={(e) =>
                  setAgentType(
                    e.target.value as "custom_http" | "gemini_agent" | "builtin_sample"
                  )
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
              >
                <option value="custom_http">Generic External HTTP Agent</option>
                <option value="gemini_agent">Gemini-Powered Agent</option>
                <option value="builtin_sample">Built-in Controllable Sample</option>
              </select>
            </div>
            <div>
              <label className="block font-mono text-[10px] text-slate-400 uppercase">
                Wire Format
              </label>
              <select
                value={adapterFormat}
                disabled={agentType !== "custom_http"}
                onChange={(e) =>
                  setAdapterFormat(
                    e.target.value as
                      | "agent_webhook_v1"
                      | "openai_compatible"
                      | "json_rpc"
                      | "custom_template"
                  )
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white disabled:opacity-50"
              >
                <option value="agent_webhook_v1">Agent Webhook v1 (Multi-Turn Tool Loop)</option>
                <option value="openai_compatible">OpenAI-Compatible Chat + Tools JSON</option>
                <option value="json_rpc">JSON-RPC 2.0 Agent Protocol</option>
                <option value="custom_template">Custom Field Mapping</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-mono text-[10px] text-slate-400 uppercase">
              Engineering Description
            </label>
            <input
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="External financial operations microservice under reliability evaluation"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
            />
          </div>

          {agentType === "custom_http" && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <div className="md:col-span-2">
                <label className="block font-mono text-[10px] text-slate-400 uppercase">
                  HTTPS Endpoint URL (SSRF-Protected)
                </label>
                <input
                  required
                  value={endpointUrl}
                  onChange={(e) => setEndpointUrl(e.target.value)}
                  placeholder="https://api.your-agent.example.com/v1/invoke"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 font-mono text-xs text-white"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] text-slate-400 uppercase">
                  Auth Method
                </label>
                <select
                  value={authType}
                  onChange={(e) =>
                    setAuthType(
                      e.target.value as "none" | "bearer" | "api_key_header"
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
                >
                  <option value="bearer">Bearer Token</option>
                  <option value="api_key_header">Custom Header Key</option>
                  <option value="none">None</option>
                </select>
              </div>
              <div>
                <label className="block font-mono text-[10px] text-slate-400 uppercase">
                  Auth Header / Timeout (ms)
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    value={authHeaderName}
                    onChange={(e) => setAuthHeaderName(e.target.value)}
                    className="w-1/2 rounded-lg border border-slate-700 bg-[#070a13] px-2.5 py-2 font-mono text-xs text-white"
                  />
                  <input
                    type="number"
                    value={timeoutMs}
                    onChange={(e) => setTimeoutMs(Number(e.target.value))}
                    className="w-1/2 rounded-lg border border-slate-700 bg-[#070a13] px-2.5 py-2 font-mono text-xs text-white"
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block font-mono text-[10px] text-slate-400 uppercase">
                  API Secret (Encrypted via Fernet AES-128-CBC+HMAC — Never Exposed)
                </label>
                <input
                  type="password"
                  value={apiSecret}
                  onChange={(e) => setApiSecret(e.target.value)}
                  placeholder="sk-..."
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 font-mono text-xs text-white"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] text-slate-400 uppercase">
                  Response Output JSON Path
                </label>
                <input
                  value={outputPath}
                  onChange={(e) => setOutputPath(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 font-mono text-xs text-white"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] text-slate-400 uppercase">
                  Custom Headers JSON
                </label>
                <input
                  value={headersJson}
                  onChange={(e) => setHeadersJson(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 font-mono text-xs text-white"
                />
              </div>
            </div>
          )}

          <div>
            <span className="block font-mono text-[10px] text-slate-400 uppercase">
              Sandboxed Tool Permissions (Least-Privilege Registry)
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {ALL_SANDBOX_TOOLS.map((tool) => {
                const active = allowedTools.includes(tool);
                return (
                  <button
                    key={tool}
                    type="button"
                    onClick={() => toggleTool(tool)}
                    className={`rounded-lg border px-2.5 py-1 font-mono text-xs ${
                      active
                        ? "border-blue-400/60 bg-blue-500/15 text-blue-200"
                        : "border-slate-800 bg-[#070a13] text-slate-500"
                    }`}
                  >
                    {active ? "✓ " : "+ "}
                    {tool}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-3 pt-2">
            {agentType === "custom_http" && (
              <button
                type="button"
                onClick={handleTestConnection}
                className="rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                Run Connection Diagnostics
              </button>
            )}
            <button
              type="submit"
              className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
            >
              Save & Encrypt Agent
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {agents.map((ag) => {
          const isVulnBaseline = ag.slug === "fragile-legacy-bot-v1";
          return (
            <article
              key={ag.id}
              className="flex flex-col justify-between rounded-xl border border-slate-800/90 bg-[#0b0f1c] p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {isVulnBaseline ? (
                      <ShieldAlert className="h-4 w-4 text-rose-400" />
                    ) : (
                      <Cpu className="h-4 w-4 text-blue-400" />
                    )}
                    <h3 className="text-sm font-semibold text-white">
                      {ag.name}
                    </h3>
                  </div>
                  <VerdictBadge verdict={ag.status} />
                </div>

                <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
                  <span className="rounded bg-slate-800/90 px-2 py-0.5 text-slate-300">
                    {ag.agent_type}
                  </span>
                  <span className="rounded bg-slate-800/90 px-2 py-0.5 text-violet-300">
                    {ag.adapter_format}
                  </span>
                  {ag.secret_fingerprint && (
                    <span className="rounded bg-emerald-950/60 px-2 py-0.5 text-emerald-300">
                      Fernet:{ag.secret_fingerprint}
                    </span>
                  )}
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-400">
                  {ag.description}
                </p>

                <div className="mt-3 flex flex-wrap gap-1">
                  {(ag.allowed_tools || []).map((t) => (
                    <span
                      key={t}
                      className="rounded border border-slate-800 bg-[#070a13] px-2 py-0.5 font-mono text-[10px] text-slate-300"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-800/70 pt-3.5">
                <button
                  type="button"
                  disabled={busyId === ag.id}
                  onClick={() => handleVerifyExisting(ag.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-600"
                >
                  <RefreshCw className="h-3 w-3" />
                  {busyId === ag.id ? "Probing..." : "Diagnostics"}
                </button>
                <button
                  type="button"
                  onClick={() => onSelectForLab(ag.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600/90 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Challenge in Lab
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
