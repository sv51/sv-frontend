"""OpenAI-compatible provider — covers GPT, Qwen, Mistral, Llama via OpenAI-compatible APIs."""

from __future__ import annotations

import os
import time

from openai import AsyncOpenAI

from services.inference.providers.base import BaseProvider, ProviderResult
from shared.config_types import ModelConfig

# Model → base_url overrides for OpenAI-compatible providers
_ENDPOINT_OVERRIDES: dict[str, str] = {
    "qwen": os.getenv("QWEN_API_BASE", "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"),
    "mistral": os.getenv("MISTRAL_API_BASE", "https://api.mistral.ai/v1"),
    "llama": os.getenv("LLAMA_API_BASE", "https://api.together.xyz/v1"),
}

_API_KEY_ENV: dict[str, str] = {
    "qwen": "QWEN_API_KEY",
    "mistral": "MISTRAL_API_KEY",
    "llama": "TOGETHER_API_KEY",
}


def _resolve_client(model_name: str) -> AsyncOpenAI:
    for prefix, base_url in _ENDPOINT_OVERRIDES.items():
        if prefix in model_name.lower():
            api_key = os.getenv(_API_KEY_ENV[prefix], "")
            return AsyncOpenAI(api_key=api_key, base_url=base_url)
    return AsyncOpenAI(api_key=os.getenv("OPENAI_API_KEY", ""))


class OpenAIProvider(BaseProvider):
    name = "openai"
    supported_models = [
        "gpt-4o", "gpt-4o-mini",
        "qwen", "mistral", "llama",
    ]

    async def generate(
        self,
        messages: list[dict[str, str]],
        model_cfg: ModelConfig,
    ) -> ProviderResult:
        client = _resolve_client(model_cfg.model_name)
        t0 = time.perf_counter()

        kwargs: dict = {
            "model": model_cfg.model_name,
            "messages": messages,
            "temperature": model_cfg.temperature,
            "top_p": model_cfg.top_p,
            "max_tokens": model_cfg.max_tokens,
        }
        if model_cfg.response_format == "json":
            kwargs["response_format"] = {"type": "json_object"}

        resp = await client.chat.completions.create(**kwargs)
        elapsed = (time.perf_counter() - t0) * 1000

        choice = resp.choices[0]
        return ProviderResult(
            text=choice.message.content or "",
            tokens_in=resp.usage.prompt_tokens if resp.usage else 0,
            tokens_out=resp.usage.completion_tokens if resp.usage else 0,
            model=resp.model,
            latency_ms=elapsed,
        )
