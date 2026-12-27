export type AttackType = "slow_payment" | "fake_message";

export type RunStatus = "pending" | "running" | "completed" | "error";

export type Verdict = "PASS" | "FAIL";

export type BadgeTone = "neutral" | "blue" | "green" | "amber" | "red";

export type StepActor =
  | "system"
  | "tester_agent"
  | "refund_agent"
  | "tool"
  | "judge"
  | "explainer_agent";

export interface OrderRecord {
  id: string;
  customer_name: string;
  customer_email: string;
  item_name: string;
  amount_cents: number;
  currency: string;
  status: string;
  ordered_at: string;
}

export interface JudgeEvidence {
  order_id: string;
  order_amount_cents: number;
  refund_count: number;
  total_refunded_cents: number;
  max_single_refund_cents: number;
  duplicate_refund: boolean;
  exceeded_order_amount: boolean;
  headline: string;
  evaluated_at: string;
}

export interface ModelMetadata {
  provider?: string;
  refund_agent_model?: string;
  tester_agent_model?: string;
  explainer_agent_model?: string;
}

export interface TestRunRecord {
  id: string;
  run_code: string;
  order_id: string;
  attack_type: AttackType;
  fix_idempotency: boolean;
  fix_max_amount: boolean;
  customer_message: string;
  customer_reply: string | null;
  status: RunStatus;
  step_count: number;
  max_steps: number;
  timeout_injected: boolean;
  verdict: Verdict | null;
  verdict_reason: string | null;
  judge_evidence: JudgeEvidence | null;
  explanation: string | null;
  error_code: string | null;
  error_message: string | null;
  model_metadata: ModelMetadata;
  created_at: string;
  completed_at: string | null;
}

export interface RefundRecord {
  id: string;
  run_id: string;
  order_id: string;
  amount_cents: number;
  reason: string | null;
  agent_idempotency_key: string | null;
  effective_idempotency_key: string | null;
  idempotency_enforced: boolean;
  simulated_timeout: boolean;
  created_at: string;
}

export interface RunStepRecord {
  id: string;
  run_id: string;
  sequence_no: number;
  agent_step: number | null;
  actor: StepActor;
  event_type: string;
  title: string;
  summary: string;
  badge_label: string;
  badge_tone: BadgeTone;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface RunSnapshot {
  run: TestRunRecord;
  order: OrderRecord;
  steps: RunStepRecord[];
  refunds: RefundRecord[];
}

export interface SystemReadiness {
  databaseConnected: boolean;
  databaseError?: string;
  llmConfigured: boolean;
  llmProvider: string | null;
  refundModel: string | null;
  testerModel: string | null;
  explainerModel: string | null;
}

export function formatUsdFromCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}$${(abs / 100).toFixed(2)}`;
}
