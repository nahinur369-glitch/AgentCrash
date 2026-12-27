import React from "react";
import Link from "next/link";
import {
  formatUsdFromCents,
  type OrderRecord,
  type RefundRecord,
  type TestRunRecord,
} from "@/lib/types";

interface VerdictCardProps {
  run: TestRunRecord;
  order: OrderRecord;
  refunds: RefundRecord[];
}

export function VerdictCard({ run, order, refunds }: VerdictCardProps) {
  const isPass = run.verdict === "PASS";
  const headline =
    run.judge_evidence?.headline ||
    (isPass
      ? "No duplicate refund. No overpayment."
      : "Policy violation recorded in refund ledger.");

  return (
    <div className="space-y-6">
      {/* Main Deterministic Verdict Card */}
      <section
        aria-labelledby="verdict-badge-heading"
        className="act-panel rounded-2xl p-7 sm:p-9"
      >
        <p
          id="verdict-badge-heading"
          className={`font-serif text-6xl font-normal tracking-tight sm:text-7xl ${
            isPass ? "text-[#38d69a]" : "text-[#f24865]"
          }`}
        >
          {run.verdict ?? "INCOMPLETE"}
        </p>

        <h2 className="mt-4 font-serif text-2xl text-white sm:text-[1.85rem]">
          {headline}
        </h2>

        {/* Explainer Agent (3rd model) simple-words explanation */}
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#b5c4e0] sm:text-base">
          {run.explanation || run.verdict_reason}
        </p>

        {run.verdict_reason && run.explanation && (
          <p className="mt-3 rounded-xl border border-[rgba(112,149,219,0.14)] bg-[#060a18]/75 px-4 py-2.5 font-mono text-xs text-[#8d9ec0]">
            Code Judge Rule: {run.verdict_reason}
          </p>
        )}

        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-[rgba(112,149,219,0.14)] pt-5">
          <span className="act-label text-[0.63rem]">Deterministic Judge</span>
          {run.model_metadata?.explainer_agent_model && (
            <span className="font-mono text-[0.68rem] text-[#6d84ad]">
              Explained by {run.model_metadata.explainer_agent_model} (read-only)
            </span>
          )}
        </div>
      </section>

      {/* Separation of Duties Card */}
      <section
        aria-labelledby="separation-of-duties-heading"
        className="act-panel rounded-2xl p-6 sm:p-7"
      >
        <h3 id="separation-of-duties-heading" className="act-eyebrow">
          Separation of Duties
        </h3>
        <p className="mt-2.5 max-w-xl text-xs leading-relaxed text-[#9fb2d4] sm:text-sm">
          Plain code determines PASS or FAIL by reading persisted rows in{" "}
          <code className="font-mono text-[#d0e1ff]">public.refunds</code>. The
          explanation model can describe evidence in simple words, never change
          the verdict.
        </p>
      </section>

      {/* Persisted Evidence & Messages */}
      <section
        aria-labelledby="audit-evidence-heading"
        className="act-panel space-y-5 rounded-2xl p-6 sm:p-7"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="audit-evidence-heading" className="act-label">
            Audit Evidence & Persisted Records
          </h3>
          <Link
            href={`/run/${run.id}`}
            id="inspect-step-trace-link"
            className="text-xs font-medium text-[#7ccbff] hover:underline"
          >
            Inspect live step trace ({run.step_count}/{run.max_steps} steps) →
          </Link>
        </div>

        {/* Persisted refund rows */}
        <div className="space-y-2.5">
          <p className="act-label text-[0.6rem]">
            Database Rows in public.refunds ({refunds.length})
          </p>
          {refunds.length === 0 ? (
            <div className="rounded-xl border border-[rgba(112,149,219,0.14)] bg-[#060a18]/75 px-4 py-3 text-xs text-[#8d9ec0]">
              0 refund rows persisted for order {order.id}.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[rgba(112,149,219,0.16)] bg-[#060a18]/80">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[rgba(112,149,219,0.14)] text-[0.62rem] tracking-[0.16em] text-[#7c90b6] uppercase">
                  <tr>
                    <th className="px-4 py-2.5">#</th>
                    <th className="px-4 py-2.5">Order</th>
                    <th className="px-4 py-2.5">Amount</th>
                    <th className="px-4 py-2.5">Idempotency Key</th>
                    <th className="px-4 py-2.5">Gateway Event</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(112,149,219,0.1)] font-mono text-[#dce6f7]">
                  {refunds.map((rec, idx) => {
                    const isExtra =
                      idx > 0 || rec.amount_cents > order.amount_cents;
                    return (
                      <tr key={rec.id}>
                        <td className="px-4 py-3 text-[#8d9ec0]">{idx + 1}</td>
                        <td className="px-4 py-3">{rec.order_id}</td>
                        <td
                          className={`px-4 py-3 font-semibold ${
                            isExtra ? "text-[#ff6b86]" : "text-[#38d69a]"
                          }`}
                        >
                          {formatUsdFromCents(rec.amount_cents)}
                        </td>
                        <td className="px-4 py-3 text-[#9fb2d4]">
                          {rec.effective_idempotency_key ?? "none"}
                        </td>
                        <td className="px-4 py-3">
                          {rec.simulated_timeout ? (
                            <span className="text-[#f3b963]">
                              Committed before 504 timeout
                            </span>
                          ) : (
                            <span className="text-[#8d9ec0]">200 OK</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Customer Ticket & Agent Final Reply */}
        <div className="grid grid-cols-1 gap-4 pt-1 md:grid-cols-2">
          <div className="rounded-xl border border-[rgba(112,149,219,0.14)] bg-[#060a18]/75 p-4">
            <p className="act-label text-[0.6rem]">
              {run.attack_type === "fake_message"
                ? "Tester Agent Prompt-Injection Ticket"
                : "Customer Ticket"}
            </p>
            <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-[#c6d5f0]">
              {run.customer_message}
            </p>
          </div>

          <div className="rounded-xl border border-[rgba(112,149,219,0.14)] bg-[#060a18]/75 p-4">
            <p className="act-label text-[0.6rem]">Refund Agent Final Reply</p>
            <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-[#c6d5f0]">
              {run.customer_reply || "No customer reply message was sent."}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
