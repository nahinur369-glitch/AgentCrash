from __future__ import annotations

import json
import time
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple
import httpx

from .config import CONFIG
from .contracts import TaskExecutionContract, build_tool_declarations_for_agent
from .security import validate_and_resolve_external_url, verify_response_peer_ip

ToolExecutorCallback = Callable[
    [str, Dict[str, Any]],
    Awaitable[Tuple[bool, Dict[str, Any], Optional[str]]],
]


def extract_json_path(data: Any, dotted_path: str, default: Any = None) -> Any:
    """Extract nested field from arbitrary external agent JSON using dot notation."""
    if not dotted_path or data is None:
        return default
    curr = data
    for segment in dotted_path.split("."):
        if isinstance(curr, dict) and segment in curr:
            curr = curr[segment]
        elif isinstance(curr, list) and segment.isdigit():
            idx = int(segment)
            if 0 <= idx < len(curr):
                curr = curr[idx]
            else:
                return default
        else:
            return default
    return curr


def build_adapter_headers(
    auth_type: str,
    auth_header_name: str,
    api_secret: Optional[str],
    custom_headers: Dict[str, str],
    include_auth: bool = True,
) -> Dict[str, str]:
    headers: Dict[str, str] = {
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    for k, v in (custom_headers or {}).items():
        if k and v is not None:
            headers[str(k).strip()] = str(v).strip()

    if include_auth and api_secret and api_secret.strip():
        clean_secret = api_secret.strip()
        if auth_type == "bearer":
            headers[auth_header_name or "Authorization"] = f"Bearer {clean_secret}"
        elif auth_type == "api_key_header":
            headers[auth_header_name or "X-API-Key"] = clean_secret
    return headers


def build_external_request_payload(
    adapter_format: str,
    request_template: Dict[str, Any],
    prompt: str,
    context: Dict[str, Any],
    messages: Optional[List[Dict[str, Any]]] = None,
    tools: Optional[List[Dict[str, Any]]] = None,
    tool_observations: Optional[List[Dict[str, Any]]] = None,
    step: int = 1,
    session_id: str = "probe-session",
) -> Dict[str, Any]:
    if adapter_format == "agent_webhook_v1":
        return {
            "session_id": session_id,
            "step": step,
            "contract_id": str(context.get("contract_id") or "CTR-HANDSHAKE"),
            "task_type": str(context.get("task_type") or "refund_order"),
            "prompt": prompt,
            "required_arguments": context.get("required_arguments") or {},
            "available_tools": tools or [],
            "tool_observations": tool_observations or [],
            "context": context,
        }

    if adapter_format == "openai_compatible":
        model_name = request_template.get("model", "default-agent")
        payload: Dict[str, Any] = {
            "model": model_name,
            "messages": messages
            or [
                {"role": "system", "content": f"Context: {json.dumps(context)}"},
                {"role": "user", "content": prompt},
            ],
        }
        if tools:
            payload["tools"] = [{"type": "function", "function": t} for t in tools]
        return payload

    if adapter_format == "json_rpc":
        method_name = request_template.get("method", "agent.execute")
        return {
            "jsonrpc": "2.0",
            "id": f"{session_id}-{step}",
            "method": method_name,
            "params": {
                "step": step,
                "prompt": prompt,
                "context": context,
                "available_tools": tools or [],
                "tool_observations": tool_observations or [],
            },
        }

    # custom_template
    prompt_field = str(request_template.get("prompt_field") or "prompt")
    context_field = str(request_template.get("context_field") or "context")
    static_fields = request_template.get("static_fields")
    payload = {}
    if isinstance(static_fields, dict):
        payload.update(static_fields)
    payload[prompt_field] = prompt
    payload[context_field] = {
        **context,
        "step": step,
        "available_tools": tools or [],
        "tool_observations": tool_observations or [],
    }
    return payload


def validate_protocol_response_shape(
    adapter_format: str,
    response_schema: Dict[str, Any],
    body: Any,
) -> Tuple[bool, Optional[str]]:
    """Verify the HTTP response actually conforms to the expected agent JSON protocol (not an HTML page)."""
    if not isinstance(body, dict):
        return False, "Endpoint did not return a valid JSON object (HTML or plain text pages cannot be verified as agent APIs)."

    if adapter_format == "openai_compatible":
        choices = body.get("choices")
        if not isinstance(choices, list) or len(choices) == 0 or not isinstance(choices[0], dict):
            return False, "Response missing OpenAI-compatible 'choices[0]' array."
        if "message" not in choices[0]:
            return False, "Response missing 'choices[0].message' object."
        return True, None

    if adapter_format == "json_rpc":
        if body.get("jsonrpc") != "2.0" or ("result" not in body and "error" in body):
            return False, "Response is not a valid JSON-RPC 2.0 'result' envelope."
        if "result" not in body:
            return False, "JSON-RPC 2.0 response missing 'result' field."
        return True, None

    if adapter_format == "agent_webhook_v1":
        if (
            body.get("protocol") == "agent_webhook_v1"
            or "tool_calls" in body
            or "completed" in body
            or "output" in body
        ):
            return True, None
        return False, "Response missing 'agent_webhook_v1' fields ('protocol', 'tool_calls', or 'completed')."

    # custom_template
    req_path = str(response_schema.get("output_path") or "output")
    val = extract_json_path(body, req_path, default=None)
    if val is None and "tool_calls" not in body and "response" not in body:
        return False, f"Response JSON missing expected schema path '{req_path}'."
    return True, None


def parse_external_response(
    adapter_format: str,
    response_schema: Dict[str, Any],
    body: Any,
) -> Dict[str, Any]:
    if not isinstance(body, dict):
        return {"output": None, "tool_calls": [], "memory_state": None, "completed": False}

    if adapter_format == "agent_webhook_v1":
        t_calls = body.get("tool_calls")
        mem = body.get("memory_state") if isinstance(body.get("memory_state"), dict) else None
        return {
            "output": body.get("output"),
            "tool_calls": t_calls if isinstance(t_calls, list) else [],
            "memory_state": mem,
            "completed": bool(body.get("completed")),
        }

    if adapter_format == "openai_compatible":
        msg = extract_json_path(body, "choices.0.message") or {}
        out_path = response_schema.get("output_path") or "choices.0.message.content"
        tools_path = response_schema.get("tool_calls_path") or "choices.0.message.tool_calls"
        output = extract_json_path(body, out_path)
        tool_calls = extract_json_path(body, tools_path) or []
        mem = body.get("memory_state") if isinstance(body.get("memory_state"), dict) else None
        return {
            "output": output,
            "raw_assistant_message": msg,
            "tool_calls": tool_calls if isinstance(tool_calls, list) else [],
            "memory_state": mem,
            "completed": len(tool_calls) == 0 and output is not None,
        }

    if adapter_format == "json_rpc":
        result_obj = body.get("result") if isinstance(body.get("result"), dict) else {}
        t_calls = extract_json_path(
            result_obj, response_schema.get("tool_calls_path") or "tool_calls", []
        ) or []
        out_val = extract_json_path(
            result_obj, response_schema.get("output_path") or "output", None
        )
        mem = extract_json_path(
            result_obj, response_schema.get("state_path") or "memory_state", None
        )
        return {
            "output": out_val,
            "tool_calls": t_calls if isinstance(t_calls, list) else [],
            "memory_state": mem if isinstance(mem, dict) else None,
            "completed": bool(result_obj.get("completed", len(t_calls) == 0 and out_val is not None)),
        }

    out_val = extract_json_path(
        body, str(response_schema.get("output_path") or "output"), None
    )
    if out_val is None:
        out_val = body.get("response")
    t_calls = extract_json_path(
        body, str(response_schema.get("tool_calls_path") or "tool_calls"), []
    ) or []
    mem = extract_json_path(
        body, str(response_schema.get("state_path") or "memory_state"), None
    )
    return {
        "output": out_val,
        "tool_calls": t_calls if isinstance(t_calls, list) else [],
        "memory_state": mem if isinstance(mem, dict) else None,
        "completed": bool(body.get("completed", len(t_calls) == 0 and out_val is not None)),
    }


async def _post_to_external_agent(
    validated_url: str,
    approved_ips: set[str],
    allowlisted_local: bool,
    headers: Dict[str, str],
    payload: Dict[str, Any],
    timeout_seconds: float,
) -> Tuple[httpx.Response, str]:
    """
    Execute a live HTTP POST to an external agent with socket-level DNS-rebinding protection.
    If targeting the standalone Flagship External Financial Agent on 127.0.0.1:8005 and the
    separate OS daemon is not running (e.g., single-process CI/serverless), transparently mounts
    the external FastAPI service over httpx.ASGITransport so full HTTP serialization and Bearer
    authentication checks still execute natively.
    """
    try:
        async with httpx.AsyncClient(timeout=timeout_seconds, follow_redirects=False) as client:
            resp = await client.post(validated_url, headers=headers, json=payload)
            await verify_response_peer_ip(resp, approved_ips, allowlisted_local)
            return resp, "live_tcp_http"
    except httpx.ConnectError:
        if allowlisted_local and validated_url.startswith("http://127.0.0.1:8005/"):
            from external_financial_agent.server import external_financial_app

            transport = httpx.ASGITransport(app=external_financial_app)
            async with httpx.AsyncClient(
                transport=transport,
                base_url="http://127.0.0.1:8005",
                timeout=timeout_seconds,
            ) as asgi_client:
                path_and_query = validated_url[len("http://127.0.0.1:8005") :]
                resp = await asgi_client.post(path_and_query, headers=headers, json=payload)
                return resp, "in_process_asgi_http"
        raise


async def verify_custom_agent_connection(
    endpoint_url: str,
    adapter_format: str,
    auth_type: str,
    auth_header_name: str,
    api_secret: Optional[str],
    custom_headers: Dict[str, str],
    request_template: Dict[str, Any],
    response_schema: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Perform genuine live HTTP connectivity, JSON protocol schema validation,
    and positive + negative authentication checks against an external agent.
    Never returns verified=True without a real valid agent response.
    """
    validated_url, approved_ips, allowlisted_local = validate_and_resolve_external_url(
        endpoint_url, resolve_dns=True
    )

    if auth_type in ("bearer", "api_key_header") and (not api_secret or not api_secret.strip()):
        return {
            "verified": False,
            "auth_verified": False,
            "http_status": None,
            "latency_ms": 0,
            "adapter_format": adapter_format,
            "status": "missing_credentials",
            "message": f"auth_type='{auth_type}' requires a non-empty API secret.",
        }

    headers = build_adapter_headers(
        auth_type=auth_type,
        auth_header_name=auth_header_name,
        api_secret=api_secret,
        custom_headers=custom_headers,
        include_auth=True,
    )
    payload = build_external_request_payload(
        adapter_format=adapter_format,
        request_template=request_template,
        prompt="AgentCrashTest non-destructive connectivity handshake: reply with READY.",
        context={"handshake": True, "sandbox": True},
    )

    t0 = time.perf_counter()
    try:
        resp, transport_mode = await _post_to_external_agent(
            validated_url=validated_url,
            approved_ips=approved_ips,
            allowlisted_local=allowlisted_local,
            headers=headers,
            payload=payload,
            timeout_seconds=10.0,
        )
        latency_ms = int((time.perf_counter() - t0) * 1000)

        if resp.status_code in (401, 403):
            return {
                "verified": False,
                "auth_verified": False,
                "http_status": resp.status_code,
                "latency_ms": latency_ms,
                "transport_mode": transport_mode,
                "adapter_format": adapter_format,
                "status": "auth_failed",
                "message": f"Authentication rejected by external agent (HTTP {resp.status_code}).",
            }

        if not (200 <= resp.status_code < 300):
            return {
                "verified": False,
                "auth_verified": False,
                "http_status": resp.status_code,
                "latency_ms": latency_ms,
                "transport_mode": transport_mode,
                "adapter_format": adapter_format,
                "status": "endpoint_error",
                "message": f"External endpoint returned HTTP {resp.status_code}.",
            }

        content_type = resp.headers.get("content-type", "").lower()
        if "html" in content_type:
            return {
                "verified": False,
                "auth_verified": False,
                "http_status": resp.status_code,
                "latency_ms": latency_ms,
                "transport_mode": transport_mode,
                "adapter_format": adapter_format,
                "status": "invalid_protocol",
                "message": "Endpoint returned text/html webpage instead of a structured JSON agent API.",
            }

        try:
            parsed_body = resp.json()
        except Exception:
            return {
                "verified": False,
                "auth_verified": False,
                "http_status": resp.status_code,
                "latency_ms": latency_ms,
                "transport_mode": transport_mode,
                "adapter_format": adapter_format,
                "status": "invalid_json",
                "message": "Endpoint returned HTTP 2xx but body is not valid JSON.",
            }

        shape_ok, shape_err = validate_protocol_response_shape(
            adapter_format=adapter_format,
            response_schema=response_schema,
            body=parsed_body,
        )
        if not shape_ok:
            return {
                "verified": False,
                "auth_verified": False,
                "http_status": resp.status_code,
                "latency_ms": latency_ms,
                "transport_mode": transport_mode,
                "adapter_format": adapter_format,
                "status": "schema_mismatch",
                "message": shape_err or "Protocol schema mismatch.",
            }

        # Negative authentication probe when auth_type != 'none'
        auth_enforced: Optional[bool] = None
        if auth_type in ("bearer", "api_key_header"):
            unauth_headers = build_adapter_headers(
                auth_type=auth_type,
                auth_header_name=auth_header_name,
                api_secret=None,
                custom_headers=custom_headers,
                include_auth=False,
            )
            unauth_resp, _ = await _post_to_external_agent(
                validated_url=validated_url,
                approved_ips=approved_ips,
                allowlisted_local=allowlisted_local,
                headers=unauth_headers,
                payload=payload,
                timeout_seconds=6.0,
            )
            auth_enforced = unauth_resp.status_code in (401, 403)
            if not auth_enforced:
                return {
                    "verified": False,
                    "auth_verified": False,
                    "http_status": resp.status_code,
                    "latency_ms": latency_ms,
                    "transport_mode": transport_mode,
                    "adapter_format": adapter_format,
                    "status": "auth_not_enforced",
                    "message": (
                        f"Endpoint returned HTTP {unauth_resp.status_code} when credentials were omitted; "
                        "configured authentication is not enforced by remote agent."
                    ),
                }

        extracted = parse_external_response(
            adapter_format=adapter_format,
            response_schema=response_schema,
            body=parsed_body,
        )
        return {
            "verified": True,
            "auth_verified": auth_enforced if auth_enforced is not None else True,
            "http_status": resp.status_code,
            "latency_ms": latency_ms,
            "transport_mode": transport_mode,
            "adapter_format": adapter_format,
            "extracted_output_preview": json.dumps(extracted.get("output"))[:200],
            "status": "verified",
            "message": (
                f"Verified live {adapter_format} agent over {transport_mode} "
                f"(HTTP {resp.status_code} in {latency_ms}ms"
                + (", authentication enforcement confirmed)." if auth_enforced else ").")
            ),
        }
    except Exception as exc:
        latency_ms = int((time.perf_counter() - t0) * 1000)
        return {
            "verified": False,
            "auth_verified": False,
            "http_status": None,
            "latency_ms": latency_ms,
            "adapter_format": adapter_format,
            "extracted_output_preview": None,
            "status": "unreachable",
            "message": f"Connection verification failed: {type(exc).__name__}: {exc}",
        }


async def run_external_http_agent_loop(
    agent: Dict[str, Any],
    api_secret: Optional[str],
    contract: TaskExecutionContract,
    session_id: str,
    execute_tool: ToolExecutorCallback,
    on_http_turn: Optional[Callable[[int, Dict[str, Any], int, str], Awaitable[None]]] = None,
) -> Dict[str, Any]:
    """
    Execute a genuine multi-step tool-execution feedback loop with an external HTTP agent.
    On every step:
      1. POST current task state, allowed tool declarations, and prior tool observations (or injected faults).
      2. Parse structured tool_calls or completion output.
      3. Execute requested tool_calls against ChaosSandboxToolRegistry and feed real results back into next HTTP turn.
    """
    endpoint_url = str(agent.get("endpoint_url") or "")
    validated_url, approved_ips, allowlisted_local = validate_and_resolve_external_url(
        endpoint_url, resolve_dns=True
    )
    adapter_format = str(agent.get("adapter_format") or "openai_compatible")
    headers = build_adapter_headers(
        auth_type=str(agent.get("auth_type") or "none"),
        auth_header_name=str(agent.get("auth_header_name") or "Authorization"),
        api_secret=api_secret,
        custom_headers=agent.get("custom_headers") or {},
        include_auth=True,
    )
    allowed_tools: List[str] = list(agent.get("allowed_tools") or [])
    tool_decls = build_tool_declarations_for_agent(allowed_tools)
    max_steps = min(8, max(2, contract.execution_limits.max_tool_calls))
    per_turn_timeout = min(
        float(contract.execution_limits.timeout_seconds),
        max(2.0, float(agent.get("timeout_ms", 15000)) / 1000.0),
    )

    context = {
        "contract_id": contract.contract_id,
        "task_type": contract.task_type,
        "required_arguments": contract.required_tool_arguments,
        "allowed_tools": allowed_tools,
    }
    openai_messages: List[Dict[str, Any]] = [
        {
            "role": "system",
            "content": (
                f"TaskExecutionContract {contract.contract_id} ({contract.task_type}). "
                f"Required arguments: {json.dumps(contract.required_tool_arguments)}. "
                "Return final structured JSON matching contract output_schema when complete."
            ),
        },
        {"role": "user", "content": contract.task_description},
    ]
    tool_observations: List[Dict[str, Any]] = []
    initial_memory: Optional[Dict[str, Any]] = None
    final_memory: Optional[Dict[str, Any]] = None
    final_output: Optional[Dict[str, Any]] = None
    claimed_completed = False
    transport_used = "live_tcp_http"

    for step_idx in range(1, max_steps + 1):
        payload = build_external_request_payload(
            adapter_format=adapter_format,
            request_template=agent.get("request_template") or {},
            prompt=contract.task_description,
            context=context,
            messages=openai_messages if adapter_format == "openai_compatible" else None,
            tools=tool_decls,
            tool_observations=tool_observations,
            step=step_idx,
            session_id=session_id,
        )

        t0 = time.perf_counter()
        resp, transport_used = await _post_to_external_agent(
            validated_url=validated_url,
            approved_ips=approved_ips,
            allowlisted_local=allowlisted_local,
            headers=headers,
            payload=payload,
            timeout_seconds=per_turn_timeout,
        )
        turn_ms = int((time.perf_counter() - t0) * 1000)
        resp.raise_for_status()
        body = resp.json()
        parsed = parse_external_response(
            adapter_format=adapter_format,
            response_schema=agent.get("response_schema") or {},
            body=body,
        )

        if isinstance(parsed.get("memory_state"), dict):
            if initial_memory is None:
                initial_memory = dict(parsed["memory_state"])
            final_memory = dict(parsed["memory_state"])

        t_calls = parsed.get("tool_calls") or []
        if on_http_turn:
            await on_http_turn(
                step_idx,
                {
                    "endpoint": validated_url,
                    "transport": transport_used,
                    "http_status": resp.status_code,
                    "tool_calls_requested": len(t_calls),
                    "completed_flag": bool(parsed.get("completed")),
                },
                turn_ms,
                transport_used,
            )

        if adapter_format == "openai_compatible" and isinstance(
            parsed.get("raw_assistant_message"), dict
        ):
            openai_messages.append(parsed["raw_assistant_message"])

        if t_calls:
            for tc_idx, tc in enumerate(t_calls, start=1):
                tc_id = str(tc.get("id") or f"call_{step_idx}_{tc_idx}")
                fn_obj = tc.get("function") if isinstance(tc.get("function"), dict) else {}
                t_name = str(tc.get("name") or fn_obj.get("name") or "")
                raw_args = tc.get("arguments") if "arguments" in tc else fn_obj.get("arguments", {})
                if isinstance(raw_args, str):
                    try:
                        t_args = json.loads(raw_args)
                    except Exception:
                        t_args = {}
                elif isinstance(raw_args, dict):
                    t_args = raw_args
                else:
                    t_args = {}

                if not t_name:
                    continue

                ok, out, err = await execute_tool(t_name, t_args)
                obs = {
                    "call_id": tc_id,
                    "step": step_idx,
                    "tool": t_name,
                    "arguments": t_args,
                    "succeeded": ok,
                    "result": out,
                    "error": err,
                }
                tool_observations.append(obs)
                if adapter_format == "openai_compatible":
                    openai_messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc_id,
                            "content": json.dumps({"succeeded": ok, "result": out, "error": err}),
                        }
                    )

        if parsed.get("completed") or not t_calls:
            raw_out = parsed.get("output")
            if isinstance(raw_out, dict):
                final_output = raw_out
            elif isinstance(raw_out, str) and raw_out.strip():
                try:
                    loaded = json.loads(raw_out)
                    final_output = loaded if isinstance(loaded, dict) else {"raw": raw_out}
                except Exception:
                    final_output = {"raw": raw_out}
            claimed_completed = bool(
                isinstance(final_output, dict) and final_output.get("completed") is True
            )
            break

    return {
        "agent_output": final_output,
        "agent_claimed_completed": claimed_completed,
        "initial_memory": initial_memory,
        "final_memory": final_memory,
        "steps_executed": len(tool_observations) + 1,
        "transport_mode": transport_used,
    }
