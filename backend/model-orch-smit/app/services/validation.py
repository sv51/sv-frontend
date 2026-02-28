from __future__ import annotations

from app.config import SUPPORTED_MODELS
from app.presets.personalities import PERSONALITIES


class ValidationError(Exception):
    def __init__(self, errors: list[str]):
        self.errors = errors
        super().__init__(", ".join(errors))


def validate_agent_config(data: dict) -> list[str]:
    """Validate incoming agent configuration data. Returns list of error messages."""
    errors = []

    if not data.get("name") or not isinstance(data.get("name"), str):
        errors.append("'name' is required and must be a non-empty string.")

    model = data.get("model")
    if model:
        if model not in SUPPORTED_MODELS:
            all_keys = ", ".join(SUPPORTED_MODELS.keys())
            errors.append(f"Unknown model '{model}'. Available: {all_keys}")
        else:
            model_meta = SUPPORTED_MODELS[model]
            if not model_meta["enabled"]:
                errors.append(
                    f"Model '{model}' is currently disabled "
                    f"(type: {model_meta['type']}). Only enabled models can be selected."
                )

    temperature = data.get("temperature")
    if temperature is not None:
        if not isinstance(temperature, (int, float)):
            errors.append("'temperature' must be a number.")
        elif not 0.0 <= temperature <= 2.0:
            errors.append("'temperature' must be between 0.0 and 2.0.")
        elif model and model in SUPPORTED_MODELS:
            max_temp = SUPPORTED_MODELS[model]["max_temperature"]
            if temperature > max_temp:
                errors.append(f"'temperature' for {model} must be <= {max_temp}.")

    risk_score = data.get("risk_score")
    if risk_score is not None:
        if not isinstance(risk_score, (int, float)):
            errors.append("'risk_score' must be a number.")
        elif not 0.0 <= risk_score <= 1.0:
            errors.append("'risk_score' must be between 0.0 and 1.0.")

    personality = data.get("personality")
    if personality and personality not in PERSONALITIES and personality != "custom":
        errors.append(
            f"Unknown personality '{personality}'. "
            f"Choose from: {', '.join(list(PERSONALITIES.keys()) + ['custom'])}"
        )

    traits = data.get("personality_traits")
    if traits is not None:
        if not isinstance(traits, dict):
            errors.append("'personality_traits' must be an object.")
        else:
            valid_trait_keys = {
                "aggression", "bluff_frequency", "patience",
                "adaptability", "risk_tolerance", "trash_talk",
            }
            for key, value in traits.items():
                if key not in valid_trait_keys:
                    errors.append(f"Unknown trait '{key}'. Valid: {', '.join(valid_trait_keys)}")
                elif not isinstance(value, (int, float)) or not 0.0 <= value <= 1.0:
                    errors.append(f"Trait '{key}' must be a number between 0.0 and 1.0.")

    system_prompt = data.get("system_prompt")
    if system_prompt is not None and not isinstance(system_prompt, str):
        errors.append("'system_prompt' must be a string.")

    return errors
