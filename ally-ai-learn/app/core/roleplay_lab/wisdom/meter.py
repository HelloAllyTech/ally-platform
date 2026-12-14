"""Model cost for the wisdom tools' runs.

Wraps :class:`~app.core.roleplay_lab.models.LabModel` the way the tuning
tools' ``ModelMeter`` does (``devtools/common.py``, PR #631): every call's
tokens are counted per model and priced, and usage is still recorded as
usual. Kept small on purpose; once the tuning tools are merged this can
become theirs.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable, Dict, Tuple

from app.core.roleplay_lab import models as lab_models
from app.core.roleplay_lab.models import LabModel

#: USD per million tokens (prompt, completion), for the models the Lab uses.
PRICES: Dict[str, Tuple[float, float]] = {
    "gpt-4o": (2.5, 10.0),
    "gpt-4o-mini": (0.15, 0.6),
    "gpt-5": (1.25, 10.0),
    "gpt-5.4": (2.5, 15.0),
    "gpt-5.4-mini": (0.75, 4.5),
}


@dataclass
class Usage:
    calls: int = 0
    prompt: int = 0
    completion: int = 0
    usd: float = 0.0
    unpriced: int = 0


def _model_name(client: Any) -> str:
    for attr in ("_model", "model_name", "model"):
        value = getattr(client, attr, None)
        if isinstance(value, str) and value:
            return value
    instance = getattr(client, "llm_instance", None)
    value = getattr(instance, "model_name", None) or getattr(instance, "model", None)
    return value if isinstance(value, str) and value else "?"


class CostMeter:
    """``make_model`` for a text Lab, with every call's cost counted."""

    def __init__(self, base: Callable[..., Any] = LabModel) -> None:
        self.base = base
        self.usage: Dict[str, Usage] = {}

    def __call__(self, **kwargs: Any) -> Any:
        if self.base is LabModel:
            return LabModel(**kwargs, emit=self._emit)
        return self.base(**kwargs)

    def _emit(self, response: Any, **kwargs: Any) -> None:
        try:
            self.count(response, _model_name(kwargs.get("llm_client")))
        finally:
            lab_models._default_emit(response, **kwargs)

    def count(self, response: Any, name: str) -> None:
        from app.core.llm_usage.extract import extract_usage_from_aimessage

        usage = self.usage.setdefault(name, Usage())
        usage.calls += 1
        tokens = extract_usage_from_aimessage(response)
        if not tokens:
            return
        usage.prompt += tokens[0]
        usage.completion += tokens[1]
        price = PRICES.get(name)
        if price is None:
            usage.unpriced += 1
            return
        usage.usd += (tokens[0] * price[0] + tokens[1] * price[1]) / 1_000_000

    @property
    def usd(self) -> float:
        return round(sum(u.usd for u in self.usage.values()), 4)

    def to_json(self) -> Dict[str, Any]:
        return {
            "costUsd": self.usd,
            "models": {
                name: {
                    "calls": u.calls,
                    "promptTokens": u.prompt,
                    "completionTokens": u.completion,
                    "usd": round(u.usd, 4),
                    **({"unpriced": u.unpriced} if u.unpriced else {}),
                }
                for name, u in sorted(self.usage.items())
            },
        }
