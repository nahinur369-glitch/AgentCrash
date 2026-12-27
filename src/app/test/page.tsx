import React, { Suspense } from "react";
import type { Metadata } from "next";
import { StageShell } from "@/components/layout/StageShell";
import { TestConfigurator } from "@/components/test/TestConfigurator";

export const metadata: Metadata = {
  title: "Configure Crash Test — AgentCrashTest",
  description:
    "Select an adversarial attack scenario and toggle code-enforced refund safeguards before launching a live 6-step AI agent crash test.",
};

export default function TestPage() {
  return (
    <StageShell stageIndex={2} progressPercent={50}>
      <Suspense
        fallback={
          <div className="act-panel rounded-2xl p-10 text-sm text-[#8d9ec0]">
            Loading test configuration...
          </div>
        }
      >
        <TestConfigurator />
      </Suspense>
    </StageShell>
  );
}
