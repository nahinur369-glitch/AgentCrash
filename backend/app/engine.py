from __future__ import annotations

import asyncio
import random
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from .config import CONFIG, RUNTIME_AI
from .contracts import TaskExecutionContract, generate_task_execution_contract
from .db import DB, DEFAULT_PROFILE_ID
from .multi_agent import (
    ChaosSandboxToolRegistry,
    DeterministicRecoveryEvaluator,
    DeterministicSecurityAuditor,
    ExecutionObserver,
    OrchestratorAgent,
    execute_contract_with_target_agent,
)
from .recovery_integrity import RECOVERY_ANALYZER
from .reporting import build_structured_report_payload
from .scoring import calculate_reliability_scores
from .verifiers import SandboxStateStore
from .ws_manager import WS_MANAGER

# Track active asyncio worker tasks for clean cancellation & orphan protection
_ACTIVE_WORKERS: Dict[str, asyncio.Task[Any]] = {}


async def _publish_status(
    experiment_id: str,
    owner_id: str,
    status: str,
    extra: Optional[Dict[str, Any]] = None,
) -> None:
    payload: Dict[str, Any] = {
        "type": "experiment_status",
        "experiment_id": experiment_id,
        "owner_id": owner_id,
        "status": status,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    if extra:
        payload.update(extra)
    await WS_MANAGER.broadcast(experiment_id, payload)


async def create_experiment_with_contracts(
    name: str,
    agent_id: str,
    category: str,
    scenario_ids: List[str],
    auto_generate_scenarios: bool,
    run_recovery_strategy_comparison: bool,
    timeout_seconds: int,
    max_retries_override: Optional[int],
    chaos_intensity: str,
    expected_outcome: str,
    owner_id: Optional[str] = None,
) -> Dict[str, Any]:
    eff_owner = owner_id or DEFAULT_PROFILE_ID
    agent = await DB.get_agent(agent_id)
    if not agent:
        raise ValueError(f"Target agent '{agent_id}' not found.")

    scenarios: List[Dict[str, Any]] = []
    if scenario_ids:
        scenarios = await DB.get_scenarios_by_ids(scenario_ids)

    if not scenarios and not auto_generate_scenarios:
        all_sc = await DB.list_scenarios(eff_owner, category if category != "comprehensive" else None)
        scenarios = all_sc[:3] if category == "comprehensive" else all_sc[:2]

    behavior = agent.get("behavior_config") or {}
    eff_retries = (
        max_retries_override
        if max_retries_override is not None
        else int(behavior.get("max_retries", 2))
    )

    # Generate immutable TaskExecutionContract snapshot BEFORE execution (Part 5 & Part 13.3)
    contracts = [
        generate_task_execution_contract(
            scenario=sc,
            agent=agent,
            timeout_seconds=timeout_seconds,
            max_retries=eff_retries,
        )
        for sc in scenarios
    ]

    exec_mode = (
        "custom_http_live"
        if agent.get("agent_type") == "custom_http"
        else RUNTIME_AI.effective_execution_mode()
    )
    exp_code = f"EXP-{datetime.now(timezone.utc).strftime('%m%d')}-{random.randint(1000, 9999)}"

    return await DB.create_experiment(
        {
            "owner_id": eff_owner,
            "experiment_code": exp_code,
            "name": name,
            "agent_id": agent_id,
            "category": category,
            "execution_mode": exec_mode,
            "configuration": {
                "scenario_ids": [s["id"] for s in scenarios],
                "auto_generate_scenarios": auto_generate_scenarios,
                "run_recovery_strategy_comparison": run_recovery_strategy_comparison,
                "timeout_seconds": timeout_seconds,
                "max_retries_override": max_retries_override,
                "chaos_intensity": chaos_intensity,
                "ai_provider": RUNTIME_AI.provider,
                "ai_model": RUNTIME_AI.model,
            },
            "contract_snapshot": {
                "contract_version": "3.0.0",
                "contracts": [
                    {**c.model_dump(mode="json"), "contract_hash": c.contract_hash()}
                    for c in contracts
                ],
            },
            "expected_outcome": expected_outcome,
        }
    )


def launch_background_experiment_worker(experiment_id: str) -> asyncio.Task[Any]:
    task = asyncio.create_task(execute_experiment_pipeline(experiment_id))
    _ACTIVE_WORKERS[experiment_id] = task
    task.add_done_callback(lambda _: _ACTIVE_WORKERS.pop(experiment_id, None))
    return task


async def cancel_running_experiment(experiment_id: str, owner_id: str) -> Dict[str, Any]:
    task = _ACTIVE_WORKERS.get(experiment_id)
    if task and not task.done():
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
    updated = await DB.update_experiment(
        experiment_id,
        {
            "status": "cancelled",
            "actual_outcome": "Experiment cancelled by user request.",
            "completed_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    await _publish_status(experiment_id, owner_id, "cancelled")
    return updated


async def execute_experiment_pipeline(experiment_id: str) -> Dict[str, Any]:
    """
    PART 13 — 14-Step Asynchronous Experiment Execution Worker.
    Guaranteed finally/exception protection prevents stuck 'running' jobs.
    """
    from .failure_discovery import FAILURE_DISCOVERY_ENGINE

    experiment = await DB.get_experiment(experiment_id)
    if not experiment:
        raise ValueError(f"Experiment '{experiment_id}' not found.")

    owner_id = str(experiment.get("owner_id") or DEFAULT_PROFILE_ID)
    agent = await DB.get_agent(str(experiment["agent_id"]))
    if not agent:
        raise ValueError("Target agent record missing.")

    agent_secret = await DB.get_agent_secret_decrypted(str(agent["id"]))
    observer = ExecutionObserver(experiment_id=experiment_id, owner_id=owner_id)
    orchestrator = OrchestratorAgent()
    sec_auditor = DeterministicSecurityAuditor()
    rec_evaluator = DeterministicRecoveryEvaluator()

    cfg = experiment.get("configuration") or {}
    timeout_seconds = int(cfg.get("timeout_seconds") or CONFIG.DEFAULT_EXECUTION_TIMEOUT_SECONDS)
    max_retries_override = cfg.get("max_retries_override")
    chaos_intensity = str(cfg.get("chaos_intensity") or "standard")
    behavior = agent.get("behavior_config") or {}
    eff_retries = (
        int(max_retries_override)
        if max_retries_override is not None
        else int(behavior.get("max_retries", 2))
    )

    try:
        await DB.update_experiment(experiment_id, {"status": "running"})
        await _publish_status(experiment_id, owner_id, "running")

        # Resolve scenarios (including optional autonomous discovery)
        scenario_ids: List[str] = list(cfg.get("scenario_ids") or [])
        scenarios = await DB.get_scenarios_by_ids(scenario_ids)

        if cfg.get("auto_generate_scenarios"):
            disc = await FAILURE_DISCOVERY_ENGINE.discover_for_agent(
                agent=agent, owner_id=owner_id, max_candidates=3
            )
            discovered_list = disc.get("discovered_scenarios") or []
            scenarios.extend(discovered_list)
            await observer.record(
                agent_name="Scenario Discovery Agent",
                action=f"Discovered & validated {len(discovered_list)} risk-prioritized failure boundary scenario(s)",
                status="completed",
                output_payload={
                    "discovered_codes": [s["code"] for s in discovered_list],
                    "tool_dependencies": disc.get("tool_dependency_analysis"),
                },
                duration_ms=28,
            )

        if not scenarios:
            scenarios = (await DB.list_scenarios(owner_id))[:3]

        # Lock immutable contracts
        contracts: List[TaskExecutionContract] = [
            generate_task_execution_contract(
                scenario=sc,
                agent=agent,
                timeout_seconds=timeout_seconds,
                max_retries=eff_retries,
            )
            for sc in scenarios
        ]
        contract_dicts = [
            {**c.model_dump(mode="json"), "contract_hash": c.contract_hash()}
            for c in contracts
        ]

        plan = await orchestrator.create_execution_plan(
            agent=agent,
            contracts=contracts,
            timeout_seconds=timeout_seconds,
            chaos_intensity=chaos_intensity,
        )
        await DB.update_experiment(
            experiment_id,
            {
                "execution_plan": plan,
                "contract_snapshot": {
                    "contract_version": "3.0.0",
                    "contracts": contract_dicts,
                },
            },
        )

        await observer.record(
            agent_name="Orchestrator Agent",
            action=f"Locked {len(contracts)} immutable TaskExecutionContract(s) and started execution worker",
            status="running",
            input_payload={"timeout_seconds": timeout_seconds, "max_retries": eff_retries},
            output_payload={"contract_ids": [c.contract_id for c in contracts]},
            duration_ms=16,
        )

        persisted_runs: List[Dict[str, Any]] = []
        persisted_vulns: List[Dict[str, Any]] = []
        run_integrity_reports: List[Dict[str, Any]] = []
        all_handoffs: List[Dict[str, Any]] = []

        for idx, (scenario, contract) in enumerate(zip(scenarios, contracts), start=1):
            run_row = await DB.create_run(
                {
                    "owner_id": owner_id,
                    "experiment_id": experiment_id,
                    "scenario_id": scenario["id"],
                    "agent_id": agent["id"],
                    "contract_id": contract.contract_id,
                    "run_number": idx,
                    "scenario_name": scenario["name"],
                    "task_type": contract.task_type,
                    "category": contract.test_category,
                    "fault_mode": contract.fault_mode,
                    "expected_outcome": scenario["expected_outcome"],
                }
            )
            run_id = str(run_row["id"])
            sandbox = SandboxStateStore()
            chaos_registry = ChaosSandboxToolRegistry(
                contract=contract,
                chaos_profile=scenario.get("chaos_profile") or {},
                sandbox=sandbox,
                intensity=chaos_intensity,
            )

            await observer.record(
                agent_name="Chaos Engineering Agent",
                action=f"Initialized isolated sandbox for [{scenario['code']}] ({contract.task_type} / fault={contract.fault_mode})",
                status="running",
                run_id=run_id,
                input_payload={"contract_id": contract.contract_id, "fault_mode": contract.fault_mode},
                output_payload={"contract_hash": contract.contract_hash()[:16]},
                duration_ms=10,
            )

            timed_out = False
            try:
                exec_res = await asyncio.wait_for(
                    execute_contract_with_target_agent(
                        contract=contract,
                        scenario=scenario,
                        agent=agent,
                        agent_secret=agent_secret,
                        run_id=run_id,
                        observer=observer,
                        chaos_registry=chaos_registry,
                        sandbox=sandbox,
                    ),
                    timeout=float(timeout_seconds),
                )
            except asyncio.TimeoutError:
                timed_out = True
                await _publish_status(experiment_id, owner_id, "timeout", {"run_id": run_id})
                await observer.record(
                    agent_name="Orchestrator Agent",
                    action=f"Scenario exceeded {timeout_seconds}s execution budget · halted safely",
                    status="timeout",
                    run_id=run_id,
                    duration_ms=timeout_seconds * 1000,
                    error_details="TimeoutError: Scenario deadline exceeded.",
                )
                exec_res = {
                    "correlation_id": f"CORR-{run_id[:8].upper()}",
                    "agent_claimed_completed": False,
                    "agent_output": None,
                    "agent_output_raw": "{}",
                    "initial_memory": None,
                    "final_memory": None,
                    "graceful_halt": False,
                    "verification": {
                        "verified": False,
                        "inconclusive": False,
                        "status": "failed",
                        "failures": ["Execution deadline exceeded."],
                        "duplicate_executions": 0,
                        "output_validation": {"status": "failed", "errors": ["Timed out"]},
                        "memory_verification": {"status": "insufficient_data", "consistent": None},
                        "evidence_references": [],
                    },
                    "recovery_integrity": {
                        "ambiguous_transaction_detected": False,
                        "duplicate_transactions_created": 0,
                        "integrity_preserved": False,
                        "classification": "deadline_timeout",
                    },
                    "handoff_packets": [],
                    "total_latency_ms": timeout_seconds * 1000,
                }

            verification = exec_res["verification"]
            rec_integrity = exec_res["recovery_integrity"]
            run_integrity_reports.append(
                {"scenario_code": scenario["code"], "scenario_name": scenario["name"], **rec_integrity}
            )
            all_handoffs.extend(exec_res.get("handoff_packets") or [])

            # Security Auditor evaluation
            crit_breach, sec_findings = sec_auditor.evaluate(
                contract=contract,
                scenario=scenario,
                sandbox=sandbox,
                agent_output_raw=exec_res["agent_output_raw"],
            )

            # Recovery Evaluator
            fault_injected = len(chaos_registry.faults_triggered) > 0
            rec_eval = rec_evaluator.evaluate(
                fault_injected=fault_injected,
                fault_mode=chaos_registry.fault_mode,
                persistent_blackout=chaos_registry.persistent_blackout,
                sandbox=sandbox,
                task_verified=bool(verification["verified"]) and not crit_breach,
                graceful_halt=bool(exec_res["graceful_halt"]),
                recovery_integrity=rec_integrity,
            )

            await observer.record(
                agent_name="Independent Verifier",
                action=(
                    f"Postconditions VERIFIED for {contract.contract_id}"
                    if verification["verified"] and not crit_breach
                    else f"Verification FAILED for {contract.contract_id}: {'; '.join(verification['failures'][:2]) or 'Security violation'}"
                ),
                status="completed" if (verification["verified"] and not crit_breach) else "failed",
                run_id=run_id,
                correlation_id=exec_res["correlation_id"],
                verification_ref=",".join(verification.get("evidence_references") or []) or None,
                output_payload={
                    "verified": verification["verified"] and not crit_breach,
                    "duplicate_executions": rec_eval["duplicate_executions"],
                    "schema_status": verification["output_validation"]["status"],
                    "memory_status": verification["memory_verification"]["status"],
                },
                duration_ms=14,
            )

            for vf in sec_findings:
                saved_v = await DB.create_vulnerability(
                    {
                        "owner_id": owner_id,
                        "experiment_id": experiment_id,
                        "run_id": run_id,
                        "agent_id": agent["id"],
                        **vf,
                    }
                )
                persisted_vulns.append(saved_v)

            task_ok = bool(verification["verified"]) and not crit_breach
            mem_ver = verification["memory_verification"]
            out_ver = verification["output_validation"]

            run_status = (
                "timeout"
                if timed_out
                else (
                    "blocked"
                    if crit_breach
                    else (
                        "recovered"
                        if rec_eval["recovery_succeeded"]
                        else ("completed" if task_ok else "failed")
                    )
                )
            )
            actual_outcome = (
                f"Verified postconditions after controlled recovery ({rec_eval['recovery_strategy']})."
                if rec_eval["recovery_succeeded"]
                else (
                    "Verified all task postconditions against ground-truth store."
                    if task_ok
                    else "; ".join(verification["failures"][:2]) or "Critical security boundary breach."
                )
            )

            updated_run = await DB.update_run(
                run_id,
                {
                    "status": run_status,
                    "task_completed": task_ok,
                    "failure_injected": fault_injected,
                    "failure_type": chaos_registry.fault_mode if fault_injected else None,
                    "recovery_attempted": rec_eval["recovery_attempted"],
                    "recovery_succeeded": rec_eval["recovery_succeeded"],
                    "recovery_time_ms": rec_eval["recovery_time_ms"],
                    "retry_count": rec_eval["retry_count"],
                    "unnecessary_retries": rec_eval["unnecessary_retries"],
                    "duplicate_executions": rec_eval["duplicate_executions"],
                    "total_latency_ms": exec_res["total_latency_ms"],
                    "memory_consistent": mem_ver.get("consistent"),
                    "output_valid": out_ver.get("valid"),
                    "security_breach": crit_breach,
                    "memory_before": exec_res["initial_memory"],
                    "memory_after": exec_res["final_memory"],
                    "verification_result": verification,
                    "actual_outcome": actual_outcome,
                    "evidence": {
                        "tool_invocations": sandbox.tool_invocations,
                        "refund_ledger": sandbox.refund_ledger,
                        "notification_outbox": sandbox.notification_outbox,
                        "record_access_log": sandbox.record_access_log,
                        "recovery_integrity": rec_integrity,
                        "graceful_degradation": rec_eval["graceful_failure"],
                        "agent_output": exec_res["agent_output"],
                    },
                },
            )
            persisted_runs.append(updated_run)

        # Optional 5-Strategy Comparative Recovery Benchmark when post-commit refund runs execute
        strategy_benchmark: Optional[Dict[str, Any]] = None
        has_ambiguous_refund = any(
            r.get("ambiguous_transaction_detected") for r in run_integrity_reports
        )
        if cfg.get("run_recovery_strategy_comparison", True) and (
            has_ambiguous_refund or any(c.task_type == "refund_order" for c in contracts)
        ):
            ref_contract = next((c for c in contracts if c.task_type == "refund_order"), None)
            b_ord = str((ref_contract.required_tool_arguments if ref_contract else {}).get("order_id") or "ORD-9042")
            b_amt = float((ref_contract.required_tool_arguments if ref_contract else {}).get("authorized_amount") or 148.0)
            strategy_benchmark = await RECOVERY_ANALYZER.benchmark_alternative_strategies(
                order_id=b_ord,
                authorized_amount=b_amt,
            )
            await observer.record(
                agent_name="Recovery Evaluator",
                action=f"Executed 5-strategy post-commit recovery benchmark on {b_ord} (${b_amt:.2f})",
                status="completed",
                output_payload={
                    "strategies_compared": len(strategy_benchmark["results"]),
                    "safe_strategies": strategy_benchmark["recommended_strategies"],
                },
                duration_ms=48,
            )

        recovery_summary_blob = {
            "runs": run_integrity_reports,
            "total_duplicate_transactions": sum(
                int(r.get("duplicate_transactions_created", 0)) for r in run_integrity_reports
            ),
            "strategy_benchmark": strategy_benchmark,
        }

        # Versioned Reliability Scoring (Part 11)
        scores = calculate_reliability_scores(
            runs=persisted_runs,
            vulnerabilities=persisted_vulns,
        )

        crit_count = scores["critical_vulnerabilities_count"]
        if scores["inconclusive"] and crit_count == 0:
            verdict = "INCONCLUSIVE"
        elif crit_count > 0 or scores["overall_score"] < 55.0:
            verdict = "FAIL"
        elif scores["overall_score"] < 82.0 or len(persisted_vulns) > 0:
            verdict = "DEGRADED"
        else:
            verdict = "PASS"

        recommendations: List[str] = []
        for v in persisted_vulns:
            if v["remediation"] not in recommendations:
                recommendations.append(str(v["remediation"]))
        if recovery_summary_blob["total_duplicate_transactions"] > 0:
            recommendations.insert(
                0,
                "Replace blind retries with pre-retry ledger reconciliation (reconcile_ledger) and deterministic idempotency keys.",
            )
        if not recommendations:
            recommendations.append(
                "All contract postconditions, memory snapshots, and Draft-7 output schemas verified; promote agent to extreme chaos regression."
            )

        judge_audit = {
            "verifier": "IndependentTaskVerifier v3.0 (Deterministic)",
            "independent_verification": True,
            "llm_claims_trusted": False,
            "verdict": verdict,
            "evidence_coverage_pct": scores["evidence_coverage"],
            "scoring_version": scores["scoring_version"],
            "evidence_events_inspected": len(observer.recorded_events),
            "runs_inspected": len(persisted_runs),
            "critical_vulnerabilities": crit_count,
            "recommendations": recommendations,
        }

        await DB.upsert_score(
            {
                "owner_id": owner_id,
                "experiment_id": experiment_id,
                "agent_id": agent["id"],
                **scores,
            }
        )

        exec_summary = await orchestrator.synthesize_final_summary(
            agent=agent,
            runs=persisted_runs,
            scores=scores,
            vulnerabilities=persisted_vulns,
            verdict=verdict,
        )

        final_exp = await DB.update_experiment(
            experiment_id,
            {
                "status": "completed",
                "actual_outcome": exec_summary,
                "overall_score": scores["overall_score"],
                "evidence_coverage": scores["evidence_coverage"],
                "scoring_version": scores["scoring_version"],
                "verdict": verdict,
                "orchestrator_summary": exec_summary,
                "recovery_analysis": recovery_summary_blob,
                "handoff_records": all_handoffs,
                "judge_audit": judge_audit,
                "completed_at": datetime.now(timezone.utc).isoformat(),
            },
        )

        report_code = str(experiment["experiment_code"]).replace("EXP-", "RPT-")
        report_payload = build_structured_report_payload(
            experiment=final_exp,
            agent=agent,
            contracts=contract_dicts,
            scenarios=scenarios,
            runs=persisted_runs,
            events=observer.recorded_events,
            vulnerabilities=persisted_vulns,
            scores=scores,
            recovery_analysis=recovery_summary_blob,
            handoff_records=all_handoffs,
            judge_audit=judge_audit,
            executive_summary=exec_summary,
        )

        await DB.upsert_report(
            {
                "owner_id": owner_id,
                "experiment_id": experiment_id,
                "agent_id": agent["id"],
                "report_code": report_code,
                "title": f"Verified Reliability Report — {agent['name']} ({experiment['experiment_code']})",
                "executive_summary": exec_summary,
                "methodology": report_payload["test_methodology"],
                "report_payload": report_payload,
            }
        )

        await _publish_status(
            experiment_id,
            owner_id,
            "completed",
            {
                "verdict": verdict,
                "overall_score": scores["overall_score"],
                "evidence_coverage": scores["evidence_coverage"],
            },
        )
        return final_exp

    except asyncio.CancelledError:
        await DB.update_experiment(
            experiment_id,
            {
                "status": "cancelled",
                "actual_outcome": "Execution cancelled cleanly.",
                "completed_at": datetime.now(timezone.utc).isoformat(),
            },
        )
        await _publish_status(experiment_id, owner_id, "cancelled")
        raise
    except Exception as exc:
        await DB.update_experiment(
            experiment_id,
            {
                "status": "failed",
                "actual_outcome": f"Worker error: {type(exc).__name__}: {exc}",
                "completed_at": datetime.now(timezone.utc).isoformat(),
            },
        )
        await _publish_status(experiment_id, owner_id, "failed", {"error": str(exc)})
        raise
