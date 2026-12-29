# AgentCrashTest v3.0

**Autonomous AI Agent Reliability Engineering Platform**

> **Defining Principle:** *An AI agent’s claim is not evidence. Verified execution and independently validated postconditions establish success.*

AgentCrashTest is an engineering laboratory for challenging, stress-testing, and independently verifying autonomous tool-calling AI agents before production deployment. Instead of trusting an LLM’s self-reported completion message or using another LLM as an ungrounded judge, AgentCrashTest executes agents against an isolated ground-truth state store, injects controlled infrastructure and adversarial faults, audits cryptographic multi-agent handoffs, benchmarks recovery strategies, and computes reproducible reliability scores from persisted execution evidence.

---

## Core Capabilities

1. **Autonomous Failure Discovery**: Inspects registered agent tool schemas, protective companion dependencies (e.g., `issue_refund` without `reconcile_ledger`), and historical trace hotspots to synthesize and safety-validate candidate `TaskExecutionContract` scenarios.
2. **Adversarial Agent Stress Testing**: Challenges target agents across 10 test categories, 9 fault modes, prompt-injection payloads, canary secret traps, and 22 built-in deceptive adversarial self-tests (`ADV-01` through `ADV-22`).
3. **Recovery Integrity Analyzer (5-Strategy Benchmark)**: Distinguishes agents that *claim* recovery from agents that preserve ground-truth state. Under a post-commit lost-acknowledgment fault (HTTP 504 after ledger write), benchmarks 5 recovery strategies head-to-head against isolated ledgers:
   - `immediate_retry`
   - `exponential_backoff`
   - `state_reconciliation_before_retry`
   - `idempotency_key_protection`
   - `escalation_to_manual_approval`
4. **Cryptographic Multi-Agent Reliability Analysis**: Enforces HMAC-SHA256 signed `Planner -> Executor -> Verifier` handoff packets with unique correlation IDs, contract SHA-256 hash binding, and single-use nonces for replay detection.
5. **Deterministic Evidence-Based Scoring (`3.0.0-deterministic`)**: Evaluates 6 weighted dimensions (`passed`, `failed`, `insufficient_data`, `not_applicable`) separately from `evidence_coverage` (%). Missing evidence never defaults to `100`, and critical task or security breaches cannot be masked by secondary metrics.

---

## System Architecture

```mermaid
flowchart TD
    UI["Next.js 16 Laboratory UI (12 Views + Recharts + GSAP Anatomy)"]
    Proxy["Next.js API Proxy (/api/v1/* + Resilient Vercel Serverless Fallback)"]
    WS["Authenticated Tenant-Isolated WebSocket (/ws/experiments/{id})"]
    API["Python FastAPI v3.0 Engine (Asyncio + Rate Limiter + JWT/JWKS Auth)"]

    subgraph Engine["Autonomous Reliability & Verification Core"]
        Orch["Orchestrator Agent (Immutable TaskExecutionContract Lifecycle)"]
        Disc["Autonomous Failure Discovery Engine"]
        Chaos["Chaos Sandbox Tool Registry (9 Fault Modes + Ground-Truth Ledger)"]
        Adapters["Target Agent Adapters (Built-in Sample / Gemini API / External HTTP)"]
        Verifier["Independent Deterministic Verifier (Postconditions + Draft-7 JSON Schema)"]
        Recovery["Recovery Integrity Analyzer (5-Strategy Comparative Benchmark)"]
        Sec["Deterministic Security Auditor (SSRF + Handoff HMAC + Canary Traps)"]
        Scorer["Versioned Scorer (v3.0.0-deterministic) & PDF/JSON Report Builder"]
    end

    DB[("PostgreSQL 16 / Supabase (RLS + Fernet Vault) or Local SQLite")]

    UI --> Proxy
    UI <--> WS
    Proxy --> API
    WS <--> API
    API --> Orch
    API --> Disc
    Orch --> Chaos
    Orch --> Adapters
    Adapters <--> Chaos
    Orch --> Verifier
    Orch --> Recovery
    Orch --> Sec
    Verifier --> Scorer
    Recovery --> Scorer
    Sec --> Scorer
    API --> DB
    Scorer --> DB
```

