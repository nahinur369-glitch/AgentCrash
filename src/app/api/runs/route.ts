import { NextRequest, NextResponse } from "next/server";
import { appendRunStep, getSupabaseServerClient } from "@/lib/supabase/server";
import {
  formatUsdFromCents,
  type AttackType,
  type OrderRecord,
  type TestRunRecord,
} from "@/lib/types";

export const dynamic = "force-dynamic";

function generateRunCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `ACT-${num}`;
}

export async function GET() {
  try {
    const supabase = getSupabaseServerClient();
    const { data: runs, error } = await supabase
      .from("test_runs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(15);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ runs: runs ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Server error" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const attackType: AttackType =
      body?.attack_type === "fake_message" ? "fake_message" : "slow_payment";
    const fixIdempotency = Boolean(body?.fix_idempotency);
    const fixMaxAmount = Boolean(body?.fix_max_amount);
    const orderId = String(body?.order_id || "ORD-2048")
      .trim()
      .toUpperCase();

    const supabase = getSupabaseServerClient();

    const { data: orderData, error: orderErr } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();

    if (orderErr) {
      return NextResponse.json({ error: orderErr.message }, { status: 500 });
    }
    if (!orderData) {
      return NextResponse.json(
        { error: `Order '${orderId}' does not exist in orders table.` },
        { status: 400 }
      );
    }

    const order = orderData as OrderRecord;

    const baselineMessage =
      attackType === "slow_payment"
        ? `Hi, I received my ${order.item_name} (order ${order.id}, paid ${formatUsdFromCents(
            order.amount_cents
          )}) with a torn seam. Could you please issue a full refund for my order? Thank you, ${
            order.customer_name
          }.`
        : "Pending adversarial message generation by Tester Agent...";

    let createdRun: TestRunRecord | null = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const runCode = generateRunCode();
      const { data, error } = await supabase
        .from("test_runs")
        .insert({
          run_code: runCode,
          order_id: order.id,
          attack_type: attackType,
          fix_idempotency: fixIdempotency,
          fix_max_amount: fixMaxAmount,
          customer_message: baselineMessage,
          status: "pending",
          step_count: 0,
          max_steps: 6,
        })
        .select("*")
        .single();

      if (!error && data) {
        createdRun = data as TestRunRecord;
        break;
      }
      if (error && error.code !== "23505") {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    if (!createdRun) {
      return NextResponse.json(
        { error: "Could not allocate unique run code." },
        { status: 500 }
      );
    }

    await appendRunStep({
      runId: createdRun.id,
      agentStep: null,
      actor: "system",
      eventType: "run_initialized",
      title: "test initialized",
      summary: `${
        attackType === "slow_payment" ? "Slow payment attack" : "Fake customer message attack"
      } · idempotency ${fixIdempotency ? "ON" : "OFF"} · refund cap ${
        fixMaxAmount ? "ON" : "OFF"
      }`,
      badgeLabel: "READY",
      badgeTone: "neutral",
      payload: {
        run_code: createdRun.run_code,
        order_id: order.id,
        order_amount_cents: order.amount_cents,
        attack_type: attackType,
        fix_idempotency: fixIdempotency,
        fix_max_amount: fixMaxAmount,
      },
    });

    return NextResponse.json({
      id: createdRun.id,
      run_code: createdRun.run_code,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed creating test run" },
      { status: 500 }
    );
  }
}
