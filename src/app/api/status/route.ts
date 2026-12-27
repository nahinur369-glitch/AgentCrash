import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { resolveActiveProvider } from "@/lib/llm/provider";
import type { OrderRecord, SystemReadiness } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const llm = resolveActiveProvider();
  let databaseConnected = false;
  let databaseError: string | undefined;
  let orders: OrderRecord[] = [];

  try {
    const supabase = getSupabaseServerClient();
    const { data, error } = await supabase
      .from("orders")
      .select("*")
      .order("id", { ascending: true });

    if (error) {
      databaseError = error.message;
    } else {
      databaseConnected = true;
      orders = (data ?? []) as OrderRecord[];
    }
  } catch (err) {
    databaseError = err instanceof Error ? err.message : String(err);
  }

  const readiness: SystemReadiness = {
    databaseConnected,
    databaseError,
    llmConfigured: Boolean(llm),
    llmProvider: llm?.provider ?? null,
    refundModel: llm?.refundModel ?? null,
    testerModel: llm?.testerModel ?? null,
    explainerModel: llm?.explainerModel ?? null,
  };

  return NextResponse.json({
    readiness,
    orders,
  });
}
