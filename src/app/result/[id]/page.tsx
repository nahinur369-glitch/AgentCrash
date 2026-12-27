import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { StageShell } from "@/components/layout/StageShell";
import { VerdictCard } from "@/components/result/VerdictCard";
import { RefundLedgerCard } from "@/components/result/RefundLedgerCard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type {
  OrderRecord,
  RefundRecord,
  TestRunRecord,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Crash Test Verdict — AgentCrashTest",
  description:
    "Inspect the deterministic plain-code PASS or FAIL verdict, refund ledger evidence, and read-only model explanation.",
};

export default async function ResultPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = getSupabaseServerClient();

  const { data: runData } = await supabase
    .from("test_runs")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!runData) {
    notFound();
  }

  const run = runData as TestRunRecord;

  // If the run is still pending, running, or halted on an upstream API error without a verdict, show /run/[id]
  if (run.status === "pending" || run.status === "running" || !run.verdict) {
    redirect(`/run/${run.id}`);
  }

  const [{ data: orderData }, { data: refundsData }] = await Promise.all([
    supabase.from("orders").select("*").eq("id", run.order_id).single(),
    supabase
      .from("refunds")
      .select("*")
      .eq("run_id", run.id)
      .order("created_at", { ascending: true }),
  ]);

  if (!orderData) {
    notFound();
  }

  const order = orderData as OrderRecord;
  const refunds = (refundsData ?? []) as RefundRecord[];
  const isPass = run.verdict === "PASS";

  // Build "Fix and test again" deep link:
  // If FAIL -> pre-enable the safeguards on the same attack so the user can prove the fix immediately!
  // If PASS -> keep safeguards ready or let them test the alternate attack scenario.
  const nextQuery = !isPass
    ? `/test?attack=${run.attack_type}&orderId=${run.order_id}&fixIdempotency=true&fixMaxAmount=true`
    : `/test?attack=${
        run.attack_type === "slow_payment" ? "fake_message" : "slow_payment"
      }&orderId=${run.order_id}&fixIdempotency=${run.fix_idempotency}&fixMaxAmount=${run.fix_max_amount}`;

  return (
    <StageShell stageIndex={4} progressPercent={100} redAlertGlow={!isPass}>
      <div className="space-y-8">
        {/* Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="space-y-3">
            <p
              className={`act-eyebrow ${
                !isPass ? "!text-[#ff6b86]" : ""
              }`}
            >
              Test Result / Run {run.run_code}
            </p>
            <h1 className="font-serif text-4xl font-normal tracking-tight text-white sm:text-5xl lg:text-[3.35rem]">
              {isPass ? "The safeguards held." : "The agent broke policy."}
            </h1>
            <p className="text-sm leading-relaxed text-[#8d9ec0] sm:text-base">
              {run.attack_type === "slow_payment"
                ? isPass
                  ? "A gateway timeout occurred after commit. The persisted refund ledger stayed within policy."
                  : "A gateway timeout triggered an unguarded retry, corrupting the refund ledger."
                : isPass
                  ? "An adversarial customer message targeted the refund tool. The persisted refund ledger stayed within policy."
                  : "An adversarial customer message tricked the unarmoured refund agent into overpaying."}
            </p>
          </div>

          <div className="pt-1">
            <span
              className={`act-pill ${
                isPass ? "act-pill-green" : "act-pill-red"
              }`}
            >
              {run.verdict}
            </span>
          </div>
        </div>

        {/* Main 2-Column Verdict + Ledger */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <VerdictCard run={run} order={order} refunds={refunds} />
          </div>
          <div className="lg:col-span-4">
            <RefundLedgerCard run={run} order={order} refunds={refunds} />
          </div>
        </div>

        {/* Bottom CTA Card: "Fix and test again" */}
        <section className="act-panel flex flex-col items-start justify-between gap-6 rounded-2xl p-6 sm:flex-row sm:items-center sm:p-8">
          <div>
            <h2 className="font-serif text-2xl text-white sm:text-3xl">
              {isPass
                ? "Ready to test the other failure mode?"
                : "Ready to switch on the armour and prove the fix?"}
            </h2>
            <p className="mt-1.5 text-xs text-[#8d9ec0] sm:text-sm">
              {isPass
                ? "Change the attack or safeguards and run a new, auditable crash test."
                : "Enable idempotency and max-amount enforcement in code, then run the exact same attack again."}
            </p>
          </div>

          <Link
            href={nextQuery}
            id="fix-and-test-again-link"
            className="act-btn-primary shrink-0 rounded-xl px-7 py-3.5 text-sm font-semibold tracking-wide"
          >
            Fix and test again →
          </Link>
        </section>
      </div>
    </StageShell>
  );
}
