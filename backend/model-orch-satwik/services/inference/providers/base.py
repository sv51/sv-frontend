"""Base provider interface — all model adapters implement this."""

from __future__ import annotations

import abc
from dataclasses import dataclass

from shared.config_types import ModelConfig


@dataclass
class ProviderResult:
    text: str
    tokens_in: int = 0
    tokens_out: int = 0
    model: str = ""
    latency_ms: float = 0.0


class BaseProvider(abc.ABC):
    """Every model provider must implement `generate`."""

    name: str = "base"

    # Which model identifiers this provider can serve
    supported_models: list[str] = []

    @abc.abstractmethod
    async def generate(
        self,
        messages: list[dict[str, str]],
        model_cfg: ModelConfig,
    ) -> ProviderResult:
        """Send messages to the model and return raw text + metadata."""
        ...

    def supports(self, model_name: str) -> bool:
        if not self.supported_models:
            return False
        return any(m in model_name for m in self.supported_models)
