from __future__ import annotations

import json
from typing import Any, Dict, Optional
import httpx

from .config import RUNTIME_AI


class ModelIndependentAiClient:
    """
    Model-independent AI provider supporting:
    - Google Gemini API (native structured JSON via responseMimeType="application/json")
    - OpenAI / OpenRouter compatible Chat Completions JSON mode
    - Anthropic Messages API structured JSON extraction
    - Explicitly labeled Local Testing Mode fallback when no external key is configured
    """

    async def generate_structured_json(
        self,
        system_instruction: str,
        user_prompt: str,
        temperature: float = 0.2,
    ) -> Optional[Dict[str, Any]]:
        if not RUNTIME_AI.is_live_llm_ready():
            return None

        provider = RUNTIME_AI.provider
        api_key = RUNTIME_AI.active_api_key()
        model = RUNTIME_AI.model

        if not api_key:
            return None

        if provider == "gemini":
            return await self._call_gemini_json(
                api_key=api_key,
                model=model,
                system_instruction=system_instruction,
                user_prompt=user_prompt,
                temperature=temperature,
            )

        if provider in ("openai", "openrouter"):
            endpoint = (
                "https://api.openai.com/v1/chat/completions"
                if provider == "openai"
                else "https://openrouter.ai/api/v1/chat/completions"
            )
            return await self._call_openai_json(
                endpoint=endpoint,
                api_key=api_key,
                model=model,
                system_instruction=system_instruction,
                user_prompt=user_prompt,
                temperature=temperature,
            )

        if provider == "anthropic":
            return await self._call_anthropic_json(
                api_key=api_key,
                model=model,
                system_instruction=system_instruction,
                user_prompt=user_prompt,
                temperature=temperature,
            )

        return None

    async def _call_gemini_json(
        self,
        api_key: str,
        model: str,
        system_instruction: str,
        user_prompt: str,
        temperature: float,
    ) -> Dict[str, Any]:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        payload = {
            "systemInstruction": {"parts": [{"text": system_instruction}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": temperature,
                "responseMimeType": "application/json",
            },
        }
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                url,
                headers={
                    "Content-Type": "application/json",
                    "x-goog-api-key": api_key,
                },
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
            parts = (
                data.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [])
            )
            raw_text = "".join(
                p.get("text", "") for p in parts if not p.get("thought")
            ).strip()
            return _extract_json_dict(raw_text)

    async def _call_openai_json(
        self,
        endpoint: str,
        api_key: str,
        model: str,
        system_instruction: str,
        user_prompt: str,
        temperature: float,
    ) -> Dict[str, Any]:
        payload = {
            "model": model,
            "temperature": temperature,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_instruction + "\nRespond strictly with valid JSON."},
                {"role": "user", "content": user_prompt},
            ],
        }
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                endpoint,
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {api_key}",
                },
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
            text = data["choices"][0]["message"]["content"]
            return _extract_json_dict(text)

    async def _call_anthropic_json(
        self,
        api_key: str,
        model: str,
        system_instruction: str,
        user_prompt: str,
        temperature: float,
    ) -> Dict[str, Any]:
        payload = {
            "model": model,
            "max_tokens": 1024,
            "temperature": temperature,
            "system": system_instruction + "\nReturn ONLY a JSON object with no prose.",
            "messages": [{"role": "user", "content": user_prompt}],
        }
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "Content-Type": "application/json",
                    "x-api-key": api_key,
                    "anthropic-version": "2023-06-01",
                },
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
            blocks = data.get("content", [])
            text = "".join(b.get("text", "") for b in blocks if b.get("type") == "text")
            return _extract_json_dict(text)


def _extract_json_dict(text: str) -> Dict[str, Any]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        if cleaned.lower().startswith("json"):
            cleaned = cleaned[4:].strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end >= start:
        cleaned = cleaned[start : end + 1]
    parsed = json.loads(cleaned)
    return parsed if isinstance(parsed, dict) else {"result": parsed}


AI_CLIENT = ModelIndependentAiClient()
