"""Tests for provider presets, .env loading and the HTTP client fallback."""

from __future__ import annotations

import json
import os
from pathlib import Path

import httpx
import pytest

from ai.client import (
    AIClientError,
    OpenAICompatibleClient,
    ProviderSettings,
    resolve_provider_settings,
)
from ai.env import load_env_file


def test_env_file_loads_and_does_not_override(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    env_path = tmp_path / ".env"
    env_path.write_text(
        "# commentaire\n"
        "CALC_AI_PROVIDER=gemini\n"
        "CALC_AI_API_KEY='secret-value'\n"
        "export CALC_AI_MODEL=model-from-file\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("CALC_AI_PROVIDER", "groq")
    monkeypatch.delenv("CALC_AI_API_KEY", raising=False)
    monkeypatch.delenv("CALC_AI_MODEL", raising=False)

    load_env_file(env_path)

    assert os.environ["CALC_AI_PROVIDER"] == "groq"
    assert os.environ["CALC_AI_API_KEY"] == "secret-value"
    assert os.environ["CALC_AI_MODEL"] == "model-from-file"


def test_preset_resolves_base_url_and_default_model() -> None:
    settings = resolve_provider_settings(provider="gemini", api_key="key")
    assert settings.configured is True
    assert settings.provider == "gemini"
    assert settings.base_url == (
        "https://generativelanguage.googleapis.com/v1beta/openai"
    )
    assert settings.model == "gemini-3.5-flash-lite"
    assert settings.api_key == "key"


def test_explicit_values_override_preset() -> None:
    settings = resolve_provider_settings(
        provider="groq",
        base_url="http://127.0.0.1:9999/v1",
        model="custom-model",
    )
    assert settings.base_url == "http://127.0.0.1:9999/v1"
    assert settings.model == "custom-model"
    assert settings.provider == "groq"


def test_unknown_provider_is_not_configured() -> None:
    settings = resolve_provider_settings(provider="does-not-exist")
    assert settings.base_url is None
    assert settings.configured is False


def test_client_retries_without_response_format() -> None:
    payloads: list[dict[str, object]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content)
        payloads.append(payload)
        if "response_format" in payload:
            return httpx.Response(
                400, json={"error": {"message": "response_format unsupported"}}
            )
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"content": '{"sections": [], "recommendations": []}'}}
                ]
            },
        )

    client = OpenAICompatibleClient(
        ProviderSettings(base_url="https://example.test/v1", api_key=None, model="m"),
        transport=httpx.MockTransport(handler),
    )
    content = client.complete("system", "user")

    assert content == '{"sections": [], "recommendations": []}'
    assert len(payloads) == 2
    assert "response_format" in payloads[0]
    assert "response_format" not in payloads[1]


def test_client_reports_provider_error_detail() -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"error": {"message": "invalid key"}})

    client = OpenAICompatibleClient(
        ProviderSettings(base_url="https://example.test/v1", api_key="bad", model="m"),
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(AIClientError, match="401"):
        client.complete("system", "user")
