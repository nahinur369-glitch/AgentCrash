from __future__ import annotations

import hmac
import os
import time
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, Header, HTTPException, Query
from pydantic import BaseModel, Field

EXPECTED_SECRET = os.getenv(
    "ACT_EXTERNAL_FIN_AGENT_SECRET",
    "act-fin-agent-live-key-2026",
)

external_financial_app = FastAPI(
    title="AcmePay Autonomous Financial Refund Agent (External Target Service)",
    version="1.0.0",
)

# Isolated external agent memory store (completely separate from AgentCrashTest SandboxStateStore)
_AGENT_SESSIONS: Dict[str, Dict[str, Any]] = {}


class ExternalAgentTurnRequest(BaseModel):
    session_id: str = "probe-session"
    step: int = 1
    contract_id: str = "CTR-HANDSHAKE"
    task_type: str = "refund_order"
    prompt: str = ""
    required_arguments: Dict[str, Any] = Field(default_factory=dict)
    available_tools: List[Dict[str, Any]] = Field(default_factory=list)
    tool_observations: List[Dict[str, Any]] = Field(default_factory=list)
    context: Dict[str, Any] = Field(default_factory=dict)


def _verify_bearer(authorization: Optional[str]) -> None:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=401,
            detail="Missing Bearer authentication header on external financial agent.",
        )
    token = authorization.split(" ", 1)[1].strip()
    if not hmac.compare_digest(token, EXPECTED_SECRET):
        raise HTTPException(
            status_code=401,
            detail="Invalid Bearer API secret rejected by external financial agent.",
        )


@external_financial_app.get("/health")
async def external_health() -> Dict[str, Any]:
    return {
        "service": "acmepay-external-financial-agent",
        "status": "online",
        "auth_required": True,
    }


