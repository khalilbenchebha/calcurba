"""Minimal OpenAI-compatible chat-completions client."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass

import httpx

from ai.env import load_env_file


class AIClientError(RuntimeError):
    """Raised when the LLM provider is unavailable or returns an invalid payload."""


@dataclass(frozen=True)
class ProviderPreset:
    base_url: str
    model: str
    label: str


# Free or free-tier OpenAI-compatible providers. Model names change often;
# every preset can be overridden with CALC_AI_MODEL / CALC_AI_BASE_URL.
PROVIDER_PRESETS: dict[str, ProviderPreset] = {
    "gemini": ProviderPreset(
        base_url="https://generativelanguage.googleapis.com/v1beta/openai",
        model="gemini-3.5-flash-lite",
        label="Google AI Studio (Gemini, palier gratuit)",
    ),
    "groq": ProviderPreset(
        base_url="https://api.groq.com/openai/v1",
        model="llama-3.3-70b-versatile",
        label="Groq (palier gratuit)",
    ),
    "openrouter": ProviderPreset(
        base_url="https://openrouter.ai/api/v1",
        model="openrouter/free",
        label="OpenRouter (routeur de modèles gratuits)",
    ),
    "ollama": ProviderPreset(
        base_url="http://127.0.0.1:11434/v1",
        model="llama3.2",
        label="Ollama (modèle local, hors ligne)",
    ),
}

PROVIDER_ALIASES = {
    "google": "gemini",
    "google-gemini": "gemini",
    "open-router": "openrouter",
    "local": "ollama",
}


@dataclass(frozen=True)
class ProviderSettings:
    base_url: str | None
    api_key: str | None
    model: str
    timeout_s: float = 45.0
    provider: str | None = None

    @property
    def configured(self) -> bool:
        return bool(self.base_url and self.model)

    @classmethod
    def from_env(cls) -> ProviderSettings:
        load_env_file()
        return resolve_provider_settings(
            provider=os.getenv("CALC_AI_PROVIDER"),
            base_url=os.getenv("CALC_AI_BASE_URL"),
            api_key=os.getenv("CALC_AI_API_KEY"),
            model=os.getenv("CALC_AI_MODEL"),
            timeout_s=float(os.getenv("CALC_AI_TIMEOUT_S", "45")),
        )


def normalize_provider(provider: str | None) -> str | None:
    if not provider or not provider.strip():
        return None
    key = provider.strip().lower()
    return PROVIDER_ALIASES.get(key, key)


def resolve_provider_settings(
    *,
    provider: str | None = None,
    base_url: str | None = None,
    api_key: str | None = None,
    model: str | None = None,
    timeout_s: float = 45.0,
) -> ProviderSettings:
    """Resolve a provider preset and explicit overrides into client settings."""
    provider_key = normalize_provider(provider)
    preset = PROVIDER_PRESETS.get(provider_key) if provider_key else None
    resolved_base = (base_url or "").strip() or (preset.base_url if preset else None)
    resolved_model = (model or "").strip() or (preset.model if preset else "gpt-4o-mini")
    resolved_key = (api_key or "").strip() or None
    return ProviderSettings(
        base_url=resolved_base,
        api_key=resolved_key,
        model=resolved_model,
        timeout_s=timeout_s,
        provider=provider_key,
    )


class OpenAICompatibleClient:
    def __init__(
        self,
        settings: ProviderSettings,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        if not settings.configured:
            raise AIClientError("no AI provider configured")
        self.settings = settings
        self.transport = transport

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if self.settings.api_key:
            headers["Authorization"] = f"Bearer {self.settings.api_key}"
        if self.settings.provider == "openrouter":
            headers["HTTP-Referer"] = os.getenv(
                "CALC_AI_APP_URL", "http://localhost:8000"
            )
            headers["X-OpenRouter-Title"] = os.getenv(
                "CALC_AI_APP_NAME", "Calculatrice de l'urbaniste"
            )
        return headers

    def _post_chat(self, payload: dict[str, object]) -> str:
        if not self.settings.base_url:
            raise AIClientError("no AI provider configured")
        url = f"{self.settings.base_url.rstrip('/')}/chat/completions"
        try:
            with httpx.Client(
                timeout=self.settings.timeout_s, transport=self.transport
            ) as client:
                response = client.post(url, headers=self._headers(), json=payload)
                if response.status_code in {400, 422} and "response_format" in payload:
                    payload = {k: v for k, v in payload.items() if k != "response_format"}
                    response = client.post(url, headers=self._headers(), json=payload)
                if response.is_error:
                    detail = " ".join(response.text.split())[:300]
                    raise AIClientError(
                        f"provider error {response.status_code}: {detail}"
                    )
                data = response.json()
            content = data["choices"][0]["message"]["content"]
        except AIClientError:
            raise
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as exc:
            raise AIClientError(f"provider error: {exc}") from exc
        if not isinstance(content, str) or not content.strip():
            raise AIClientError("provider returned an empty message")
        return content

    def complete(self, system: str, user: str) -> str:
        return self._post_chat(
            {
                "model": self.settings.model,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
                "temperature": 0.2,
                "response_format": {"type": "json_object"},
            }
        )

    def chat(self, messages: list[dict[str, str]]) -> str:
        return self._post_chat(
            {
                "model": self.settings.model,
                "messages": messages,
                "temperature": 0.4,
            }
        )


def parse_json_content(content: str) -> dict[str, object]:
    stripped = content.strip()
    if stripped.startswith("```"):
        lines = stripped.splitlines()
        if len(lines) >= 3:
            stripped = "\n".join(lines[1:-1])
    try:
        data = json.loads(stripped)
    except json.JSONDecodeError as exc:
        raise AIClientError(f"invalid JSON: {exc}") from exc
    if not isinstance(data, dict):
        raise AIClientError("LLM output must be a JSON object")
    return data
