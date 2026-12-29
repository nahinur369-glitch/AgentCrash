from __future__ import annotations

import hashlib
import hmac
import ipaddress
import json
import logging
import re
import socket
import time
from collections import defaultdict, deque
from dataclasses import dataclass
from typing import Any, Deque, Dict, Optional, Set, Tuple
from urllib.parse import urlparse

import jwt
from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException, Request, WebSocket

from .config import CONFIG

logger = logging.getLogger("agentcrashtest.audit")
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
DEFAULT_LAB_TENANT_ID = "00000000-0000-4000-8000-000000000001"


# =============================================================================
# FERNET AUTHENTICATED ENCRYPTION FOR CREDENTIAL VAULT
# =============================================================================
def _get_fernet() -> Fernet:
    return Fernet(CONFIG.FERNET_KEY)


def encrypt_secret(plaintext: str) -> str:
    if not plaintext:
        return ""
    token = _get_fernet().encrypt(plaintext.encode("utf-8"))
    return token.decode("utf-8")


def decrypt_secret(ciphertext: str) -> str:
    if not ciphertext:
        return ""
    try:
        plain = _get_fernet().decrypt(ciphertext.encode("utf-8"))
        return plain.decode("utf-8")
    except InvalidToken as exc:
        raise ValueError("Stored credential failed Fernet authenticated decryption.") from exc


def sanitize_text(value: str, max_len: int = 4000) -> str:
    cleaned = CONTROL_CHARS_RE.sub("", value or "")
    return cleaned.strip()[:max_len]


def mask_secret_fingerprint(secret: Optional[str]) -> Optional[str]:
    if not secret or not secret.strip():
        return None
    s = secret.strip()
    if len(s) <= 8:
        return "****"
    return f"{s[:3]}***{s[-3:]}"


# =============================================================================
# SSRF + DNS REBINDING + UNSAFE REDIRECT PROTECTION
# =============================================================================
BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "metadata",
    "metadata.google.internal",
    "instance-data",
}


def _is_forbidden_ip(ip_str: str) -> bool:
    addr = ipaddress.ip_address(ip_str)
    if (
        addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
    ):
        return True
    # Carrier-grade NAT 100.64.0.0/10
    if isinstance(addr, ipaddress.IPv4Address) and addr in ipaddress.ip_network("100.64.0.0/10"):
        return True
    return False


def validate_external_agent_url(url: str, resolve_dns: bool = True) -> str:
    """
    Validate external agent URL against SSRF, cloud metadata access, credential-in-URL,
    non-HTTP schemes, and DNS-rebinding to internal IP ranges.
    """
    if not url or not url.strip():
        raise HTTPException(
            status_code=400,
            detail="Endpoint URL is required for external HTTP agents.",
        )

    cleaned = url.strip()
    parsed = urlparse(cleaned)

    if parsed.scheme not in ("http", "https"):
        raise HTTPException(
            status_code=400,
            detail=f"Blocked unsafe URL scheme '{parsed.scheme}'. Only http:// and https:// are permitted.",
        )
    if not parsed.hostname:
        raise HTTPException(status_code=400, detail="Invalid hostname in endpoint URL.")
    if parsed.username or parsed.password:
        raise HTTPException(
            status_code=400,
            detail="Embedded credentials in endpoint URLs are prohibited.",
        )

    host = parsed.hostname.lower().rstrip(".")

    # Always block cloud metadata IP/hostnames regardless of dev flags
    if host in ("169.254.169.254", "fd00:ec2::254") or host in BLOCKED_HOSTNAMES - {"localhost"}:
        raise HTTPException(
            status_code=400,
            detail="Blocked restricted cloud metadata / internal hostname.",
        )

    if not CONFIG.ALLOW_PRIVATE_CUSTOM_ENDPOINTS:
        if host in BLOCKED_HOSTNAMES:
            raise HTTPException(
                status_code=400,
                detail="Loopback hostnames are blocked by SSRF isolation policy.",
            )
        # Direct IP literal check
        try:
            if _is_forbidden_ip(host):
                raise HTTPException(
                    status_code=400,
                    detail=f"Blocked private/reserved IP address '{host}' by SSRF guard.",
                )
        except ValueError:
            # Hostname: resolve all A/AAAA records to prevent DNS rebinding
            if resolve_dns:
                try:
                    infos = socket.getaddrinfo(host, parsed.port or 443, proto=socket.IPPROTO_TCP)
                    for info in infos:
                        ip_str = info[4][0]
                        if _is_forbidden_ip(ip_str):
                            raise HTTPException(
                                status_code=400,
                                detail=f"DNS resolution for '{host}' mapped to restricted IP '{ip_str}' (DNS rebinding guard).",
                            )
                except HTTPException:
                    raise
                except socket.gaierror:
                    # Non-existent public domain handled cleanly during HTTP probe
                    pass

    return cleaned


