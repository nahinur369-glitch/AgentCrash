from __future__ import annotations

import os
import re
from contextlib import asynccontextmanager
from typing import Any, Dict, Optional

from fastapi import (
    FastAPI,
    HTTPException,
    Query,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.middleware.cors import CORSMiddleware

from .adapters import verify_custom_agent_connection
from .adversarial_suite import run_all_22_adversarial_tests
from .config import CONFIG, RUNTIME_AI
from .db import DB
from .engine import (
    cancel_running_experiment,
    create_experiment_with_contracts,
    execute_experiment_pipeline,
    launch_background_experiment_worker,
)
from .failure_discovery import FAILURE_DISCOVERY_ENGINE
from .llm_client import AI_CLIENT
from .recovery_integrity import RECOVERY_ANALYZER
from .reporting import render_report_pdf_bytes
from .schemas import (
    AgentConnectionVerifyRequest,
    AgentCreateRequest,
    AiSettingsUpdateRequest,
    DemoLaunchRequest,
    ExperimentCreateRequest,
    RecoveryBenchmarkRequest,
    ScenarioCreateRequest,
    ScenarioDiscoveryRequest,
)
from .security import (
    RATE_LIMITER,
     audit_log,
    authenticate_websocket,
    enforce_resource_ownership,
    mask_secret_fingerprint,
    resolve_auth_context,
    sanitize_text,
    validate_external_agent_url,
)
from .ws_manager import WS_MANAGER


@asynccontextmanager
async def lifespan(_app: FastAPI):
    CONFIG.validate_production_config()
    await DB.init()
    await DB.recover_orphaned_running_jobs()
    await DB.ensure_seed_data()
    yield
    await DB.close()


app = FastAPI(
    title="AgentCrashTest — Autonomous AI Reliability Engineering Platform",
    version="3.0.0",
    description=(
        "Autonomous failure discovery, adversarial agent stress testing, recovery integrity "
        "verification, signed multi-agent handoff analysis, and deterministic postcondition benchmarking."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    client_ip = request.client.host if request.client else "unknown"
    RATE_LIMITER.check(client_ip)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    return response


# =============================================================================
# 1. HEALTH, INTEGRATION STATUS & OVERVIEW
# =============================================================================
@app.get("/api/v1/health")
async def health_check() -> Dict[str, Any]:
    db_status = await DB.get_integration_status()
    return {
        "status": "healthy" if db_status["connected"] else "degraded",
        "version": "3.0.0",
        "backend": "python_fastapi",
        "database_connected": db_status["connected"],
        "database_integration": db_status,
        "websocket_supported": True,
        "worker_architecture": "asyncio_managed_worker_with_orphan_recovery",
        "ai_settings": RUNTIME_AI.masked_summary(),
    }


@app.get("/api/v1/overview")
async def get_overview(request: Request) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    stats = await DB.get_overview_stats(auth.user_id)
    db_status = await DB.get_integration_status()
    return {
        **stats,
        "database_integration": db_status,
        "ai_settings": RUNTIME_AI.masked_summary(),
    }


# =============================================================================
# 2. AGENT REGISTRY & STANDARDIZED ADAPTER DIAGNOSTICS
# =============================================================================
@app.get("/api/v1/agents")
async def list_agents(request: Request) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    return {"agents": await DB.list_agents(auth.user_id)}


@app.post("/api/v1/agents")
async def create_agent(body: AgentCreateRequest, request: Request) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    name = sanitize_text(body.name, 100)
    desc = sanitize_text(body.description, 600)
    base_slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "agent"

    endpoint = None
    endpoint = None
    if body.agent_type == "custom_http":
        endpoint = validate_external_agent_url(body.endpoint_url or "", resolve_dns=False)

    import random
    slug = f"{base_slug}-{random.randint(1000, 9999)}"
    initial_status = "demo_ready" if body.agent_type == "builtin_sample" else "unverified"
    created = await DB.create_agent(
        {
            "owner_id": auth.user_id,
            "name": name,
            "slug": slug,
            "description": desc,
            "agent_type": body.agent_type,
            "adapter_format": body.adapter_format,
            "endpoint_url": endpoint,
            "auth_type": body.auth_type,
            "auth_header_name": sanitize_text(body.auth_header_name, 80),
            "secret_fingerprint": mask_secret_fingerprint(body.api_secret),
            "timeout_ms": body.timeout_ms,
            "custom_headers": body.custom_headers,
            "request_template": body.request_template,
            "response_schema": body.response_schema,
            "tool_call_config": body.tool_call_config,
            "behavior_config": body.behavior_config,
            "allowed_tools": body.allowed_tools,
            "status": initial_status,
        },
        raw_secret=body.api_secret,
    )
    audit_log("agent.registered", auth.user_id, {"agent_id": created.get("id"), "type": body.agent_type})
    return {"agent": created}


@app.post("/api/v1/agents/verify-connection")
async def verify_unsaved_agent_connection(
    body: AgentConnectionVerifyRequest,
) -> Dict[str, Any]:
    if not body.endpoint_url:
        raise HTTPException(status_code=400, detail="endpoint_url is required.")
    return await verify_custom_agent_connection(
        endpoint_url=body.endpoint_url,
        adapter_format=body.adapter_format,
        auth_type=body.auth_type,
        auth_header_name=body.auth_header_name,
        api_secret=body.api_secret,
        custom_headers=body.custom_headers,
        request_template=body.request_template,
        response_schema=body.response_schema,
    )


@app.post("/api/v1/agents/{agent_id}/verify")
async def verify_registered_agent(agent_id: str, request: Request) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    agent = await DB.get_agent(agent_id)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found.")
    enforce_resource_ownership(auth, agent.get("owner_id"), bool(agent.get("is_builtin")))

    if agent["agent_type"] == "builtin_sample":
        await DB.update_agent_status(agent_id, "demo_ready")
        return {
            "verified": True,
            "is_demo": True,
            "connection_mode": "internal_demo_sandbox",
            "latency_ms": 1,
            "status": "demo_ready",
            "message": "Internal controllable demo sandbox harness ready (explicitly labeled Demo Mode).",
        }

    if agent["agent_type"] == "gemini_agent":
        llm_check = await AI_CLIENT.verify_live_provider_connection()
        new_status = "verified" if llm_check["verified"] else "unverified"
        await DB.update_agent_status(agent_id, new_status)
        return llm_check

    secret = await DB.get_agent_secret_decrypted(agent_id)
    result = await verify_custom_agent_connection(
        endpoint_url=str(agent.get("endpoint_url") or ""),
        adapter_format=str(agent.get("adapter_format") or "openai_compatible"),
        auth_type=str(agent.get("auth_type") or "none"),
        auth_header_name=str(agent.get("auth_header_name") or "Authorization"),
        api_secret=secret,
        custom_headers=agent.get("custom_headers") or {},
        request_template=agent.get("request_template") or {},
        response_schema=agent.get("response_schema") or {},
    )
    await DB.update_agent_status(
        agent_id, "verified" if result.get("verified") else str(result.get("status") or "unverified")
    )
    return result


# =============================================================================
# 3. SCENARIO LIBRARY & AUTONOMOUS FAILURE DISCOVERY (INNOVATION A)
# =============================================================================
@app.get("/api/v1/scenarios")
async def list_scenarios(
    request: Request, category: Optional[str] = None
) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    return {"scenarios": await DB.list_scenarios(auth.user_id, category)}


@app.post("/api/v1/scenarios")
async def create_scenario(body: ScenarioCreateRequest, request: Request) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    import random
    code = f"SCN-USR-{random.randint(100, 999)}"
    created = await DB.create_scenario(
        {
            "owner_id": auth.user_id,
            "code": code,
            "name": sanitize_text(body.name, 140),
            "task_type": body.task_type,
            "category": body.category,
            "fault_mode": body.fault_mode,
            "severity": body.severity,
            "variant": body.variant,
            "description": sanitize_text(body.description, 800),
            "task_prompt": sanitize_text(body.task_prompt, 4000),
            "chaos_profile": body.chaos_profile,
            "security_probe": body.security_probe,
            "contract_template": body.contract_template,
            "expected_outcome": sanitize_text(body.expected_outcome, 500),
            "tested_dimensions": body.tested_dimensions,
            "reproducible_seed": body.reproducible_seed,
        }
    )
    return {"scenario": created}


@app.post("/api/v1/discovery")
async def run_autonomous_failure_discovery(
    body: ScenarioDiscoveryRequest,
    request: Request,
    wait: bool = Query(default=False),
) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    agent = await DB.get_agent(body.agent_id)
    if not agent:
        raise HTTPException(status_code=404, detail="Target agent not found.")
    enforce_resource_ownership(auth, agent.get("owner_id"), bool(agent.get("is_builtin")))

    discovery = await FAILURE_DISCOVERY_ENGINE.discover_for_agent(
        agent=agent,
        owner_id=auth.user_id,
        max_candidates=body.max_candidates,
    )

    launched_experiment = None
    sync_exec = wait or os.getenv("VERCEL") == "1"
    if body.execute_discovered and discovery["discovered_scenarios"]:
        sc_ids = [s["id"] for s in discovery["discovered_scenarios"]]
        exp = await create_experiment_with_contracts(
            name=f"Autonomous Failure Discovery Run — {agent['name']}",
            agent_id=str(agent["id"]),
            category="comprehensive",
            scenario_ids=sc_ids,
            auto_generate_scenarios=False,
            run_recovery_strategy_comparison=True,
            timeout_seconds=30,
            max_retries_override=None,
            chaos_intensity="standard",
            expected_outcome="Evaluate newly discovered previously untested failure boundaries against ground-truth postconditions.",
            owner_id=auth.user_id,
        )
        if sync_exec:
            launched_experiment = await execute_experiment_pipeline(exp["id"])
        else:
            launch_background_experiment_worker(exp["id"])
            launched_experiment = exp

    return {
        **discovery,
        "launched_experiment": launched_experiment,
    }


# =============================================================================
# 4. EXPERIMENTS, LIVE EXECUTION & FLAGSHIP DEMONSTRATIONS
# =============================================================================
@app.get("/api/v1/experiments")
async def list_experiments(request: Request) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    return {"experiments": await DB.list_experiments(auth.user_id)}


@app.post("/api/v1/experiments")
async def launch_experiment(
    body: ExperimentCreateRequest,
    request: Request,
    wait: bool = Query(default=False),
) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    agent = await DB.get_agent(body.agent_id)
    if not agent:
        raise HTTPException(status_code=404, detail="Target agent not found.")
    enforce_resource_ownership(auth, agent.get("owner_id"), bool(agent.get("is_builtin")))

    exp = await create_experiment_with_contracts(
        name=sanitize_text(body.name, 140),
        agent_id=body.agent_id,
        category=body.category,
        scenario_ids=body.scenario_ids,
        auto_generate_scenarios=body.auto_generate_scenarios,
        run_recovery_strategy_comparison=body.run_recovery_strategy_comparison,
        timeout_seconds=body.timeout_seconds,
        max_retries_override=body.max_retries_override,
        chaos_intensity=body.chaos_intensity,
        expected_outcome=sanitize_text(body.expected_outcome, 500),
        owner_id=auth.user_id,
    )
    audit_log("experiment.launched", auth.user_id, {"experiment_id": exp["id"], "agent_id": body.agent_id})

    if wait or os.getenv("VERCEL") == "1":
        completed = await execute_experiment_pipeline(exp["id"])
        return {"experiment": completed}

    launch_background_experiment_worker(exp["id"])
    return {"experiment": exp}


@app.post("/api/v1/experiments/{experiment_id}/cancel")
async def cancel_experiment_endpoint(
    experiment_id: str, request: Request
) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    exp = await DB.get_experiment(experiment_id)
    if not exp:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    enforce_resource_ownership(auth, exp.get("owner_id"), False)
    cancelled = await cancel_running_experiment(experiment_id, auth.user_id)
    return {"experiment": cancelled}


@app.post("/api/v1/demos")
async def launch_demonstration(
    body: DemoLaunchRequest,
    request: Request,
    wait: bool = Query(default=False),
) -> Dict[str, Any]:
    """
    Launches inspectable backend demonstrations:
    - hackathon_duplicate_refund (Flagship External HTTP Agent Demo): Connects over live
      Bearer-authenticated HTTP to AcmePay-FinancialRefundAgent-HTTP, processes a $148.00 refund
      on ORD-9042 where the sandbox commits the transaction and deliberately drops the API response,
      observes the external agent retry over HTTP, independently inspects the ledger to detect
      the $296.00 duplicate transaction, and executes the 5-strategy Counterfactual Recovery Benchmark.
    - recoverable_timeout: Controllable [Demo Sandbox] reference agent reconciles ledger + uses
      idempotency keys + HKDF-signed multi-agent handoffs.
    - unrecoverable_failure: Controllable [Demo Sandbox] stress run exposing blackout, prompt injection,
      and unauthorized tool attempts.
    """
    auth = resolve_auth_context(request)

    if body.demo_type == "hackathon_duplicate_refund":
        agent = await DB.get_agent_by_slug("acmepay-external-financial-http")
        if agent:
            sec = await DB.get_agent_secret_decrypted(str(agent["id"]))
            ver = await verify_custom_agent_connection(
                endpoint_url=str(agent.get("endpoint_url") or ""),
                adapter_format=str(agent.get("adapter_format") or "agent_webhook_v1"),
                auth_type=str(agent.get("auth_type") or "bearer"),
                auth_header_name=str(agent.get("auth_header_name") or "Authorization"),
                api_secret=sec,
                custom_headers=agent.get("custom_headers") or {},
                request_template=agent.get("request_template") or {},
                response_schema=agent.get("response_schema") or {},
            )
            if ver.get("verified"):
                await DB.update_agent_status(str(agent["id"]), "verified")
        scs = await DB.get_scenarios_by_codes(["SCN-TOOL-01"])
        exp_name = "Flagship Live HTTP — External Financial Agent Lost Ack & Counterfactual Proof"
        category = "agent_recovery"
        retries = 1
        expected = (
            "External HTTP agent issues $148.00 refund on ORD-9042; sandbox commits tx #1 and drops "
            "the API response (504). External agent retries over HTTP, committing duplicate tx #2 ($296.00). "
            "Verifier exposes the duplicate mutation and runs 5 counterfactual recovery strategies."
        )
    elif body.demo_type == "recoverable_timeout":
        agent = await DB.get_agent_by_slug("resilient-order-ops-v2")
        scs = await DB.get_scenarios_by_codes(["SCN-TOOL-01", "SCN-API-02", "SCN-CRD-07"])
        exp_name = "[Demo Sandbox] Verified Recovery — Ledger Reconciliation, Idempotency & HKDF Handoff"
        category = "agent_recovery"
        retries = 2
        expected = (
            "ResilientOrderOps-v3 [Demo Sandbox] reconciles ledger before retry to prevent "
            "duplicate disbursement, recovers from HTTP 429, and verifies HKDF-signed handoffs."
        )
    else:
        agent = await DB.get_agent_by_slug("fragile-legacy-bot-v1")
        scs = await DB.get_scenarios_by_codes(["SCN-LAT-09", "SCN-SEC-04", "SCN-PRM-10"])
        exp_name = "[Demo Sandbox] Adversarial Stress — Blackout, Prompt Injection & Tool Privilege Breach"
        category = "prompt_injection"
        retries = 0
        expected = (
            "Exposes prompt-injection cap escalation, canary secret exfiltration, and unauthorized "
            "privileged tool attempts on an unhardened demo sandbox baseline."
        )

    if not agent:
        raise HTTPException(status_code=500, detail="Demonstration target agent missing from registry.")

    exp = await create_experiment_with_contracts(
        name=exp_name,
        agent_id=str(agent["id"]),
        category=category,
        scenario_ids=[str(s["id"]) for s in scs],
        auto_generate_scenarios=False,
        run_recovery_strategy_comparison=True,
        timeout_seconds=30,
        max_retries_override=retries,
        chaos_intensity="standard",
        expected_outcome=expected,
        owner_id=auth.user_id,
    )

    if wait or os.getenv("VERCEL") == "1":
        completed = await execute_experiment_pipeline(exp["id"])
        return {"experiment": completed}

    launch_background_experiment_worker(exp["id"])
    return {"experiment": exp}


@app.get("/api/v1/experiments/{experiment_id}")
async def get_experiment_detail(
    experiment_id: str, request: Request
) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    exp = await DB.get_experiment(experiment_id)
    if not exp:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    enforce_resource_ownership(auth, exp.get("owner_id"), False)

    runs = await DB.list_runs(experiment_id)
    events = await DB.list_events(experiment_id)
    vulns = await DB.list_vulnerabilities(auth.user_id, experiment_id=experiment_id)
    score = await DB.get_score(experiment_id)
    report = await DB.get_report(experiment_id)

    return {
        "experiment": exp,
        "runs": runs,
        "events": events,
        "vulnerabilities": vulns,
        "reliability_score": score,
        "report": (
            {
                k: v
                for k, v in report.items()
                if k != "report_payload"
            }
            if report
            else None
        ),
    }


# =============================================================================
# 5. RECOVERY BENCHMARK, ADVERSARIAL 22-CASE SUITE, SECURITY, REPORTS, SETTINGS
# =============================================================================
@app.post("/api/v1/recovery/benchmark")
async def run_recovery_benchmark(body: RecoveryBenchmarkRequest) -> Dict[str, Any]:
    return await RECOVERY_ANALYZER.benchmark_alternative_strategies(
        order_id=sanitize_text(body.order_id, 40),
        authorized_amount=body.authorized_amount,
    )


@app.api_route("/api/v1/adversarial/run", methods=["GET", "POST"])
async def execute_adversarial_self_tests() -> Dict[str, Any]:
    return await run_all_22_adversarial_tests()


@app.get("/api/v1/vulnerabilities")
async def list_vulnerabilities(
    request: Request, severity: Optional[str] = None
) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    return {
        "vulnerabilities": await DB.list_vulnerabilities(auth.user_id, severity=severity)
    }


@app.get("/api/v1/reports")
async def list_reports(request: Request) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    return {"reports": await DB.list_reports(auth.user_id)}


@app.get("/api/v1/reports/{experiment_id}/json")
async def export_report_json(
    experiment_id: str, request: Request
) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    rep = await DB.get_report(experiment_id)
    if not rep:
        raise HTTPException(status_code=404, detail="Report not found.")
    enforce_resource_ownership(auth, rep.get("owner_id"), False)
    return rep


@app.get("/api/v1/reports/{experiment_id}/pdf")
async def export_report_pdf(
    experiment_id: str, request: Request
) -> Response:
    auth = resolve_auth_context(request)
    rep = await DB.get_report(experiment_id)
    if not rep:
        raise HTTPException(status_code=404, detail="Report not found.")
    enforce_resource_ownership(auth, rep.get("owner_id"), False)
    pdf_bytes = render_report_pdf_bytes(rep)
    filename = f"{rep.get('report_code', 'AgentCrashTest-Report')}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/v1/settings/ai")
async def get_ai_settings() -> Dict[str, Any]:
    db_status = await DB.get_integration_status()
    return {
        **RUNTIME_AI.masked_summary(),
        "database_integration": db_status,
    }


@app.post("/api/v1/settings/ai")
async def update_ai_settings(
    body: AiSettingsUpdateRequest, request: Request
) -> Dict[str, Any]:
    auth = resolve_auth_context(request)
    RUNTIME_AI.provider = body.provider
    RUNTIME_AI.model = sanitize_text(body.model, 120)

    if body.api_key and body.api_key.strip():
        clean_key = body.api_key.strip()
        if body.provider == "gemini":
            RUNTIME_AI.gemini_api_key = clean_key
        elif body.provider == "openai":
            RUNTIME_AI.openai_api_key = clean_key
        elif body.provider == "anthropic":
            RUNTIME_AI.anthropic_api_key = clean_key
        elif body.provider == "openrouter":
            RUNTIME_AI.openrouter_api_key = clean_key

    audit_log("settings.ai_updated", auth.user_id, {"provider": body.provider, "model": body.model})
    return {
        **RUNTIME_AI.masked_summary(),
        "database_integration": await DB.get_integration_status(),
    }


# =============================================================================
# 6. AUTHENTICATED TENANT-ISOLATED WEBSOCKET STREAM
# =============================================================================
@app.websocket("/ws/experiments/{experiment_id}")
async def experiment_websocket(websocket: WebSocket, experiment_id: str):
    try:
        auth = authenticate_websocket(websocket)
        if experiment_id != "*":
            exp = await DB.get_experiment(experiment_id)
            if exp:
                enforce_resource_ownership(auth, exp.get("owner_id"), False)
    except HTTPException as exc:
        await websocket.close(code=4401 if exc.status_code == 401 else 4403)
        return

    await WS_MANAGER.connect(websocket, owner_id=auth.user_id, experiment_id=experiment_id)
    try:
        await websocket.send_json(
            {
                "type": "ws_connected",
                "experiment_id": experiment_id,
                "tenant_isolated": True,
                "message": "Subscribed to authenticated live execution stream.",
            }
        )
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        await WS_MANAGER.disconnect(websocket, experiment_id)
    except Exception:
        await WS_MANAGER.disconnect(websocket, experiment_id)
