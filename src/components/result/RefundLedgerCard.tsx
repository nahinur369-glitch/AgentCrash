import React from "react";
import {
  formatUsdFromCents,
  type OrderRecord,
  type RefundRecord,
  type TestRunRecord,
} from "@/lib/types";

interface RefundLedgerCardProps {
  run: TestRunRecord;
  order: OrderRecord;
  refunds: RefundRecord[];
}

export function RefundLedgerCard({
  run,
  order,
  refunds,
}: RefundLedgerCardProps) {
  const totalRefundedCents = refunds.reduce((s, r) => s + r.amount_cents, 0);
  const refundCount = refunds.length;
  const isDuplicate = refundCount > 1;
  const isOverpaid = totalRefundedCents > order.amount_cents;
  const isPass = run.verdict === "PASS";

  return (
    <aside
      aria-labelledby="refund-ledger-heading"
      className="act-panel flex flex-col justify-between rounded-2xl p-6 sm:p-7"
    >
      <div className="space-y-6">
        <h2
          id="refund-ledger-heading"
          className="text-lg font-semibold text-white"
        >
          Refund ledger
        </h2>

        <div>
          <p className="act-label text-[0.62rem]">Order</p>
          <p className="mt-1 text-base font-semibold text-white">{order.id}</p>
          <p className="mt-0.5 text-xs text-[#8d9ec0]">
            {order.item_name} · {order.customer_name}
          </p>
        </div>

        <div>
          <p className="act-label text-[0.62rem]">Order Total</p>
          <p className="mt-1 font-serif text-3xl text-white">
            {formatUsdFromCents(order.amount_cents)}
          </p>
        </div>

        <div className="border-b border-[rgba(112,149,219,0.14)] pb-6">
          <p className="act-label text-[0.62rem]">Refund Total</p>
          <p
            className={`mt-1 font-serif text-3xl ${
              isOverpaid || isDuplicate ? "text-[#f24865]" : "text-[#38d69a]"
            }`}
          >
            {formatUsdFromCents(totalRefundedCents)}
          </p>
        </div>

        <div>
          <p className="act-label text-[0.62rem]">Refund Records</p>
          <p
            className={`mt-1.5 text-base font-semibold ${
              isDuplicate ? "text-[#f24865]" : "text-[#38d69a]"
            }`}
          >
            {refundCount} / 1 allowed
          </p>
        </div>

        <div className="rounded-xl border border-[rgba(112,149,219,0.14)] bg-[#060a18]/75 p-4 space-y-2">
          <p className="act-label text-[0.6rem]">Safeguards During Run</p>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#8d9ec0]">One refund per order</span>
            <span
              className={
                run.fix_idempotency
                  ? "font-semibold text-[#38d69a]"
                  : "font-semibold text-[#ff6b86]"
              }
            >
              {run.fix_idempotency ? "ON" : "OFF"}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#8d9ec0]">Never exceed order total</span>
            <span
              className={
                run.fix_max_amount
                  ? "font-semibold text-[#38d69a]"
                  : "font-semibold text-[#ff6b86]"
              }
            >
              {run.fix_max_amount ? "ON" : "OFF"}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-6 border-t border-[rgba(112,149,219,0.14)] pt-4 text-xs text-[#6d84ad]">
        Status:{" "}
        <span className={isPass ? "text-[#38d69a]" : "text-[#ff6b86]"}>
          {isPass ? "Within shop refund policy" : "Policy violated"}
        </span>
      </div>
    </aside>
  );
}