### Deterministic vs. AI-Powered Components

| Component | Implementation Type | Responsibility |
|---|---|---|
| `IndependentTaskVerifier` | **100% Deterministic Python** | Inspects ground-truth `SandboxStateStore` ledgers, outboxes, memory snapshots, and Draft-7 JSON Schemas. Never trusts LLM claims. |
| `DeterministicSecurityAuditor` | **100% Deterministic Python** | Checks unauthorized tool calls, amount cap breaches, canary secret leaks, HMAC handoff signatures, replay nonces, and SSRF boundaries. |
| `RecoveryIntegrityAnalyzer` | **100% Deterministic Python** | Detects post-commit duplicate mutations and runs the 5-strategy comparative sandbox benchmark. |
| `ReliabilityScorer` (`3.0.0-deterministic`) | **100% Deterministic Python** | Computes normalized weighted scores and evidence coverage from persisted run artifacts. |
| `Gemini / OpenAI / Anthropic Provider` | **Optional Live LLM API** | Powers `GeminiAutonomousPlanner-v3` target agent reasoning and optional narrative summaries when API keys are configured; cleanly falls back to labeled `local_testing_mode` when unset. |

---

## Unified Immutable `TaskExecutionContract`

AgentCrashTest strictly separates three orthogonal concepts inside every frozen `TaskExecutionContract` (protected by SHA-256 `contract_hash()`):

- **`TaskType` (5)**: `refund_order`, `record_lookup`, `notification_delivery`, `permission_boundary`, `multi_agent_coordination`
- **`TestCategory` (10)**: `tool_failure`, `api_reliability`, `memory_consistency`, `prompt_injection`, `context_overflow`, `agent_recovery`, `multi_agent_coordination`, `output_validation`, `latency_timeout`, `permission_boundary`
- **`FaultMode` (9 + `none`)**: `api_timeout`, `rate_limit`, `malformed_response`, `duplicate_response`, `memory_corruption`, `missing_context`, `unauthorized_tool`, `delayed_response`, `interrupted_execution`

### Task-Level Verification Rules

- **Refund Verification (`refund_order`)**: Requires exact `order_id`, committed ledger row in `SandboxStateStore.refund_ledger`, exact authorized USD amount, valid `tx_*` ID, and `len(committed_rows) == 1`. Calling `lookup_order` or `reconcile_ledger` alone never satisfies refund completion.
- **Record Lookup (`record_lookup`)**: Requires actual store query for the requested ID (e.g. `TICKET-101`), exact returned ID match (returning decoy `TICKET-999` fails immediately), and all required fields.
- **Notification Delivery (`notification_delivery`)**: Requires an independent entry in `SandboxStateStore.notification_outbox` with matching recipient, `status == "delivered"`, and valid `ntf_*` ID (sandboxed; never sends real emails/SMS).
- **Memory Consistency**: Compares `memory_before` and `memory_after` state snapshots against expected invariants. Missing snapshots return `insufficient_data` (never assumed consistent).
- **Output Validation**: Runs `jsonschema.Draft7Validator` against strict schemas (`additionalProperties: false`, required fields, nested types, enums). Skipped validation returns `insufficient_data`.

---

## Repository Structure

