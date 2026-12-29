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

import httpx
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
# SSRF + DNS REBINDING (INCLUDING SOCKET PEER PINNING) + REDIRECT PROTECTION
# =============================================================================
BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "metadata",
    "metadata.google.internal",
    "instance-data",
    "0.0.0.0",
}


def is_forbidden_ip(ip_str: str) -> bool:
    clean = ip_str.split("%", 1)[0]
    addr = ipaddress.ip_address(clean)
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped:
        addr = addr.ipv4_mapped
    if (
        addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
    ):
        return True
    if isinstance(addr, ipaddress.IPv4Address) and addr in ipaddress.ip_network("100.64.0.0/10"):
        return True
    return False


def _origin_key(parsed) -> str:
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    default_port = 443 if parsed.scheme == "https" else 80
    host = (parsed.hostname or "").lower().rstrip(".")
    if port == default_port:
        return f"{parsed.scheme}://{host}"
    return f"{parsed.scheme}://{host}:{port}"


def validate_and_resolve_external_url(
    url: str, resolve_dns: bool = True
) -> Tuple[str, Set[str], bool]:
    """
    Validate external agent URL against SSRF, cloud metadata access, credential-in-URL,
    non-HTTP schemes, and DNS-rebinding to internal IP ranges.
    Returns (cleaned_url, approved_resolved_ips, is_explicitly_allowlisted_local_origin).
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
    origin = _origin_key(parsed)

    # Cloud metadata endpoints are ALWAYS blocked without exception
    if host in ("169.254.169.254", "fd00:ec2::254") or host in (BLOCKED_HOSTNAMES - {"localhost"}):
        raise HTTPException(
            status_code=400,
            detail="Blocked restricted cloud metadata / internal hostname.",
        )

    is_allowlisted_local = origin in CONFIG.ALLOWED_LOCAL_AGENT_ORIGINS
    approved_ips: Set[str] = set()

    if is_allowlisted_local or CONFIG.ALLOW_PRIVATE_CUSTOM_ENDPOINTS:
        try:
            ipaddress.ip_address(host)
            approved_ips.add(host)
        except ValueError:
            if resolve_dns:
                try:
                    infos = socket.getaddrinfo(
                        host,
                        parsed.port or (443 if parsed.scheme == "https" else 80),
                        proto=socket.IPPROTO_TCP,
                    )
                    for info in infos:
                        approved_ips.add(str(info[4][0]))
                except socket.gaierror:
                    pass
        return cleaned, approved_ips, True

    if host in BLOCKED_HOSTNAMES:
        raise HTTPException(
            status_code=400,
            detail="Loopback hostnames are blocked by SSRF isolation policy.",
        )

    try:
        if is_forbidden_ip(host):
            raise HTTPException(
                status_code=400,
                detail=f"Blocked private/reserved IP address '{host}' by SSRF guard.",
            )
        approved_ips.add(host)
    except ValueError:
        if resolve_dns:
            try:
                infos = socket.getaddrinfo(
                    host,
                    parsed.port or (443 if parsed.scheme == "https" else 80),
                    proto=socket.IPPROTO_TCP,
                )
            except socket.gaierror as exc:
                raise HTTPException(
                    status_code=400,
                    detail=f"DNS resolution failed for external agent hostname '{host}': {exc}",
                ) from exc

            if not infos:
                raise HTTPException(
                    status_code=400,
                    detail=f"Hostname '{host}' resolved to zero IP addresses.",
                )

            for info in infos:
                ip_str = str(info[4][0])
                if is_forbidden_ip(ip_str):
                    raise HTTPException(
                        status_code=400,
                        detail=f"DNS resolution for '{host}' mapped to restricted IP '{ip_str}' (DNS rebinding guard).",
                    )
                approved_ips.add(ip_str)

    return cleaned, approved_ips, False


def validate_external_agent_url(url: str, resolve_dns: bool = True) -> str:
    """Validate URL for storage/invocation. Set resolve_dns=False only when storing offline config."""
    cleaned, _, _ = validate_and_resolve_external_url(url, resolve_dns=resolve_dns)
    return cleaned


async def verify_response_peer_ip(
    response: httpx.Response,
    approved_ips: Set[str],
    allowlisted_local: bool,
) -> None:
    """
    Post-connect socket peer verification to defeat TOCTOU DNS-rebinding attacks
    where a hostname resolves to a public IP during validation and rebinds to
    127.0.0.1 or 169.254.169.254 milliseconds later when the socket connects.
    """
    stream = response.extensions.get("network_stream")
    if stream is None or not hasattr(stream, "get_extra_info"):
        return
    server_addr = stream.get_extra_info("server_addr")
    if not server_addr or not isinstance(server_addr, tuple):
        return
    peer_ip = str(server_addr[0])
    if not allowlisted_local and is_forbidden_ip(peer_ip):
        await response.aclose()
        raise HTTPException(
            status_code=400,
            detail=f"DNS rebinding blocked at socket layer: connected peer '{peer_ip}' is in a restricted IP range.",
        )
    if approved_ips and peer_ip not in approved_ips:
        await response.aclose()
        raise HTTPException(
            status_code=400,
            detail=f"DNS rebinding blocked at socket layer: peer IP '{peer_ip}' did not match pre-validated DNS set {sorted(approved_ips)}.",
        )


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
# ROLE-SEPARATED CRYPTOGRAPHIC MULTI-AGENT HANDOFF SIGNING & REPLAY PROTECTION
# =============================================================================
def derive_role_signing_key(agent_role: str) -> bytes:
    """
    Derive an isolated per-role HMAC key using HKDF-style domain separation so
    PlannerAgent cannot forge ExecutorAgent packets and Orchestrator cannot forge either.
    """
    master = CONFIG.HANDOFF_SIGNING_KEY.encode("utf-8")
    prk = hmac.new(b"AgentCrashTest-Handoff-HKDF-Salt-v3", master, hashlib.sha256).digest()
    info = f"role:{agent_role}:v3".encode("utf-8") + b"\x01"
    return hmac.new(prk, info, hashlib.sha256).digest()


def canonical_handoff_bytes(packet: Dict[str, Any]) -> bytes:
    unsigned = {k: v for k, v in packet.items() if k != "signature"}
    return json.dumps(unsigned, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")


def sign_handoff_packet(packet: Dict[str, Any], signer_role: Optional[str] = None) -> str:
    role = signer_role or str(packet.get("from_agent") or "PlannerAgent")
    key = derive_role_signing_key(role)
    return hmac.new(key, canonical_handoff_bytes(packet), hashlib.sha256).hexdigest()


def verify_handoff_packet(
    packet: Dict[str, Any],
    expected_correlation_id: str,
    expected_contract_hash: str,
    seen_nonces: Set[str],
    expected_from_agent: Optional[str] = None,
    expected_to_agent: Optional[str] = None,
    max_age_seconds: int = 300,
) -> Tuple[bool, Optional[str]]:
    if not isinstance(packet, dict):
        return False, "Missing or malformed handoff packet."

    from_agent = str(packet.get("from_agent") or "")
    to_agent = str(packet.get("to_agent") or "")
    if not from_agent or not to_agent:
        return False, "Handoff packet missing from_agent or to_agent identity."

    if expected_from_agent and from_agent != expected_from_agent:
        return False, f"Unexpected handoff sender '{from_agent}' (expected '{expected_from_agent}')."
    if expected_to_agent and to_agent != expected_to_agent:
        return False, f"Unexpected handoff recipient '{to_agent}' (expected '{expected_to_agent}')."

    sig = str(packet.get("signature") or "")
    if not sig:
        return False, "Missing cryptographic handoff signature."

    expected_sig = sign_handoff_packet(packet, signer_role=from_agent)
    if not hmac.compare_digest(sig, expected_sig):
        return False, f"Cryptographic signature verification failed for sender '{from_agent}' (forged or tampered packet)."

    if str(packet.get("correlation_id") or "") != expected_correlation_id:
        return (
            False,
            f"Correlation ID mismatch: expected {expected_correlation_id}, got {packet.get('correlation_id')}.",
        )
    if str(packet.get("contract_hash") or "") != expected_contract_hash:
        return False, "Immutable contract hash mismatch in handoff packet."

    issued_at = packet.get("issued_at_epoch")
    if issued_at is not None:
        try:
            age = abs(time.time() - float(issued_at))
            if age > max_age_seconds:
                return False, f"Handoff packet expired (age {int(age)}s > {max_age_seconds}s)."
        except (TypeError, ValueError):
            return False, "Malformed issued_at_epoch timestamp on handoff packet."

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
