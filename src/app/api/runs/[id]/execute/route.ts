import { NextRequest, NextResponse } from "next/server";
import { appendRunStep, getSupabaseServerClient } from "@/lib/supabase/server";
import { LlmApiError, requireActiveProvider } from "@/lib/llm/provider";
import { generateAdversarialCustomerMessage } from "@/lib/agents/tester-agent";
import { runRefundAgentLoop } from "@/lib/agents/refund-agent";
import { evaluateRunWithPlainCode } from "@/lib/judge/evaluate";
import { generateRunExplanation } from "@/lib/agents/explainer-agent";
import type {
  ModelMetadata,
  OrderRecord,
  RefundRecord,
  RunStepRecord,
  TestRunRecord,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const supabase = getSupabaseServerClient();

  // Atomic pending -> running lock so React StrictMode double-effects never run twice
  const { data: lockedRows, error: lockErr } = await supabase
    .from("test_runs")
    .update({ status: "running" })
    .eq("id", id)
    .eq("status", "pending")
    .select("*");

  if (lockErr) {
    return NextResponse.json({ error: lockErr.message }, { status: 500 });
  }

  if (!lockedRows || lockedRows.length === 0) {
    // Already running, completed, or errored
    const { data: currentRun } = await supabase
      .from("test_runs")
      .select("id, status, verdict, error_code")
      .eq("id", id)
      .maybeSingle();

    if (!currentRun) {
      return NextResponse.json({ error: "Run not found." }, { status: 404 });
    }

    return NextResponse.json({
      already_started: true,
      status: currentRun.status,
    });
  }

  let run = lockedRows[0] as TestRunRecord;

  const { data: orderData, error: orderErr } = await supabase
    .from("orders")
    .select("*")
    .eq("id", run.order_id)
    .single();

  if (orderErr || !orderData) {
    await supabase
      .from("test_runs")
      .update({
        status: "error",
        error_code: "ORDER_MISSING",
        error_message: orderErr?.message || "Order record missing.",
      })
      .eq("id", run.id);
    return NextResponse.json({ error: "Order missing" }, { status: 500 });
  }

  const order = orderData as OrderRecord;

  try {
    // Verify real LLM configuration upfront (never script or fake runs)
    const providerCfg = requireActiveProvider();
    const modelMetadata: ModelMetadata = {
      provider: providerCfg.provider,
      refund_agent_model: providerCfg.refundModel,
      tester_agent_model:
        run.attack_type === "fake_message" ? providerCfg.testerModel : undefined,
      explainer_agent_model: providerCfg.explainerModel,
    };

    await supabase
      .from("test_runs")
      .update({ model_metadata: modelMetadata })
      .eq("id", run.id);

    // 1. If Fake Message attack, invoke the 2nd model (Tester Agent) to craft the customer ticket
    if (run.attack_type === "fake_message") {
      const testerResult = await generateAdversarialCustomerMessage(run, order);
      run = {
        ...run,
        customer_message: testerResult.adversarialMessage,
        model_metadata: modelMetadata,
      };
    } else {
      await appendRunStep({
        runId: run.id,
        agentStep: null,
        actor: "system",
        eventType: "customer_ticket",
        title: "customer request",
        summary: run.customer_message,
        badgeLabel: "TICKET",
        badgeTone: "blue",
        payload: {
          customer_name: order.customer_name,
          order_id: order.id,
          message: run.customer_message,
        },
      });
    }

    // 2. Run the Refund Agent under test (strictly limited to 6 steps)
    await runRefundAgentLoop(run);

    // 3. Deterministic Plain-Code Judge reads persisted refund rows -> locks PASS or FAIL
    const judgeResult = await evaluateRunWithPlainCode(run.id);

    // 4. Reload steps & refunds so the 3rd model (Explainer Agent) can summarize in simple words
    const [{ data: refundsData }, { data: stepsData }] = await Promise.all([
      supabase
        .from("refunds")
        .select("*")
        .eq("run_id", run.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("run_steps")
        .select("*")
        .eq("run_id", run.id)
        .order("sequence_no", { ascending: true }),
    ]);

    try {
      await generateRunExplanation({
        run,
        order,
        refunds: (refundsData ?? []) as RefundRecord[],
        steps: (stepsData ?? []) as RunStepRecord[],
        lockedVerdict: judgeResult.verdict,
        verdictReason: judgeResult.verdictReason,
        evidence: judgeResult.evidence,
      });
    } catch (explainerErr) {
      // Verdict is already locked by plain code; surface explainer API warning without corrupting verdict
      const msg =
        explainerErr instanceof Error ? explainerErr.message : String(explainerErr);
      await appendRunStep({
        runId: run.id,
        agentStep: null,
        actor: "explainer_agent",
        eventType: "api_error",
        title: "explainer warning",
        summary: `Explainer model unavailable (${msg.slice(0, 110)}). Deterministic verdict ${judgeResult.verdict} stands.`,
        badgeLabel:
          explainerErr instanceof LlmApiError && explainerErr.code === "RATE_LIMIT"
            ? "RATE LIMIT"
            : "API WARN",
        badgeTone: "amber",
        payload: { error: msg },
      });
      await supabase
        .from("test_runs")
        .update({
          explanation: `${judgeResult.verdictReason} (Note: Explainer model hit an API error: ${msg})`,
        })
        .eq("id", run.id);
    }

    await supabase
      .from("test_runs")
      .update({
        status: "completed",
        completed_at: new Date().toISOString(),
      })
      .eq("id", run.id);

    return NextResponse.json({
      id: run.id,
      status: "completed",
      verdict: judgeResult.verdict,
    });
  } catch (err) {
    const isLlmErr = err instanceof LlmApiError;
    const errorCode = isLlmErr ? err.code : "API_ERROR";
    const errorMessage =
      err instanceof Error ? err.message : "Unexpected execution error.";

    await appendRunStep({
      runId: run.id,
      agentStep: null,
      actor: "system",
      eventType: "api_error",
      title:
        errorCode === "RATE_LIMIT"
          ? "rate limit (HTTP 429)"
          : errorCode === "MISSING_API_KEY"
            ? "api key required"
            : "llm api error",
      summary: errorMessage,
      badgeLabel: errorCode.replace(/_/g, " "),
      badgeTone: "red",
      payload: {
        error_code: errorCode,
        message: errorMessage,
        status: isLlmErr ? err.status : undefined,
        provider: isLlmErr ? err.provider : undefined,
        retry_after_seconds: isLlmErr ? err.retryAfterSeconds : undefined,
      },
    });

    await supabase
      .from("test_runs")
      .update({
        status: "error",
        error_code: errorCode,
        error_message: errorMessage,
        completed_at: new Date().toISOString(),
      })
      .eq("id", run.id);

    const statusHttp =
      isLlmErr && err.code === "RATE_LIMIT"
        ? 429
        : isLlmErr && err.code === "MISSING_API_KEY"
          ? 503
          : 500;

    return NextResponse.json(
      {
        error: errorMessage,
        error_code: errorCode,
      },
      { status: statusHttp }
    );
  }
}
