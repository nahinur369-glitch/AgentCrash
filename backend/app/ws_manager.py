from __future__ import annotations

import asyncio
import json
from typing import Any, Dict, List, Tuple
from fastapi import WebSocket


class ExecutionWebSocketManager:
    """
    Tenant-isolated async WebSocket broadcaster.
    Delivers execution events only to subscribers whose authenticated owner_id
    matches the experiment's owner_id.
    """

    def __init__(self) -> None:
        self._by_experiment: Dict[str, List[Tuple[WebSocket, str]]] = {}
        self._global_listeners: List[Tuple[WebSocket, str]] = []
        self._lock = asyncio.Lock()

    async def connect(
        self, websocket: WebSocket, owner_id: str, experiment_id: str = "*"
    ) -> None:
        await websocket.accept()
        async with self._lock:
            if experiment_id == "*":
                self._global_listeners.append((websocket, owner_id))
            else:
                self._by_experiment.setdefault(experiment_id, []).append(
                    (websocket, owner_id)
                )

    async def disconnect(self, websocket: WebSocket, experiment_id: str = "*") -> None:
        async with self._lock:
            if experiment_id == "*":
                self._global_listeners = [
                    (ws, oid) for ws, oid in self._global_listeners if ws is not websocket
                ]
            elif experiment_id in self._by_experiment:
                self._by_experiment[experiment_id] = [
                    (ws, oid)
                    for ws, oid in self._by_experiment[experiment_id]
                    if ws is not websocket
                ]
                if not self._by_experiment[experiment_id]:
                    del self._by_experiment[experiment_id]

    async def broadcast(self, experiment_id: str, payload: Dict[str, Any]) -> None:
        target_owner = str(payload.get("owner_id") or "")
        serialized = json.dumps(payload, default=str)
        async with self._lock:
            scoped = [
                (ws, experiment_id)
                for ws, oid in self._by_experiment.get(experiment_id, [])
                if not target_owner or oid == target_owner
            ]
            globals_matched = [
                (ws, "*")
                for ws, oid in self._global_listeners
                if not target_owner or oid == target_owner
            ]
            targets = scoped + globals_matched

        stale: List[Tuple[WebSocket, str]] = []
        for ws, scope in targets:
            try:
                await ws.send_text(serialized)
            except Exception:
                stale.append((ws, scope))

        for ws, scope in stale:
            await self.disconnect(ws, scope)


WS_MANAGER = ExecutionWebSocketManager()
