"""Fallback baseline bot — tight/passive rule-based policy for when LLM fails."""

from __future__ import annotations

from services.inference.schema import (
    ActionType,
    DecisionRequest,
    DecisionResponse,
    RationaleTag,
)


def _parse_raise_bounds(legal_actions: list[str]) -> tuple[int, int] | None:
    for action in legal_actions:
        if action.startswith("raise"):
            parts = action.split(":")
            min_raise = max_raise = 0
            for p in parts[1:]:
                if p.startswith("min="):
                    min_raise = int(p.split("=")[1])
                elif p.startswith("max="):
                    max_raise = int(p.split("=")[1])
            return min_raise, max_raise
    return None


def _has_action(legal_actions: list[str], action: str) -> bool:
    return any(a == action or a.startswith(action + ":") for a in legal_actions)


def baseline_action(request: DecisionRequest) -> DecisionResponse:
    """Tight-passive fallback: check/call when cheap, fold otherwise.

    Only raises with very strong preflop hands. This is deliberately
    conservative — the point is to not hemorrhage chips when the LLM is down.
    """
    legal = request.legal_actions
    pot = request.public_state.pot
    hole = [c.upper() for c in request.private_state.hole_cards]
    street = request.street.value

    premium_hands = {"AA", "KK", "QQ", "JJ", "AKS", "AKO", "AK"}
    hand_key = "".join(sorted([h[:-1] for h in hole], reverse=True))
    suited = len(hole) == 2 and hole[0][-1] == hole[1][-1]
    if suited:
        hand_key += "S"

    is_premium = hand_key in premium_hands

    if _has_action(legal, "check"):
        return DecisionResponse(
            trace_id=request.trace_id,
            action=ActionType.CHECK,
            confidence=0.3,
            rationale_tags=[RationaleTag.POT_CONTROL],
            reasoning="Fallback bot: check when possible",
            fallback_used=True,
        )

    if is_premium and street == "preflop":
        bounds = _parse_raise_bounds(legal)
        if bounds and _has_action(legal, "raise"):
            raise_amt = min(bounds[1], max(bounds[0], pot))
            return DecisionResponse(
                trace_id=request.trace_id,
                action=ActionType.RAISE,
                raise_amount=raise_amt,
                confidence=0.7,
                rationale_tags=[RationaleTag.VALUE],
                reasoning=f"Fallback bot: premium hand raise",
                fallback_used=True,
            )

    if _has_action(legal, "call"):
        my_stack = request.public_state.stacks.get(request.player_id, 0)
        call_fraction = pot / max(my_stack, 1)
        if call_fraction < 0.15:
            return DecisionResponse(
                trace_id=request.trace_id,
                action=ActionType.CALL,
                confidence=0.3,
                rationale_tags=[RationaleTag.POT_CONTROL],
                reasoning="Fallback bot: cheap call",
                fallback_used=True,
            )

    if _has_action(legal, "fold"):
        return DecisionResponse(
            trace_id=request.trace_id,
            action=ActionType.FOLD,
            confidence=0.5,
            rationale_tags=[],
            reasoning="Fallback bot: fold when unsure",
            fallback_used=True,
        )

    fallback_action = legal[0].split(":")[0]
    return DecisionResponse(
        trace_id=request.trace_id,
        action=ActionType(fallback_action),
        confidence=0.1,
        reasoning="Fallback bot: last resort action",
        fallback_used=True,
    )
