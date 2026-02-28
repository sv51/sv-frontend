from __future__ import annotations

from flask import Blueprint, request, jsonify

from app.services import orchestrator
from app.services.game_state import build_inference_request, parse_action

game_bp = Blueprint("game", __name__)


@game_bp.route("/game/build-prompt", methods=["POST"])
def build_prompt():
    """
    Game engine sends agent_id + game_state.
    Orchestrator returns the full inference request ready for Modal / API.

    Body:
    {
      "agent_id": "uuid",
      "game_state": { ... full game state object ... }
    }
    """
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Request body must be JSON."}), 400

    agent_id = data.get("agent_id")
    game_state = data.get("game_state")

    if not agent_id:
        return jsonify({"error": "'agent_id' is required."}), 422
    if not game_state or not isinstance(game_state, dict):
        return jsonify({"error": "'game_state' must be a JSON object."}), 422

    agent = orchestrator.get_agent(agent_id)
    if not agent:
        return jsonify({"error": "Agent not found."}), 404

    assembled = orchestrator.assemble_prompt(agent)
    inference_request = build_inference_request(assembled, game_state)

    return jsonify(inference_request)


@game_bp.route("/game/parse-action", methods=["POST"])
def parse_agent_action():
    """
    After inference returns a raw LLM response, the game engine
    sends it here to get a validated, legal poker action.

    Body:
    {
      "raw_response": "{ \"action\": \"raise\", \"amount\": 300 }",
      "legal_actions": [
        {"type": "fold"},
        {"type": "call"},
        {"type": "raise", "min": 200, "max": 1450}
      ]
    }
    """
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Request body must be JSON."}), 400

    raw = data.get("raw_response", "")
    legal = data.get("legal_actions", [])

    if not legal:
        return jsonify({"error": "'legal_actions' is required."}), 422

    result = parse_action(raw, legal)
    return jsonify(result)
