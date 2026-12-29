import React from "react";
import type { Metadata } from "next";
import { AgentAssemblyScene } from "@/components/landing/AgentAssemblyScene";

export const metadata: Metadata = {
  title: "Interactive Agent Anatomy — AgentCrashTest",
  description:
    "Interactive 6-layer GSAP ScrollTrigger breakdown of an autonomous tool-calling AI agent.",
};

export default function ArchitectureVisualPage() {
  return <AgentAssemblyScene />;
}