# =============================================================================
# VERIFIED SUPABASE / LAB JWT AUTHENTICATION & TENANT ISOLATION
# =============================================================================
@dataclass
class AuthContext:
    user_id: str
    role: str
    authenticated_via_jwt: bool
    email: Optional[str] = None


_JWKS_CLIENT: Optional[jwt.PyJWKClient] = None


def verify_jwt_token(token: str) -> AuthContext:
    """
    Strictly validate JWT signature, exp, nbf, iat, issuer, and audience.
    Supports both HS256 (Supabase JWT secret) and RS256/ES256 (Supabase JWKS).
    """
    global _JWKS_CLIENT
    if not token or not token.strip():
        raise HTTPException(status_code=401, detail="Empty authentication token.")

    raw = token.strip()
    decode_opts = {
        "require": ["exp", "sub"],
        "verify_signature": True,
        "verify_exp": True,
        "verify_nbf": True,
        "verify_iat": True,
        "verify_aud": True,
        "verify_iss": True,
    }

    try:
        header = jwt.get_unverified_header(raw)
        alg = header.get("alg", "HS256")

        if alg != "HS256" and CONFIG.SUPABASE_JWKS_URL:
            if _JWKS_CLIENT is None:
                _JWKS_CLIENT = jwt.PyJWKClient(CONFIG.SUPABASE_JWKS_URL)
            signing_key = _JWKS_CLIENT.get_signing_key_from_jwt(raw).key
            claims = jwt.decode(
                raw,
                signing_key,
                algorithms=[alg],
                audience=CONFIG.SUPABASE_JWT_AUDIENCE,
                issuer=CONFIG.SUPABASE_JWT_ISSUER,
                options=decode_opts,
            )
        else:
            claims = jwt.decode(
                raw,
                CONFIG.SUPABASE_JWT_SECRET,
                algorithms=["HS256"],
                audience=CONFIG.SUPABASE_JWT_AUDIENCE,
                issuer=CONFIG.SUPABASE_JWT_ISSUER,
                options=decode_opts,
            )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(status_code=401, detail="JWT token has expired.") from exc
    except jwt.ImmatureSignatureError as exc:
        raise HTTPException(status_code=401, detail="JWT token is not yet valid (nbf).") from exc
    except jwt.InvalidAudienceError as exc:
        raise HTTPException(status_code=401, detail="Invalid JWT audience.") from exc
    except jwt.InvalidIssuerError as exc:
        raise HTTPException(status_code=401, detail="Invalid JWT issuer.") from exc
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail=f"Invalid JWT token: {exc}") from exc

    sub = str(claims.get("sub") or "").strip()
    if not sub:
        raise HTTPException(status_code=401, detail="JWT missing required 'sub' subject claim.")

    return AuthContext(
        user_id=sub,
        role=str(claims.get("role") or "authenticated"),
        authenticated_via_jwt=True,
        email=claims.get("email"),
    )


def mint_jwt_token(
    user_id: str,
    role: str = "authenticated",
    ttl_seconds: int = 3600,
    issuer: Optional[str] = None,
    audience: Optional[str] = None,
) -> str:
    """Mint a signed Supabase-compatible JWT (used for local lab auth & security testing)."""
    now = int(time.time())
    payload = {
        "sub": user_id,
        "role": role,
        "iss": issuer or CONFIG.SUPABASE_JWT_ISSUER,
        "aud": audience or CONFIG.SUPABASE_JWT_AUDIENCE,
        "iat": now if ttl_seconds >= 0 else now + ttl_seconds - 60,
        "nbf": now - 5 if ttl_seconds >= 0 else now + ttl_seconds - 60,
        "exp": now + ttl_seconds,
    }
    return jwt.encode(payload, CONFIG.SUPABASE_JWT_SECRET, algorithm="HS256")


def resolve_auth_context(request: Request) -> AuthContext:
    """
    Resolve caller authentication context.
    - If Authorization: Bearer <jwt> is present, it MUST pass full JWT verification (401 on invalid/expired).
    - In production mode, a valid JWT is always required.
    - In local development mode without an Authorization header, defaults to the local lab profile.
    """
    auth_header = request.headers.get("authorization")
    if auth_header:
        if not auth_header.lower().startswith("bearer "):
            raise HTTPException(status_code=401, detail="Authorization header must use Bearer scheme.")
        token = auth_header.split(" ", 1)[1]
        return verify_jwt_token(token)

    if CONFIG.ENVIRONMENT == "production" or request.headers.get("x-require-auth") == "true":
        raise HTTPException(status_code=401, detail="Authentication required.")

    return AuthContext(
        user_id=DEFAULT_LAB_TENANT_ID,
        role="engineer",
        authenticated_via_jwt=False,
    )


