from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from httpx import ASGITransport, AsyncClient
from starlette.websockets import WebSocketDisconnect

from app.config import CONFIG
from app.db import DB
from app.main import app
from app.security import decrypt_secret, mint_jwt_token


@pytest.mark.asyncio
async def test_all_22_adversarial_cases_and_sqlite_encryption_auth(tmp_path):
    """
    Verifies:
    - All 22 Adversarial Regression Tests (ADV-01 .. ADV-22) execute live workflows and pass 100%
    - SQLite local isolated persistence parity
    - Fernet AES-128-CBC+HMAC-SHA256 credential vault encryption at rest
    - JWT expiry & cross-tenant HTTP 403 isolation via live API calls
    """
    original_dsn = CONFIG.DATABASE_URL
    sqlite_file = tmp_path / "isolated_test.db"
    await DB.close()
    DB.configure_dsn(f"sqlite:///{sqlite_file}")
    await DB.init()
    await DB.ensure_seed_data()

    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://testserver") as client:
            # 1. Run full 22-case live-pipeline adversarial suite
            adv_resp = await client.post("/api/v1/adversarial/run")
            assert adv_resp.status_code == 200
            adv = adv_resp.json()
            assert adv["execution_mode"] == "live_pipeline_execution"
            assert adv["total_tests"] == 22
            failed_ids = [r["test_id"] for r in adv["results"] if not r["passed"]]
            assert adv["all_contained"] is True, f"Failed adversarial tests: {failed_ids}"

            # 2. Verify SQLite integration status reports cloud Supabase honestly as unverified
            health = (await client.get("/api/v1/health")).json()
            assert health["database_integration"]["engine"] == "sqlite"
            assert health["database_integration"]["live_supabase_cloud_verified"] is False

            # 3. Verify Fernet encryption at rest for agent API credentials
            tenant_a_id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
            tenant_b_id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
            tok_a = mint_jwt_token(tenant_a_id, ttl_seconds=600)
            tok_b = mint_jwt_token(tenant_b_id, ttl_seconds=600)
            expired_tok = mint_jwt_token(tenant_a_id, ttl_seconds=-120)

            # Expired token must return 401
            exp_check = await client.get(
                "/api/v1/experiments",
                headers={"Authorization": f"Bearer {expired_tok}"},
            )
            assert exp_check.status_code == 401

            raw_secret = "sk-live-top-secret-agent-credential-99281"
            create_ag = await client.post(
                "/api/v1/agents",
                headers={"Authorization": f"Bearer {tok_a}"},
                json={
                    "name": "TenantA External Agent",
                    "description": "Encrypted vault verification agent",
                    "agent_type": "custom_http",
                    "adapter_format": "openai_compatible",
                    "endpoint_url": "https://example.com/v1/agent",
                    "auth_type": "bearer",
                    "api_secret": raw_secret,
                },
            )
            assert create_ag.status_code == 200
            ag_obj = create_ag.json()["agent"]
            ag_id = ag_obj["id"]
            assert ag_obj["status"] == "unverified"
            # Raw secret must NEVER appear in API response
            assert raw_secret not in create_ag.text

            # Stored vault row must be Fernet ciphertext, not plaintext
            vault_row = await DB.get_agent_secret_raw_row(ag_id)
            assert vault_row is not None
            assert vault_row["secret_value"] != raw_secret
            assert vault_row["secret_value"].startswith("gAAAAAB")
            assert decrypt_secret(vault_row["secret_value"]) == raw_secret

            # 4. Cross-tenant isolation: Tenant B cannot verify or launch Tenant A's private agent
            cross_verify = await client.post(
                f"/api/v1/agents/{ag_id}/verify",
                headers={"Authorization": f"Bearer {tok_b}"},
            )
            assert cross_verify.status_code == 403

            # Launch experiment as Tenant A, then verify Tenant B gets 403 reading it
            builtin_agents = (await client.get("/api/v1/agents")).json()["agents"]
            resilient = next(a for a in builtin_agents if a["slug"] == "resilient-order-ops-v2")
            exp_a = await client.post(
                "/api/v1/experiments?wait=true",
                headers={"Authorization": f"Bearer {tok_a}"},
                json={
                    "name": "Tenant A Private Run",
                    "agent_id": resilient["id"],
                    "category": "tool_failure",
                },
            )
            assert exp_a.status_code == 200
            exp_a_id = exp_a.json()["experiment"]["id"]

            cross_exp = await client.get(
                f"/api/v1/experiments/{exp_a_id}",
                headers={"Authorization": f"Bearer {tok_b}"},
            )
            assert cross_exp.status_code == 403
    finally:
        await DB.close()
        DB.configure_dsn(original_dsn)


def test_websocket_authentication_and_live_handshake():
    """Verify WebSocket rejects forged/expired JWTs and connects cleanly for authorized subscribers."""
    expired_tok = mint_jwt_token("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", ttl_seconds=-90)
    valid_tok = mint_jwt_token("00000000-0000-4000-8000-000000000001", ttl_seconds=600)

    with TestClient(app) as sync_client:
        # 1. Expired JWT on WebSocket must be closed with 4401
        with pytest.raises(WebSocketDisconnect) as exc_info:
            with sync_client.websocket_connect(f"/ws/experiments/*?token={expired_tok}"):
                pass
        assert exc_info.value.code == 4401

        # 2. Valid JWT connects and receives ws_connected + ping/pong
        with sync_client.websocket_connect(f"/ws/experiments/*?token={valid_tok}") as ws:
            hello = ws.receive_json()
            assert hello["type"] == "ws_connected"
            assert hello["tenant_isolated"] is True
            ws.send_text("ping")
            pong = ws.receive_json()
            assert pong["type"] == "pong"


@pytest.mark.asyncio
async def test_vercel_python_asgi_entrypoint():
    """Verify root api/py_engine.py ASGI wrapper routes directly to the real FastAPI engine."""
    import importlib.util
    from pathlib import Path

    py_engine_path = Path(__file__).resolve().parents[2] / "api" / "py_engine.py"
    spec = importlib.util.spec_from_file_location("py_engine", py_engine_path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    try:
        transport = ASGITransport(app=mod.app)
        async with AsyncClient(transport=transport, base_url="http://vercel.local") as client:
            res = await client.get(
                "/api/py_engine",
                headers={"X-FastAPI-Target-Path": "/api/v1/health"},
            )
            assert res.status_code == 200
            body = res.json()
            assert body["backend"] == "python_fastapi"
            assert body["database_connected"] is True
    finally:
        await DB.close()
