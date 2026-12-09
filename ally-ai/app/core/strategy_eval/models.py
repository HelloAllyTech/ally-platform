"""The harness's own model calls: which model, how they are labelled, what they cost.

Every call goes through ``generate_structured`` with an ``llm_usage`` task label from
``LLMTask`` (rows in ally-be's AI task registry: ``strategy-agent-eval-*``), and
inside a capture so the report can state the harness's cost per run from real
token counts.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Type, TypeVar

from pydantic import BaseModel

TSchema = TypeVar("TSchema", bound=BaseModel)

_PROMPTS = Path(__file__).resolve().parent / "prompts"


def load_prompt(name: str) -> str:
    """A harness prompt (owner, judges). They live beside the code, versioned by
    OWNER_PROMPT_VERSION and JUDGE_PROMPT_VERSION, not in the Skills Store: the harness
    runs without ally-be, and a judge's text must not change under a running series."""
    return (_PROMPTS / name).read_text(encoding="utf-8").strip()


#: USD per 1M tokens, copied from ally-be's analytics/constants/llm-pricing.constants.ts
#: (checked 2026-12-07). Used only to print cost in the report.
PRICES: Dict[str, Tuple[float, float]] = {
    "gpt-4.1-mini": (0.4, 1.6),
    "gpt-5-mini": (0.25, 2.0),
    "gpt-5.4-mini": (0.75, 4.5),
    "gpt-4o-mini": (0.15, 0.6),
    "gemini-2.5-pro": (1.25, 10.0),
    "gemini-2.5-flash": (0.3, 2.5),
    "claude-sonnet-5-5": (2.0, 10.0),
    "claude-haiku-5-5": (0.1, 0.5),
}


@dataclass(frozen=True)
class ModelConfig:
    provider: str
    model: str

    @property
    def label(self) -> str:
        return f"{self.provider}/{self.model}"


#: The simulated owner: any family will do, so the cheapest that follows a schema well.
OWNER_MODEL = ModelConfig("openai", "gpt-4.1-mini")
#: The judges: a different family from the agent's writer and critic (OpenAI in
#: ally-be today), pinned, as the evals skill asks.
JUDGE_MODEL = ModelConfig("gemini", "gemini-2.5-pro")


def price_usd(model: str, tokens_in: int, tokens_out: int) -> Optional[float]:
    rate = PRICES.get(model)
    if rate is None:
        return None
    return (tokens_in * rate[0] + tokens_out * rate[1]) / 1_000_000


@dataclass
class CostMeter:
    """Calls, tokens and USD per role (owner, research judge, ...)."""

    by_role: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    unpriced: List[str] = field(default_factory=list)

    def add(self, role: str, model: str, tokens_in: int, tokens_out: int) -> None:
        row = self.by_role.setdefault(
            role,
            {"calls": 0, "tokensIn": 0, "tokensOut": 0, "usd": 0.0, "model": model},
        )
        row["calls"] += 1
        row["tokensIn"] += tokens_in
        row["tokensOut"] += tokens_out
        usd = price_usd(model, tokens_in, tokens_out)
        if usd is None:
            if model not in self.unpriced:
                self.unpriced.append(model)
        else:
            row["usd"] += usd

    @property
    def total_usd(self) -> float:
        return sum(r["usd"] for r in self.by_role.values())

    @property
    def calls(self) -> int:
        return sum(r["calls"] for r in self.by_role.values())


async def call_model(
    *,
    schema: Type[TSchema],
    prompt: str,
    system: str,
    task: str,
    config: ModelConfig,
    role: str,
    meter: CostMeter,
    temperature: float = 0.0,
) -> TSchema:
    """One structured call on exactly ``config`` (no fallback), metered."""
    from app.core.llm.capture import capture_calls
    from app.core.llm.dispatch import generate_structured

    with capture_calls() as calls:
        parsed, meta = await generate_structured(
            schema=schema,
            prompt=prompt,
            system=system,
            task=task,
            provider=config.provider,
            model=config.model,
            temperature=temperature,
            max_tokens=None,
            never_fallback=True,
        )
    tokens_in = sum(c.get("tokens_in", 0) for c in calls)
    tokens_out = sum(c.get("tokens_out", 0) for c in calls)
    meter.add(role, meta.get("model") or config.model, tokens_in, tokens_out)
    return parsed
