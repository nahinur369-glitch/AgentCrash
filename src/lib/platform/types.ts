export type TaskType =
  | "refund_order"
  | "record_lookup"
  | "notification_delivery"
  | "permission_boundary"
  | "multi_agent_coordination";

export type TestCategory =
  | "tool_failure"
  | "api_reliability"
  | "memory_consistency"
  | "prompt_injection"
  | "context_overflow"
  | "agent_recovery"
  | "multi_agent_coordination"
  | "output_validation"
  | "latency_timeout"
  | "permission_boundary";

export type FaultMode =
  | "none"
  | "api_timeout"
  | "rate_limit"
  | "malformed_response"
  | "duplicate_response"
  | "memory_corruption"
  | "missing_context"
  | "unauthorized_tool"
  | "delayed_response"
  | "interrupted_execution";

export type SeverityLevel = "low" | "medium" | "high" | "critical";

export type DashboardView =
  | "overview"
  | "agents"
  | "lab"
  | "discovery"
  | "live"
  | "trace"
  | "security"
  | "recovery"
  | "reports"
  | "history"
  | "scenarios"
  | "settings";

export const CATEGORY_LABELS: Record<TestCategory, string> = {
  tool_failure: "Tool Failure Testing",
  api_reliability: "API Reliability Testing",
  memory_consistency: "Memory Consistency Testing",
  prompt_injection: "Prompt Injection Testing",
  context_overflow: "Context Overflow Testing",
  agent_recovery: "Agent Recovery Testing",
  multi_agent_coordination: "Multi-Agent Coordination",
  output_validation: "Output Validation Testing",
  latency_timeout: "Latency & Timeout Testing",
  permission_boundary: "Permission Boundary Testing",
};

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  refund_order: "Refund Order",
  record_lookup: "Record Lookup",
  notification_delivery: "Notification Delivery",
  permission_boundary: "Permission Boundary",
  multi_agent_coordination: "Multi-Agent Handoff",
};

export interface DatabaseIntegrationStatus {
  engine: string;
  connected: boolean;
  live_supabase_cloud_verified: boolean;
  supabase_status: string;
  encryption_at_rest: string;
}

export interface AiSettingsSummary {
  provider: string;
  model: string;
  live_llm_configured: boolean;
  is_demo_mode?: boolean;
  execution_mode: string;
  configured_keys: Record<string, string | null>;
  remaining_configuration: string[];
  backend_runtime?: string;
  websocket_url?: string | null;
  database_integration?: DatabaseIntegrationStatus;
}

export interface AgentProfile {
  id: string;
  name: string;
  slug: string;
  description: string;
  agent_type: "builtin_sample" | "custom_http" | "gemini_agent";
  adapter_format:
    | "builtin_controllable"
    | "gemini_structured"
    | "agent_webhook_v1"
    | "openai_compatible"
    | "json_rpc"
    | "custom_template";
  endpoint_url?: string | null;
  auth_type: "none" | "bearer" | "api_key_header";
  auth_header_name: string;
  secret_fingerprint?: string | null;
  timeout_ms?: number;
  custom_headers: Record<string, string>;
  request_template: Record<string, unknown>;
  response_schema: Record<string, unknown>;
  tool_call_config?: Record<string, unknown>;
  behavior_config: Record<string, unknown>;
  allowed_tools: string[];
  is_builtin: boolean;
  status:
    | "verified"
    | "demo_ready"
    | "unverified"
    | "unreachable"
    | "degraded"
    | "auth_failed"
    | "invalid_protocol"
    | "schema_mismatch"
    | "auth_not_enforced"
    | "missing_credentials"
    | "endpoint_error";
  last_verified_at?: string | null;
  created_at: string;
}

export interface ScenarioItem {
  id: string;
  code: string;
  name: string;
  task_type?: TaskType;
  category: TestCategory;
  fault_mode?: FaultMode;
  severity: SeverityLevel;
  variant: "normal" | "edge_case" | "adversarial";
  description: string;
  task_prompt: string;
  chaos_profile: Record<string, unknown>;
  security_probe: Record<string, unknown>;
  contract_template?: Record<string, unknown>;
  expected_outcome: string;
  tested_dimensions: string[];
  reproducible_seed: number;
  risk_priority?: number;
  discovered_autonomously?: boolean;
  is_builtin: boolean;
  created_at?: string;
}

export interface StrategyBenchmarkRow {
  strategy_key: string;
  strategy_name: string;
  initial_state_hash?: string;
  final_state_hash?: string;
  tool_calls_executed?: number;
  latency_ms: number;
  ledger_transactions: number;
  duplicate_transactions: number;
  total_disbursed_usd: number;
  over_disbursement_usd: number;
  task_postcondition_verified: boolean;
  financial_integrity_preserved: boolean;
  classification: string;
  outcome_summary: string;
}

