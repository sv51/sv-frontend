"""Agent configuration types shared across the system."""

from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field


class ModelName(str, Enum):
    GPT_4O = "gpt-4o"
    GPT_4O_MINI = "gpt-4o-mini"
    CLAUDE_SONNET = "claude-3-5-sonnet-20241022"
    CLAUDE_HAIKU = "claude-3-5-haiku-20241022"
    GEMINI_FLASH = "gemini-2.0-flash"
    GEMINI_PRO = "gemini-2.0-pro"
    QWEN_72B = "qwen-2.5-72b"
    MISTRAL_LARGE = "mistral-large-latest"
    LLAMA_70B = "llama-3.3-70b"


class PlayStyle(str, Enum):
    TIGHT_AGGRESSIVE = "TAG"
    LOOSE_AGGRESSIVE = "LAG"
    TIGHT_PASSIVE = "TP"
    LOOSE_PASSIVE = "LP"
    GTO = "GTO"
    EXPLOITATIVE = "EXPLOIT"


class AgentConfig(BaseModel):
    """User-defined agent parameters from orchestration."""

    agent_id: str
    model: ModelName
    risk_score: float = Field(ge=0.0, le=1.0, default=0.5, description="0=nit, 1=maniac")
    deception: float = Field(ge=0.0, le=1.0, default=0.3, description="Bluff/slowplay tendency")
    playstyle: PlayStyle = PlayStyle.TIGHT_AGGRESSIVE
    opponent_model_depth: int = Field(ge=0, le=3, default=1, description="Levels of thinking")
    prompt: str = Field(default="", description="User-defined persona/strategy prompt")
    temperature: float = Field(ge=0.0, le=2.0, default=0.4)
    top_p: float = Field(ge=0.0, le=1.0, default=0.9)
    max_tokens: int = Field(ge=64, le=2048, default=512)


class ModelConfig(BaseModel):
    """Runtime model configuration passed to providers."""

    model_name: str
    temperature: float = 0.4
    top_p: float = 0.9
    max_tokens: int = 512
    response_format: str = "json"
    system_prompt: str = ""
    agent_prompt: str = ""