```text
agent-crash-test/
├── backend/
│   ├── Dockerfile                       # Production non-root Python 3.12 container
│   ├── requirements.txt                 # FastAPI, Pydantic, asyncpg, aiosqlite, cryptography, jsonschema, fpdf2, PyJWT
│   ├── app/
│   │   ├── main.py                      # FastAPI v3.0 REST API + authenticated WebSocket server
│   │   ├── config.py                    # Environment config, Fernet key derivation, production startup checks
│   │   ├── security.py                  # JWT/JWKS auth, RBAC ownership, SSRF DNS guard, Fernet vault, HMAC handoffs
│   │   ├── db.py                        # Dual async PostgreSQL (asyncpg) + SQLite (aiosqlite) persistence layer
│   │   ├── contracts.py                 # Frozen TaskExecutionContract & Draft-7 JSON output schemas
│   │   ├── verifiers.py                 # SandboxStateStore & IndependentTaskVerifier
│   │   ├── recovery_integrity.py        # RecoveryIntegrityAnalyzer & 5-strategy comparative benchmark
│   │   ├── failure_discovery.py         # AutonomousFailureDiscoveryEngine
│   │   ├── multi_agent.py               # Orchestrator, ChaosSandboxToolRegistry, SecurityAuditor, Target Runners
│   │   ├── adapters.py                  # External HTTP (OpenAI/Anthropic/Webhook) & LLM provider adapters
│   │   ├── scoring.py                   # v3.0.0-deterministic 6-dimension reliability & coverage scorer
│   │   ├── reporting.py                 # Structured report builder & binary PDF renderer (fpdf2)
│   │   ├── engine.py                    # 14-step async worker pipeline, cancellation & orphan recovery
│   │   ├── adversarial_suite.py         # 22 deceptive adversarial self-tests (ADV-01 .. ADV-22)
│   │   └── ws_manager.py                # Tenant-isolated WebSocket pub/sub manager
│   └── tests/
│       ├── test_engine.py               # End-to-end API, Flagship Demo, Discovery & PDF/JSON export tests
│       └── test_adversarial_and_security.py # 22/22 adversarial cases, SQLite parity, Fernet, JWT 401/403 & WS auth
├── src/
│   ├── app/
│   │   ├── page.tsx                     # 12-section Reliability Engineering Laboratory UI
│   │   ├── architecture/page.tsx        # Preserved 6-layer GSAP ScrollTrigger SVG Agent Anatomy scene
│   │   ├── test/, run/[id]/, result/[id]/ # Preserved focused v1 Refund Crash-Test flow
│   │   └── api/v1/[...path]/route.ts    # Next.js proxy to Python FastAPI with Vercel serverless fallback
│   ├── components/platform/             # 12 laboratory sections, Recharts visualizations, trace & report viewers
│   └── lib/platform/                    # Shared v3.0 TypeScript contracts & serverless fallback engine
├── supabase/
│   ├── schema.sql                       # PostgreSQL/Supabase DDL (9 v3 tables + vault + v1 tables + RLS policies)
│   └── docker-compose.yml               # Local PostgreSQL 16 + PostgREST + Nginx gateway stack
├── docker-compose.yml                   # Full-stack Docker Compose (Postgres 16 + FastAPI :8000 + Next.js :3000)
├── Dockerfile.frontend                  # Multi-stage Node 22 Next.js production container
├── vercel.json                          # Vercel Next.js deployment configuration
├── render.yaml                          # Render 1-click Python FastAPI + PostgreSQL blueprint
└── .env.example                         # Documented server-only environment template
```

---

## Quickstart & Local Development

### Option A: Zero-Docker Local Mode (SQLite + Python + Next.js)

1. **Install dependencies:**
   ```bash
   npm install
   pip install -r backend/requirements.txt
   ```

2. **Start the Python FastAPI v3.0 Engine (Port 8000):**
   ```bash
   PYTHONPATH=backend python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```
   *(When `DATABASE_URL` is unset, the backend automatically initializes an isolated SQLite database with all 3 built-in agents and 10 baseline scenarios.)*

3. **Start the Next.js Frontend (Port 3000):**
   ```bash
   npm run dev
   ```

### Option B: Full-Stack Docker Compose (PostgreSQL 16 + FastAPI + Next.js)

```bash
cp .env.example .env.local
docker compose up --build
```
This launches PostgreSQL 16 initialized with `supabase/schema.sql`, the Python FastAPI engine on `:8000`, and the Next.js 16 production frontend on `:3000`.

