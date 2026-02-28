"""Prompt builder — assembles system/user messages from game state + memory + agent config."""

from __future__ import annotations

from services.inference.schema import DecisionRequest, LLMActionOutput
from services.memory.schema import ContextSnippet
from shared.config_types import AgentConfig

_SYSTEM_PROMPT = """You are a poker agent. You MUST respond with valid JSON matching this exact schema:
{
  "action": "fold|call|check|raise|all_in",
  "amount": <integer, 0 if not raising>,
  "rationale_tags": ["value"|"bluff"|"semi_bluff"|"thin_value"|"protection"|"exploit"|"pot_control"|"trap"],
  "confidence": <float 0.0–1.0>,
  "reasoning": "<brief 1-sentence explanation>"
}

Rules:
- ONLY output the JSON object. No markdown, no extra text.
- Pick ONLY from the legal actions provided.
- If raising, amount must be between min and max raise.
- Be decisive. Pick the highest-EV action given your reads and position."""

_ACTION_SCHEMA_REMINDER = LLMActionOutput.model_json_schema()


def _format_betting_history(history: dict[str, list[str]]) -> str:
    if not history:
        return "No betting yet."
    lines = []
    for street, actions in history.items():
        lines.append(f"  {street}: {', '.join(actions)}")
    return "\n".join(lines)


def _format_legal_actions(actions: list[str]) -> str:
    return ", ".join(actions)


def _format_memory_snippets(snippets: list[ContextSnippet]) -> str:
    if not snippets:
        return ""
    lines = ["### Memory (retrieved context)"]
    for s in snippets:
        lines.append(f"- [{s.event_type.value}] {s.content}")
    return "\n".join(lines)


def _format_opponents(opponents: list) -> str:
    if not opponents:
        return "No opponent info available."
    lines = []
    for opp in opponents:
        desc = f"  {opp.opponent_id} (pos: {opp.position})"
        if opp.profile_summary:
            desc += f" — {opp.profile_summary}"
        lines.append(desc)
    return "\n".join(lines)


def build_messages(
    request: DecisionRequest,
    agent_config: AgentConfig,
    memory_snippets: list[ContextSnippet] | None = None,
) -> list[dict[str, str]]:
    """Build the full message list for the LLM call."""

    system = _SYSTEM_PROMPT
    if agent_config.prompt:
        system += f"\n\n### Agent persona\n{agent_config.prompt}"

    state_block = f"""### Current hand state
Game: {request.game_id} | Hand: {request.hand_id} | Street: {request.street.value}
You are: {request.player_id}

Hole cards: {' '.join(request.private_state.hole_cards)}
Board: {' '.join(request.public_state.board) if request.public_state.board else '(none)'}
Pot: {request.public_state.pot}
Stacks: {', '.join(f'{pid}: {s}' for pid, s in request.public_state.stacks.items())}

Betting history:
{_format_betting_history(request.public_state.betting_history)}

Opponents:
{_format_opponents(request.opponents)}

Legal actions: {_format_legal_actions(request.legal_actions)}"""

    style_block = f"""### Your style parameters
Risk appetite: {agent_config.risk_score:.1f}/1.0
Deception tendency: {agent_config.deception:.1f}/1.0
Playstyle: {agent_config.playstyle.value}
Opponent modeling depth: {agent_config.opponent_model_depth} levels"""

    memory_block = _format_memory_snippets(memory_snippets or [])

    user_content = "\n\n".join(filter(None, [state_block, style_block, memory_block]))
    user_content += "\n\nRespond with the JSON action now."

    return [
        {"role": "system", "content": system},
        {"role": "user", "content": user_content},
    ]


def build_retry_message(raw_output: str, error: str) -> list[dict[str, str]]:
    """One-shot retry prompt when the model returns invalid JSON."""
    return [
        {
            "role": "system",
            "content": "Your previous response was invalid JSON. Fix it to match the schema exactly.",
        },
        {
            "role": "user",
            "content": (
                f"Your output:\n```\n{raw_output[:500]}\n```\n\n"
                f"Error: {error}\n\n"
                "Return ONLY the corrected JSON object matching the schema."
            ),
        },
    ]
