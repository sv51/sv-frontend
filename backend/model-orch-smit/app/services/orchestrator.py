from __future__ import annotations

"""
Core orchestration service.

Manages agent configurations in memory and assembles final prompts
by merging system prompt + personality + risk calibration.

Models are not called here — this service only *prepares* the payload
that will be sent to Modal (open-source) or an API provider later.
"""

from app.config import SUPPORTED_MODELS
from app.models.agent_config import AgentConfig
from app.presets.personalities import get_personality
from app.presets.prompts import get_template

_agents: dict[str, AgentConfig] = {}


# ── CRUD ────────────────────────────────────────────────────────────────────

def create_agent(data: dict) -> AgentConfig:
    agent = AgentConfig.from_dict(data)
    _agents[agent.id] = agent
    return agent


def get_agent(agent_id: str) -> AgentConfig | None:
    return _agents.get(agent_id)


def list_agents() -> list[AgentConfig]:
    return list(_agents.values())


def update_agent(agent_id: str, data: dict) -> AgentConfig | None:
    agent = _agents.get(agent_id)
    if not agent:
        return None
    agent.update(**data)
    return agent


def delete_agent(agent_id: str) -> bool:
    return _agents.pop(agent_id, None) is not None


# ── Prompt Assembly ─────────────────────────────────────────────────────────

def _build_risk_clause(risk_score: float) -> str:
    """Translate the 0-1 risk score into natural-language betting guidance."""
    if risk_score <= 0.2:
        return (
            "You have an extremely low risk tolerance. Fold marginal hands, "
            "avoid large bets, and only commit chips with very strong holdings."
        )
    if risk_score <= 0.4:
        return (
            "You have a low risk tolerance. Prefer cautious play, bet small "
            "with medium-strength hands, and avoid overcommitting without the nuts."
        )
    if risk_score <= 0.6:
        return (
            "You have a moderate risk tolerance. Balance value bets with the "
            "occasional bluff. Size your bets proportionally to hand strength."
        )
    if risk_score <= 0.8:
        return (
            "You have a high risk tolerance. You are willing to make large bets, "
            "semi-bluff aggressively, and put opponents to tough decisions."
        )
    return (
        "You have an extremely high risk tolerance. Go for maximum pressure: "
        "overbets, frequent bluffs, and fearless all-in moves when the "
        "situation is even marginally in your favor."
    )


def assemble_prompt(agent: AgentConfig) -> dict:
    """
    Build the final assembled prompt from system prompt, personality,
    and risk calibration. Returns the full config payload ready for
    dispatch to Modal or an API provider.
    """
    sections: list[str] = []

    if agent.system_prompt:
        sections.append(agent.system_prompt)
    else:
        default_template = get_template("default")
        if default_template:
            sections.append(default_template["template"])

    personality_data = get_personality(agent.personality)
    if personality_data:
        sections.append(personality_data["prompt_injection"])

    if agent.personality_traits:
        trait_lines = []
        for trait, value in agent.personality_traits.items():
            label = (
                "very low" if value < 0.2 else
                "low" if value < 0.4 else
                "moderate" if value < 0.6 else
                "high" if value < 0.8 else
                "very high"
            )
            trait_lines.append(f"- {trait.replace('_', ' ').title()}: {label} ({value:.2f})")
        sections.append("Behavioral trait overrides:\n" + "\n".join(trait_lines))

    sections.append(_build_risk_clause(agent.risk_score))

    assembled_prompt = "\n\n".join(sections)

    model_meta = SUPPORTED_MODELS.get(agent.model, {})
    payload = {
        "agent_id": agent.id,
        "agent_name": agent.name,
        "model": agent.model,
        "model_type": model_meta.get("type", "unknown"),
        "temperature": agent.temperature,
        "risk_score": agent.risk_score,
        "personality": agent.personality,
        "assembled_system_prompt": assembled_prompt,
    }

    # Open-source models include Modal deployment hints
    if model_meta.get("type") == "open_source":
        payload["modal_config"] = {
            "hf_repo_id": model_meta["hf_repo_id"],
            "recommended_gpu": model_meta["recommended_gpu"],
            "context_window": model_meta["context_window"],
        }
    elif model_meta.get("type") == "api":
        payload["api_config"] = {
            "provider": model_meta["provider"],
            "context_window": model_meta["context_window"],
        }

    return payload
