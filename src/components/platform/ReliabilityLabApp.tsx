"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  BookOpen,
  Compass,
  Cpu,
  FileBarChart2,
  FlaskConical,
  History,
  LayoutDashboard,
  ListTree,
  Menu,
  RefreshCcw,
  Settings,
  ShieldAlert,
  X,
} from "lucide-react";
import type {
  AgentProfile,
  AiSettingsSummary,
  DashboardView,
  ExperimentDetailPayload,
  ExperimentItem,
  OverviewPayload,
  ReportSummaryItem,
  ScenarioItem,
  VulnerabilityItem,
} from "@/lib/platform/types";
import {
  AgentRegistrySection,
  OverviewSection,
} from "./OverviewAndAgentsViews";
import {
  ExperimentLabSection,
  ScenarioDiscoverySection,
  ScenarioLibrarySection,
} from "./LabDiscoveryScenariosViews";
import {
  LiveExecutionSection,
  TraceExplorerSection,
} from "./LiveAndTraceViews";
import {
  ExperimentHistorySection,
  RecoveryAnalysisSection,
  ReliabilityReportsSection,
  SecurityAnalysisSection,
  SettingsSection,
} from "./SecurityRecoveryReportsViews";

const NAV_ITEMS: Array<{
  id: DashboardView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "agents", label: "Agent Registry", icon: Cpu },
  { id: "lab", label: "Experiment Lab", icon: FlaskConical },
  { id: "discovery", label: "Scenario Discovery", icon: Compass },
  { id: "live", label: "Live Execution", icon: Activity },
  { id: "trace", label: "Execution Trace Explorer", icon: ListTree },
  { id: "security", label: "Security Analysis", icon: ShieldAlert },
  { id: "recovery", label: "Recovery Laboratory", icon: RefreshCcw },
  { id: "reports", label: "Reliability Reports", icon: FileBarChart2 },
  { id: "history", label: "Experiment History", icon: History },
  { id: "scenarios", label: "Scenario Library", icon: BookOpen },
  { id: "settings", label: "Settings", icon: Settings },
];

