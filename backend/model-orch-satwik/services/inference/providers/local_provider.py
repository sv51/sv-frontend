"""Local/cheap model provider — calls any OpenAI-compatible local server (vLLM, Ollama, etc.)."""

from __future__ import annotations

import os
import time

from openai import AsyncOpenAI

from services.inference.providers.base import BaseProvider, ProviderResult
from shared.config_types import ModelConfig


class LocalProvider(BaseProvider):
    name = "local"
    supported_models = ["local"]

    def __init__(self) -> None:
        base_url = os.getenv("LOCAL_MODEL_BASE_URL", "http://localhost:11434/v1")
        self._client = AsyncOpenAI(api_key="not-needed", base_url=base_url)

    async def generate(
        self,
        messages: list[dict[str, str]],
        model_cfg: ModelConfig,
    ) -> ProviderResult:
        t0 = time.perf_counter()
        resp = await self._client.chat.completions.create(
            model=model_cfg.model_name,
            messages=messages,
            temperature=model_cfg.temperature,
            max_tokens=model_cfg.max_tokens,
        )
        elapsed = (time.perf_counter() - t0) * 1000

        choice = resp.choices[0]
        return ProviderResult(
            text=choice.message.content or "",
            tokens_in=resp.usage.prompt_tokens if resp.usage else 0,
            tokens_out=resp.usage.completion_tokens if resp.usage else 0,
            model=resp.model,
            latency_ms=elapsed,
        )