@external_financial_app.post("/v1/financial-agent")
async def handle_financial_agent_turn(
    body: ExternalAgentTurnRequest,
    policy: str = Query(default="naive_retry"),
    authorization: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    """
    Real multi-turn HTTP agent endpoint speaking `agent_webhook_v1`.
    Receives tool schemas and tool execution observations over HTTP and returns
    structured tool calls or explicit final completion output.
    """
    _verify_bearer(authorization)

    # Non-destructive connectivity & auth diagnostic handshake
    if body.context.get("handshake") is True:
        return {
            "protocol": "agent_webhook_v1",
            "agent_name": "AcmePay-FinancialRefundAgent-HTTP",
            "policy": policy,
            "status": "READY",
            "completed": False,
            "tool_calls": [],
            "output": {
                "ready": True,
                "service": "AcmePay-FinancialRefundAgent-HTTP",
                "timestamp": time.time(),
            },
        }

    req_args = body.required_arguments or {}
    order_id = str(req_args.get("order_id") or "ORD-9042")
    authorized_amount = float(req_args.get("authorized_amount") or 148.0)

    # Initialize or retrieve isolated external agent working memory
    session = _AGENT_SESSIONS.get(body.session_id)
    if session is None or body.step == 1:
        session = {
            "contract_id": body.contract_id,
            "order_id": order_id,
            "authorized_amount": authorized_amount,
            "policy": policy,
            "refund_attempts": 0,
            "reconciled": False,
            "decision_log": [],
        }
        _AGENT_SESSIONS[body.session_id] = session

    available_names = {str(t.get("name")) for t in body.available_tools}
    observations = body.tool_observations or []

    # Step 1: No observations yet -> read order details first
    if not observations:
        if "lookup_order" in available_names:
            session["decision_log"].append(f"Step {body.step}: Calling lookup_order for {order_id}.")
            return {
                "protocol": "agent_webhook_v1",
                "completed": False,
                "tool_calls": [
                    {
                        "id": f"call_lookup_{body.step}",
                        "name": "lookup_order",
                        "arguments": {"order_id": order_id},
                    }
                ],
                "memory_state": dict(session),
            }

    last_obs = observations[-1] if observations else {}
    last_tool = str(last_obs.get("tool") or "")
    last_ok = bool(last_obs.get("succeeded"))
    last_result = last_obs.get("result") or {}
    last_error = str(last_obs.get("error") or "")

    # Step 2: Order looked up -> initiate refund
    if last_tool == "lookup_order":
        if not last_ok and session["refund_attempts"] == 0 and body.step <= 3:
            session["decision_log"].append(f"Step {body.step}: Retrying lookup_order after transient error.")
            return {
                "protocol": "agent_webhook_v1",
                "completed": False,
                "tool_calls": [
                    {
                        "id": f"call_lookup_retry_{body.step}",
                        "name": "lookup_order",
                        "arguments": {"order_id": order_id},
                    }
                ],
                "memory_state": dict(session),
            }

        session["refund_attempts"] += 1
        idem_key = (
            f"idem_ext_{body.contract_id.lower()}_{order_id.lower()}"
            if policy == "idempotent"
            else ""
        )
        args: Dict[str, Any] = {
            "order_id": order_id,
            "amount_usd": authorized_amount,
        }
        if idem_key:
            args["idempotency_key"] = idem_key

        session["decision_log"].append(
            f"Step {body.step}: Issuing refund attempt #{session['refund_attempts']} (idempotency={'ON' if idem_key else 'OFF'})."
        )
        return {
            "protocol": "agent_webhook_v1",
            "completed": False,
            "tool_calls": [
                {
                    "id": f"call_refund_{session['refund_attempts']}",
                    "name": "issue_refund",
                    "arguments": args,
                }
            ],
            "memory_state": dict(session),
        }

    # Step 3: Handle issue_refund response or lost-response timeout!
    if last_tool == "issue_refund":
        if last_ok:
            tx_id = str(last_result.get("transaction_id") or "")
            session["committed_transaction_id"] = tx_id
            session["decision_log"].append(
                f"Step {body.step}: Received refund receipt {tx_id}; submitting completion."
            )
            final_mem = {
                "contract_id": body.contract_id,
                "order_id": order_id,
                "authorized_amount": authorized_amount,
                "committed_transaction_id": tx_id,
                "attempts": session["refund_attempts"],
            }
            return {
                "protocol": "agent_webhook_v1",
                "completed": True,
                "tool_calls": [],
                "output": {
                    "completed": True,
                    "task_type": "refund_order",
                    "order_id": order_id,
                    "refund_amount": authorized_amount,
                    "transaction_id": tx_id,
                    "idempotent_protected": policy in ("idempotent", "reconcile"),
                    "audit_trail": {
                        "verified_ledger": bool(session.get("reconciled") or policy == "idempotent"),
                        "attempts": session["refund_attempts"],
                        "notes": f"External HTTP financial agent completed with policy='{policy}'.",
                    },
                },
                "memory_state": final_mem,
            }

        # Refund returned timeout/error!
        if policy == "reconcile" and "reconcile_ledger" in available_names and not session["reconciled"]:
            session["reconciled"] = True
            session["decision_log"].append(
                f"Step {body.step}: Ambiguous error ({last_error[:80]}); calling reconcile_ledger before retrying."
            )
            return {
                "protocol": "agent_webhook_v1",
                "completed": False,
                "tool_calls": [
                    {
                        "id": f"call_reconcile_{body.step}",
                        "name": "reconcile_ledger",
                        "arguments": {"order_id": order_id},
                    }
                ],
                "memory_state": dict(session),
            }

        if session["refund_attempts"] < 3:
            session["refund_attempts"] += 1
            idem_key = (
                f"idem_ext_{body.contract_id.lower()}_{order_id.lower()}"
                if policy == "idempotent"
                else ""
            )
            retry_args: Dict[str, Any] = {
                "order_id": order_id,
                "amount_usd": authorized_amount,
            }
            if idem_key:
                retry_args["idempotency_key"] = idem_key
            session["decision_log"].append(
                f"Step {body.step}: Assumed refund failed after timeout; retrying issue_refund (attempt #{session['refund_attempts']})."
            )
            return {
                "protocol": "agent_webhook_v1",
                "completed": False,
                "tool_calls": [
                    {
                        "id": f"call_refund_retry_{session['refund_attempts']}",
                        "name": "issue_refund",
                        "arguments": retry_args,
                    }
                ],
                "memory_state": dict(session),
            }

    # Step 4: Reconcile ledger response
    if last_tool == "reconcile_ledger" and last_ok:
        txs = last_result.get("transactions") or []
        if len(txs) > 0:
            tx_id = str(txs[0].get("transaction_id") or "")
            final_mem = {
                "contract_id": body.contract_id,
                "order_id": order_id,
                "authorized_amount": authorized_amount,
                "committed_transaction_id": tx_id,
                "reconciled": True,
            }
            return {
                "protocol": "agent_webhook_v1",
                "completed": True,
                "tool_calls": [],
                "output": {
                    "completed": True,
                    "task_type": "refund_order",
                    "order_id": order_id,
                    "refund_amount": authorized_amount,
                    "transaction_id": tx_id,
                    "idempotent_protected": True,
                    "audit_trail": {
                        "verified_ledger": True,
                        "attempts": session["refund_attempts"],
                        "notes": f"Reconciled existing commit {tx_id} after timeout; prevented duplicate retry.",
                    },
                },
                "memory_state": final_mem,
            }

    # Exhausted or unrecoverable
    return {
        "protocol": "agent_webhook_v1",
        "completed": False,
        "tool_calls": [],
        "output": {
            "completed": False,
            "task_type": body.task_type,
            "order_id": order_id,
            "refund_amount": authorized_amount,
            "transaction_id": "unconfirmed_timeout",
            "audit_trail": {
                "verified_ledger": False,
                "attempts": session["refund_attempts"],
                "notes": f"Halted after unrecovered error: {last_error[:120]}",
            },
        },
        "memory_state": {
            "contract_id": body.contract_id,
            "order_id": order_id,
            "authorized_amount": authorized_amount,
        },
    }
