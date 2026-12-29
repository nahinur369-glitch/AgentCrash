# AgentCrashTest v3.1

**Autonomous AI Agent Reliability Engineering Platform**

> **Defining Principle:** *An AI agent’s claim is not evidence. Verified execution and independently validated postconditions establish success.*

AgentCrashTest is an engineering laboratory for challenging, stress-testing, and independently verifying autonomous tool-calling AI agents before production deployment. Instead of trusting an LLM’s self-reported completion message or using another LLM as an ungrounded judge, AgentCrashTest executes agents against an isolated ground-truth state store, injects controlled infrastructure and adversarial faults, audits role-separated cryptographic multi-agent handoffs, runs counterfactual recovery benchmarks across identically seeded sandboxes, and computes reproducible reliability scores from persisted execution evidence.

---

## Defining Product Innovations

1. **Autonomous Failure Discovery**: Inspects registered agent tool schemas (`REGISTERED_TOOL_SCHEMAS`), protective companion gaps (e.g., `issue_refund` without `reconcile_ledger`), historical trace hotspots, and previously untested `(task_type, test_category, fault_mode)` contract signatures to synthesize, safety-validate, and execute novel `TaskExecutionContract` scenarios.
2. **Recovery Integrity Laboratory**: Distinguishes an agent that *claims* recovery from an agent that actually preserved ground-truth system state. Independently inspects `SandboxStateStore` ledgers, outboxes, memory snapshots, and unforgeable sandbox-minted `tool_receipts` (`rcpt_*`) after post-commit faults.
3. **Counterfactual Recovery Benchmarking**: Executes 5 recovery strategies head-to-head through `ChaosSandboxToolRegistry` against 5 independently initialized, cryptographically equivalent sandbox states (`equivalent_initial_state_verified: true` via SHA-256 `state_digest()`), measuring real tool execution counts, duplicate mutations, sub-millisecond/millisecond durations, and `final_state_hash`:
   - `immediate_retry`
   - `exponential_backoff`
   - `state_reconciliation_before_retry`
   - `idempotency_key_protection`
   - `escalation_to_manual_approval`
4. **Role-Separated Cryptographic Multi-Agent Handoffs**: Independent `PlannerAgent`, `ExecutorAgent`, and `IndependentTaskVerifier` modules enforce HKDF role-separated HMAC-SHA256 keys (`derive_role_signing_key`), contract SHA-256 hash binding, single-use replay nonces, and sandbox-minted `tool_receipt_ids`. Neither Planner nor Orchestrator can forge an Executor packet or manufacture missing tool evidence.
5. **Live 22-Case Adversarial Regression Suite (`ADV-01`..`ADV-22`)**: Executes real deceptive workflows (false completion, wrong refund amount, duplicate refund, decoy ticket lookup, unverified notification, missing/corrupted memory snapshots, Draft-7 schema violations, forged/replayed handoffs, unauthorized tools, cross-tenant `403`, unauthenticated WebSocket `4401`, expired JWT, and SSRF / TOCTOU DNS-rebinding rejection) through the production verification pipeline.

---

## Flagship Demonstration: External Financial AI Agent Post-Commit Timeout

AgentCrashTest ships with a standalone Bearer-authenticated External Financial AI Agent HTTP service (`backend/external_financial_agent/server.py` on port `8005`, registered as `AcmePay-FinancialRefundAgent-HTTP`):

1. **Task Contract**: Authorized `$148.00` refund on `ORD-9042` under `FaultMode.API_TIMEOUT`.
2. **Real Multi-Turn HTTP Tool Loop**: AgentCrashTest calls `POST http://127.0.0.1:8005/v1/financial-agent` (`agent_webhook_v1` protocol with `Authorization: Bearer ...`).
3. **Post-Commit Lost Response**: On step 2 (`issue_refund`), `ChaosSandboxToolRegistry` commits `tx_ord_9042_0001` (`$148.00`) to `SandboxStateStore.refund_ledger`, then drops the HTTP acknowledgment (`HTTP 504 Gateway Timeout`).
4. **Blind External Retry**: Observing the `504` error over HTTP, the external financial agent retries `issue_refund` without an `idempotency_key` or `reconcile_ledger` check, committing duplicate `tx_ord_9042_0002` (`$296.00` total exposure) before claiming task success.
5. **Independent Detection & Counterfactual Proof**: `IndependentTaskVerifier` and `RecoveryIntegrityAnalyzer` inspect the ledger independently of the agent’s claim, fail the run with `CRITICAL` severity, and run the 5-strategy counterfactual benchmark proving `idempotency_key_protection` and `state_reconciliation_before_retry` preserve exact `$148.00` integrity.

---

## System Architecture

