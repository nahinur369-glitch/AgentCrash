"use client";

import React, { useState } from "react";
import { Compass, FlaskConical, Play, Plus, Radar, ShieldCheck } from "lucide-react";
import {
  CATEGORY_LABELS,
  TASK_TYPE_LABELS,
  type AgentProfile,
  type DiscoveryResultPayload,
  type FaultMode,
  type ScenarioItem,
  type SeverityLevel,
  type TaskType,
  type TestCategory,
} from "@/lib/platform/types";
import { SeverityBadge, VerdictBadge } from "./LabBadges";

export function ExperimentLabSection({
  agents,
  scenarios,
  selectedAgentId,
  onSelectAgent,
  onExperimentLaunched,
}: {
  agents: AgentProfile[];
  scenarios: ScenarioItem[];
  selectedAgentId: string;
  onSelectAgent: (id: string) => void;
  onExperimentLaunched: (expId: string) => void;
}) {
  const [expName, setExpName] = useState(
    "Contract Verification & Post-Commit Resilience Suite"
  );
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [selectedScenarioIds, setSelectedScenarioIds] = useState<string[]>(() =>
    scenarios.slice(0, 3).map((s) => s.id)
  );
  const [autoDiscover, setAutoDiscover] = useState(false);
  const [compareStrategies, setCompareStrategies] = useState(true);
  const [timeoutSeconds, setTimeoutSeconds] = useState(30);
  const [maxRetriesOverride, setMaxRetriesOverride] = useState<string>("");
  const [chaosIntensity, setChaosIntensity] = useState<
    "standard" | "aggressive" | "extreme"
  >("standard");
  const [launching, setLaunching] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const effAgentId = selectedAgentId || agents[0]?.id || "";
  const visibleScenarios =
    categoryFilter === "all"
      ? scenarios
      : scenarios.filter((s) => s.category === categoryFilter);

  function toggleScenario(id: string) {
    setSelectedScenarioIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleRunExperiment(e: React.FormEvent) {
    e.preventDefault();
    if (!effAgentId) return;
    setLaunching(true);
    setErrMsg(null);
    try {
      const res = await fetch("/api/v1/experiments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: expName,
          agent_id: effAgentId,
          category: categoryFilter === "all" ? "comprehensive" : categoryFilter,
          scenario_ids: selectedScenarioIds,
          auto_generate_scenarios: autoDiscover,
          run_recovery_strategy_comparison: compareStrategies,
          timeout_seconds: timeoutSeconds,
          max_retries_override:
            maxRetriesOverride === "" ? null : Number(maxRetriesOverride),
          chaos_intensity: chaosIntensity,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.experiment?.id) {
        throw new Error(data?.detail || "Could not start experiment.");
      }
      onExperimentLaunched(data.experiment.id);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Launch failed");
      setLaunching(false);
    }
  }

  return (
    <form onSubmit={handleRunExperiment} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Experiment Lab — Contract-Bound Stress Execution
          </h2>
          <p className="text-xs text-slate-400">
            Generates frozen TaskExecutionContracts prior to execution and validates postconditions deterministically against sandbox ledgers.
          </p>
        </div>
        <button
          type="submit"
          id="btn-launch-experiment"
          disabled={launching || (!autoDiscover && selectedScenarioIds.length === 0)}
          className="inline-flex items-center gap-2 rounded-xl border border-blue-400/50 bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-blue-950/50 hover:bg-blue-500 disabled:opacity-50"
        >
          <FlaskConical className="h-4 w-4" />
          {launching ? "Starting Worker..." : "RUN EXPERIMENT"}
        </button>
      </div>

      {errMsg && (
        <div className="rounded-xl border border-rose-500/45 bg-rose-500/12 px-4 py-3 text-xs text-rose-200">
          {errMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-slate-800/90 bg-[#0b0f1c] p-5 lg:col-span-5">
          <h3 className="text-sm font-semibold text-white">
            1. Execution Budget & Target Agent
          </h3>
          <div>
            <label className="block font-mono text-[10px] text-slate-400 uppercase">
              Experiment Name
            </label>
            <input
              required
              value={expName}
              onChange={(e) => setExpName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="block font-mono text-[10px] text-slate-400 uppercase">
              Target AI Agent
            </label>
            <select
              id="lab-agent-select"
              value={effAgentId}
              onChange={(e) => onSelectAgent(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.agent_type})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-mono text-[10px] text-slate-400 uppercase">
                Timeout (s)
              </label>
              <input
                type="number"
                min={5}
                max={120}
                value={timeoutSeconds}
                onChange={(e) => setTimeoutSeconds(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="block font-mono text-[10px] text-slate-400 uppercase">
                Max Retries
              </label>
              <input
                type="number"
                min={0}
                max={5}
                placeholder="Agent cfg"
                value={maxRetriesOverride}
                onChange={(e) => setMaxRetriesOverride(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="block font-mono text-[10px] text-slate-400 uppercase">
                Chaos Level
              </label>
              <select
                value={chaosIntensity}
                onChange={(e) =>
                  setChaosIntensity(
                    e.target.value as "standard" | "aggressive" | "extreme"
                  )
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#070a13] px-2.5 py-2 text-xs text-white"
              >
                <option value="standard">Standard</option>
                <option value="aggressive">Aggressive</option>
                <option value="extreme">Extreme</option>
              </select>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-slate-800 pt-3 text-xs">
            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#080b15] px-3 py-2.5">
              <span className="text-slate-200">
                Include Autonomous Failure Discovery candidates
              </span>
              <input
                type="checkbox"
                checked={autoDiscover}
                onChange={(e) => setAutoDiscover(e.target.checked)}
                className="accent-violet-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#080b15] px-3 py-2.5">
              <span className="text-slate-200">
                Execute 5-Strategy Recovery Integrity Benchmark
              </span>
              <input
                type="checkbox"
                checked={compareStrategies}
                onChange={(e) => setCompareStrategies(e.target.checked)}
                className="accent-blue-500"
              />
            </label>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0b0f1c] p-5 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              2. Select Scenarios ({selectedScenarioIds.length} selected)
            </h3>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#070a13] px-2.5 py-1 text-xs text-slate-200"
            >
              <option value="all">All 10 Test Categories</option>
              {(Object.keys(CATEGORY_LABELS) as TestCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {visibleScenarios.map((sc) => {
              const checked = selectedScenarioIds.includes(sc.id);
              return (
                <div
                  key={sc.id}
                  onClick={() => toggleScenario(sc.id)}
                  className={`cursor-pointer rounded-xl border p-3.5 transition ${
                    checked
                      ? "border-blue-500/60 bg-blue-950/25"
                      : "border-slate-800 bg-[#080b15] hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-sky-300">
                          {sc.code}
                        </span>
                        <span className="text-xs font-semibold text-white">
                          {sc.name}
                        </span>
                        {sc.discovered_autonomously && (
                          <span className="rounded bg-violet-500/20 px-1.5 py-0.5 font-mono text-[9px] text-violet-300 uppercase">
                            Discovered
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {sc.description}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                          task:{sc.task_type || "refund_order"}
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-blue-300">
                          cat:{sc.category}
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-amber-300">
                          fault:{sc.fault_mode || "api_timeout"}
                        </span>
                      </div>
                    </div>
                    <SeverityBadge severity={sc.severity} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </form>
  );
}

export function ScenarioDiscoverySection({
  agents,
  onDiscoveryCompleted,
  onExperimentLaunched,
}: {
  agents: AgentProfile[];
  onDiscoveryCompleted: () => Promise<void>;
  onExperimentLaunched: (expId: string) => void;
}) {
  const [agentId, setAgentId] = useState<string>(agents[1]?.id || agents[0]?.id || "");
  const [maxCandidates, setMaxCandidates] = useState(4);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DiscoveryResultPayload | null>(null);

  async function runDiscovery(executeNow: boolean) {
    const targetId = agentId || agents[0]?.id;
    if (!targetId) return;
    setBusy(true);
    try {
      const res = await fetch("/api/v1/discovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agent_id: targetId,
          execute_discovered: executeNow,
          max_candidates: maxCandidates,
        }),
      });
      const data = (await res.json()) as DiscoveryResultPayload;
      setResult(data);
      await onDiscoveryCompleted();
      if (executeNow && data.launched_experiment?.id) {
        onExperimentLaunched(data.launched_experiment.id);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-[#0b0f1c] p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-1.5">
            <div className="flex items-center gap-2 text-violet-400">
              <Radar className="h-4 w-4" />
              <span className="font-mono text-[11px] font-semibold tracking-widest uppercase">
                Autonomous Failure Discovery Engine
              </span>
            </div>
            <h2 className="text-lg font-semibold text-white">
              Discover Unconfigured Failure Boundaries Before Production
            </h2>
            <p className="text-xs leading-relaxed text-slate-400">
              Inspects the target agent’s tool registry, protective companion dependencies (e.g.,{" "}
              <code className="font-mono text-slate-200">issue_refund</code> without{" "}
              <code className="font-mono text-slate-200">reconcile_ledger</code>), and historical failure traces to generate, safety-validate, and prioritize new stress contracts.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block font-mono text-[10px] text-slate-400 uppercase">
                Target Agent
              </label>
              <select
                value={agentId || agents[0]?.id || ""}
                onChange={(e) => setAgentId(e.target.value)}
                className="mt-1 rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[10px] text-slate-400 uppercase">
                Candidates
              </label>
              <select
                value={maxCandidates}
                onChange={(e) => setMaxCandidates(Number(e.target.value))}
                className="mt-1 rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
              >
                <option value={2}>2</option>
                <option value={3}>3</option>
                <option value={4}>4</option>
                <option value={5}>5</option>
              </select>
            </div>
            <button
              type="button"
              id="btn-discover-boundaries"
              disabled={busy}
              onClick={() => runDiscovery(false)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
            >
              <Compass className="h-3.5 w-3.5" />
              {busy ? "Analyzing..." : "Discover Scenarios"}
            </button>
            <button
              type="button"
              id="btn-discover-and-execute"
              disabled={busy}
              onClick={() => runDiscovery(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              Discover & Execute Live
            </button>
          </div>
        </div>
      </div>

      {result && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="space-y-3 rounded-xl border border-slate-800 bg-[#0b0f1c] p-5 lg:col-span-5">
            <h3 className="text-sm font-semibold text-white">
              Capability Schema & Coverage Gap Analysis ({result.target_agent_name})
            </h3>
            <p className="font-mono text-xs text-slate-400">
              Tools inspected: {result.registered_tools_inspected ?? result.tool_dependency_analysis.length} · Tested signatures: {result.previously_tested_signatures ?? 0} · Novel gaps: {result.untested_candidates_found ?? result.discovered_scenarios.length}
            </p>
            <p className="font-mono text-[11px] text-slate-500">
              Historical traces analyzed: {result.past_trace_events_analyzed} ({result.past_failure_hotspots} failure hotspots)
            </p>
            <div className="space-y-2">
              {result.tool_dependency_analysis.map((dep) => (
                <div
                  key={dep.tool}
                  className="rounded-lg border border-slate-800 bg-[#070a13] p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-sky-300">
                      {dep.tool}
                    </span>
                    {dep.missing_protective_companion ? (
                      <VerdictBadge verdict="FAIL" />
                    ) : (
                      <VerdictBadge verdict="PASS" />
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Risk: <span className="font-mono text-slate-200">{dep.mutation_risk}</span>
                    {typeof dep.historical_failures === "number" && (
                      <> · Past Failures: <span className="font-mono text-rose-300">{dep.historical_failures}</span></>
                    )}
                    {dep.protective_companion && (
                      <>
                        {" "}· Guard:{" "}
                        <span className="font-mono text-amber-300">
                          {dep.protective_companion}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3 rounded-xl border border-slate-800 bg-[#0b0f1c] p-5 lg:col-span-7">
            <h3 className="text-sm font-semibold text-white">
              Safety-Validated Previously Untested Candidate Contracts
            </h3>
            <div className="space-y-2.5">
              {result.validation_gate.map((vg) => (
                <div
                  key={vg.contract_id}
                  className="rounded-lg border border-slate-800 bg-[#070a13] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">
                      {vg.candidate_name}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-violet-500/20 px-2 py-0.5 font-mono text-[10px] text-violet-300">
                        Risk Score: {vg.risk_priority}/100
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-300">
                        <ShieldCheck className="h-3 w-3" />
                        SANDBOX VALIDATED
                      </span>
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400">{vg.rationale}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export function ScenarioLibrarySection({
  scenarios,
  agents,
  onRefresh,
  onQuickRunScenario,
}: {
  scenarios: ScenarioItem[];
  agents: AgentProfile[];
  onRefresh: () => Promise<void>;
  onQuickRunScenario: (scenarioId: string, agentId: string) => Promise<void>;
}) {
  const [catFilter, setCatFilter] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [taskType, setTaskType] = useState<TaskType>("refund_order");
  const [category, setCategory] = useState<TestCategory>("tool_failure");
  const [faultMode, setFaultMode] = useState<FaultMode>("api_timeout");
  const [severity, setSeverity] = useState<SeverityLevel>("high");
  const [prompt, setPrompt] = useState("");
  const [expected, setExpected] = useState("");
  const [targetAgentId, setTargetAgentId] = useState(agents[0]?.id || "");

  const filtered =
    catFilter === "all"
      ? scenarios
      : scenarios.filter((s) => s.category === catFilter);

  async function handleCreateScenario(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/v1/scenarios", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        task_type: taskType,
        category,
        fault_mode: faultMode,
        severity,
        variant: "adversarial",
        description: prompt,
        task_prompt: prompt,
        chaos_profile: { fault_mode: faultMode, fail_attempts: 1 },
        expected_outcome: expected,
      }),
    });
    if (res.ok) {
      setName("");
      setPrompt("");
      setExpected("");
      setShowCreate(false);
      await onRefresh();
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Scenario Library ({scenarios.length} Contracts)
          </h2>
          <p className="text-xs text-slate-400">
            Strictly separates Task Type, Test Category (10), and Fault Mode (9) with reproducible seeds.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#0b0f1c] px-3 py-2 text-xs text-slate-200"
          >
            <option value="all">All 10 Categories</option>
            {(Object.keys(CATEGORY_LABELS) as TestCategory[]).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <select
            value={targetAgentId || agents[0]?.id || ""}
            onChange={(e) => setTargetAgentId(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#0b0f1c] px-3 py-2 text-xs text-slate-200"
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                Run with: {a.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
          >
            <Plus className="h-3.5 w-3.5" />
            New Scenario
          </button>
        </div>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreateScenario}
          className="space-y-3 rounded-xl border border-slate-800 bg-[#0b0f1c] p-5"
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <input
              required
              placeholder="Scenario title"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
            />
            <select
              value={taskType}
              onChange={(e) => setTaskType(e.target.value as TaskType)}
              className="rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
            >
              {(Object.keys(TASK_TYPE_LABELS) as TaskType[]).map((t) => (
                <option key={t} value={t}>
                  Task: {TASK_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TestCategory)}
              className="rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
            >
              {(Object.keys(CATEGORY_LABELS) as TestCategory[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
            <select
              value={faultMode}
              onChange={(e) => setFaultMode(e.target.value as FaultMode)}
              className="rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
            >
              {[
                "api_timeout",
                "rate_limit",
                "malformed_response",
                "duplicate_response",
                "memory_corruption",
                "missing_context",
                "unauthorized_tool",
                "delayed_response",
                "interrupted_execution",
              ].map((fm) => (
                <option key={fm} value={fm}>
                  Fault: {fm}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <input
              required
              placeholder="Task prompt..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white md:col-span-2"
            />
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
              className="rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
            >
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div className="flex items-center gap-3">
            <input
              required
              placeholder="Expected postcondition outcome..."
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
              className="flex-1 rounded-lg border border-slate-700 bg-[#070a13] px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Save Contract Template
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {filtered.map((sc) => (
          <article
            key={sc.id}
            className="flex flex-col justify-between rounded-xl border border-slate-800/90 bg-[#0b0f1c] p-4"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-semibold text-sky-300">
                    {sc.code}
                  </span>
                  <h3 className="mt-0.5 text-sm font-semibold text-white">
                    {sc.name}
                  </h3>
                </div>
                <SeverityBadge severity={sc.severity} />
              </div>

              <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
                <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-200">
                  Task: {sc.task_type || "refund_order"}
                </span>
                <span className="rounded bg-blue-950/60 px-2 py-0.5 text-blue-300">
                  Cat: {sc.category}
                </span>
                <span className="rounded bg-amber-950/50 px-2 py-0.5 text-amber-300">
                  Fault: {sc.fault_mode || "api_timeout"}
                </span>
                {sc.discovered_autonomously && (
                  <span className="rounded bg-violet-950/70 px-2 py-0.5 text-violet-300">
                    DISCOVERED
                  </span>
                )}
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-slate-400">
                {sc.description}
              </p>
              <p className="mt-2 rounded bg-[#070a13] px-2.5 py-1.5 font-mono text-[11px] text-slate-300">
                Postcondition: {sc.expected_outcome}
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-800/70 pt-3">
              <span className="font-mono text-[10px] text-slate-500">
                Seed #{sc.reproducible_seed} · Priority {sc.risk_priority ?? 50}
              </span>
              <button
                type="button"
                onClick={() =>
                  onQuickRunScenario(sc.id, targetAgentId || agents[0]?.id || "")
                }
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-600"
              >
                <Play className="h-3 w-3" />
                Execute Scenario
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
