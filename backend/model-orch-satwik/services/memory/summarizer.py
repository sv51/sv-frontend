"""Hand summarizer pipeline — converts raw hand history into compact memory events.

Runs after each hand completes. Uses a cheap/fast model to distill the full
hand history into structured memory events (summary, opponent notes, self-learnings).
"""

from __future__ import annotations

import json
from typing import Any

from services.inference.providers.openai_provider import OpenAIProvider
from services.memory.schema import (
    HandSummaryPayload,
    MemoryEventType,
    OpponentNotePayload,
    SelfLearningPayload,
    WriteEventRequest,
)
from shared.config_types import ModelConfig


_SUMMARIZER_MODEL = "gpt-4o-mini"

_SUMMARIZER_SYSTEM = """You are a poker hand analyst. Given a hand history, produce a JSON object with:
{
  "summary": {
    "position": "<player position>",
    "hole_cards": ["Ah", "Kd"],
    "board": ["Qs", "Jh", "Td", "2c", "7s"],
    "actions_taken": ["raise 3bb preflop", "cbet flop", "check turn"],
    "result": "won +450",
    "pot_size": 900,
    "key_decision": "One sentence about the most important decision",
    "lessons": ["lesson 1", "lesson 2"]
  },
  "opponent_notes": [
    {
      "opponent_id": "player_x",
      "tag": "calls too wide on flop",
      "notes": "Called 2/3 pot cbet with gutshot only",
      "street": "flop",
      "confidence": 0.7
    }
  ],
  "self_learnings": [
    {
      "leak": "description of a mistake or leak",
      "fix": "what to do differently",
      "severity": 0.6
    }
  ]
}

Rules:
- Keep it concise. Max 5 bullet lessons.
- Only note opponent tendencies that are genuinely useful for future hands.
- Only note self-learnings if there's a clear mistake or leak.
- If no opponent notes or self-learnings apply, return empty arrays.
- Output ONLY the JSON object."""


async def summarize_hand(
    game_id: str,
    agent_id: str,
    hand_history: dict[str, Any],
    provider: OpenAIProvider | None = None,
) -> list[WriteEventRequest]:
    """Takes a raw hand history dict and returns memory events to write.

    Expected hand_history keys:
        hand_id, players, dealer, blinds, hole_cards (per player),
        board, actions (per street), results, pot
    """
    if provider is None:
        provider = OpenAIProvider()

    model_cfg = ModelConfig(
        model_name=_SUMMARIZER_MODEL,
        temperature=0.2,
        max_tokens=800,
        response_format="json",
    )

    history_text = _format_hand_history(hand_history, agent_id)

    messages = [
        {"role": "system", "content": _SUMMARIZER_SYSTEM},
        {
            "role": "user",
            "content": (
                f"Analyze this hand from {agent_id}'s perspective:\n\n"
                f"{history_text}\n\n"
                "Produce the JSON analysis."
            ),
        },
    ]

    result = await provider.generate(messages, model_cfg)

    try:
        parsed = json.loads(result.text)
    except json.JSONDecodeError:
        text = result.text.strip()
        if text.startswith("```"):
            lines = text.split("\n")
            text = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
        parsed = json.loads(text)

    events: list[WriteEventRequest] = []

    if "summary" in parsed:
        summary = HandSummaryPayload(**parsed["summary"])
        events.append(
            WriteEventRequest(
                game_id=game_id,
                agent_id=agent_id,
                event_type=MemoryEventType.HAND_SUMMARY,
                payload=summary.model_dump(),
            )
        )

    for note_data in parsed.get("opponent_notes", []):
        note = OpponentNotePayload(
            evidence_hand_ids=[hand_history.get("hand_id", "")],
            **note_data,
        )
        events.append(
            WriteEventRequest(
                game_id=game_id,
                agent_id=agent_id,
                event_type=MemoryEventType.OPPONENT_NOTE,
                payload=note.model_dump(),
            )
        )

    for learning_data in parsed.get("self_learnings", []):
        learning = SelfLearningPayload(
            evidence_hand_ids=[hand_history.get("hand_id", "")],
            **learning_data,
        )
        events.append(
            WriteEventRequest(
                game_id=game_id,
                agent_id=agent_id,
                event_type=MemoryEventType.SELF_LEARNING,
                payload=learning.model_dump(),
            )
        )

    return events


def _format_hand_history(history: dict[str, Any], agent_id: str) -> str:
    """Turn a hand history dict into a compact text block for the summarizer."""
    lines = []

    lines.append(f"Hand ID: {history.get('hand_id', '?')}")
    lines.append(f"Players: {', '.join(history.get('players', []))}")
    lines.append(f"Dealer: {history.get('dealer', '?')}")
    lines.append(f"Blinds: {history.get('blinds', '?')}")

    hole_cards = history.get("hole_cards", {})
    if agent_id in hole_cards:
        lines.append(f"Your hole cards: {' '.join(hole_cards[agent_id])}")

    actions = history.get("actions", {})
    for street in ["preflop", "flop", "turn", "river"]:
        if street in actions:
            lines.append(f"\n{street.upper()}:")
            board = history.get("board", {})
            if street in board:
                lines.append(f"  Board: {' '.join(board[street])}")
            for action in actions[street]:
                lines.append(f"  {action}")

    results = history.get("results", {})
    if results:
        lines.append(f"\nResults:")
        for pid, res in results.items():
            marker = " (you)" if pid == agent_id else ""
            lines.append(f"  {pid}{marker}: {res}")

    lines.append(f"Final pot: {history.get('pot', '?')}")

    return "\n".join(lines)
