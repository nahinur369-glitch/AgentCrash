import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AgentCrashTest — Autonomous AI Agent Reliability Engineering Platform",
  description:
    "Autonomous failure discovery, adversarial agent stress testing, recovery integrity verification, multi-agent cryptographic handoff auditing, and deterministic postcondition benchmarking.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark h-full antialiased">
      <body className="min-h-full flex flex-col bg-[#050714] text-[#f6f8fc]">
        {children}
      </body>
    </html>
  );
}
