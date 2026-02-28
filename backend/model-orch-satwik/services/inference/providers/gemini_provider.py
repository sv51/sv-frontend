"""Google Gemini provider."""

from __future__ import annotations

import os
import time

from google import genai

from services.inference.providers.base import BaseProvider, ProviderResult
from shared.config_types import ModelConfig


class GeminiProvider(BaseProvider):
    name = "gemini"
    supported_models = ["gemini"]

    def __init__(self) -> None:
        api_key = os.getenv("GEMINI_API_KEY", "")
        self._client = genai.Client(api_key=api_key)

    async def generate(
        self,
        messages: list[dict[str, str]],
        model_cfg: ModelConfig,
    ) -> ProviderResult:
        system_parts = [m["content"] for m in messages if m["role"] == "system"]
        user_parts = [m["content"] for m in messages if m["role"] != "system"]

        config = genai.types.GenerateContentConfig(
            temperature=model_cfg.temperature,
            top_p=model_cfg.top_p,
            max_output_tokens=model_cfg.max_tokens,
            response_mime_type="application/json" if model_cfg.response_format == "json" else None,
            system_instruction="\n".join(system_parts) if system_parts else None,
        )

        t0 = time.perf_counter()
        resp = self._client.models.generate_content(
            model=model_cfg.model_name,
            contents="\n\n".join(user_parts),
            config=config,
        )
        elapsed = (time.perf_counter() - t0) * 1000

        text = resp.text or ""
        tokens_in = getattr(resp.usage_metadata, "prompt_token_count", 0) or 0
        tokens_out = getattr(resp.usage_metadata, "candidates_token_count", 0) or 0

        return ProviderResult(
            text=text,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
            model=model_cfg.model_name,
            latency_ms=elapsed,
        )