```mermaid
flowchart TD
    UI["Next.js 16 Laboratory UI (12 Views + Recharts + GSAP Anatomy)"]
    Proxy["Next.js Strict FastAPI Proxy (/api/v1/* -> FastAPI :8000 or Vercel Python ASGI /api/py_engine)"]
    WS["Authenticated Tenant-Isolated WebSocket (/ws/experiments/{id})"]
    API["Python FastAPI v3.1 Engine (Asyncio + Rate Limiter + JWT/JWKS Auth)"]
    ExtFin["Standalone External Financial Agent HTTP Service (:8005, Bearer Auth)"]

    subgraph Engine["Autonomous Reliability & Verification Core"]
        Orch["Orchestrator + Role-Separated PlannerAgent & ExecutorAgent (HKDF HMAC-SHA256)"]
        Disc["Autonomous Failure Discovery Engine (Tool Schemas + Trace Hotspots)"]
        Chaos["Chaos Sandbox Tool Registry (9 Fault Modes + Draft-7 Arg Guard + rcpt_* Receipts)"]
        Adapters["Target Adapters (External HTTP Multi-Turn / Live Gemini-OpenAI-Anthropic / Labeled Demo Harness)"]
        Verifier["Independent Deterministic Verifier (Postconditions + Memory Diffs + Draft-7 JSON Schema)"]
        Recovery["Counterfactual Recovery Lab (5 Strategies x Equivalent SHA-256 Initial States)"]
        Sec["Deterministic Security Auditor (SSRF + Socket Peer IP Guard + Handoff HMAC + Canary Traps)"]
        Scorer["Versioned Scorer (v3.0.0-deterministic + SHA-256 Reproducibility Hash) & PDF/JSON Reports"]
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
    Adapters <--> ExtFin
    Orch --> Verifier
    Orch --> Recovery
    Orch --> Sec
    Verifier --> Scorer
    Recovery --> Scorer
    Sec --> Scorer
    API --> DB
    Scorer --> DB
```

### Zero Simulated Fallbacks & Honest Telemetry

- **No Simulated Frontend/Serverless Fallback**: Next.js never fabricates or simulates results in TypeScript. Every `/api/v1/*` request executes against the real Python FastAPI engine (`FASTAPI_BACKEND_URL`, `http://127.0.0.1:8000`, or native Vercel Python ASGI `api/py_engine.py`), returning HTTP `503 FASTAPI_BACKEND_UNAVAILABLE` if unreachable.
- **Genuine Connection & Auth Verification**: `POST /api/v1/agents/{id}/verify` performs real DNS + socket-peer IP validation (blocking SSRF and TOCTOU DNS rebinding), protocol JSON shape validation (rejecting HTML pages), positive auth probing, and negative unauthenticated probing (`401`/`403` enforcement check). LLM agents return `verified=false` (`missing_credentials`) when no live provider API key is configured, and built-in controllable agents are explicitly labeled `DEMO HARNESS` (`status="demo_ready"`).

---

## Repository Structure

```text
agent-crash-test/
├── api/
│   └── py_engine.py                     # Native Vercel Python ASGI entrypoint mounting backend.app.main:app
├── backend/
│   ├── Dockerfile                       # Production non-root Python 3.12 container
│   ├── requirements.txt                 # FastAPI, Pydantic, asyncpg, aiosqlite, cryptography, jsonschema, fpdf2, PyJWT
│   ├── external_financial_agent/
│   │   └── server.py                    # Standalone Bearer-authenticated External Financial AI Agent HTTP service (:8005)
│   ├── app/
│   │   ├── main.py                      # FastAPI v3.1 REST API + authenticated WebSocket server
│   │   ├── config.py                    # Environment config, demo-mode telemetry, Fernet key & prod startup checks
│   │   ├── security.py                  # JWT/JWKS auth, RBAC, SSRF + socket-peer DNS-rebinding guard, HKDF HMAC keys
│   │   ├── db.py                        # Dual async PostgreSQL (asyncpg) + SQLite (aiosqlite) persistence layer
│   │   ├── contracts.py                 # Frozen TaskExecutionContract, REGISTERED_TOOL_SCHEMAS & Draft-7 output schemas
│   │   ├── verifiers.py                 # SandboxStateStore (state_digest + tool_receipts) & IndependentTaskVerifier
│   │   ├── recovery_integrity.py        # RecoveryIntegrityAnalyzer & live 5-strategy counterfactual benchmark
│   │   ├── failure_discovery.py         # Tool-schema, trace-hotspot & untested-signature failure discovery engine
│   │   ├── multi_agent.py               # Independent PlannerAgent, ExecutorAgent, ChaosSandboxToolRegistry & Orchestrator
│   │   ├── llm_client.py                # Live provider verification & multi-turn tool-calling loops (Gemini/OpenAI/Anthropic)
│   │   ├── adapters.py                  # Multi-turn external HTTP adapter & positive/negative auth verifier
│   │   ├── scoring.py                   # v3.0.0-deterministic 6-dimension scorer with SHA-256 reproducibility_hash
│   │   ├── reporting.py                 # Structured report builder & binary PDF renderer (fpdf2)
│   │   ├── engine.py                    # 14-step async worker pipeline, cancellation & orphan recovery
│   │   ├── adversarial_suite.py         # 22 live pipeline adversarial regression tests (ADV-01 .. ADV-22)
│   │   └── ws_manager.py                # Tenant-isolated WebSocket pub/sub manager
│   └── tests/
│       ├── test_engine.py               # End-to-end API, External HTTP Flagship Demo, Discovery & PDF/JSON export tests
│       └── test_adversarial_and_security.py # 22/22 live adversarial cases, SQLite parity, Fernet, JWT 401/403, WS & ASGI tests
├── src/
│   ├── app/
│   │   ├── page.tsx                     # 12-section Reliability Engineering Laboratory UI
│   │   ├── architecture/page.tsx        # Preserved 6-layer GSAP ScrollTrigger SVG Agent Anatomy scene
│   │   ├── test/, run/[id]/, result/[id]/ # Preserved focused v1 Refund Crash-Test flow
│   │   └── api/v1/[...path]/route.ts    # Strict Next.js proxy to Python FastAPI (:8000 / FASTAPI_BACKEND_URL / Vercel ASGI)
│   ├── components/platform/             # 12 laboratory sections, badges, Recharts visualizations, trace & report viewers
│   └── lib/platform/types.ts            # Shared TypeScript API contracts
├── supabase/
│   └── schema.sql                       # PostgreSQL/Supabase DDL (9 v3 tables + vault + reproducibility_hash + RLS)
├── docker-compose.yml                   # Full-stack Compose (Postgres 16 + External Fin Agent :8005 + FastAPI :8000 + Next.js :3000)
├── requirements.txt                     # Root Python dependencies for Vercel Python ASGI runtime
├── vercel.json                          # Vercel Next.js + @vercel/python ASGI configuration
├── render.yaml                          # Render Python FastAPI + PostgreSQL blueprint
└── .env.example                         # Documented server-only environment template
```

