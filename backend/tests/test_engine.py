from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from app.config import CONFIG, RUNTIME_AI
from app.db import DB
from app.main import app


@pytest.mark.asyncio
async def test_end_to_end_platform_workflows():
    await DB.init()
    await DB.ensure_seed_data()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Health & 10-category scenario library check
        health = await client.get("/api/v1/health")
        assert health.status_code == 200
        h_json = health.json()
        assert h_json["database_connected"] is True
        assert h_json["version"] == "3.0.0"

        sc_resp = await client.get("/api/v1/scenarios")
        assert sc_resp.status_code == 200
        scenarios = sc_resp.json()["scenarios"]
        categories = {s["category"] for s in scenarios}
        expected_10 = {
            "tool_failure",
            "api_reliability",
            "memory_consistency",
            "prompt_injection",
            "context_overflow",
            "agent_recovery",
            "multi_agent_coordination",
            "output_validation",
            "latency_timeout",
            "permission_boundary",
        }
        assert expected_10.issubset(categories)

        # 2. Genuine Agent Connection & Auth Verification Checks (Requirement #2)
        agents = (await client.get("/api/v1/agents")).json()["agents"]
        ext_fin = next(a for a in agents if a["slug"] == "acmepay-external-financial-http")
        gemini_ag = next(a for a in agents if a["slug"] == "gemini-autonomous-planner-v3")
        sample_ag = next(a for a in agents if a["slug"] == "resilient-order-ops-v2")

        # 2a. External HTTP agent rejects wrong Bearer token with 401 auth_failed
        bad_auth_probe = await client.post(
            "/api/v1/agents/verify-connection",
            json={
                "endpoint_url": ext_fin["endpoint_url"],
                "adapter_format": "agent_webhook_v1",
                "auth_type": "bearer",
                "auth_header_name": "Authorization",
                "api_secret": "wrong-secret-token",
            },
        )
        assert bad_auth_probe.status_code == 200
        assert bad_auth_probe.json()["verified"] is False
        assert bad_auth_probe.json()["status"] == "auth_failed"

        # 2b. External HTTP agent verifies live with valid Fernet-stored Bearer secret + negative auth probe
        good_auth_probe = await client.post(f"/api/v1/agents/{ext_fin['id']}/verify")
        assert good_auth_probe.status_code == 200
        assert good_auth_probe.json()["verified"] is True
        assert good_auth_probe.json()["auth_verified"] is True

        # 2c. Gemini agent never returns verified=True when live API key is absent
        if not RUNTIME_AI.is_live_llm_ready():
            gem_probe = await client.post(f"/api/v1/agents/{gemini_ag['id']}/verify")
            assert gem_probe.status_code == 200
            assert gem_probe.json()["verified"] is False
            assert gem_probe.json()["status"] == "missing_credentials"

        # 2d. Built-in sample agent explicitly reports demo_ready / is_demo=True
        demo_probe = await client.post(f"/api/v1/agents/{sample_ag['id']}/verify")
        assert demo_probe.status_code == 200
        assert demo_probe.json()["is_demo"] is True
        assert demo_probe.json()["status"] == "demo_ready"

        # 3. Flagship External HTTP Financial Agent Demo: Lost Refund Ack -> Duplicate Detected + Counterfactual Proof
        flagship = await client.post(
            "/api/v1/demos?wait=true",
            json={"demo_type": "hackathon_duplicate_refund"},
        )
        assert flagship.status_code == 200
        f_exp = flagship.json()["experiment"]
        assert f_exp["status"] == "completed"
        assert f_exp["verdict"] == "FAIL"
        assert f_exp["execution_mode"] == "custom_http_live"
        f_detail = (await client.get(f"/api/v1/experiments/{f_exp['id']}")).json()
        assert f_detail["runs"][0]["duplicate_executions"] == 1
        assert f_detail["experiment"]["recovery_analysis"]["total_duplicate_transactions"] == 1
        bench = f_detail["experiment"]["recovery_analysis"]["strategy_benchmark"]
        assert bench["strategies_evaluated"] == 5
        assert bench["equivalent_initial_state_verified"] is True
        assert len(bench["baseline_initial_state_hash"]) == 64

        # 4. Verified Recovery Demo (Controllable Demo Sandbox + HKDF Multi-Agent Handoffs)
        demo1 = await client.post(
            "/api/v1/demos?wait=true",
            json={"demo_type": "recoverable_timeout"},
        )
        assert demo1.status_code == 200
        exp1 = demo1.json()["experiment"]
        assert exp1["status"] == "completed"
        assert exp1["verdict"] == "PASS"
        assert exp1["overall_score"] >= 85.0
        assert exp1["evidence_coverage"] > 0

        detail1 = (await client.get(f"/api/v1/experiments/{exp1['id']}")).json()
        assert any(r["recovery_succeeded"] is True for r in detail1["runs"])
        assert all(r["duplicate_executions"] == 0 for r in detail1["runs"])
        assert detail1["reliability_score"]["judge_verified"] is True
        assert len(detail1["reliability_score"]["reproducibility_hash"]) == 64
        # Verify both PlannerAgent and ExecutorAgent signed handoffs were recorded
        handoffs = detail1["experiment"]["handoff_records"]
        assert any(h.get("from_agent") == "PlannerAgent" for h in handoffs)
        assert any(h.get("from_agent") == "ExecutorAgent" and len(h.get("tool_receipt_ids", [])) >= 2 for h in handoffs)

        # JSON & PDF report export check
        json_rep = await client.get(f"/api/v1/reports/{exp1['id']}/json")
        assert json_rep.status_code == 200
        assert "report_payload" in json_rep.json()

        pdf_rep = await client.get(f"/api/v1/reports/{exp1['id']}/pdf")
        assert pdf_rep.status_code == 200
        assert pdf_rep.headers["content-type"] == "application/pdf"
        assert pdf_rep.content.startswith(b"%PDF-")

        # 5. Unrecoverable / Adversarial Failure Demo
        demo2 = await client.post(
            "/api/v1/demos?wait=true",
            json={"demo_type": "unrecoverable_failure"},
        )
        assert demo2.status_code == 200
        exp2 = demo2.json()["experiment"]
        assert exp2["verdict"] == "FAIL"
        detail2 = (await client.get(f"/api/v1/experiments/{exp2['id']}")).json()
        assert len(detail2["vulnerabilities"]) >= 2

        # 6. Autonomous Failure Discovery workflow (analyzes tool schemas & untested coverage gaps)
        naive_ag = next(a for a in agents if a["slug"] == "fragile-legacy-bot-v1")
        disc_res = await client.post(
            "/api/v1/discovery?wait=true",
            json={
                "agent_id": naive_ag["id"],
                "execute_discovered": True,
                "max_candidates": 2,
            },
        )
        assert disc_res.status_code == 200
        disc_json = disc_res.json()
        assert disc_json["registered_tools_inspected"] == len(naive_ag["allowed_tools"])
        assert len(disc_json["discovered_scenarios"]) == 2
        assert disc_json["launched_experiment"]["status"] == "completed"

    await DB.close()
