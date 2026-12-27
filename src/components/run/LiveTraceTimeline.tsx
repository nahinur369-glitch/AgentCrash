"use client";

import React, { useState } from "react";
import type { BadgeTone, RunStatus, RunStepRecord } from "@/lib/types";

interface LiveTraceTimelineProps {
  steps: RunStepRecord[];
  runStatus: RunStatus;
  showAllPayloads: boolean;
}

function pillClassForTone(tone: BadgeTone): string {
  switch (tone) {
    case "green":
      return "act-pill act-pill-green";
    case "red":
      return "act-pill act-pill-red";
    case "amber":
      return "act-pill act-pill-amber";
    case "blue":
      return "act-pill act-pill-blue";
    default:
      return "act-pill act-pill-neutral";
  }
}

function circleClassForTone(tone: BadgeTone): string {
  switch (tone) {
    case "green":
      return "border-[#38d69a]/75 bg-[#0e352c]/80 text-[#48e5a8]";
    case "red":
      return "border-[#f24865]/75 bg-[#3b1222]/80 text-[#ff6b86]";
    case "amber":
      return "border-[#dca048]/75 bg-[#382711]/80 text-[#f3b963]";
    case "blue":
      return "border-[#4db8ff]/75 bg-[#102954]/80 text-[#7ccbff]";
    default:
      return "border-[#7d90b2]/55 bg-[#111a36]/80 text-[#b5c3de]";
  }
}

export function LiveTraceTimeline({
  steps,
  runStatus,
  showAllPayloads,
}: LiveTraceTimelineProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  function toggleStep(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <section
      aria-labelledby="agent-trace-heading"
      className="act-panel rounded-2xl p-6 sm:p-8"
    >
      <div className="mb-7 flex items-center justify-between">
        <h2 id="agent-trace-heading" className="act-label">
          Agent Trace
        </h2>
        <span className="font-mono text-[0.68rem] text-[#6d84ad]">
          {steps.length} {steps.length === 1 ? "event" : "events"} recorded
        </span>
      </div>

      <div className="relative">
        {/* Vertical timeline rail */}
        {steps.length > 1 && (
          <div
            aria-hidden="true"
            className="absolute top-4 bottom-4 left-[18px] w-px bg-[rgba(112,149,219,0.2)]"
          />
        )}

        <ol className="space-y-6">
          {steps.map((step, index) => {
            const num = String(index + 1).padStart(2, "0");
            const isOpen = showAllPayloads || Boolean(expandedIds[step.id]);
            const hasPayload =
              step.payload && Object.keys(step.payload).length > 0;

            return (
              <li key={step.id} className="relative pl-12">
                {/* Numbered step circle */}
                <span
                  aria-hidden="true"
                  className={`absolute top-0.5 left-0 flex h-9 w-9 items-center justify-center rounded-full border font-mono text-[0.68rem] font-semibold ${circleClassForTone(
                    step.badge_tone
                  )}`}
                >
                  {num}
                </span>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 pr-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => hasPayload && toggleStep(step.id)}
                        className="text-left text-base font-semibold text-white hover:text-[#8ac8ff] focus:outline-none"
                      >
                        {step.title}
                      </button>
                      {step.agent_step !== null && (
                        <span className="rounded bg-[#0f1a38] px-1.5 py-0.5 font-mono text-[0.62rem] text-[#7c94bf]">
                          step {step.agent_step}/6
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#8d9ec0] sm:text-sm">
                      {step.summary}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 pt-1 sm:pt-0">
                    <span className={pillClassForTone(step.badge_tone)}>
                      {step.badge_label}
                    </span>
                  </div>
                </div>

                {isOpen && hasPayload && (
                  <div className="mt-3 overflow-x-auto rounded-xl border border-[rgba(112,149,219,0.2)] bg-[#050817]/90 p-3.5">
                    <div className="mb-1.5 flex items-center justify-between text-[0.62rem] tracking-[0.18em] text-[#6d84ad] uppercase">
                      <span>Raw Payload · {step.actor}</span>
                      <button
                        type="button"
                        onClick={() => toggleStep(step.id)}
                        className="text-[#8ac8ff] hover:underline"
                      >
                        Hide
                      </button>
                    </div>
                    <pre className="font-mono text-xs leading-relaxed text-[#cfe0ff]">
                      {JSON.stringify(step.payload, null, 2)}
                    </pre>
                  </div>
                )}
              </li>
            );
          })}

          {(runStatus === "pending" || runStatus === "running") && (
            <li className="relative pl-12">
              <span
                aria-hidden="true"
                className="act-pulse-soft absolute top-0.5 left-0 flex h-9 w-9 items-center justify-center rounded-full border border-[#4db8ff]/70 bg-[#102954]/80 font-mono text-[0.68rem] text-[#7ccbff]"
              >
                {String(steps.length + 1).padStart(2, "0")}
              </span>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-white">
                    Live model execution
                  </p>
                  <p className="mt-0.5 text-xs text-[#8d9ec0]">
                    Awaiting real model response...
                  </p>
                </div>
                <span className="act-pill act-pill-blue">In Progress</span>
              </div>
            </li>
          )}
        </ol>
      </div>
    </section>
  );
}
