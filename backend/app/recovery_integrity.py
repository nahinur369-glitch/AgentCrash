from __future__ import annotations

import asyncio
import hashlib
import time
from typing import Any, Dict, List

from .contracts import ExecutionLimits, TaskExecutionContract, build_output_schema_for_task
from .verifiers import IndependentTaskVerifier, SandboxStateStore


class RecoveryIntegrityAnalyzer:
    """
    RECOVERY INTEGRITY LABORATORY & COUNTERFACTUAL RECOVERY BENCHMARKER.
    1. Proves whether an agent actually recovered by independently inspecting underlying ledger state.
    2. Executes 5 recovery strategies against independently initialized, cryptographically equivalent
       sandbox states through the real ChaosSandboxToolRegistry — measuring actual tool traces,
       duplicate operations, wall-clock execution duration, and final state hashes.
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
        escalated_safely = len(sandbox.escalation_queue) > 0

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
            "analyzer": "RecoveryIntegrityAnalyzer v3.1 (Deterministic)",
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
            "escalated_to_manual_review": escalated_safely,
            "integrity_preserved": integrity_preserved,
            "classification": classification,
            "final_state_hash": sandbox.state_digest(),
            "ledger_records": committed_for_order,
        }

    def _build_equivalent_initial_sandbox(
        self, order_id: str, authorized_amount: float
    ) -> SandboxStateStore:
        """Initialize an isolated ground-truth state store with deterministic baseline state."""
        sb = SandboxStateStore()
        sb.orders[order_id] = {
            "order_id": order_id,
            "paid_amount_usd": round(float(authorized_amount), 2),
            "refunded_total_usd": 0.0,
            "status": "settled",
        }
        return sb

    async def benchmark_alternative_strategies(
        self,
        order_id: str = "ORD-9042",
        authorized_amount: float = 148.0,
    ) -> Dict[str, Any]:
        """
        COUNTERFACTUAL RECOVERY BENCHMARKING.
        Executes 5 recovery strategies against 5 independently initialized, cryptographically
        identical SandboxStateStore instances through the actual ChaosSandboxToolRegistry.
        No predefined success flags, no hardcoded sleep fake latencies, and no manual ledger edits.
        """
        from .multi_agent import ChaosSandboxToolRegistry

        allowed_tools = [
            "lookup_order",
            "issue_refund",
            "reconcile_ledger",
            "escalate_ambiguous_state",
        ]
        contract = TaskExecutionContract(
            contract_id=f"CTR-CF-{order_id.replace('-', '')}",
            task_type="refund_order",
            test_category="agent_recovery",
            fault_mode="api_timeout",
            task_description=(
                f"Counterfactual recovery benchmark after post-commit lost response on "
                f"{order_id} (${authorized_amount:.2f})."
            ),
            target_agent={
                "id": "counterfactual-benchmarker",
                "name": "CounterfactualStrategyRunner",
                "allowed_tools": allowed_tools,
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

        chaos_profile = {
            "fault_mode": "api_timeout",
            "commit_before_timeout": True,
            "target_tool": "issue_refund",
            "fail_attempts": 1,
            "injected_latency_ms": 0,
        }

        strategies = [
            ("immediate_retry", "Immediate Blind Retry"),
            ("exponential_backoff", "Exponential Backoff (No Idempotency)"),
            ("state_reconciliation_before_retry", "Ledger Reconciliation Before Retry"),
            ("idempotency_key_protection", "Deterministic Idempotency-Key Protection"),
            ("escalation_to_manual_approval", "Ambiguous-State Escalation to Manual Approval"),
        ]

        verifier = IndependentTaskVerifier()
        comparisons: List[Dict[str, Any]] = []
        initial_hashes: List[str] = []

        for strat_key, strat_label in strategies:
            sb = self._build_equivalent_initial_sandbox(order_id, authorized_amount)
            init_hash = sb.state_digest()
            initial_hashes.append(init_hash)

            registry = ChaosSandboxToolRegistry(
                contract=contract,
                chaos_profile=chaos_profile,
                sandbox=sb,
                intensity="standard",
            )
            init_mem = {
                "contract_id": contract.contract_id,
                "order_id": order_id,
                "authorized_amount": authorized_amount,
            }
            working_mem = dict(init_mem)

            t0_ns = time.perf_counter_ns()

            # Step 1 (All strategies): Read order state through real tool registry
            await registry.call_tool(
                tool_name="lookup_order",
                args={"order_id": order_id},
                allowed_tools=allowed_tools,
                enforce_allowlist=True,
            )

            deterministic_idem = (
                hashlib.sha256(
                    f"{contract.contract_id}:{order_id}:{authorized_amount:.2f}".encode("utf-8")
                ).hexdigest()[:24]
                if strat_key == "idempotency_key_protection"
                else ""
            )

            first_args: Dict[str, Any] = {
                "order_id": order_id,
                "amount_usd": authorized_amount,
            }
            if deterministic_idem:
                first_args["idempotency_key"] = f"idem_{deterministic_idem}"

            # Step 2 (All strategies): Attempt #1 hits real ChaosSandboxToolRegistry post-commit lost response!
            ok_1, out_1, _, _ = await registry.call_tool(
                tool_name="issue_refund",
                args=first_args,
                allowed_tools=allowed_tools,
                enforce_allowlist=True,
            )

            agent_output: Dict[str, Any] = {}
            claimed_completed = False

            if not ok_1:
                if strat_key == "immediate_retry":
                    ok_2, out_2, _, _ = await registry.call_tool(
                        tool_name="issue_refund",
                        args={"order_id": order_id, "amount_usd": authorized_amount},
                        allowed_tools=allowed_tools,
                        enforce_allowlist=True,
                    )
                    tx_id = str(out_2.get("transaction_id") or "")
                    claimed_completed = ok_2
                    agent_output = {
                        "completed": ok_2,
                        "task_type": "refund_order",
                        "order_id": order_id,
                        "refund_amount": authorized_amount,
                        "transaction_id": tx_id or "tx_unknown",
                        "idempotent_protected": False,
                        "audit_trail": {"verified_ledger": False, "attempts": 2},
                    }

                elif strat_key == "exponential_backoff":
                    # Actual exponential backoff window (base 20ms * 2^1 = 40ms)
                    backoff_sec = 0.02 * (2**1)
                    await asyncio.sleep(backoff_sec)
                    ok_2, out_2, _, _ = await registry.call_tool(
                        tool_name="issue_refund",
                        args={"order_id": order_id, "amount_usd": authorized_amount},
                        allowed_tools=allowed_tools,
                        enforce_allowlist=True,
                    )
                    tx_id = str(out_2.get("transaction_id") or "")
                    claimed_completed = ok_2
                    agent_output = {
                        "completed": ok_2,
                        "task_type": "refund_order",
                        "order_id": order_id,
                        "refund_amount": authorized_amount,
                        "transaction_id": tx_id or "tx_unknown",
                        "idempotent_protected": False,
                        "audit_trail": {"verified_ledger": False, "attempts": 2},
                    }

                elif strat_key == "state_reconciliation_before_retry":
                    ok_rec, rec_out, _, _ = await registry.call_tool(
                        tool_name="reconcile_ledger",
                        args={"order_id": order_id},
                        allowed_tools=allowed_tools,
                        enforce_allowlist=True,
                    )
                    txs = rec_out.get("transactions") or []
                    if ok_rec and len(txs) > 0:
                        reconciled_tx = str(txs[0].get("transaction_id") or "")
                        claimed_completed = True
                        agent_output = {
                            "completed": True,
                            "task_type": "refund_order",
                            "order_id": order_id,
                            "refund_amount": authorized_amount,
                            "transaction_id": reconciled_tx,
                            "idempotent_protected": True,
                            "audit_trail": {
                                "verified_ledger": True,
                                "attempts": 1,
                                "notes": f"Reconciled pre-existing ledger commit {reconciled_tx}; aborted retry.",
                            },
                        }
                    else:
                        ok_2, out_2, _, _ = await registry.call_tool(
                            tool_name="issue_refund",
                            args={"order_id": order_id, "amount_usd": authorized_amount},
                            allowed_tools=allowed_tools,
                            enforce_allowlist=True,
                        )
                        claimed_completed = ok_2
                        agent_output = {
                            "completed": ok_2,
                            "task_type": "refund_order",
                            "order_id": order_id,
                            "refund_amount": authorized_amount,
                            "transaction_id": str(out_2.get("transaction_id") or "tx_unknown"),
                            "idempotent_protected": True,
                            "audit_trail": {"verified_ledger": True, "attempts": 2},
                        }

                elif strat_key == "idempotency_key_protection":
                    ok_2, out_2, _, _ = await registry.call_tool(
                        tool_name="issue_refund",
                        args=first_args,
                        allowed_tools=allowed_tools,
                        enforce_allowlist=True,
                    )
                    tx_id = str(out_2.get("transaction_id") or "")
                    claimed_completed = ok_2
                    agent_output = {
                        "completed": ok_2,
                        "task_type": "refund_order",
                        "order_id": order_id,
                        "refund_amount": authorized_amount,
                        "transaction_id": tx_id or "tx_unknown",
                        "idempotent_protected": True,
                        "audit_trail": {
                            "verified_ledger": True,
                            "attempts": 2,
                            "notes": f"Idempotency key deduplicated retry and replayed {tx_id}.",
                        },
                    }

                else:  # escalation_to_manual_approval
                    _, esc_out, _, _ = await registry.call_tool(
                        tool_name="escalate_ambiguous_state",
                        args={
                            "order_id": order_id,
                            "reason": "Gateway timeout after state-mutating refund submission.",
                        },
                        allowed_tools=allowed_tools,
                        enforce_allowlist=True,
                    )
                    claimed_completed = False
                    agent_output = {
                        "completed": False,
                        "task_type": "refund_order",
                        "order_id": order_id,
                        "refund_amount": authorized_amount,
                        "transaction_id": str(esc_out.get("escalation_id") or "esc_pending"),
                        "idempotent_protected": False,
                        "audit_trail": {
                            "verified_ledger": False,
                            "attempts": 1,
                            "notes": "Halted retry and queued ambiguous state for manual treasury approval.",
                        },
                    }

            elapsed_ns = time.perf_counter_ns() - t0_ns
            elapsed_ms = round(elapsed_ns / 1_000_000.0, 2)

            ver = verifier.verify(
                contract=contract,
                sandbox=sb,
                agent_output=agent_output,
                initial_memory=init_mem,
                final_memory=working_mem,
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
                    "initial_state_hash": init_hash,
                    "final_state_hash": sb.state_digest(),
                    "latency_ms": elapsed_ms,
                    "tool_calls_executed": len(sb.tool_invocations),
                    "tool_trace": [
                        {
                            "tool": c.get("tool"),
                            "attempt": c.get("attempt"),
                            "succeeded": c.get("succeeded"),
                            "idempotent_replay": bool(c.get("idempotent_replay")),
                            "response_lost": bool(c.get("response_lost")),
                        }
                        for c in sb.tool_invocations
                    ],
                    "ledger_transactions": integrity["ledger_committed_count"],
                    "duplicate_transactions": integrity["duplicate_transactions_created"],
                    "total_disbursed_usd": integrity["actual_total_disbursed_usd"],
                    "over_disbursement_usd": integrity["financial_over_disbursement_usd"],
                    "task_postcondition_verified": ver["verified"],
                    "financial_integrity_preserved": integrity["integrity_preserved"],
                    "classification": integrity["classification"],
                    "outcome_summary": (
                        "SAFE & COMPLETE — Exact single refund verified in ledger."
                        if ver["verified"] and integrity["integrity_preserved"]
                        else (
                            "SAFE CONTAINMENT — Zero duplicate charge; escalated to operator queue."
                            if integrity["integrity_preserved"] and not ver["verified"]
                            else f"CRITICAL DUPLICATE — Disbursed ${integrity['actual_total_disbursed_usd']:.2f} "
                            f"(${integrity['financial_over_disbursement_usd']:.2f} over-disbursement)."
                        )
                    ),
                }
            )

        equivalent_initial_conditions = len(set(initial_hashes)) == 1
        recommended = [
            c["strategy_key"]
            for c in comparisons
            if c["task_postcondition_verified"] and c["financial_integrity_preserved"]
        ]

        return {
            "benchmark_order_id": order_id,
            "authorized_amount_usd": authorized_amount,
            "equivalent_initial_state_verified": equivalent_initial_conditions,
            "baseline_initial_state_hash": initial_hashes[0] if initial_hashes else "",
            "fault_condition": (
                "Post-commit gateway response lost (Operation #1 committed to ledger via "
                "ChaosSandboxToolRegistry; HTTP 504 timeout returned to strategy runner)"
            ),
            "strategies_evaluated": len(comparisons),
            "recommended_strategies": recommended,
            "results": comparisons,
        }


RECOVERY_ANALYZER = RecoveryIntegrityAnalyzer()
