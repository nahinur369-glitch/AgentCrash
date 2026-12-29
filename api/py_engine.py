from __future__ import annotations

import asyncio
import os
import sys
from typing import Any, Callable

# Add backend/ to Python path so the real FastAPI app & external agent packages resolve cleanly
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BACKEND_DIR = os.path.join(ROOT_DIR, "backend")
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.db import DB  # noqa: E402
from app.main import app as fastapi_app  # noqa: E402

_INITIALIZED = False
_INIT_LOCK = asyncio.Lock()


async def _ensure_initialized() -> None:
    global _INITIALIZED
    if _INITIALIZED:
        return
    async with _INIT_LOCK:
        if not _INITIALIZED:
            await DB.init()
            await DB.recover_orphaned_running_jobs()
            await DB.ensure_seed_data()
            _INITIALIZED = True


async def app(scope: dict[str, Any], receive: Callable[..., Any], send: Callable[..., Any]) -> None:
    """
    Vercel Python ASGI entrypoint wrapping the real AgentCrashTest FastAPI engine.
    Normalizes `/api/py_engine` prefixes and ensures database seed initialization on cold start.
    """
    if scope.get("type") == "http":
        await _ensure_initialized()
        headers = {
            k.decode("latin-1").lower(): v.decode("latin-1")
            for k, v in (scope.get("headers") or [])
        }
        forwarded_path = headers.get("x-fastapi-target-path")
        raw_path = str(scope.get("path") or "")
        if forwarded_path and forwarded_path.startswith("/api/v1/"):
            scope = dict(scope)
            scope["path"] = forwarded_path
            scope["raw_path"] = forwarded_path.encode("utf-8")
        elif raw_path.startswith("/api/py_engine/"):
            stripped = raw_path[len("/api/py_engine") :]
            scope = dict(scope)
            scope["path"] = stripped
            scope["raw_path"] = stripped.encode("utf-8")

    await fastapi_app(scope, receive, send)
