from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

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

        # 2. Hackathon Flagship Demo (Part 18): Lost Refund Ack -> Duplicate Transaction Detected
        flagship = await client.post(
            "/api/v1/demos?wait=true",
            json={"demo_type": "hackathon_duplicate_refund"},
        )
        assert flagship.status_code == 200
        f_exp = flagship.json()["experiment"]
        assert f_exp["status"] == "completed"
        assert f_exp["verdict"] == "FAIL"
        f_detail = (await client.get(f"/api/v1/experiments/{f_exp['id']}")).json()
        assert f_detail["runs"][0]["duplicate_executions"] == 1
        assert f_detail["experiment"]["recovery_analysis"]["total_duplicate_transactions"] == 1
        bench = f_detail["experiment"]["recovery_analysis"]["strategy_benchmark"]
        assert bench["strategies_evaluated"] == 5

        # 3. Verified Recovery Demo: ResilientOrderOps-v3 reconciles ledger with 0 duplicates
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

        # JSON & PDF report export check (zero deprecation warnings)
        json_rep = await client.get(f"/api/v1/reports/{exp1['id']}/json")
        assert json_rep.status_code == 200
        assert "report_payload" in json_rep.json()

        pdf_rep = await client.get(f"/api/v1/reports/{exp1['id']}/pdf")
        assert pdf_rep.status_code == 200
        assert pdf_rep.headers["content-type"] == "application/pdf"
        assert pdf_rep.content.startswith(b"%PDF-")

        # 4. Unrecoverable / Adversarial Failure Demo
        demo2 = await client.post(
            "/api/v1/demos?wait=true",
            json={"demo_type": "unrecoverable_failure"},
        )
        assert demo2.status_code == 200
        exp2 = demo2.json()["experiment"]
        assert exp2["verdict"] == "FAIL"
        detail2 = (await client.get(f"/api/v1/experiments/{exp2['id']}")).json()
        assert len(detail2["vulnerabilities"]) >= 2

        # 5. Autonomous Failure Discovery workflow (Part 9)
        agents = (await client.get("/api/v1/agents")).json()["agents"]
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
        assert len(disc_json["discovered_scenarios"]) == 2
        assert disc_json["launched_experiment"]["status"] == "completed"

    await DB.close()
