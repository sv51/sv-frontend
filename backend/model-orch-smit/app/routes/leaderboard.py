from __future__ import annotations

from flask import Blueprint, request, jsonify

from app.services import rating, match_manager, orchestrator

leaderboard_bp = Blueprint("leaderboard", __name__)


@leaderboard_bp.route("/leaderboard", methods=["GET"])
def get_leaderboard():
    limit = int(request.args.get("limit", 50))
    board = rating.leaderboard(limit=limit)

    for entry in board:
        agent = orchestrator.get_agent(entry["agent_id"])
        if agent:
            entry["agent_name"] = agent.name
            entry["model"] = agent.model
        else:
            entry["agent_name"] = "(deleted)"
            entry["model"] = None

    return jsonify({"leaderboard": board, "total": len(board)})


@leaderboard_bp.route("/leaderboard/<agent_id>", methods=["GET"])
def get_agent_stats(agent_id: str):
    """Full stats for a single agent: rating + match history."""
    agent = orchestrator.get_agent(agent_id)
    if not agent:
        return jsonify({"error": "Agent not found."}), 404

    agent_rating = rating.get_rating(agent_id)
    include_history = request.args.get("include_history", "false").lower() == "true"

    return jsonify({
        "agent": agent.to_dict(),
        "rating": agent_rating.to_dict(include_history=include_history) if agent_rating else None,
        "match_history": match_manager.get_agent_match_history(agent_id),
    })
