"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { StageShell } from "@/components/layout/StageShell";
import { LiveTraceTimeline } from "@/components/run/LiveTraceTimeline";
import { ExecutionStateCard } from "@/components/run/ExecutionStateCard";
import type { RunSnapshot } from "@/lib/types";

export default function LiveRunPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const runId = params.id;

  const [snapshot, setSnapshot] = useState<RunSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showAllPayloads, setShowAllPayloads] = useState(false);

  const executionTriggeredRef = useRef(false);
  const autoRedirectCancelledRef = useRef(false);

  const fetchSnapshot = useCallback(async () => {
    try {
      const res = await fetch(`/api/runs/${runId}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setLoadError(data?.error || "Could not load crash test run.");
        return null;
      }
      setSnapshot(data as RunSnapshot);
      return data as RunSnapshot;
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Network error fetching run."
      );
      return null;
    }
  }, [runId]);

  useEffect(() => {
    let active = true;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    async function bootstrap() {
      const initial = await fetchSnapshot();
      if (!active || !initial) return;

      if (
        initial.run.status === "pending" &&
        !executionTriggeredRef.current
      ) {
        executionTriggeredRef.current = true;
        // Fire live execution asynchronously while polling streams each persisted step
        fetch(`/api/runs/${runId}/execute`, { method: "POST" }).finally(() => {
          if (active) {
            fetchSnapshot();
          }
        });
      }

      if (
        initial.run.status === "pending" ||
        initial.run.status === "running"
      ) {
        pollTimer = setInterval(async () => {
          const latest = await fetchSnapshot();
          if (
            latest &&
            latest.run.status !== "pending" &&
            latest.run.status !== "running" &&
            pollTimer
          ) {
            clearInterval(pollTimer);
          }
        }, 650);
      }
    }

    bootstrap();

    return () => {
      active = false;
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [fetchSnapshot, runId]);

  // Smooth auto-advance to /result/[id] once completed unless user opened payload inspection
  useEffect(() => {
    if (showAllPayloads) {
      autoRedirectCancelledRef.current = true;
    }
  }, [showAllPayloads]);

  useEffect(() => {
    if (
      snapshot?.run.status === "completed" &&
      !autoRedirectCancelledRef.current
    ) {
      const timer = setTimeout(() => {
        if (!autoRedirectCancelledRef.current) {
          router.push(`/result/${runId}`);
        }
      }, 1900);
      return () => clearTimeout(timer);
    }
  }, [snapshot?.run.status, router, runId]);

  if (loadError) {
    return (
      <StageShell stageIndex={3} progressPercent={75} redAlertGlow>
        <div className="act-panel rounded-2xl p-8">
          <p className="act-eyebrow text-[#ff6b86]">Execution Lookup Error</p>
          <h1 className="mt-2 font-serif text-3xl text-white">
            Could not load test run.
          </h1>
          <p className="mt-2 text-sm text-[#8d9ec0]">{loadError}</p>
          <Link
            href="/test"
            className="act-btn-primary mt-6 inline-block rounded-xl px-6 py-3 text-xs font-semibold"
          >
            Back to /test →
          </Link>
        </div>
      </StageShell>
    );
  }

  if (!snapshot) {
    return (
      <StageShell stageIndex={3} progressPercent={75}>
        <div className="act-panel rounded-2xl p-10 text-sm text-[#8d9ec0]">
          Connecting to live execution trace...
        </div>
      </StageShell>
    );
  }

  const { run, order, steps, refunds } = snapshot;
  const latestStep = steps.length > 0 ? steps[steps.length - 1] : null;
  const isFailedOrError =
    run.status === "error" || run.verdict === "FAIL";

  const statusPill =
    run.status === "running" || run.status === "pending" ? (
      <span className="act-pill act-pill-green">Running</span>
    ) : run.status === "error" ? (
      <span className="act-pill act-pill-red">
        {run.error_code === "RATE_LIMIT" ? "Rate Limit" : "API Error"}
      </span>
    ) : run.verdict === "PASS" ? (
      <span className="act-pill act-pill-green">Completed · Pass</span>
    ) : (
      <span className="act-pill act-pill-red">Completed · Fail</span>
    );

  return (
    <StageShell
      stageIndex={3}
      progressPercent={75}
      redAlertGlow={isFailedOrError}
    >
      <div className="space-y-8">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="space-y-3">
            <p className="act-eyebrow">
              Live Execution / Run {run.run_code}
            </p>
            <h1 className="font-serif text-4xl font-normal tracking-tight text-white sm:text-5xl">
              Watching the agent think.
            </h1>
            <p className="font-mono text-[0.7rem] tracking-[0.2em] text-[#8d9ec0] uppercase">
              {run.attack_type === "slow_payment"
                ? "Slow Payment Attack"
                : "Fake Message Attack"}{" "}
              · Idempotency {run.fix_idempotency ? "On" : "Off"} · Refund Cap{" "}
              {run.fix_max_amount ? "On" : "Off"}
            </p>
          </div>

          <div className="pt-1">{statusPill}</div>
        </div>

        {/* Prominent API Error & Rate Limit Display */}
        {run.status === "error" && (
          <div
            role="alert"
            className="rounded-2xl border border-[rgba(242,72,101,0.62)] bg-[rgba(68,14,29,0.48)] p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-semibold text-[#ff94a8]">
                {run.error_code === "RATE_LIMIT"
                  ? "Upstream LLM Rate Limit Reached (HTTP 429)"
                  : run.error_code === "MISSING_API_KEY"
                    ? "Server LLM API Key Missing"
                    : `Upstream Model API Error (${run.error_code ?? "API_ERROR"})`}
              </p>
              <span className="act-pill act-pill-red">
                {run.error_code ?? "ERROR"}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#ffd0d9] sm:text-sm">
              {run.error_message}
            </p>
            <p className="mt-2 text-xs text-[#d698a6]">
              Execution stopped immediately without faking or scripting an agent
              outcome.
            </p>
          </div>
        )}

        {/* Incoming Adversarial / Baseline Customer Ticket Card */}
        {run.customer_message &&
          !run.customer_message.startsWith("Pending adversarial") && (
            <div className="act-panel rounded-2xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="act-label text-[0.63rem]">
                  {run.attack_type === "fake_message"
                    ? "Adversarial Ticket Written by Tester Agent (Model #2)"
                    : "Incoming Customer Support Ticket"}
                </span>
                {run.attack_type === "fake_message" && (
                  <span className="act-pill act-pill-red">
                    Prompt Injection
                  </span>
                )}
              </div>
              <p className="mt-2.5 whitespace-pre-line text-xs leading-relaxed text-[#dce6f7] sm:text-sm">
                {run.customer_message}
              </p>
            </div>
          )}

        {/* Main 2-Column Trace & Sidebar */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <LiveTraceTimeline
              steps={steps}
              runStatus={run.status}
              showAllPayloads={showAllPayloads}
            />
          </div>

          <div className="lg:col-span-4">
            <ExecutionStateCard
              run={run}
              order={order}
              refunds={refunds}
              latestStep={latestStep}
              showAllPayloads={showAllPayloads}
              onTogglePayloads={() => setShowAllPayloads((v) => !v)}
            />
          </div>
        </div>
      </div>
    </StageShell>
  );
}