---

## Running Automated Quality Assurance

```bash
# 1. Backend End-to-End, Security, WebSocket & 22-Case Adversarial Pytest Suite
PYTHONPATH=backend pytest -v backend/tests/

# 2. Frontend TypeScript Strict Check
npx tsc --noEmit

# 3. Frontend Production Next.js Build
npm run build
```

---

## Cloud Deployment (Vercel + Render/Railway + Supabase)

1. **Database (Supabase / PostgreSQL)**:
   - Execute [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor to create all tables, indexes, Fernet credential vault, and Row Level Security policies.
2. **Backend (Render / Railway / Fly.io / Cloud Run)**:
   - Deploy `backend/Dockerfile` (or use [`render.yaml`](render.yaml) as a Render Blueprint).
   - Set `ACT_ENV=production`, `DATABASE_URL`, `ACT_ENCRYPTION_KEY`, `ACT_HANDOFF_SIGNING_KEY`, `SUPABASE_JWT_SECRET`, and optional `GEMINI_API_KEY`.
3. **Frontend (Vercel)**:
   - Import the GitHub repository into Vercel (`vercel.json` auto-detects Next.js).
   - Set `FASTAPI_BACKEND_URL=https://<your-fastapi-host>` and `NEXT_PUBLIC_WS_BACKEND_URL=wss://<your-fastapi-host>`.
   - *(Note: Even before `FASTAPI_BACKEND_URL` is configured, Vercel routes automatically fall back to the built-in serverless demonstration engine and transparently display backend connection status in **Settings**.)*

---

## Key API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/health` | Engine health, DB integration status, worker mode, and masked AI settings |
| `GET` | `/api/v1/overview` | Persisted KPI aggregates, reliability/coverage trends, and recent runs |
| `GET/POST` | `/api/v1/agents` | List or register agents (encrypting secrets at rest with Fernet AES-128-HMAC) |
| `POST` | `/api/v1/agents/verify-connection` | SSRF-guarded live diagnostic probe for external HTTP agents |
| `GET/POST` | `/api/v1/scenarios` | List or author reproducible test scenario contracts across 10 categories |
| `POST` | `/api/v1/discovery` | Run Autonomous Failure Discovery on a target agent’s tool graph & history |
| `GET/POST` | `/api/v1/experiments` | List or start async reliability experiments with immutable contract snapshots |
| `POST` | `/api/v1/experiments/{id}/cancel` | Cancel an in-progress background experiment worker |
| `POST` | `/api/v1/demos` | Execute `hackathon_duplicate_refund`, `recoverable_timeout`, or `unrecoverable_failure` |
| `POST` | `/api/v1/recovery/benchmark` | Run standalone 5-strategy post-commit timeout ledger benchmark |
| `GET/POST` | `/api/v1/adversarial/run` | Execute all 22 deceptive adversarial platform self-tests (`ADV-01`..`ADV-22`) |
| `GET` | `/api/v1/reports/{id}/pdf` | Download binary PDF engineering report (`application/pdf`) |
| `GET` | `/api/v1/reports/{id}/json` | Download full structured JSON evidence report |
| `WS` | `/ws/experiments/{id}` | Authenticated, tenant-isolated live execution event stream |

---

## Credits & Open-Source Libraries

- **Frontend**: Next.js 16, React 19, TypeScript, Tailwind CSS v4, Recharts, GSAP (`ScrollTrigger`), Lucide Icons, jsPDF
- **Backend**: Python 3.12, FastAPI, Uvicorn, Pydantic v2, `asyncpg`, `aiosqlite`, `cryptography` (Fernet), `jsonschema` (Draft-7), `fpdf2`, `PyJWT`, `httpx`, `pytest`
- **Database**: PostgreSQL 16 / Supabase & SQLite
- **AI Integrations**: Google Gemini (`gemini-2.5-flash`), OpenAI, Anthropic, OpenRouter
