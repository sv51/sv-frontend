from flask import Flask
from flask_cors import CORS


def create_app():
    app = Flask(__name__)
    CORS(app)

    app.config.from_object("app.config.Config")

    from app.routes.agents import agents_bp
    from app.routes.models import models_bp
    from app.routes.matches import matches_bp
    from app.routes.leaderboard import leaderboard_bp
    from app.routes.game import game_bp

    app.register_blueprint(agents_bp, url_prefix="/api")
    app.register_blueprint(models_bp, url_prefix="/api")
    app.register_blueprint(matches_bp, url_prefix="/api")
    app.register_blueprint(leaderboard_bp, url_prefix="/api")
    app.register_blueprint(game_bp, url_prefix="/api")

    @app.route("/api/health")
    def health():
        return {"status": "ok"}

    return app
