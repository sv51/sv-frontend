from flask import Flask
from flask_cors import CORS


def create_app():
    app = Flask(__name__)
    CORS(app)

    app.config.from_object("app.config.Config")

    from app.routes.agents import agents_bp
    from app.routes.models import models_bp

    app.register_blueprint(agents_bp, url_prefix="/api")
    app.register_blueprint(models_bp, url_prefix="/api")

    @app.route("/api/health")
    def health():
        return {"status": "ok"}

    return app
