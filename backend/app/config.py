from __future__ import annotations

import base64
import hashlib
import os
from dataclasses import dataclass, field
from typing import Dict, Optional


DEFAULT_DEV_JWT_SECRET = "super-secret-jwt-token-with-at-least-32-characters-long"
DEFAULT_DEV_SIGNING_KEY = "act-dev-handoff-hmac-signing-key-32b-minimum"
DEFAULT_DEV_FERNET_SEED = "act-dev-fernet-authenticated-vault-seed-2026"


def derive_fernet_key(raw_key_or_seed: str) -> bytes:
    """Return a valid 32-byte URL-safe base64 Fernet key."""
    candidate = raw_key_or_seed.strip().encode("utf-8")
    try:
        decoded = base64.urlsafe_b64decode(candidate)
        if len(decoded) == 32:
            return candidate
    except Exception:
        pass
    digest = hashlib.sha256(candidate).digest()
    return base64.urlsafe_b64encode(digest)


@dataclass
class RuntimeAiSettings:
    """Server-side AI provider configuration (raw keys encrypted/isolated on server)."""

    provider: str = field(default_factory=lambda: _detect_initial_provider())
    model: str = field(default_factory=lambda: _detect_initial_model())
    gemini_api_key: Optional[str] = field(
        default_factory=lambda: os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    )
    openai_api_key: Optional[str] = field(
        default_factory=lambda: os.getenv("OPENAI_API_KEY")
    )
    anthropic_api_key: Optional[str] = field(
        default_factory=lambda: os.getenv("ANTHROPIC_API_KEY")
    )
    openrouter_api_key: Optional[str] = field(
        default_factory=lambda: os.getenv("OPENROUTER_API_KEY")
    )

    def active_api_key(self) -> Optional[str]:
        if self.provider == "gemini":
            return self.gemini_api_key
        if self.provider == "openai":
            return self.openai_api_key
        if self.provider == "anthropic":
            return self.anthropic_api_key
        if self.provider == "openrouter":
            return self.openrouter_api_key
        return None

    def is_live_llm_ready(self) -> bool:
        key = self.active_api_key()
        return bool(key and key.strip()) and self.provider != "local_testing_mode"

    def effective_execution_mode(self) -> str:
        if not self.is_live_llm_ready():
            return "local_testing_mode"
        if self.provider == "gemini":
            return "gemini_live"
        return "external_llm_live"

    def masked_summary(self) -> Dict[str, object]:
        def _mask(val: Optional[str]) -> Optional[str]:
            if not val or len(val.strip()) < 6:
                return None
            clean = val.strip()
            return f"{clean[:4]}...{clean[-3:]}"

        return {
            "provider": self.provider,
            "model": self.model,
            "live_llm_configured": self.is_live_llm_ready(),
            "execution_mode": self.effective_execution_mode(),
            "configured_keys": {
                "gemini": _mask(self.gemini_api_key),
                "openai": _mask(self.openai_api_key),
                "anthropic": _mask(self.anthropic_api_key),
                "openrouter": _mask(self.openrouter_api_key),
            },
            "remaining_configuration": (
                []
                if self.is_live_llm_ready()
                else [
                    "Set GEMINI_API_KEY in Settings or server environment variables to activate live Gemini model reasoning (currently executing deterministic sandbox evaluation)."
                ]
            ),
        }


def _detect_initial_provider() -> str:
    if os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY"):
        return "gemini"
    if os.getenv("OPENAI_API_KEY"):
        return "openai"
    if os.getenv("ANTHROPIC_API_KEY"):
        return "anthropic"
    if os.getenv("OPENROUTER_API_KEY"):
        return "openrouter"
    return "local_testing_mode"


def _detect_initial_model() -> str:
    if os.getenv("ACT_MODEL"):
        return os.getenv("ACT_MODEL", "gemini-2.5-flash")
    prov = _detect_initial_provider()
    if prov == "openai":
        return "gpt-4o-mini"
    if prov == "anthropic":
        return "claude-3-5-haiku-latest"
    if prov == "openrouter":
        return "google/gemini-2.5-flash"
    return "gemini-2.5-flash"


class AppConfig:
    ENVIRONMENT: str = os.getenv("ACT_ENV", "development").lower()
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL",
        "postgresql://postgres:postgres_local_password@127.0.0.1:54322/postgres",
    )
    SUPABASE_URL: Optional[str] = os.getenv("SUPABASE_URL")
    SUPABASE_SERVICE_ROLE_KEY: Optional[str] = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    SUPABASE_JWT_SECRET: str = os.getenv(
        "SUPABASE_JWT_SECRET", DEFAULT_DEV_JWT_SECRET
    )
    SUPABASE_JWT_ISSUER: str = os.getenv(
        "SUPABASE_JWT_ISSUER", "supabase-local"
    )
    SUPABASE_JWT_AUDIENCE: str = os.getenv(
        "SUPABASE_JWT_AUDIENCE", "authenticated"
    )
    SUPABASE_JWKS_URL: Optional[str] = os.getenv("SUPABASE_JWKS_URL")

    FERNET_KEY: bytes = derive_fernet_key(
        os.getenv("ACT_ENCRYPTION_KEY", DEFAULT_DEV_FERNET_SEED)
    )
    HANDOFF_SIGNING_KEY: str = os.getenv(
        "ACT_HANDOFF_SIGNING_KEY", DEFAULT_DEV_SIGNING_KEY
    )

    RATE_LIMIT_PER_MINUTE: int = int(os.getenv("ACT_RATE_LIMIT_PER_MINUTE", "240"))
    DEFAULT_EXECUTION_TIMEOUT_SECONDS: int = int(
        os.getenv("ACT_EXECUTION_TIMEOUT_SECONDS", "45")
    )
    ALLOW_PRIVATE_CUSTOM_ENDPOINTS: bool = (
        os.getenv("ACT_ALLOW_LOCAL_AGENT_ENDPOINTS", "false").lower() == "true"
    )

    def validate_production_config(self) -> None:
        """Enforce non-default secrets and strict SSRF isolation when ACT_ENV=production."""
        if self.ENVIRONMENT != "production":
            return
        errors: list[str] = []
        if self.SUPABASE_JWT_SECRET == DEFAULT_DEV_JWT_SECRET and not self.SUPABASE_JWKS_URL:
            errors.append("SUPABASE_JWT_SECRET or SUPABASE_JWKS_URL must be configured in production.")
        if os.getenv("ACT_ENCRYPTION_KEY", DEFAULT_DEV_FERNET_SEED) == DEFAULT_DEV_FERNET_SEED:
            errors.append("ACT_ENCRYPTION_KEY must be set to a strong unique Fernet key in production.")
        if self.HANDOFF_SIGNING_KEY == DEFAULT_DEV_SIGNING_KEY:
            errors.append("ACT_HANDOFF_SIGNING_KEY must be set to a non-default secret in production.")
        if self.ALLOW_PRIVATE_CUSTOM_ENDPOINTS:
            errors.append("ACT_ALLOW_LOCAL_AGENT_ENDPOINTS cannot be enabled in production.")
        if errors:
            raise RuntimeError("Production startup security check failed: " + " | ".join(errors))


RUNTIME_AI = RuntimeAiSettings()
CONFIG = AppConfig()
