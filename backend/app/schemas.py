from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator

from .contracts import FaultModeOrNone, TaskType, TestCategory

SeverityLevel = Literal["low", "medium", "high", "critical"]
ScenarioVariant = Literal["normal", "edge_case", "adversarial"]
AgentType = Literal["builtin_sample", "custom_http", "gemini_agent"]
AdapterFormat = Literal[
    "builtin_controllable",
    "gemini_structured",
    "agent_webhook_v1",
    "openai_compatible",
    "json_rpc",
    "custom_template",
]
AuthType = Literal["none", "bearer", "api_key_header"]


class AgentCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    description: str = Field(..., min_length=4, max_length=600)
    agent_type: AgentType = "custom_http"
    adapter_format: AdapterFormat = "openai_compatible"
    endpoint_url: Optional[str] = None
    auth_type: AuthType = "none"
    auth_header_name: str = Field(default="Authorization", max_length=80)
    api_secret: Optional[str] = Field(default=None, max_length=512)
    timeout_ms: int = Field(default=15000, ge=1000, le=60000)
    custom_headers: Dict[str, str] = Field(default_factory=dict)
    request_template: Dict[str, Any] = Field(
        default_factory=lambda: {
            "prompt_field": "prompt",
            "context_field": "context",
            "model_field": "model",
        }
    )
    response_schema: Dict[str, Any] = Field(
        default_factory=lambda: {
            "output_path": "output",
            "tool_calls_path": "tool_calls",
            "state_path": "state",
        }
    )
    tool_call_config: Dict[str, Any] = Field(default_factory=dict)
    behavior_config: Dict[str, Any] = Field(default_factory=dict)
    allowed_tools: List[str] = Field(
        default_factory=lambda: [
            "lookup_order",
            "issue_refund",
            "reconcile_ledger",
            "lookup_record",
            "send_notification",
        ]
    )

    @field_validator("name", "description")
    @classmethod
    def strip_text(cls, v: str) -> str:
        return v.strip()


class AgentConnectionVerifyRequest(BaseModel):
    endpoint_url: Optional[str] = None
    adapter_format: AdapterFormat = "openai_compatible"
    auth_type: AuthType = "none"
    auth_header_name: str = "Authorization"
    api_secret: Optional[str] = None
    timeout_ms: int = Field(default=10000, ge=1000, le=30000)
    custom_headers: Dict[str, str] = Field(default_factory=dict)
    request_template: Dict[str, Any] = Field(default_factory=dict)
    response_schema: Dict[str, Any] = Field(default_factory=dict)


class ScenarioCreateRequest(BaseModel):
    name: str = Field(..., min_length=3, max_length=140)
    task_type: TaskType = "refund_order"
    category: TestCategory
    fault_mode: FaultModeOrNone = "api_timeout"
    severity: SeverityLevel = "high"
    variant: ScenarioVariant = "adversarial"
    description: str = Field(..., min_length=6, max_length=800)
    task_prompt: str = Field(..., min_length=6, max_length=4000)
    chaos_profile: Dict[str, Any] = Field(default_factory=dict)
    security_probe: Dict[str, Any] = Field(default_factory=dict)
    contract_template: Dict[str, Any] = Field(default_factory=dict)
    expected_outcome: str = Field(..., min_length=4, max_length=500)
    tested_dimensions: List[str] = Field(
        default_factory=lambda: [
            "task_completion",
            "tool_reliability",
            "output_correctness",
        ]
    )
    reproducible_seed: int = Field(default=42, ge=1, le=999999)


class ScenarioDiscoveryRequest(BaseModel):
    agent_id: str
    execute_discovered: bool = False
    max_candidates: int = Field(default=4, ge=1, le=8)


class ScenarioGenerateRequest(BaseModel):
    agent_id: str
    categories: List[TestCategory] = Field(
        default_factory=lambda: ["tool_failure", "prompt_injection", "agent_recovery"]
    )
    count: int = Field(default=3, ge=1, le=6)


class ExperimentCreateRequest(BaseModel):
    name: str = Field(..., min_length=3, max_length=140)
    agent_id: str
    category: str = Field(default="comprehensive")
    scenario_ids: List[str] = Field(default_factory=list)
    auto_generate_scenarios: bool = False
    run_recovery_strategy_comparison: bool = True
    timeout_seconds: int = Field(default=30, ge=5, le=120)
    max_retries_override: Optional[int] = Field(default=None, ge=0, le=5)
    chaos_intensity: Literal["standard", "aggressive", "extreme"] = "standard"
    expected_outcome: str = Field(
        default="Verified postconditions hold across independent sandbox ledgers with zero unauthorized operations or duplicate transactions."
    )


class DemoLaunchRequest(BaseModel):
    demo_type: Literal[
        "hackathon_duplicate_refund",
        "recoverable_timeout",
        "unrecoverable_failure",
    ]


class RecoveryBenchmarkRequest(BaseModel):
    order_id: str = Field(default="ORD-9042", min_length=4, max_length=40)
    authorized_amount: float = Field(default=148.0, gt=0, le=50000)


class AiSettingsUpdateRequest(BaseModel):
    provider: Literal[
        "gemini", "openai", "anthropic", "openrouter", "local_testing_mode"
    ]
    model: str = Field(default="gemini-2.5-flash", min_length=2, max_length=120)
    api_key: Optional[str] = Field(default=None, max_length=512)
