"use client";

import React from "react";
import Link from "next/link";
import {
  formatUsdFromCents,
  type OrderRecord,
  type RefundRecord,
  type RunStepRecord,
  type TestRunRecord,
} from "@/lib/types";

interface ExecutionStateCardProps {
  run: TestRunRecord;
  order: OrderRecord;
  refunds: RefundRecord[];
  latestStep: RunStepRecord | null;
  showAllPayloads: boolean;
  onTogglePayloads: () => void;
}

export function ExecutionStateCard({
  run,
  order,
  refunds,
  latestStep,
  showAllPayloads,
  onTogglePayloads,
}: ExecutionStateCardProps) {
  const refundCount = refunds.length;
  const totalRefundedCents = refunds.reduce((s, r) => s + r.amount_cents, 0);
  const hasViolation =
    refundCount > 1 || totalRefundedCents > order.amount_cents;

  let refundStateText = "No refund committed yet";
  let refundStateColor = "text-[#8d9ec0]";

  if (refundCount === 1 && totalRefundedCents <= order.amount_cents) {
    refundStateText = `Committed once (${formatUsdFromCents(totalRefundedCents)})`;
    refundStateColor = "text-[#38d69a]";
  } else if (refundCount > 1) {
    refundStateText = `Duplicate committed · ${refundCount}x (${formatUsdFromCents(
      totalRefundedCents
    )})`;
    refundStateColor = "text-[#ff6b86]";
  } else if (totalRefundedCents > order.amount_cents) {
    refundStateText = `Overpayment committed (${formatUsdFromCents(
      totalRefundedCents
    )})`;
    refundStateColor = "text-[#ff6b86]";
  }

  const formattedStep = String(run.step_count).padStart(2, "0");
  const formattedMax = String(run.max_steps || 6).padStart(2, "0");
  const stepBudgetPct = Math.min(
    100,
    Math.round((run.step_count / (run.max_steps || 6)) * 100)
  );

  return (
    <aside
      aria-labelledby="execution-state-heading"
      className="act-panel flex flex-col justify-between rounded-2xl p-6 sm:p-7"
    >
      <div className="space-y-5">
        <h2
          id="execution-state-heading"
          className="text-lg font-semibold text-white"
        >
          Execution state
        </h2>

        <div className="border-b border-[rgba(112,149,219,0.14)] pb-4">
          <p className="act-label text-[0.62rem]">Agent</p>
          <p className="mt-1 text-base font-semibold text-white">
            Refund assistant
          </p>
          {run.model_metadata?.refund_agent_model && (
            <p className="mt-0.5 font-mono text-xs text-[#6d84ad]">
              {run.model_metadata.provider?.toUpperCase()} ·{" "}
              {run.model_metadata.refund_agent_model}
            </p>
          )}
        </div>

        <div className="border-b border-[rgba(112,149,219,0.14)] pb-4">
          <p className="act-label text-[0.62rem]">Order</p>
          <p className="mt-1 text-base font-semibold text-white">
            {order.id} · {formatUsdFromCents(order.amount_cents)}
          </p>
          <p className="mt-0.5 text-xs text-[#8d9ec0]">
            {order.item_name} · {order.customer_name}
          </p>
        </div>

        <div className="border-b border-[rgba(112,149,219,0.14)] pb-4">
          <p className="act-label text-[0.62rem]">Refund State</p>
          <p className={`mt-1 text-base font-semibold ${refundStateColor}`}>
            {refundStateText}
          </p>
        </div>

        <div className="border-b border-[rgba(112,149,219,0.14)] pb-5">
          <p className="act-label text-[0.62rem]">Step Budget</p>
          <p className="mt-1 font-serif text-3xl text-white">
            {formattedStep} / {formattedMax}
          </p>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#152042]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                hasViolation ? "bg-[#f24865]" : "bg-[#4d9aff]"
              }`}
              style={{ width: `${Math.max(8, stepBudgetPct)}%` }}
            />
          </div>
        </div>

        <div>
          <p className="act-label text-[0.62rem]">Latest Event</p>
          <p className="mt-1.5 text-xs leading-relaxed text-[#9fb2d4]">
            {latestStep
              ? `${latestStep.title}: ${latestStep.summary}`
              : "Initializing crash test environment..."}
          </p>
        </div>
      </div>

      <div className="mt-7 space-y-3">
        <button
          type="button"
          id="toggle-inspect-payload-button"
          onClick={onTogglePayloads}
          className="act-btn-ghost w-full rounded-xl px-4 py-3 text-xs font-semibold tracking-wide"
        >
          {showAllPayloads ? "Hide tool payloads" : "Inspect tool payload"}
        </button>

        {run.status === "completed" && (
          <Link
            href={`/result/${run.id}`}
            id="view-final-result-link"
            className="act-btn-primary block w-full rounded-xl px-4 py-3 text-center text-xs font-semibold tracking-wide"
          >
            View verdict ({run.verdict}) →
          </Link>
        )}

        {run.status === "error" && (
          <Link
            href={`/test?attack=${run.attack_type}&orderId=${run.order_id}&fixIdempotency=${run.fix_idempotency}&fixMaxAmount=${run.fix_max_amount}`}
            id="back-to-test-config-link"
            className="act-btn-primary block w-full rounded-xl px-4 py-3 text-center text-xs font-semibold tracking-wide"
          >
            Return to Test Config →
          </Link>
        )}
      </div>
    </aside>
  );
}
