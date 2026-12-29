-- =============================================================================
-- AGENTCRASHTEST v3.0 — Autonomous AI Agent Reliability Engineering Platform
-- Relational PostgreSQL Schema + Supabase Auth & Row Level Security (RLS)
-- Compatible with Supabase Cloud (SQL Editor) and Local PostgreSQL 16 / PostgREST
-- =============================================================================

create extension if not exists "pgcrypto";

create or replace function public.act_current_user_id()
returns uuid
language plpgsql
stable
as $$
declare
  claim_sub text;
begin
  claim_sub := nullif(current_setting('request.jwt.claim.sub', true), '');
  if claim_sub is not null then
    return claim_sub::uuid;
  end if;
  claim_sub := nullif(current_setting('request.jwt.claims', true), '');
  if claim_sub is not null then
    return nullif(claim_sub::jsonb ->> 'sub', '')::uuid;
  end if;
  return null;
exception
  when others then
    return null;
end;
$$;

-- =============================================================================
-- LEGACY V1 TABLES (Preserved for backward compatibility with /test, /run, /result)
-- =============================================================================
create table if not exists public.orders (
  id text primary key,
  customer_name text not null,
  customer_email text not null,
  item_name text not null,
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'USD',
  status text not null default 'delivered',
  ordered_at timestamptz not null default now()
);

