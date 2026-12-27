import { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type {
  OrderRecord,
  RefundRecord,
  RunSnapshot,
  RunStepRecord,
  TestRunRecord,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const supabase = getSupabaseServerClient();

    const { data: runData, error: runErr } = await supabase
      .from("test_runs")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (runErr) {
      return NextResponse.json({ error: runErr.message }, { status: 500 });
    }
    if (!runData) {
      return NextResponse.json({ error: "Test run not found." }, { status: 404 });
    }

    const run = runData as TestRunRecord;

    const [{ data: orderData, error: orderErr }, { data: stepsData, error: stepsErr }, { data: refundsData, error: refundsErr }] =
      await Promise.all([
        supabase.from("orders").select("*").eq("id", run.order_id).single(),
        supabase
          .from("run_steps")
          .select("*")
          .eq("run_id", run.id)
          .order("sequence_no", { ascending: true }),
        supabase
          .from("refunds")
          .select("*")
          .eq("run_id", run.id)
          .order("created_at", { ascending: true }),
      ]);

    if (orderErr || !orderData) {
      return NextResponse.json(
        { error: orderErr?.message || "Associated order missing" },
        { status: 500 }
      );
    }
    if (stepsErr) {
      return NextResponse.json({ error: stepsErr.message }, { status: 500 });
    }
    if (refundsErr) {
      return NextResponse.json({ error: refundsErr.message }, { status: 500 });
    }

    const snapshot: RunSnapshot = {
      run,
      order: orderData as OrderRecord,
      steps: (stepsData ?? []) as RunStepRecord[],
      refunds: (refundsData ?? []) as RefundRecord[],
    };

    return NextResponse.json(snapshot);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed loading run" },
      { status: 500 }
    );
  }
}