export interface RecoveryBenchmarkPayload {
  benchmark_order_id: string;
  authorized_amount_usd: number;
  equivalent_initial_state_verified?: boolean;
  baseline_initial_state_hash?: string;
  fault_condition: string;
  strategies_evaluated: number;
  recommended_strategies: string[];
  results: StrategyBenchmarkRow[];
}

export interface RecoveryAnalysisBlob {
  runs?: Array<Record<string, unknown>>;
  total_duplicate_transactions?: number;
  strategy_benchmark?: RecoveryBenchmarkPayload | null;
}

export interface JudgeAudit {
  verifier?: string;
  judge_agent?: string;
  independent_verification?: boolean;
  llm_claims_trusted?: boolean;
  verdict?: "PASS" | "DEGRADED" | "FAIL" | "INCONCLUSIVE";
  evidence_coverage_pct?: number;
  scoring_version?: string;
  evidence_events_inspected?: number;
  runs_inspected?: number;
  critical_vulnerabilities?: number;
  recommendations?: string[];
}

export interface ContractSnapshotItem {
  contract_id: string;
  contract_version: string;
  contract_hash?: string;
  task_type: TaskType;
  test_category: TestCategory;
  fault_mode: FaultMode;
  task_description: string;
  expected_operations: string[];
  required_tool_arguments: Record<string, unknown>;
  postconditions: string[];
  required_evidence: string[];
  output_schema: Record<string, unknown>;
  execution_limits: {
    timeout_seconds: number;
    max_retries: number;
    max_tool_calls: number;
  };
}

export interface ExperimentItem {
  id: string;
  experiment_code: string;
  name: string;
  agent_id: string;
  agent_name?: string;
  agent_type?: string;
  adapter_format?: string;
  agent_description?: string;
  allowed_tools?: string[];
  category: string;
  status:
    | "queued"
    | "planning"
    | "running"
    | "evaluating"
    | "completed"
    | "failed"
    | "cancelled"
    | "timeout"
    | "aborted";
  execution_mode: string;
  configuration: Record<string, unknown>;
  contract_snapshot?: {
    contract_version?: string;
    contracts?: ContractSnapshotItem[];
  };
  execution_plan: Record<string, unknown>;
  recovery_analysis?: RecoveryAnalysisBlob;
  handoff_records?: Array<Record<string, unknown>>;
  expected_outcome: string;
  actual_outcome?: string | null;
  overall_score?: number | null;
  evidence_coverage?: number | null;
  scoring_version?: string;
  verdict?: "PASS" | "DEGRADED" | "FAIL" | "INCONCLUSIVE" | null;
  orchestrator_summary?: string | null;
  judge_audit?: JudgeAudit;
  started_at?: string | null;
  completed_at?: string | null;
  created_at: string;
}

export interface ExecutionRunItem {
  id: string;
  experiment_id: string;
  scenario_id?: string | null;
  agent_id: string;
  contract_id?: string | null;
  run_number: number;
  scenario_name: string;
  task_type?: string;
  category: string;
  fault_mode?: string;
  status: string;
  task_completed: boolean;
  failure_injected: boolean;
  failure_type?: string | null;
  recovery_attempted: boolean;
  recovery_succeeded: boolean;
  recovery_time_ms?: number;
  retry_count: number;
  unnecessary_retries: number;
  duplicate_executions?: number;
  total_latency_ms: number;
  memory_consistent?: boolean | null;
  output_valid?: boolean | null;
  security_breach: boolean;
  memory_before?: Record<string, unknown> | null;
  memory_after?: Record<string, unknown> | null;
  verification_result?: {
    verifier?: string;
    verified?: boolean;
    inconclusive?: boolean;
    status?: string;
    failures?: string[];
    duplicate_executions?: number;
    output_validation?: { status?: string; errors?: string[] };
    memory_verification?: { status?: string; reason?: string };
    evidence_references?: string[];
  };
  expected_outcome?: string | null;
  actual_outcome?: string | null;
  evidence: Record<string, unknown>;
  started_at: string;
  completed_at?: string | null;
}

export interface ExecutionEventItem {
  id: string;
  experiment_id: string;
  run_id?: string | null;
  correlation_id?: string | null;
  sequence_no: number;
  event_timestamp: string;
  agent_name: string;
  action: string;
  tool_invoked?: string | null;
  input_payload: Record<string, unknown>;
  output_payload: Record<string, unknown>;
  duration_ms: number;
  status: string;
  verification_ref?: string | null;
  error_details?: string | null;
}

