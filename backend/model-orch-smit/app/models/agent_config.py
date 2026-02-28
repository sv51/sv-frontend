from __future__ import annotations

import uuid
from datetime import datetime, timezone


class AgentConfig:
    """Represents a fully-configured LLM poker agent."""

    def __init__(
        self,
        name: str,
        model: str = "mistral-7b-instruct",
        system_prompt: str = "",
        temperature: float = 0.7,
        risk_score: float = 0.5,
        personality: str = "balanced",
        personality_traits: dict | None = None,
        agent_id: str | None = None,
    ):
        self.id = agent_id or str(uuid.uuid4())
        self.name = name
        self.model = model
        self.system_prompt = system_prompt
        self.temperature = temperature
        self.risk_score = risk_score
        self.personality = personality
        self.personality_traits = personality_traits or {}
        self.created_at = datetime.now(timezone.utc).isoformat()
        self.updated_at = self.created_at

    def update(self, **kwargs):
        allowed = {
            "name", "model", "system_prompt", "temperature",
            "risk_score", "personality", "personality_traits",
        }
        for key, value in kwargs.items():
            if key in allowed and value is not None:
                setattr(self, key, value)
        self.updated_at = datetime.now(timezone.utc).isoformat()

    def to_dict(self) -> dict:
        from app.config import SUPPORTED_MODELS
        model_meta = SUPPORTED_MODELS.get(self.model, {})
        return {
            "id": self.id,
            "name": self.name,
            "model": self.model,
            "model_type": model_meta.get("type", "unknown"),
            "model_display_name": model_meta.get("display_name", self.model),
            "system_prompt": self.system_prompt,
            "temperature": self.temperature,
            "risk_score": self.risk_score,
            "personality": self.personality,
            "personality_traits": self.personality_traits,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }

    @classmethod
    def from_dict(cls, data: dict) -> "AgentConfig":
        return cls(
            name=data["name"],
            model=data.get("model", "mistral-7b-instruct"),
            system_prompt=data.get("system_prompt", ""),
            temperature=data.get("temperature", 0.7),
            risk_score=data.get("risk_score", 0.5),
            personality=data.get("personality", "balanced"),
            personality_traits=data.get("personality_traits"),
            agent_id=data.get("id"),
        )
