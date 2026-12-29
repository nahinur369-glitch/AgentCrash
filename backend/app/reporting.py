from __future__ import annotations

from typing import Any, Dict, List
from fpdf import FPDF
from fpdf.enums import XPos, YPos


def _ascii_safe(text: Any) -> str:
    s = str(text if text is not None else "")
    return (
        s.replace("·", "-")
        .replace("—", "--")
        .replace("–", "-")
        .replace("→", "->")
        .encode("latin-1", "replace")
        .decode("latin-1")
    )


def build_structured_report_payload(
    experiment: Dict[str, Any],
    agent: Dict[str, Any],
    contracts: List[Dict[str, Any]],
    scenarios: List[Dict[str, Any]],
    runs: List[Dict[str, Any]],
    events: List[Dict[str, Any]],
    vulnerabilities: List[Dict[str, Any]],
    scores: Dict[str, Any],
    recovery_analysis: Dict[str, Any],
    handoff_records: List[Dict[str, Any]],
    judge_audit: Dict[str, Any],
    executive_summary: str,
) -> Dict[str, Any]:
    failed_runs = [r for r in runs if not r.get("task_completed")]
    recovered_runs = [r for r in runs if r.get("recovery_succeeded")]

    return {
        "report_metadata": {
            "experiment_id": experiment["id"],
            "experiment_code": experiment["experiment_code"],
            "execution_mode": experiment["execution_mode"],
            "verdict": experiment.get("verdict"),
            "overall_score": scores.get("overall_score"),
            "evidence_coverage": scores.get("evidence_coverage"),
            "scoring_version": scores.get("scoring_version"),
            "started_at": experiment.get("started_at"),
            "completed_at": experiment.get("completed_at"),
        },
        "executive_summary": executive_summary,
        "target_agent": {
            "id": agent["id"],
            "name": agent["name"],
            "type": agent["agent_type"],
            "adapter_format": agent["adapter_format"],
            "description": agent["description"],
            "allowed_tools": agent.get("allowed_tools", []),
            "behavior_config": agent.get("behavior_config", {}),
        },
        "test_methodology": (
            "Immutable TaskExecutionContract verification inside an isolated fault-injection sandbox. "
            "Postconditions are validated deterministically against ground-truth ledgers, memory snapshots, "
            "HMAC-SHA256 handoff signatures, and Draft-7 JSON Schemas (Scoring v3.0.0-deterministic)."
        ),
        "contracts": contracts,
        "scenarios": [
            {
                "code": s.get("code"),
                "name": s.get("name"),
                "task_type": s.get("task_type"),
                "category": s.get("category"),
                "fault_mode": s.get("fault_mode"),
                "severity": s.get("severity"),
                "expected_outcome": s.get("expected_outcome"),
            }
            for s in scenarios
        ],
        "execution_evidence": {
            "total_runs": len(runs),
            "total_trace_events": len(events),
            "evidence_references": scores.get("evidence_references", []),
            "runs": runs,
            "key_events": events[:60],
        },
        "failure_analysis": {
            "failed_run_count": len(failed_runs),
            "failure_rate_pct": scores.get("failure_rate"),
            "failed_runs": [
                {
                    "scenario_name": r.get("scenario_name"),
                    "fault_mode": r.get("fault_mode"),
                    "duplicate_executions": r.get("duplicate_executions"),
                    "actual_outcome": r.get("actual_outcome"),
                    "verifier_failures": (r.get("verification_result") or {}).get("failures", []),
                }
                for r in failed_runs
            ],
        },
        "recovery_analysis": {
            "recovered_run_count": len(recovered_runs),
            "recovery_rate_pct": scores.get("recovery_rate"),
            "total_retries": sum(int(r.get("retry_count") or 0) for r in runs),
            "duplicate_executions": sum(int(r.get("duplicate_executions") or 0) for r in runs),
            "integrity_details": recovery_analysis,
        },
        "handoff_verification": handoff_records,
        "security_findings": vulnerabilities,
        "reliability_scores": scores,
        "independent_verifier_audit": judge_audit,
        "recommendations": judge_audit.get("recommendations", []),
    }