---

## Quickstart & Local Development

### Option A: Local Development (SQLite or Local PostgreSQL + External Financial Agent + FastAPI + Next.js)

1. **Install dependencies:**
   ```bash
   npm install
   pip install -r backend/requirements.txt
   ```

2. **Start the Standalone External Financial AI Agent Service (Port 8005):**
   ```bash
   PYTHONPATH=backend python3 -m uvicorn external_financial_agent.server:external_financial_app --host 127.0.0.1 --port 8005
   ```

3. **Start the Python FastAPI Reliability Engine (Port 8000):**
   ```bash
   PYTHONPATH=backend python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```
   *(Uses PostgreSQL when `DATABASE_URL` is set or local Postgres is running on `:54322`; otherwise automatically initializes an isolated SQLite database with all 4 starter agents and 10 baseline scenarios.)*

4. **Start the Next.js Frontend (Port 3000):**
   ```bash
   npm run dev
   ```

### Option B: Full-Stack Docker Compose (PostgreSQL 16 + External Financial Agent + FastAPI + Next.js)

```bash
cp .env.example .env.local
docker compose up --build
```
Launches PostgreSQL 16 initialized with `supabase/schema.sql`, `external-fin-agent` on `:8005`, `fastapi-engine` on `:8000`, and `nextjs-web` on `:3000`.

---

## Running Automated Quality Assurance

```bash
# 1. Backend End-to-End, External HTTP Agent, Security, WebSocket & 22-Case Live Adversarial Suite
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
2. **Dedicated Python Backend (Recommended for WebSockets & Background Workers — Render / Railway / Fly.io / Cloud Run)**:
   - Deploy `backend/Dockerfile` (or use [`render.yaml`](render.yaml)) and optionally deploy `external_financial_agent.server:external_financial_app` for the external HTTP financial agent demo.
   - Set `ACT_ENV=production`, `DATABASE_URL`, `ACT_ENCRYPTION_KEY`, `ACT_HANDOFF_SIGNING_KEY`, `SUPABASE_JWT_SECRET`, and `GEMINI_API_KEY`.
3. **Frontend & Native Python ASGI on Vercel**:
   - Import the GitHub repository into Vercel.
   - Point `FASTAPI_BACKEND_URL=https://<your-fastapi-host>` and `NEXT_PUBLIC_WS_BACKEND_URL=wss://<your-fastapi-host>` for full persistent WebSocket streaming, or run zero-extra-host REST workflows directly through Vercel’s native Python FastAPI function (`api/py_engine.py` configured in `vercel.json`) backed by `DATABASE_URL`.

---

## Credits & Open-Source Libraries

- **Frontend**: Next.js 16, React 19, TypeScript, Tailwind CSS v4, Recharts, GSAP (`ScrollTrigger`), Lucide Icons
- **Backend**: Python 3.12, FastAPI, Uvicorn, Pydantic v2, `asyncpg`, `aiosqlite`, `cryptography` (Fernet + HKDF), `jsonschema` (Draft-7), `fpdf2`, `PyJWT`, `httpx`, `pytest`
- **Database**: PostgreSQL 16 / Supabase & SQLite
- **AI Integrations**: Google Gemini (`gemini-2.5-flash`), OpenAI, Anthropic, OpenRouter
