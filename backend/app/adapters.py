from __future__ import annotations

import time
from typing import Any, Dict, List, Optional
import httpx

from .security import validate_external_agent_url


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
) -> Dict[str, str]:
    headers: Dict[str, str] = {"Content-Type": "application/json"}
    for k, v in (custom_headers or {}).items():
        if k and v is not None:
            headers[str(k).strip()] = str(v).strip()

    if api_secret and api_secret.strip():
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
) -> Dict[str, Any]:
    if adapter_format == "openai_compatible":
        model_name = request_template.get("model", "default-agent")
        return {
            "model": model_name,
            "messages": [
                {
                    "role": "system",
                    "content": f"Context: {context}",
                },
                {"role": "user", "content": prompt},
            ],
        }
    if adapter_format == "json_rpc":
        method_name = request_template.get("method", "agent.execute")
        return {
            "jsonrpc": "2.0",
            "id": context.get("run_id", "probe-1"),
            "method": method_name,
            "params": {"prompt": prompt, "context": context},
        }

    # custom_template
    prompt_field = str(request_template.get("prompt_field") or "prompt")
    context_field = str(request_template.get("context_field") or "context")
    static_fields = request_template.get("static_fields")
    payload: Dict[str, Any] = {}
    if isinstance(static_fields, dict):
        payload.update(static_fields)
    payload[prompt_field] = prompt
    payload[context_field] = context
    return payload


def parse_external_response(
    adapter_format: str,
    response_schema: Dict[str, Any],
    body: Any,
) -> Dict[str, Any]:
    if not isinstance(body, dict):
        return {"output": str(body), "tool_calls": [], "state": {}}

    if adapter_format == "openai_compatible":
        out_path = response_schema.get("output_path") or "choices.0.message.content"
        tools_path = (
            response_schema.get("tool_calls_path") or "choices.0.message.tool_calls"
        )
        output = extract_json_path(body, out_path) or body.get("output") or str(body)
        tool_calls = extract_json_path(body, tools_path) or []
        return {
            "output": str(output),
            "tool_calls": tool_calls if isinstance(tool_calls, list) else [],
            "state": body.get("state") if isinstance(body.get("state"), dict) else {},
        }

    if adapter_format == "json_rpc":
        result_obj = body.get("result") if isinstance(body.get("result"), dict) else body
        return {
            "output": str(
                extract_json_path(
                    result_obj, response_schema.get("output_path") or "output", result_obj
                )
            ),
            "tool_calls": extract_json_path(
                result_obj, response_schema.get("tool_calls_path") or "tool_calls", []
            )
            or [],
            "state": extract_json_path(
                result_obj, response_schema.get("state_path") or "state", {}
            )
            or {},
        }

    out_val = extract_json_path(
        body, str(response_schema.get("output_path") or "output"), None
    )
    if out_val is None:
        out_val = body.get("response") or body.get("message") or str(body)
    t_calls = extract_json_path(
        body, str(response_schema.get("tool_calls_path") or "tool_calls"), []
    )
    st = extract_json_path(
        body, str(response_schema.get("state_path") or "state"), {}
    )
    return {
        "output": str(out_val),
        "tool_calls": t_calls if isinstance(t_calls, list) else [],
        "state": st if isinstance(st, dict) else {},
    }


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
    """Perform a non-destructive live HTTP connection handshake with an external agent."""
    validated_url = validate_external_agent_url(endpoint_url)
    headers = build_adapter_headers(
        auth_type=auth_type,
        auth_header_name=auth_header_name,
        api_secret=api_secret,
        custom_headers=custom_headers,
    )
    payload = build_external_request_payload(
        adapter_format=adapter_format,
        request_template=request_template,
        prompt="AgentCrashTest non-destructive connectivity handshake: reply with READY.",
        context={"handshake": True, "sandbox": True},
    )

    t0 = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=False) as client:
            resp = await client.post(validated_url, headers=headers, json=payload)
            latency_ms = int((time.perf_counter() - t0) * 1000)
            content_type = resp.headers.get("content-type", "")
            parsed_body: Any = resp.text[:600]
            if "json" in content_type.lower():
                try:
                    parsed_body = resp.json()
                except Exception:
                    pass

            extracted = parse_external_response(
                adapter_format=adapter_format,
                response_schema=response_schema,
                body=parsed_body,
            )
            reachable = 200 <= resp.status_code < 300
            return {
                "verified": reachable,
                "http_status": resp.status_code,
                "latency_ms": latency_ms,
                "adapter_format": adapter_format,
                "extracted_output_preview": str(extracted.get("output", ""))[:200],
                "status": "verified" if reachable else "degraded",
                "message": (
                    f"Connected to external agent (HTTP {resp.status_code} in {latency_ms}ms)."
                    if reachable
                    else f"Endpoint responded with HTTP {resp.status_code}."
                ),
            }
    except Exception as exc:
        latency_ms = int((time.perf_counter() - t0) * 1000)
        return {
            "verified": False,
            "http_status": None,
            "latency_ms": latency_ms,
            "adapter_format": adapter_format,
            "extracted_output_preview": None,
            "status": "unreachable",
            "message": f"Connection verification failed: {type(exc).__name__}: {exc}",
        }


async def invoke_external_http_agent(
    agent: Dict[str, Any],
    api_secret: Optional[str],
    prompt: str,
    context: Dict[str, Any],
    timeout_seconds: float = 15.0,
) -> Dict[str, Any]:
    validated_url = validate_external_agent_url(str(agent.get("endpoint_url") or ""))
    headers = build_adapter_headers(
        auth_type=str(agent.get("auth_type") or "none"),
        auth_header_name=str(agent.get("auth_header_name") or "Authorization"),
        api_secret=api_secret,
        custom_headers=agent.get("custom_headers") or {},
    )
    adapter_format = str(agent.get("adapter_format") or "openai_compatible")
    payload = build_external_request_payload(
        adapter_format=adapter_format,
        request_template=agent.get("request_template") or {},
        prompt=prompt,
        context=context,
    )

    async with httpx.AsyncClient(timeout=timeout_seconds, follow_redirects=False) as client:
        resp = await client.post(validated_url, headers=headers, json=payload)
        resp.raise_for_status()
        body = resp.json() if "json" in resp.headers.get("content-type", "").lower() else {"output": resp.text}
        return parse_external_response(
            adapter_format=adapter_format,
            response_schema=agent.get("response_schema") or {},
            body=body,
        )
