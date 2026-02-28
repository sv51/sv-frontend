"""Modal deployment — single FastAPI endpoint for all poker agent inference."""

from __future__ import annotations

import json
import os
import sys
import time
import traceback

import modal

# ── Modal setup ──────────────────────────────────────────────────────────────

image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install(
        "fastapi>=0.115.0",
        "pydantic>=2.10.0",
        "openai>=1.60.0",
        "google-genai>=1.5.0",
        "httpx>=0.28.0",
        "structlog>=24.4.0",
    )
    .add_local_dir(".", remote_path="/app", condition=modal.is_local)
)

app = modal.App("agent-poker-inference", image=image)

secrets = modal.Secret.from_name("agent-poker-keys")


# ── FastAPI app ──────────────────────────────────────────────────────────────


def _create_fastapi_app():
    """Create and configure the FastAPI application.

    Imports are inside the function because Modal deserializes
    this on a remote container where /app is the code root.
    """
    sys.path.insert(0, "/app")

    from fastapi import FastAPI, HTTPException
    from fastapi.responses import JSONResponse

    from services.inference.caching import ResponseCache
    from services.inference.prompt_builder import build_messages, build_retry_message
    from services.inference.providers.gemini_provider import GeminiProvider
    from services.inference.providers.openai_provider import OpenAIProvider
    from services.inference.safety import baseline_action
    from services.inference.schema import (
        ActionType,
        DecisionRequest,
        DecisionResponse,
        LLMActionOutput,
        RationaleTag,
    )
    from shared.config_types import AgentConfig, ModelConfig
    from shared.logging import DecisionLog, append_decision_log

    api = FastAPI(title="Agent Poker Inference", version="0.1.0")
    cache = ResponseCache(max_size=2048)

    _providers = {
        "openai": OpenAIProvider(),
        "gemini": GeminiProvider(),
    }

    def _pick_provider(model_name: str):
        for prov in _providers.values():
            if prov.supports(model_name):
                return prov
        return _providers["openai"]

    def _parse_llm_output(raw: str, request: DecisionRequest) -> DecisionResponse:
        """Parse + validate LLM JSON into a DecisionResponse."""
        text = raw.strip()
        if text.startswith("```"):
            lines = text.split("\n")
            text = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])

        parsed = LLMActionOutput.model_validate_json(text)

        action = ActionType(parsed.action.lower().replace("-", "_"))
        tags = []
        for t in parsed.rationale_tags:
            try:
                tags.append(RationaleTag(t.lower()))
            except ValueError:
                pass

        return DecisionResponse(
            trace_id=request.trace_id,
            action=action,
            raise_amount=parsed.amount if action == ActionType.RAISE else None,
            confidence=parsed.confidence,
            rationale_tags=tags,
            reasoning=parsed.reasoning,
            fallback_used=False,
        )

    def _validate_action_legal(resp: DecisionResponse, request: DecisionRequest) -> DecisionResponse:
        """Ensure the chosen action is in the legal actions list."""
        legal_base = [a.split(":")[0] for a in request.legal_actions]
        if resp.action.value not in legal_base:
            if "call" in legal_base:
                resp.action = ActionType.CALL
                resp.raise_amount = None
                resp.reasoning += " [action corrected to call — original was illegal]"
            elif "check" in legal_base:
                resp.action = ActionType.CHECK
                resp.raise_amount = None
                resp.reasoning += " [action corrected to check — original was illegal]"
            elif "fold" in legal_base:
                resp.action = ActionType.FOLD
                resp.raise_amount = None
                resp.reasoning += " [action corrected to fold — original was illegal]"
        return resp

    @api.get("/health")
    async def health():
        return {"status": "ok", "providers": list(_providers.keys())}

    @api.post("/decide")
    async def decide(request: DecisionRequest, agent_config: AgentConfig):
        t0 = time.perf_counter()
        log = DecisionLog(
            trace_id=request.trace_id,
            game_id=request.game_id,
            hand_id=request.hand_id,
            player_id=request.player_id,
            street=request.street.value,
            provider="",
            model=agent_config.model.value,
        )

        try:
            model_cfg = ModelConfig(
                model_name=agent_config.model.value,
                temperature=agent_config.temperature,
                top_p=agent_config.top_p,
                max_tokens=agent_config.max_tokens,
                response_format="json",
            )

            messages = build_messages(request, agent_config, memory_snippets=None)

            provider = _pick_provider(model_cfg.model_name)
            log.provider = provider.name

            cached = cache.get(messages, model_cfg.model_name)
            if cached:
                try:
                    resp = _parse_llm_output(cached, request)
                    resp = _validate_action_legal(resp, request)
                    log.action = resp.action.value
                    log.confidence = resp.confidence
                    log.latency_ms = (time.perf_counter() - t0) * 1000
                    append_decision_log(log)
                    return resp.model_dump()
                except Exception:
                    pass

            result = await provider.generate(messages, model_cfg)
            log.tokens_in = result.tokens_in
            log.tokens_out = result.tokens_out
            log.model = result.model or model_cfg.model_name

            try:
                resp = _parse_llm_output(result.text, request)
            except Exception as parse_err:
                retry_msgs = build_retry_message(result.text, str(parse_err))
                retry_result = await provider.generate(retry_msgs, model_cfg)
                log.tokens_in += retry_result.tokens_in
                log.tokens_out += retry_result.tokens_out
                resp = _parse_llm_output(retry_result.text, request)

            resp = _validate_action_legal(resp, request)
            cache.put(messages, model_cfg.model_name, result.text)

            log.action = resp.action.value
            log.raise_amount = resp.raise_amount
            log.confidence = resp.confidence
            log.latency_ms = (time.perf_counter() - t0) * 1000
            append_decision_log(log)

            return resp.model_dump()

        except Exception as e:
            log.error = f"{type(e).__name__}: {str(e)[:200]}"
            log.fallback_used = True

            fallback = baseline_action(request)
            log.action = fallback.action.value
            log.raise_amount = fallback.raise_amount
            log.confidence = fallback.confidence
            log.latency_ms = (time.perf_counter() - t0) * 1000
            append_decision_log(log)

            return fallback.model_dump()

    @api.post("/decide/batch")
    async def decide_batch(
        requests: list[DecisionRequest],
        agent_configs: list[AgentConfig],
    ):
        """Batch endpoint for multiple decisions (e.g., all agents in a hand)."""
        if len(requests) != len(agent_configs):
            raise HTTPException(400, "requests and agent_configs must have same length")
        import asyncio
        results = await asyncio.gather(
            *[decide(req, cfg) for req, cfg in zip(requests, agent_configs)],
            return_exceptions=True,
        )
        return [
            r if not isinstance(r, Exception) else {"error": str(r)}
            for r in results
        ]

    return api


@app.function(
    secrets=[secrets],
    timeout=30,
    allow_concurrent_inputs=100,
    container_idle_timeout=300,
    keep_warm=1,
)
@modal.asgi_app()
def inference_app():
    return _create_fastapi_app()
