from __future__ import annotations

"""
Central configuration: model registry, Modal GPU tiers, and defaults.

Models are split into two categories:
  - open_source: HuggingFace models deployed on Modal GPUs (enabled by default)
  - api:         Proprietary API models like GPT-4o, Claude (disabled until keys are configured)
"""

# ── GPU tiers available on Modal ────────────────────────────────────────────
MODAL_GPU_TIERS = {
    "T4":    {"vram_gb": 16,  "description": "Budget GPU, good for <=7B models"},
    "L4":    {"vram_gb": 24,  "description": "Mid-range, good for <=13B quantized"},
    "A10G":  {"vram_gb": 24,  "description": "Strong mid-range, good for <=13B models"},
    "A100":  {"vram_gb": 40,  "description": "High-end, required for 30B+ models"},
    "A100-80GB": {"vram_gb": 80, "description": "Top tier, required for 70B models"},
    "H100":  {"vram_gb": 80,  "description": "Fastest available, ideal for 70B+"},
}

# ── Model Registry ──────────────────────────────────────────────────────────
SUPPORTED_MODELS = {

    # ── Open-source (HuggingFace) — DEFAULT ─────────────────────────────────
    "mistral-7b-instruct": {
        "type": "open_source",
        "enabled": True,
        "provider": "huggingface",
        "hf_repo_id": "mistralai/Mistral-7B-Instruct-v0.3",
        "display_name": "Mistral 7B Instruct",
        "parameter_count": "7B",
        "recommended_gpu": "T4",
        "max_temperature": 2.0,
        "context_window": 32768,
        "description": "Fast and capable 7B instruction-tuned model from Mistral AI.",
    },
    "llama-3.1-8b-instruct": {
        "type": "open_source",
        "enabled": True,
        "provider": "huggingface",
        "hf_repo_id": "meta-llama/Llama-3.1-8B-Instruct",
        "display_name": "Llama 3.1 8B Instruct",
        "parameter_count": "8B",
        "recommended_gpu": "T4",
        "max_temperature": 2.0,
        "context_window": 131072,
        "description": "Meta's compact instruct model with 128K context support.",
    },
    "qwen2.5-32b-instruct": {
        "type": "open_source",
        "enabled": True,
        "provider": "huggingface",
        "hf_repo_id": "Qwen/Qwen2.5-32B-Instruct",
        "display_name": "Qwen 2.5 32B Instruct",
        "parameter_count": "32.5B",
        "recommended_gpu": "A100",
        "max_temperature": 2.0,
        "context_window": 131072,
        "description": "Alibaba's large model with strong reasoning, coding, and multilingual support.",
    },
    "qwen3.5-27b": {
        "type": "open_source",
        "enabled": True,
        "provider": "huggingface",
        "hf_repo_id": "Qwen/Qwen3.5-27B",
        "display_name": "Qwen 3.5 27B",
        "parameter_count": "27B",
        "recommended_gpu": "A100",
        "max_temperature": 2.0,
        "context_window": 262144,
        "description": "Qwen's latest 27B model with native reasoning, tool calling, and 262K context.",
    },
    "llama-3.1-70b-instruct": {
        "type": "open_source",
        "enabled": True,
        "provider": "huggingface",
        "hf_repo_id": "meta-llama/Llama-3.1-70B-Instruct",
        "display_name": "Llama 3.1 70B Instruct",
        "parameter_count": "70B",
        "recommended_gpu": "A100-80GB",
        "max_temperature": 2.0,
        "context_window": 131072,
        "description": "Meta's flagship open-weight model. Requires high-end GPU.",
    },
    "llama-4-scout-17b-16e": {
        "type": "open_source",
        "enabled": True,
        "provider": "huggingface",
        "hf_repo_id": "meta-llama/Llama-4-Scout-17B-16E-Instruct",
        "display_name": "Llama 4 Scout 17B (MoE)",
        "parameter_count": "109B total / 17B active",
        "recommended_gpu": "H100",
        "max_temperature": 2.0,
        "context_window": 327680,
        "description": "Meta's MoE model — 16 experts, 17B active params, native multimodal. Needs high VRAM for full weights.",
    },
    "devstral-small-24b": {
        "type": "open_source",
        "enabled": True,
        "provider": "huggingface",
        "hf_repo_id": "mistralai/Devstral-Small-2-24B-Instruct-2512",
        "display_name": "Devstral Small 24B",
        "parameter_count": "24B",
        "recommended_gpu": "A100",
        "max_temperature": 2.0,
        "context_window": 262144,
        "description": "Mistral's agentic coding model with tool calling and 256K context. Runs on a single RTX 4090.",
    },

    # ── API models — DISABLED (enable when API keys are configured) ─────────
    "gpt-4o": {
        "type": "api",
        "enabled": False,
        "provider": "openai",
        "display_name": "GPT-4o",
        "max_temperature": 2.0,
        "context_window": 128000,
        "description": "OpenAI's flagship multimodal model.",
    },
    "gpt-4o-mini": {
        "type": "api",
        "enabled": False,
        "provider": "openai",
        "display_name": "GPT-4o Mini",
        "max_temperature": 2.0,
        "context_window": 128000,
        "description": "Lightweight, cost-effective OpenAI model.",
    },
    "claude-3.5-sonnet": {
        "type": "api",
        "enabled": False,
        "provider": "anthropic",
        "display_name": "Claude 3.5 Sonnet",
        "max_temperature": 1.0,
        "context_window": 200000,
        "description": "Anthropic's balanced intelligence model.",
    },
    "claude-3-haiku": {
        "type": "api",
        "enabled": False,
        "provider": "anthropic",
        "display_name": "Claude 3 Haiku",
        "max_temperature": 1.0,
        "context_window": 200000,
        "description": "Anthropic's fastest model.",
    },
    "gemini-1.5-pro": {
        "type": "api",
        "enabled": False,
        "provider": "google",
        "display_name": "Gemini 1.5 Pro",
        "max_temperature": 2.0,
        "context_window": 2000000,
        "description": "Google's advanced reasoning model.",
    },
}


def get_enabled_models(model_type: str | None = None) -> dict:
    """Return only models that are currently enabled, optionally filtered by type."""
    return {
        k: v for k, v in SUPPORTED_MODELS.items()
        if v["enabled"] and (model_type is None or v["type"] == model_type)
    }


def get_all_models_by_type() -> dict:
    """Group all models by type with their enabled status."""
    result = {"open_source": {}, "api": {}}
    for key, m in SUPPORTED_MODELS.items():
        result[m["type"]][key] = m
    return result


# ── Defaults (pointing at an open-source model) ────────────────────────────
DEFAULTS = {
    "model": "mistral-7b-instruct",
    "temperature": 0.7,
    "risk_score": 0.5,
    "system_prompt": "",
    "personality": "balanced",
}


class Config:
    SECRET_KEY = "dev-secret-key"
    SUPPORTED_MODELS = SUPPORTED_MODELS
    MODAL_GPU_TIERS = MODAL_GPU_TIERS
    DEFAULTS = DEFAULTS