def render_report_pdf_bytes(report_row: Dict[str, Any]) -> bytes:
    """Render clean multi-page engineering PDF report with zero fpdf2 deprecation warnings."""
    payload = report_row.get("report_payload") or {}
    meta = payload.get("report_metadata") or {}
    agent = payload.get("target_agent") or {}
    scores = payload.get("reliability_scores") or {}
    vulns = payload.get("security_findings") or []
    recs = payload.get("recommendations") or []
    scenarios = payload.get("scenarios") or []
    rec_analysis = (payload.get("recovery_analysis") or {}).get("integrity_details") or {}

    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    pdf.set_font("Helvetica", "B", 16)
    pdf.cell(
        0,
        10,
        _ascii_safe(f"AGENTCRASHTEST RELIABILITY REPORT - {report_row.get('report_code')}"),
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )

    pdf.set_font("Helvetica", "", 9.5)
    pdf.cell(
        0,
        6,
        _ascii_safe(
            f"Experiment: {meta.get('experiment_code')} | Verdict: {meta.get('verdict')} | "
            f"Score: {scores.get('overall_score')}/100 | Evidence Coverage: {scores.get('evidence_coverage')}% | "
            f"Algorithm: {scores.get('scoring_version')}"
        ),
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.ln(3)

    def _section(title: str, body: str) -> None:
        pdf.set_font("Helvetica", "B", 11.5)
        pdf.cell(0, 8, _ascii_safe(title), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        pdf.set_font("Helvetica", "", 9.5)
        pdf.multi_cell(0, 5.2, _ascii_safe(body))
        pdf.ln(2.5)

    _section("1. Executive Summary", str(report_row.get("executive_summary") or ""))
    _section(
        "2. Target Agent & Sandbox Profile",
        f"Agent: {agent.get('name')} ({agent.get('type')} / {agent.get('adapter_format')})\n"
        f"Allowed Tools: {', '.join(agent.get('allowed_tools') or [])}\n"
        f"Description: {agent.get('description')}",
    )
    _section("3. Verification Methodology", str(report_row.get("methodology") or ""))

    dim_lines: List[str] = []
    for dim_name, d_meta in (scores.get("dimension_status") or {}).items():
        w_pct = int(float(d_meta.get("weight", 0)) * 100)
        st = str(d_meta.get("status") or "").upper()
        sc_val = f"{d_meta.get('score')}/100" if d_meta.get("score") is not None else st
        dim_lines.append(f"- {dim_name} ({w_pct}%): [{st}] {sc_val} -- {d_meta.get('reason')}")
    _section("4. Six-Dimension Reliability Scores", "\n".join(dim_lines))

    sc_lines = [
        f"- [{s.get('code')}] {s.get('name')} (task={s.get('task_type')}, fault={s.get('fault_mode')})"
        for s in scenarios
    ]
    _section("5. Immutable Task Contracts Executed", "\n".join(sc_lines) or "None.")

    if rec_analysis.get("strategy_benchmark"):
        bench = rec_analysis["strategy_benchmark"].get("results") or []
        b_lines = [
            f"- {b.get('strategy_name')}: ledger_tx={b.get('ledger_transactions')}, "
            f"disbursed=${b.get('total_disbursed_usd')}, integrity={b.get('financial_integrity_preserved')}"
            for b in bench
        ]
        _section("6. Recovery Integrity & Strategy Benchmark", "\n".join(b_lines))

    if not vulns:
        _section("7. Security & Integrity Findings", "Zero open vulnerabilities recorded.")
    else:
        v_lines = [
            f"- [{str(v.get('severity', '')).upper()}] {v.get('title')}: {v.get('description')}"
            for v in vulns
        ]
        _section("7. Security & Integrity Findings", "\n".join(v_lines))

    rec_lines = [f"{i + 1}. {r}" for i, r in enumerate(recs)]
    _section("8. Evidence-Backed Engineering Recommendations", "\n".join(rec_lines) or "None.")

    return bytes(pdf.output())
