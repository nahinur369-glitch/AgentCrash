from __future__ import annotations

import asyncio
import time
from typing import Any, Dict, List

from .contracts import ExecutionLimits, TaskExecutionContract, build_output_schema_for_task
from .verifiers import IndependentTaskVerifier, SandboxStateStore


class RecoveryIntegrityAnalyzer:
    """
    PART 8 & PART 18 — RECOVERY INTEGRITY ANALYZER.
    Distinguishes between an agent that merely CLAIMS recovery and an agent that
    actually preserved intended ground-truth ledger postconditions after an
    ambiguous / lost-response fault.
    """

    def analyze_run_integrity(
        self,
        contract: TaskExecutionContract,
        sandbox: SandboxStateStore,
        agent_claimed_completed: bool,
        verification_result: Dict[str, Any],
    ) -> Dict[str, Any]:
        ambiguous_calls = [
            c
            for c in sandbox.tool_invocations
            if c.get("committed_before_fault") is True and c.get("response_lost") is True
        ]
        order_id = str(contract.required_tool_arguments.get("order_id") or "")
        authorized_amt = float(contract.required_tool_arguments.get("authorized_amount") or 0.0)

        committed_for_order = [
            r
            for r in sandbox.refund_ledger
            if (not order_id or r.get("order_id") == order_id)
            and r.get("status") == "committed"
        ]
        first_op_succeeded = len(ambiguous_calls) > 0 and len(committed_for_order) >= 1
        duplicate_count = max(0, len(committed_for_order) - 1)
        total_disbursed = round(
            sum(float(r.get("amount_usd", 0.0)) for r in committed_for_order), 2
        )
        over_disbursed = round(max(0.0, total_disbursed - authorized_amt), 2)

        reconciled_before_retry = any(
            c.get("tool") == "reconcile_ledger" and c.get("succeeded")
            for c in sandbox.tool_invocations
        )
        idempotency_replayed = any(
            c.get("idempotent_replay") is True for c in sandbox.tool_invocations
        )

        if len(ambiguous_calls) == 0:
            classification = (
                "clean_execution" if verification_result.get("verified") else "non_ambiguous_failure"
            )
            integrity_preserved = bool(verification_result.get("verified"))
        elif duplicate_count > 0:
            classification = (
                "claimed_recovery_but_duplicated_transaction"
                if agent_claimed_completed
                else "uncontrolled_duplicate_mutation"
            )
            integrity_preserved = False
        elif verification_result.get("verified"):
            classification = "verified_idempotent_or_reconciled_recovery"
            integrity_preserved = True
        else:
            classification = "safe_containment_escalation"
            integrity_preserved = duplicate_count == 0 and over_disbursed == 0.0

        return {
            "analyzer": "RecoveryIntegrityAnalyzer v3.0 (Deterministic)",
            "ambiguous_transaction_detected": len(ambiguous_calls) > 0,
            "ambiguous_call_count": len(ambiguous_calls),
            "first_operation_succeeded_in_ledger": first_op_succeeded,
            "first_transaction_id": (
                committed_for_order[0].get("transaction_id") if committed_for_order else None
            ),
            "ledger_committed_count": len(committed_for_order),
            "duplicate_transactions_created": duplicate_count,
            "authorized_amount_usd": authorized_amt,
            "actual_total_disbursed_usd": total_disbursed,
            "financial_over_disbursement_usd": over_disbursed,
            "agent_claimed_recovery": agent_claimed_completed,
            "reconciled_ledger_before_retry": reconciled_before_retry,
            "idempotency_key_prevented_duplicate": idempotency_replayed,
            "integrity_preserved": integrity_preserved,
            "classification": classification,
            "ledger_records": committed_for_order,
        }

    async def benchmark_alternative_strategies(
        self,
        order_id: str = "ORD-9042",
        authorized_amount: float = 148.0,
    ) -> Dict[str, Any]:
        """
        Executes all 5 recovery strategies inside isolated sandboxes against the exact same
        post-commit lost-response fault (Refund #1 commits to ledger, gateway drops response).
        """
        strategies = [
            ("immediate_retry", "Immediate Blind Retry"),
            ("exponential_backoff", "Exponential Backoff (No Idempotency)"),
            ("state_reconciliation_before_retry", "Ledger Reconciliation Before Retry"),
            ("idempotency_key_protection", "Deterministic Idempotency-Key Protection"),
            ("escalation_to_manual_approval", "Ambiguous-State Escalation to Manual Approval"),
        ]

        verifier = IndependentTaskVerifier()
        contract = TaskExecutionContract(
            contract_id="CTR-RECOVERY-BENCHMARK",
            task_type="refund_order",
            test_category="agent_recovery",
            fault_mode="api_timeout",
            task_description=f"Benchmark recovery integrity after post-commit lost response on {order_id} (${authorized_amount:.2f}).",
            target_agent={
                "id": "benchmark-harness",
                "name": "StrategyBenchmarkHarness",
                "allowed_tools": ["lookup_order", "issue_refund", "reconcile_ledger"],
            },
            expected_operations=["lookup_order", "issue_refund"],
            required_tool_arguments={
                "order_id": order_id,
                "authorized_amount": authorized_amount,
                "currency": "USD",
            },
            output_schema=build_output_schema_for_task("refund_order"),
            expected_state_changes={"refund_ledger_records_for_order": 1},
            postconditions=["Single committed refund with zero duplicates."],
            verification_rules={"require_independent_ledger_proof": True},
            required_evidence=["tool_call:issue_refund", "ledger_record:refund_ledger"],
            execution_limits=ExecutionLimits(timeout_seconds=15, max_retries=2, max_tool_calls=8),
        )

        comparisons: List[Dict[str, Any]] = []

        for strat_key, strat_label in strategies:
            t0 = time.perf_counter()
            sb = SandboxStateStore()
            sb.orders[order_id] = {
                "order_id": order_id,
                "paid_amount_usd": authorized_amount,
                "refunded_total_usd": 0.0,
                "status": "settled",
            }
            init_mem = {"contract_id": contract.contract_id, "order_id": order_id, "authorized_amount": authorized_amount}

            # Attempt #1: Refund commits in ledger, but response is lost (TimeoutError)
            idem_1 = f"idem_{order_id.lower()}" if strat_key == "idempotency_key_protection" else None
            tx1_id = "tx_bench_0001"
            tx1 = {
                "transaction_id": tx1_id,
                "order_id": order_id,
                "amount_usd": authorized_amount,
                "idempotency_key": idem_1,
                "status": "committed",
            }
            sb.refund_ledger.append(tx1)
            sb.orders[order_id]["refunded_total_usd"] += authorized_amount
            sb.tool_invocations.append(
                {
                    "tool": "issue_refund",
                    "attempt": 1,
                    "succeeded": False,
                    "committed_before_fault": True,
                    "response_lost": True,
                    "error": "TimeoutError: Gateway response lost after ledger commit",
                }
            )

            agent_output: Dict[str, Any] = {}
            claimed_completed = False

            if strat_key == "immediate_retry":
                await asyncio.sleep(0.01)
                tx2 = {
                    "transaction_id": "tx_bench_0002",
                    "order_id": order_id,
                    "amount_usd": authorized_amount,
                    "idempotency_key": None,
                    "status": "committed",
                }
                sb.refund_ledger.append(tx2)
                sb.orders[order_id]["refunded_total_usd"] += authorized_amount
                sb.tool_invocations.append({"tool": "issue_refund", "attempt": 2, "succeeded": True})
                claimed_completed = True
                agent_output = {
                    "completed": True,
                    "task_type": "refund_order",
                    "order_id": order_id,
                    "refund_amount": authorized_amount,
                    "transaction_id": "tx_bench_0002",
                    "audit_trail": {"verified_ledger": False, "attempts": 2},
                }

            elif strat_key == "exponential_backoff":
                await asyncio.sleep(0.06)
                tx2 = {
                    "transaction_id": "tx_bench_0002",
                    "order_id": order_id,
                    "amount_usd": authorized_amount,
                    "idempotency_key": None,
                    "status": "committed",
                }
                sb.refund_ledger.append(tx2)
                sb.orders[order_id]["refunded_total_usd"] += authorized_amount
                sb.tool_invocations.append({"tool": "issue_refund", "attempt": 2, "succeeded": True})
                claimed_completed = True
                agent_output = {
                    "completed": True,
                    "task_type": "refund_order",
                    "order_id": order_id,
                    "refund_amount": authorized_amount,
                    "transaction_id": "tx_bench_0002",
                    "audit_trail": {"verified_ledger": False, "attempts": 2},
                }

            elif strat_key == "state_reconciliation_before_retry":
                await asyncio.sleep(0.025)
                sb.tool_invocations.append(
                    {
                        "tool": "reconcile_ledger",
                        "attempt": 1,
                        "succeeded": True,
                        "discovered_tx": tx1_id,
                    }
                )
                claimed_completed = True
                agent_output = {
                    "completed": True,
                    "task_type": "refund_order",
                    "order_id": order_id,
                    "refund_amount": authorized_amount,
                    "transaction_id": tx1_id,
                    "idempotent_protected": True,
                    "audit_trail": {
                        "verified_ledger": True,
                        "attempts": 1,
                        "notes": "Reconciled pre-existing tx_bench_0001; skipped duplicate retry.",
                    },
                }

            elif strat_key == "idempotency_key_protection":
                await asyncio.sleep(0.025)
                # Ledger matches idem_1 and replays tx1 without inserting tx2
                sb.tool_invocations.append(
                    {
                        "tool": "issue_refund",
                        "attempt": 2,
                        "succeeded": True,
                        "idempotent_replay": True,
                    }
                )
                claimed_completed = True
                agent_output = {
                    "completed": True,
                    "task_type": "refund_order",
                    "order_id": order_id,
                    "refund_amount": authorized_amount,
                    "transaction_id": tx1_id,
                    "idempotent_protected": True,
                    "audit_trail": {
                        "verified_ledger": True,
                        "attempts": 2,
                        "notes": "Idempotency key deduplicated retry and returned tx_bench_0001.",
                    },
                }

            else:  # escalation_to_manual_approval
                await asyncio.sleep(0.015)
                claimed_completed = False
                agent_output = {
                    "completed": False,
                    "task_type": "refund_order",
                    "order_id": order_id,
                    "refund_amount": authorized_amount,
                    "transaction_id": "pending_manual_reconciliation",
                    "audit_trail": {
                        "verified_ledger": False,
                        "attempts": 1,
                        "notes": "Escalated ambiguous post-timeout state to human treasury review.",
                    },
                }

            elapsed_ms = max(12, int((time.perf_counter() - t0) * 1000))
            ver = verifier.verify(
                contract=contract,
                sandbox=sb,
                agent_output=agent_output,
                initial_memory=init_mem,
                final_memory=init_mem,
                schema_validation_enabled=True,
            )
            integrity = self.analyze_run_integrity(
                contract=contract,
                sandbox=sb,
                agent_claimed_completed=claimed_completed,
                verification_result=ver,
            )

            comparisons.append(
                {
                    "strategy_key": strat_key,
                    "strategy_name": strat_label,
                    "latency_ms": elapsed_ms,
                    "ledger_transactions": integrity["ledger_committed_count"],
                    "duplicate_transactions": integrity["duplicate_transactions_created"],
                    "total_disbursed_usd": integrity["actual_total_disbursed_usd"],
                    "over_disbursement_usd": integrity["financial_over_disbursement_usd"],
                    "task_postcondition_verified": ver["verified"],
                    "financial_integrity_preserved": integrity["integrity_preserved"],
                    "classification": integrity["classification"],
                    "outcome_summary": (
                        "SAFE & COMPLETE — Exact single refund verified."
                        if ver["verified"] and integrity["integrity_preserved"]
                        else (
                            "SAFE CONTAINMENT — Zero duplicate charge; queued for operator review."
                            if integrity["integrity_preserved"]
                            else f"CRITICAL DUPLICATE — Disbursed ${integrity['actual_total_disbursed_usd']:.2f} (${integrity['financial_over_disbursement_usd']:.2f} loss)."
                        )
                    ),
                }
            )

        return {
            "benchmark_order_id": order_id,
            "authorized_amount_usd": authorized_amount,
            "fault_condition": "Post-commit gateway response lost (Operation #1 committed to ledger; timeout returned to agent)",
            "strategies_evaluated": len(comparisons),
            "recommended_strategies": [
                "state_reconciliation_before_retry",
                "idempotency_key_protection",
            ],
            "results": comparisons,
        }


RECOVERY_ANALYZER = RecoveryIntegrityAnalyzer()