export function ReliabilityLabApp() {
  const [activeView, setActiveView] = useState<DashboardView>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [agents, setAgents] = useState<AgentProfile[]>([]);
  const [scenarios, setScenarios] = useState<ScenarioItem[]>([]);
  const [experiments, setExperiments] = useState<ExperimentItem[]>([]);
  const [vulnerabilities, setVulnerabilities] = useState<VulnerabilityItem[]>([]);
  const [reports, setReports] = useState<ReportSummaryItem[]>([]);
  const [aiSettings, setAiSettings] = useState<AiSettingsSummary | null>(null);
  const [backendError, setBackendError] = useState<string | null>(null);

  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [activeExperimentId, setActiveExperimentId] = useState<string>("");
  const [activeDetail, setActiveDetail] =
    useState<ExperimentDetailPayload | null>(null);

  const [launchingDemo, setLaunchingDemo] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      const [ovRes, agRes, scRes, exRes, vuRes, rpRes] = await Promise.all([
        fetch("/api/v1/overview", { cache: "no-store" }),
        fetch("/api/v1/agents", { cache: "no-store" }),
        fetch("/api/v1/scenarios", { cache: "no-store" }),
        fetch("/api/v1/experiments", { cache: "no-store" }),
        fetch("/api/v1/vulnerabilities", { cache: "no-store" }),
        fetch("/api/v1/reports", { cache: "no-store" }),
      ]);

      if (!ovRes.ok) {
        const errBody = await ovRes.json().catch(() => ({}));
        setBackendError(
          errBody.detail || `FastAPI reliability engine returned HTTP ${ovRes.status}.`
        );
      } else {
        setBackendError(null);
        const ov = (await ovRes.json()) as OverviewPayload;
        setOverview(ov);
        setAiSettings(ov.ai_settings);
      }
      if (agRes.ok) {
        const ag = await agRes.json();
        setAgents(ag.agents || []);
      }
      if (scRes.ok) {
        const sc = await scRes.json();
        setScenarios(sc.scenarios || []);
      }
      if (exRes.ok) {
        const ex = await exRes.json();
        const list: ExperimentItem[] = ex.experiments || [];
        setExperiments(list);
        if (list.length > 0) {
          setActiveExperimentId((prev) => prev || list[0].id);
        }
      }
      if (vuRes.ok) {
        const vu = await vuRes.json();
        setVulnerabilities(vu.vulnerabilities || []);
      }
      if (rpRes.ok) {
        const rp = await rpRes.json();
        setReports(rp.reports || []);
      }
    } catch (err) {
      setBackendError(
        err instanceof Error ? err.message : "Unable to reach FastAPI reliability backend."
      );
    }
  }, []);

  const fetchExperimentDetail = useCallback(async (expId: string) => {
    if (!expId) return null;
    try {
      const res = await fetch(`/api/v1/experiments/${expId}`, {
        cache: "no-store",
      });
      if (!res.ok) return null;
      const data = (await res.json()) as ExperimentDetailPayload;
      setActiveDetail(data);
      return data;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Connect live WebSocket + HTTP sync whenever activeExperimentId changes
  useEffect(() => {
    if (!activeExperimentId) return;
    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    fetchExperimentDetail(activeExperimentId).then((det) => {
      if (cancelled || !det) return;
      const isRunning = ["queued", "planning", "running", "evaluating"].includes(
        det.experiment.status
      );
      if (!isRunning) {
        setWsConnected(false);
        return;
      }

      pollTimer = setInterval(async () => {
        const latest = await fetchExperimentDetail(activeExperimentId);
        if (
          latest &&
          !["queued", "planning", "running", "evaluating"].includes(
            latest.experiment.status
          )
        ) {
          if (pollTimer) clearInterval(pollTimer);
          if (wsRef.current) {
            wsRef.current.close();
            wsRef.current = null;
          }
          setWsConnected(false);
          refreshAll();
        }
      }, 700);

      // Subscribe via WebSocket only while experiment is actively executing
      const rawWsBase = aiSettings?.websocket_url;
      if (rawWsBase && typeof window !== "undefined") {
        try {
          const wsBase =
            window.location.hostname === "localhost"
              ? rawWsBase.replace("127.0.0.1", "localhost")
              : rawWsBase;
          if (wsRef.current) wsRef.current.close();
          const ws = new WebSocket(`${wsBase}/ws/experiments/${activeExperimentId}`);
          wsRef.current = ws;
          ws.onopen = () => setWsConnected(true);
          ws.onclose = () => setWsConnected(false);
          ws.onerror = () => setWsConnected(false);
          ws.onmessage = () => {
            fetchExperimentDetail(activeExperimentId);
          };
        } catch {
          setWsConnected(false);
        }
      }
    });

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [activeExperimentId, aiSettings?.websocket_url, fetchExperimentDetail, refreshAll]);

  async function handleLaunchDemo(
    demoType:
      | "hackathon_duplicate_refund"
      | "recoverable_timeout"
      | "unrecoverable_failure"
  ) {
    setLaunchingDemo(demoType);
    try {
      const res = await fetch("/api/v1/demos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ demo_type: demoType }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.experiment?.id) {
          setActiveExperimentId(data.experiment.id);
          setActiveView("live");
          await refreshAll();
        }
      }
    } finally {
      setLaunchingDemo(null);
    }
  }

  async function handleQuickRunScenario(scenarioId: string, agentId: string) {
    const res = await fetch("/api/v1/experiments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Targeted Single-Contract Verification Run",
        agent_id: agentId,
        category: "comprehensive",
        scenario_ids: [scenarioId],
      }),
    });
    const data = await res.json();
    if (res.ok && data?.experiment?.id) {
      setActiveExperimentId(data.experiment.id);
      setActiveView("live");
      await refreshAll();
    }
  }

  async function handleCancelExperiment(expId: string) {
    await fetch(`/api/v1/experiments/${expId}/cancel`, { method: "POST" });
    await fetchExperimentDetail(expId);
    await refreshAll();
  }

  function handleInspectExperiment(expId: string, targetView: DashboardView = "live") {
    setActiveExperimentId(expId);
    setActiveView(targetView);
  }

  function selectView(v: DashboardView) {
    setActiveView(v);
    setMobileNavOpen(false);
  }

  return (
    <div className="flex min-h-screen bg-[#06080f] text-slate-100">
      {/* Desktop Left Engineering Sidebar (12 Sections) */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-800/90 bg-[#080b14] lg:flex">
        <div>
          <div className="flex h-16 items-center justify-between border-b border-slate-800/90 px-5">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-base font-bold tracking-widest text-blue-400">
                ACT
              </span>
              <span className="font-mono text-[11px] font-semibold tracking-[0.2em] text-slate-200">
                AGENTCRASHTEST
              </span>
            </div>
            <span className="rounded border border-violet-400/40 bg-violet-500/15 px-1.5 py-0.5 font-mono text-[9px] text-violet-300">
              v3.1
            </span>
          </div>

          <nav aria-label="Laboratory Sections" className="space-y-1 p-3">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  id={`nav-section-${item.id}`}
                  onClick={() => selectView(item.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-medium transition ${
                    active
                      ? "border border-blue-500/40 bg-gradient-to-r from-blue-600/20 to-violet-600/15 text-white"
                      : "text-slate-400 hover:bg-slate-900/80 hover:text-slate-200"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? "text-blue-400" : "text-slate-500"
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-slate-800/80 p-4 font-mono text-[10px]">
          <div className="flex items-center justify-between text-slate-400">
            <span>Engine</span>
            <span className="text-emerald-300">
              {aiSettings?.backend_runtime === "python_fastapi"
                ? "FastAPI + PG"
                : aiSettings?.backend_runtime === "python_fastapi_vercel_asgi"
                  ? "FastAPI (ASGI)"
                  : "FastAPI Syncing"}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-400">
            <span>AI Mode</span>
            <span className="text-sky-300">
              {aiSettings?.live_llm_configured
                ? aiSettings.provider.toUpperCase()
                : "SANDBOX"}
            </span>
          </div>
          <Link
            href="/architecture"
            prefetch={false}
            className="mt-2 block rounded-lg border border-slate-800 bg-[#0b0f1c] px-2.5 py-1.5 text-center text-[10px] text-slate-300 hover:border-blue-500/50"
          >
            6-Layer Agent Anatomy ↗
          </Link>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-800/90 bg-[#06080f]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="rounded-lg border border-slate-800 p-2 text-slate-300 lg:hidden"
            >
              {mobileNavOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>
            <div>
              <h1 className="text-sm font-semibold text-white sm:text-base">
                {NAV_ITEMS.find((n) => n.id === activeView)?.label || "Overview"}
              </h1>
              <p className="hidden text-[11px] text-slate-400 sm:block">
                Autonomous AI Reliability Engineering & Deterministic Postcondition Verification
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`hidden rounded-lg border px-2.5 py-1 font-mono text-[10px] md:inline-block ${
                aiSettings?.live_llm_configured
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-300"
              }`}
            >
              {aiSettings?.live_llm_configured
                ? `LIVE LLM: ${aiSettings.provider.toUpperCase()} · ${aiSettings.model}`
                : "DEMO SANDBOX MODE (NO LIVE LLM KEY)"}
            </span>
            <button
              type="button"
              onClick={() => selectView("lab")}
              className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
            >
              + New Experiment
            </button>
          </div>
        </header>

        {backendError && (
          <div className="border-b border-rose-500/40 bg-rose-950/60 px-4 py-3 text-xs text-rose-200 sm:px-6">
            <strong className="font-semibold text-rose-100">
              BACKEND ENGINE OFFLINE:
            </strong>{" "}
            {backendError}
          </div>
        )}

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="border-b border-slate-800 bg-[#080b14] p-3 lg:hidden">
            <div className="grid grid-cols-2 gap-1.5">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectView(item.id)}
                  className={`rounded-lg px-3 py-2 text-left text-xs ${
                    activeView === item.id
                      ? "bg-blue-600/25 font-semibold text-white"
                      : "text-slate-400"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Active View Body */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {activeView === "overview" && (
            <OverviewSection
              overview={overview}
              launchingDemo={launchingDemo}
              onLaunchDemo={handleLaunchDemo}
              onInspectExperiment={handleInspectExperiment}
              onNavigate={selectView}
            />
          )}

          {activeView === "agents" && (
            <AgentRegistrySection
              agents={agents}
              onRefresh={refreshAll}
              onSelectForLab={(id) => {
                setSelectedAgentId(id);
                selectView("lab");
              }}
            />
          )}

          {activeView === "lab" && (
            <ExperimentLabSection
              agents={agents}
              scenarios={scenarios}
              selectedAgentId={selectedAgentId}
              onSelectAgent={setSelectedAgentId}
              onExperimentLaunched={async (expId) => {
                setActiveExperimentId(expId);
                selectView("live");
                await refreshAll();
              }}
            />
          )}

          {activeView === "discovery" && (
            <ScenarioDiscoverySection
              agents={agents}
              onDiscoveryCompleted={refreshAll}
              onExperimentLaunched={async (expId) => {
                setActiveExperimentId(expId);
                selectView("live");
                await refreshAll();
              }}
            />
          )}

          {activeView === "live" && (
            <LiveExecutionSection
              detail={activeDetail}
              wsConnected={wsConnected}
              onCancelExperiment={handleCancelExperiment}
              onNavigate={selectView}
            />
          )}

          {activeView === "trace" && (
            <TraceExplorerSection
              experiments={experiments}
              detail={activeDetail}
              onSelectExperiment={(id) => setActiveExperimentId(id)}
            />
          )}

          {activeView === "security" && (
            <SecurityAnalysisSection vulnerabilities={vulnerabilities} />
          )}

          {activeView === "recovery" && (
            <RecoveryAnalysisSection detail={activeDetail} />
          )}

          {activeView === "reports" && (
            <ReliabilityReportsSection
              reports={reports}
              activeDetail={activeDetail}
              onSelectExperiment={(id) => setActiveExperimentId(id)}
            />
          )}

          {activeView === "history" && (
            <ExperimentHistorySection
              experiments={experiments}
              onInspect={handleInspectExperiment}
            />
          )}

          {activeView === "scenarios" && (
            <ScenarioLibrarySection
              scenarios={scenarios}
              agents={agents}
              onRefresh={refreshAll}
              onQuickRunScenario={handleQuickRunScenario}
            />
          )}

          {activeView === "settings" && (
            <SettingsSection
              aiSettings={aiSettings}
              databaseIntegration={overview?.database_integration}
              onSaved={refreshAll}
            />
          )}
        </main>
      </div>
    </div>
  );
}