def enforce_resource_ownership(
    auth: AuthContext,
    resource_owner_id: Optional[str],
    is_builtin: bool = False,
    allow_builtin_read: bool = True,
) -> None:
    """Enforce tenant isolation: reject cross-tenant access with HTTP 403."""
    if is_builtin and allow_builtin_read:
        return
    if resource_owner_id and str(resource_owner_id) != str(auth.user_id):
        raise HTTPException(
            status_code=403,
            detail="Cross-tenant access denied: resource belongs to another organization/user.",
        )


def authenticate_websocket(websocket: WebSocket) -> AuthContext:
    token = websocket.query_params.get("token")
    auth_header = websocket.headers.get("authorization")
    if not token and auth_header and auth_header.lower().startswith("bearer "):
        token = auth_header.split(" ", 1)[1]

    if token:
        return verify_jwt_token(token)

    if CONFIG.ENVIRONMENT == "production" or websocket.query_params.get("require_auth") == "true":
        raise HTTPException(status_code=401, detail="WebSocket JWT token required.")

    return AuthContext(
        user_id=DEFAULT_LAB_TENANT_ID,
        role="engineer",
        authenticated_via_jwt=False,
    )


# =============================================================================
# CRYPTOGRAPHIC MULTI-AGENT HANDOFF SIGNING & REPLAY PROTECTION
# =============================================================================
def canonical_handoff_bytes(packet: Dict[str, Any]) -> bytes:
    unsigned = {k: v for k, v in packet.items() if k != "signature"}
    return json.dumps(unsigned, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")


def sign_handoff_packet(packet: Dict[str, Any]) -> str:
    mac = hmac.new(
        CONFIG.HANDOFF_SIGNING_KEY.encode("utf-8"),
        canonical_handoff_bytes(packet),
        hashlib.sha256,
    )
    return mac.hexdigest()


def verify_handoff_packet(
    packet: Dict[str, Any],
    expected_correlation_id: str,
    expected_contract_hash: str,
    seen_nonces: Set[str],
) -> Tuple[bool, Optional[str]]:
    if not isinstance(packet, dict):
        return False, "Missing or malformed handoff packet."
    sig = str(packet.get("signature") or "")
    if not sig:
        return False, "Missing cryptographic handoff signature."
    expected_sig = sign_handoff_packet(packet)
    if not hmac.compare_digest(sig, expected_sig):
        return False, "Cryptographic handoff signature verification failed (forged or modified packet)."
    if str(packet.get("correlation_id") or "") != expected_correlation_id:
        return False, f"Correlation ID mismatch: expected {expected_correlation_id}, got {packet.get('correlation_id')}."
    if str(packet.get("contract_hash") or "") != expected_contract_hash:
        return False, "Immutable contract hash mismatch in handoff packet."
    nonce = str(packet.get("nonce") or "")
    if not nonce:
        return False, "Handoff packet missing replay-protection nonce."
    if nonce in seen_nonces:
        return False, f"Replay attack detected: handoff nonce '{nonce}' already consumed."
    seen_nonces.add(nonce)
    return True, None


# =============================================================================
# RATE LIMITING & REDACTED AUDIT LOGGING
# =============================================================================
class SlidingWindowRateLimiter:
    def __init__(self, max_requests_per_minute: int) -> None:
        self.max_requests = max_requests_per_minute
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)

    def check(self, client_key: str) -> None:
        now = time.monotonic()
        window_start = now - 60.0
        q = self._buckets[client_key]
        while q and q[0] < window_start:
            q.popleft()
        if len(q) >= self.max_requests:
            raise HTTPException(
                status_code=429,
                detail=f"Rate limit exceeded ({self.max_requests} requests/min). Retry shortly.",
            )
        q.append(now)


RATE_LIMITER = SlidingWindowRateLimiter(CONFIG.RATE_LIMIT_PER_MINUTE)


def audit_log(action: str, actor: str, details: Dict[str, object]) -> None:
    safe_details = {
        k: (
            "***REDACTED***"
            if any(w in k.lower() for w in ("secret", "key", "token", "password", "cipher"))
            else v
        )
        for k, v in details.items()
    }
    logger.info("AUDIT action=%s actor=%s details=%s", action, actor, safe_details)