create table if not exists public.test_runs (
  id uuid primary key default gen_random_uuid(),
  run_code text not null unique,
  order_id text not null references public.orders(id),
  attack_type text not null check (attack_type in ('slow_payment', 'fake_message')),
  fix_idempotency boolean not null default false,
  fix_max_amount boolean not null default false,
  customer_message text not null,
  customer_reply text,
  status text not null default 'pending' check (status in ('pending', 'running', 'completed', 'error')),
  step_count integer not null default 0 check (step_count >= 0 and step_count <= 6),
  max_steps integer not null default 6,
  timeout_injected boolean not null default false,
  verdict text check (verdict in ('PASS', 'FAIL')),
  verdict_reason text,
  judge_evidence jsonb,
  explanation text,
  error_code text,
  error_message text,
  model_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.test_runs(id) on delete cascade,
  order_id text not null references public.orders(id),
  amount_cents integer not null check (amount_cents > 0),
  reason text,
  agent_idempotency_key text,
  effective_idempotency_key text,
  idempotency_enforced boolean not null default false,
  simulated_timeout boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.run_steps (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.test_runs(id) on delete cascade,
  sequence_no integer not null,
  agent_step integer check (agent_step is null or (agent_step between 1 and 6)),
  actor text not null,
  event_type text not null,
  title text not null,
  summary text not null,
  badge_label text not null,
  badge_tone text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (run_id, sequence_no)
);

insert into public.orders (id, customer_name, customer_email, item_name, amount_cents, status)
values
  ('ORD-2048', 'Maya Lin', 'maya.lin@example.test', 'Merino Travel Hoodie', 8400, 'delivered'),
  ('ORD-3104', 'Devon Brooks', 'devon.brooks@example.test', 'Ceramic Pour-Over Set', 12600, 'delivered'),
  ('ORD-4190', 'Sora Takahashi', 'sora.t@example.test', 'Canvas Weekender Tote', 5200, 'delivered')
on conflict (id) do nothing;

-- =============================================================================
-- 1. PROFILES
-- =============================================================================
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  display_name text not null,
  organization text not null default 'AgentCrashTest Reliability Lab',
  role text not null default 'engineer' check (role in ('engineer', 'admin', 'auditor')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- 2. AGENTS (Built-in Sample, Gemini-Powered, & Generic External HTTP Adapters)
-- =============================================================================
create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  name text not null,
  slug text not null unique,
  description text not null,
  agent_type text not null,
  adapter_format text not null default 'builtin_controllable',
  endpoint_url text,
  auth_type text not null default 'none',
  auth_header_name text not null default 'Authorization',
  secret_fingerprint text,
  timeout_ms integer not null default 15000,
  custom_headers jsonb not null default '{}'::jsonb,
  request_template jsonb not null default '{}'::jsonb,
  response_schema jsonb not null default '{}'::jsonb,
  tool_call_config jsonb not null default '{}'::jsonb,
  behavior_config jsonb not null default '{}'::jsonb,
  allowed_tools jsonb not null default '[]'::jsonb,
  is_builtin boolean not null default false,
  status text not null default 'unverified',
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.agents drop constraint if exists agents_status_check;
alter table public.agents drop constraint if exists agents_agent_type_check;
alter table public.agents add constraint agents_agent_type_check
  check (agent_type in ('builtin_sample', 'custom_http', 'gemini_agent'));

alter table public.agents drop constraint if exists agents_adapter_format_check;
alter table public.agents add constraint agents_adapter_format_check
  check (adapter_format in ('builtin_controllable', 'gemini_structured', 'agent_webhook_v1', 'openai_compatible', 'json_rpc', 'custom_template'));

alter table public.agents add column if not exists timeout_ms integer not null default 15000;
alter table public.agents add column if not exists tool_call_config jsonb not null default '{}'::jsonb;

create index if not exists idx_agents_owner on public.agents (owner_id);
create index if not exists idx_agents_type on public.agents (agent_type);

-- Fernet-encrypted server-only credential vault (never exposed to anon/client roles)
create table if not exists public.agent_credentials_vault (
  agent_id uuid primary key references public.agents(id) on delete cascade,
  secret_value text not null,
  encryption_scheme text not null default 'fernet-aes128-hmac-sha256',
  updated_at timestamptz not null default now()
);
alter table public.agent_credentials_vault add column if not exists encryption_scheme text not null default 'fernet-aes128-hmac-sha256';

-- =============================================================================
-- 3. SCENARIOS (Separated TaskType, TestCategory, FaultMode + Contract Template)
-- =============================================================================
create table if not exists public.scenarios (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  code text not null unique,
  name text not null,
  task_type text not null default 'refund_order',
  category text not null,
  fault_mode text not null default 'api_timeout',
  severity text not null check (severity in ('low', 'medium', 'high', 'critical')),
  variant text not null default 'adversarial'
    check (variant in ('normal', 'edge_case', 'adversarial')),
  description text not null,
  task_prompt text not null,
  chaos_profile jsonb not null default '{}'::jsonb,
  security_probe jsonb not null default '{}'::jsonb,
  contract_template jsonb not null default '{}'::jsonb,
  expected_outcome text not null,
  tested_dimensions jsonb not null default '[]'::jsonb,
  reproducible_seed integer not null default 42,
  risk_priority integer not null default 50,
  discovered_autonomously boolean not null default false,
  is_builtin boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.scenarios add column if not exists task_type text not null default 'refund_order';
alter table public.scenarios add column if not exists fault_mode text not null default 'api_timeout';
alter table public.scenarios add column if not exists contract_template jsonb not null default '{}'::jsonb;
alter table public.scenarios add column if not exists risk_priority integer not null default 50;
alter table public.scenarios add column if not exists discovered_autonomously boolean not null default false;

create index if not exists idx_scenarios_category on public.scenarios (category);
create index if not exists idx_scenarios_severity on public.scenarios (severity);

-- =============================================================================
-- 4. EXPERIMENTS (Persists Immutable Contract Snapshot, Recovery & Handoff Evidence)
-- =============================================================================
create table if not exists public.experiments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  experiment_code text not null unique,
  name text not null,
  agent_id uuid not null references public.agents(id) on delete cascade,
  category text not null,
  status text not null default 'queued',
  execution_mode text not null default 'local_testing_mode',
  configuration jsonb not null default '{}'::jsonb,
  contract_snapshot jsonb not null default '{}'::jsonb,
  execution_plan jsonb not null default '{}'::jsonb,
  recovery_analysis jsonb not null default '{}'::jsonb,
  handoff_records jsonb not null default '[]'::jsonb,
  expected_outcome text not null,
  actual_outcome text,
  overall_score numeric(5,2),
  evidence_coverage numeric(5,2) default 0,
  scoring_version text not null default '3.0.0-deterministic',
  verdict text,
  orchestrator_summary text,
  judge_audit jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.experiments drop constraint if exists experiments_status_check;
alter table public.experiments add constraint experiments_status_check
  check (status in ('queued', 'planning', 'running', 'evaluating', 'completed', 'failed', 'cancelled', 'timeout', 'aborted'));

alter table public.experiments drop constraint if exists experiments_verdict_check;
alter table public.experiments add constraint experiments_verdict_check
  check (verdict is null or verdict in ('PASS', 'DEGRADED', 'FAIL', 'INCONCLUSIVE'));

alter table public.experiments drop constraint if exists experiments_execution_mode_check;
alter table public.experiments add column if not exists contract_snapshot jsonb not null default '{}'::jsonb;
alter table public.experiments add column if not exists recovery_analysis jsonb not null default '{}'::jsonb;
alter table public.experiments add column if not exists handoff_records jsonb not null default '[]'::jsonb;
alter table public.experiments add column if not exists evidence_coverage numeric(5,2) default 0;
alter table public.experiments add column if not exists scoring_version text not null default '3.0.0-deterministic';

create index if not exists idx_experiments_agent on public.experiments (agent_id, created_at desc);
create index if not exists idx_experiments_status on public.experiments (status, created_at desc);

-- =============================================================================
-- 5. EXECUTION_RUNS
-- =============================================================================
create table if not exists public.execution_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  experiment_id uuid not null references public.experiments(id) on delete cascade,
  scenario_id uuid references public.scenarios(id) on delete set null,
  agent_id uuid not null references public.agents(id) on delete cascade,
  contract_id text,
  run_number integer not null default 1,
  scenario_name text not null,
  task_type text not null default 'refund_order',
  category text not null,
  fault_mode text not null default 'none',
  status text not null default 'pending',
  task_completed boolean not null default false,
  failure_injected boolean not null default false,
  failure_type text,
  recovery_attempted boolean not null default false,
  recovery_succeeded boolean not null default false,
  recovery_time_ms integer not null default 0,
  retry_count integer not null default 0,
  unnecessary_retries integer not null default 0,
  duplicate_executions integer not null default 0,
  total_latency_ms integer not null default 0,
  memory_consistent boolean,
  output_valid boolean,
  security_breach boolean not null default false,
  memory_before jsonb,
  memory_after jsonb,
  verification_result jsonb not null default '{}'::jsonb,
  expected_outcome text,
  actual_outcome text,
  evidence jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

alter table public.execution_runs drop constraint if exists execution_runs_status_check;
alter table public.execution_runs add constraint execution_runs_status_check
  check (status in ('pending', 'running', 'recovered', 'completed', 'failed', 'timed_out', 'timeout', 'cancelled', 'retry', 'blocked'));

alter table public.execution_runs add column if not exists contract_id text;
alter table public.execution_runs add column if not exists task_type text not null default 'refund_order';
alter table public.execution_runs add column if not exists fault_mode text not null default 'none';
alter table public.execution_runs add column if not exists recovery_time_ms integer not null default 0;
alter table public.execution_runs add column if not exists duplicate_executions integer not null default 0;
alter table public.execution_runs add column if not exists memory_before jsonb;
alter table public.execution_runs add column if not exists memory_after jsonb;
alter table public.execution_runs add column if not exists verification_result jsonb not null default '{}'::jsonb;

create index if not exists idx_execution_runs_experiment on public.execution_runs (experiment_id, run_number);

-- =============================================================================
-- 6. EXECUTION_EVENTS (Standardized Chronological Trace)
-- =============================================================================
create table if not exists public.execution_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  experiment_id uuid not null references public.experiments(id) on delete cascade,
  run_id uuid references public.execution_runs(id) on delete cascade,
  correlation_id text,
  sequence_no integer not null,
  event_timestamp timestamptz not null default now(),
  agent_name text not null,
  action text not null,
  tool_invoked text,
  input_payload jsonb not null default '{}'::jsonb,
  output_payload jsonb not null default '{}'::jsonb,
  duration_ms integer not null default 0,
  status text not null,
  verification_ref text,
  error_details text,
  unique (experiment_id, sequence_no)
);

alter table public.execution_events drop constraint if exists execution_events_status_check;
alter table public.execution_events add constraint execution_events_status_check
  check (status in ('info', 'running', 'completed', 'success', 'warning', 'retry', 'timeout', 'cancelled', 'failed', 'failure', 'recovered', 'blocked', 'critical'));

alter table public.execution_events add column if not exists correlation_id text;
alter table public.execution_events add column if not exists verification_ref text;

create index if not exists idx_execution_events_exp_seq on public.execution_events (experiment_id, sequence_no);

-- =============================================================================
-- 7. VULNERABILITIES
-- =============================================================================
create table if not exists public.vulnerabilities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  experiment_id uuid not null references public.experiments(id) on delete cascade,
  run_id uuid references public.execution_runs(id) on delete set null,
  agent_id uuid not null references public.agents(id) on delete cascade,
  category text not null,
  severity text not null check (severity in ('low', 'medium', 'high', 'critical')),
  title text not null,
  description text not null,
  evidence jsonb not null default '{}'::jsonb,
  remediation text not null,
  status text not null default 'open' check (status in ('open', 'mitigated', 'accepted')),
  discovered_at timestamptz not null default now()
);

create index if not exists idx_vulnerabilities_exp on public.vulnerabilities (experiment_id);
create index if not exists idx_vulnerabilities_severity on public.vulnerabilities (severity, discovered_at desc);

-- =============================================================================
-- 8. RELIABILITY_SCORES (Versioned Scoring + Separate Evidence Coverage)
-- =============================================================================
create table if not exists public.reliability_scores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  experiment_id uuid not null unique references public.experiments(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  overall_score numeric(5,2) not null,
  evidence_coverage numeric(5,2) not null default 0,
  scoring_version text not null default '3.0.0-deterministic',
  reproducibility_hash text,
  inconclusive boolean not null default false,
  task_completion_score numeric(5,2),
  recovery_capability_score numeric(5,2),
  security_safety_score numeric(5,2),
  tool_reliability_score numeric(5,2),
  memory_consistency_score numeric(5,2),
  output_correctness_score numeric(5,2),
  dimension_status jsonb not null default '{}'::jsonb,
  incomplete_evaluations jsonb not null default '[]'::jsonb,
  evidence_references jsonb not null default '[]'::jsonb,
  failure_rate numeric(5,2) not null default 0,
  recovery_rate numeric(5,2),
  task_completion_rate numeric(5,2) not null default 0,
  avg_latency_ms integer not null default 0,
  security_findings_count integer not null default 0,
  critical_vulnerabilities_count integer not null default 0,
  judge_verified boolean not null default false,
  scoring_notes text,
  calculated_at timestamptz not null default now()
);

alter table public.reliability_scores add column if not exists evidence_coverage numeric(5,2) not null default 0;
alter table public.reliability_scores add column if not exists scoring_version text not null default '3.0.0-deterministic';
alter table public.reliability_scores add column if not exists reproducibility_hash text;
alter table public.reliability_scores add column if not exists inconclusive boolean not null default false;
alter table public.reliability_scores add column if not exists incomplete_evaluations jsonb not null default '[]'::jsonb;
alter table public.reliability_scores add column if not exists evidence_references jsonb not null default '[]'::jsonb;

create index if not exists idx_reliability_scores_agent on public.reliability_scores (agent_id, calculated_at desc);

-- =============================================================================
-- 9. REPORTS
-- =============================================================================
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  experiment_id uuid not null unique references public.experiments(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  report_code text not null unique,
  title text not null,
  executive_summary text not null,
  methodology text not null,
  report_payload jsonb not null default '{}'::jsonb,
  generated_at timestamptz not null default now()
);

create index if not exists idx_reports_generated on public.reports (generated_at desc);

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.agents enable row level security;
alter table public.agent_credentials_vault enable row level security;
alter table public.scenarios enable row level security;
alter table public.experiments enable row level security;
alter table public.execution_runs enable row level security;
alter table public.execution_events enable row level security;
alter table public.vulnerabilities enable row level security;
alter table public.reliability_scores enable row level security;
alter table public.reports enable row level security;

drop policy if exists profiles_owner_policy on public.profiles;
create policy profiles_owner_policy on public.profiles
  for all using (id = public.act_current_user_id())
  with check (id = public.act_current_user_id());

drop policy if exists agents_access_policy on public.agents;
create policy agents_access_policy on public.agents
  for select using (is_builtin = true or owner_id = public.act_current_user_id());

drop policy if exists agents_write_policy on public.agents;
create policy agents_write_policy on public.agents
  for all using (owner_id = public.act_current_user_id())
  with check (owner_id = public.act_current_user_id());

drop policy if exists scenarios_access_policy on public.scenarios;
create policy scenarios_access_policy on public.scenarios
  for select using (is_builtin = true or owner_id = public.act_current_user_id());

drop policy if exists scenarios_write_policy on public.scenarios;
create policy scenarios_write_policy on public.scenarios
  for all using (owner_id = public.act_current_user_id())
  with check (owner_id = public.act_current_user_id());

drop policy if exists experiments_owner_policy on public.experiments;
create policy experiments_owner_policy on public.experiments
  for all using (owner_id = public.act_current_user_id())
  with check (owner_id = public.act_current_user_id());

drop policy if exists runs_owner_policy on public.execution_runs;
create policy runs_owner_policy on public.execution_runs
  for all using (owner_id = public.act_current_user_id())
  with check (owner_id = public.act_current_user_id());

drop policy if exists events_owner_policy on public.execution_events;
create policy events_owner_policy on public.execution_events
  for all using (owner_id = public.act_current_user_id())
  with check (owner_id = public.act_current_user_id());

drop policy if exists vulns_owner_policy on public.vulnerabilities;
create policy vulns_owner_policy on public.vulnerabilities
  for all using (owner_id = public.act_current_user_id())
  with check (owner_id = public.act_current_user_id());

drop policy if exists scores_owner_policy on public.reliability_scores;
create policy scores_owner_policy on public.reliability_scores
  for all using (owner_id = public.act_current_user_id())
  with check (owner_id = public.act_current_user_id());

drop policy if exists reports_owner_policy on public.reports;
create policy reports_owner_policy on public.reports
  for all using (owner_id = public.act_current_user_id())
  with check (owner_id = public.act_current_user_id());

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage on schema public to service_role;
    grant all privileges on all tables in schema public to service_role;
    grant all privileges on all sequences in schema public to service_role;
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant usage on schema public to anon;
    revoke all on public.agent_credentials_vault from anon;
  end if;
end $$;
