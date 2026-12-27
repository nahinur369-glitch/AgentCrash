import "server-only";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { BadgeTone, RunStepRecord, StepActor } from "@/lib/types";

let cachedClient: SupabaseClient | null = null;

export function getSupabaseServerClient(): SupabaseClient {
  if (cachedClient) {
    return cachedClient;
  }

  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      "Missing server Supabase configuration. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on the server."
    );
  }

  cachedClient = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedClient;
}

export interface AppendStepInput {
  runId: string;
  agentStep?: number | null;
  actor: StepActor;
  eventType: string;
  title: string;
  summary: string;
  badgeLabel: string;
  badgeTone: BadgeTone;
  payload?: Record<string, unknown>;
}

export async function appendRunStep(input: AppendStepInput): Promise<RunStepRecord> {
  const supabase = getSupabaseServerClient();

  // Compute next monotonic sequence_no for this run
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data: latestRows, error: latestError } = await supabase
      .from("run_steps")
      .select("sequence_no")
      .eq("run_id", input.runId)
      .order("sequence_no", { ascending: false })
      .limit(1);

    if (latestError) {
      throw new Error(`Failed reading step sequence: ${latestError.message}`);
    }

    const nextSeq =
      latestRows && latestRows.length > 0 ? Number(latestRows[0].sequence_no) + 1 : 1;

    const { data: inserted, error: insertError } = await supabase
      .from("run_steps")
      .insert({
        run_id: input.runId,
        sequence_no: nextSeq,
        agent_step: input.agentStep ?? null,
        actor: input.actor,
        event_type: input.eventType,
        title: input.title,
        summary: input.summary,
        badge_label: input.badgeLabel,
        badge_tone: input.badgeTone,
        payload: input.payload ?? {},
      })
      .select("*")
      .single();

    if (!insertError && inserted) {
      return inserted as RunStepRecord;
    }

    // Retry on concurrent sequence collision (23505)
    if (insertError && insertError.code !== "23505") {
      throw new Error(`Failed recording trace step: ${insertError.message}`);
    }
  }

  throw new Error("Could not allocate sequence number for run step.");
}
