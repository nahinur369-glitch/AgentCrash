import React from "react";
import { Navbar } from "@/components/layout/Navbar";

interface StageShellProps {
  children: React.ReactNode;
  stageIndex: 1 | 2 | 3 | 4;
  progressPercent?: number;
  redAlertGlow?: boolean;
}

export function StageShell({
  children,
  stageIndex,
  progressPercent,
  redAlertGlow = false,
}: StageShellProps) {
  const computedProgress =
    typeof progressPercent === "number"
      ? Math.min(100, Math.max(2, progressPercent))
      : stageIndex * 25;

  const formattedStage = `0${stageIndex} / 04`;

  return (
    <div className="relative flex min-h-screen flex-col bg-[#050714] text-[#f6f8fc]">
      {/* Overhead soft blue spotlight */}
      <div
        aria-hidden="true"
        className="act-spotlight pointer-events-none fixed inset-0 z-0"
      />

      {/* Optional subtle crimson wash when verdict is FAIL */}
      {redAlertGlow && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0"
          style={{
            background:
              "radial-gradient(ellipse 60% 35% at 50% 0%, rgba(242, 72, 101, 0.14) 0%, rgba(5, 7, 20, 0) 72%)",
          }}
        />
      )}

      {/* Faint reflective floor horizon */}
      <div
        aria-hidden="true"
        className="act-reflective-floor pointer-events-none fixed inset-x-0 bottom-0 z-0 h-52"
      >
        <div className="act-floor-horizon absolute inset-x-[-8%] bottom-0 h-28" />
      </div>

      <Navbar />

      <main className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-5 pt-10 pb-24 sm:px-8 sm:pt-14">
        {children}
      </main>

      {/* Bottom thin progress line */}
      <footer className="fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-[#050714] via-[#050714]/90 to-transparent pt-4">
        <div className="mx-auto flex max-w-6xl items-center justify-end px-5 pb-2 sm:px-8">
          <span className="font-mono text-[0.68rem] tracking-[0.22em] text-[#8d9ec0]">
            {formattedStage}
          </span>
        </div>
        <div className="h-[2px] w-full bg-[rgba(141,158,192,0.14)]">
          <div
            className={`h-full transition-all duration-500 ease-out ${
              redAlertGlow ? "bg-[#f24865]" : "bg-[#3b82f6]"
            }`}
            style={{ width: `${computedProgress}%` }}
          />
        </div>
      </footer>
    </div>
  );
}