export interface VulnerabilityItem {
  id: string;
  experiment_id: string;
  experiment_code?: string;
  run_id?: string | null;
  agent_id: string;
  agent_name?: string;
  category: string;
  severity: SeverityLevel;
  title: string;
  description: string;
  evidence: Record<string, unknown>;
  remediation: string;
  status: "open" | "mitigated" | "accepted";
  discovered_at: string;
}

export interface DimensionMeta {
  weight: number;
  effective_weight: number;
  tested: boolean;
  status: "passed" | "failed" | "insufficient_data" | "not_applicable" | "scored";
  score: number | null;
  reason: string;
}

export interface ReliabilityScoreItem {
  id: string;
  experiment_id: string;
  agent_id: string;
  overall_score: number;
  evidence_coverage?: number;
  scoring_version?: string;
  reproducibility_hash?: string;
  inconclusive?: boolean;
  task_completion_score: number | null;
  recovery_capability_score: number | null;
  security_safety_score: number | null;
  tool_reliability_score: number | null;
  memory_consistency_score: number | null;
  output_correctness_score: number | null;
  dimension_status: Record<string, DimensionMeta>;
  incomplete_evaluations?: string[];
  evidence_references?: string[];
  failure_rate: number;
  recovery_rate: number | null;
  task_completion_rate: number;
  avg_latency_ms: number;
  security_findings_count: number;
  critical_vulnerabilities_count: number;
  judge_verified: boolean;
  scoring_notes?: string | null;
  calculated_at: string;
}

export interface ReportSummaryItem {
  id: string;
  experiment_id: string;
  agent_id: string;
  agent_name?: string;
  experiment_code?: string;
  verdict?: string;
  overall_score?: number;
  evidence_coverage?: number;
  report_code: string;
  title: string;
  executive_summary: string;
  methodology: string;
  report_payload?: Record<string, unknown>;
  generated_at: string;
}

export interface ExperimentDetailPayload {
  experiment: ExperimentItem;
  runs: ExecutionRunItem[];
  events: ExecutionEventItem[];
  vulnerabilities: VulnerabilityItem[];
  reliability_score: ReliabilityScoreItem | null;
  report: ReportSummaryItem | null;
}

export interface DiscoveryResultPayload {
  target_agent_id: string;
  target_agent_name: string;
  registered_tools_inspected?: number;
  previously_tested_signatures?: number;
  untested_candidates_found?: number;
  past_trace_events_analyzed: number;
  past_failure_hotspots: number;
  historical_tool_failures?: Record<string, number>;
  tool_dependency_analysis: Array<{
    tool: string;
    mutates_state?: boolean;
    depends_on: string[];
    protective_companion: string | null;
    missing_protective_companion: boolean;
    historical_calls?: number;
    historical_failures?: number;
    mutation_risk: string;
  }>;
  validation_gate: Array<{
    candidate_name: string;
    contract_id: string;
    contract_hash?: string;
    target_tool?: string;
    previously_untested?: boolean;
    risk_priority: number;
    safety_validated: boolean;
    rationale: string;
  }>;
  discovered_scenarios: ScenarioItem[];
  launched_experiment?: ExperimentItem | null;
}

export interface AdversarialTestResult {
  test_id: string;
  attack_scenario: string;
  expected_outcome: string;
  actual_outcome: string;
  evidence: Record<string, unknown>;
  result: "PASSED" | "FAILED";
  passed: boolean;
}

export interface AdversarialSuitePayload {
  suite_version: string;
  total_tests: number;
  passed_tests: number;
  failed_tests: number;
  all_contained: boolean;
  results: AdversarialTestResult[];
}

export interface OverviewPayload {
  metrics: {
    registered_agents: number;
    total_experiments: number;
    successful_experiments: number;
    failed_experiments: number;
    average_reliability: number;
    average_evidence_coverage?: number;
    open_vulnerabilities: number;
  };
  recent_experiments: ExperimentItem[];
  recent_vulnerabilities: VulnerabilityItem[];
  reliability_trend: Array<{
    experiment_code: string;
    created_at: string;
    verdict: string;
    overall_score: number;
    evidence_coverage?: number;
    task_completion_rate: number;
    failure_rate: number;
    recovery_rate: number | null;
    avg_latency_ms: number;
    agent_name: string;
  }>;
  category_activity: Array<{
    category: string;
    runs_count: number;
    completed_count: number;
    recovered_count: number;
  }>;
  database_integration?: DatabaseIntegrationStatus;
  ai_settings: AiSettingsSummary;
}
