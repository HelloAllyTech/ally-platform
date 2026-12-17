"""The run guard: every model call of a Strategy run goes through it.

- **Budget per call, inside the run's cap.** A call reserves its worst case
  first (the whole prompt at the input rate plus `max_tokens` at the output
  rate, as ally-be's `estimateCallMaxUsd`), and does not start when the cap
  can't take it. Spend is what the call cost, priced from the request's
  `prices` the way ally-be prices `llm_usage` (cache reads apart).
- **Model order:** the role's model, then its backup, with Debrief's per-model
  circuit breaker putting the backup first while the model is failing. The
  fallback itself is LangChain's `with_fallbacks`.
- **Structured answers** through `with_structured_output` on the submit tool's
  schema. An answer that can't be read gets one repair turn, as in-process.
- **`llm_usage`:** one row per call, task `strategy_agent` with the same
  metadata ally-be's in-process engine writes (plus `engine: "ai"`), so the
  budget service and the AI Tasks tab count both engines the same way.
"""

from __future__ import annotations

import json
import math
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional, Tuple

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage

from app.core.debrief_graph.circuit import (
    models_to_try,
    record_model_failure,
    record_model_success,
)
from app.core.llm.dispatch import infer_provider_from_model
from app.core.llm_usage.emitter import emit_llm_usage
from app.core.llm_usage.tasks import LLMTask
from app.core.strategy_agent.schemas import ModelPrice, RoleSpec

ModelsFactory = Callable[[str, int], Optional[BaseChatModel]]


def _round4(value: float) -> float:
    return round(value, 4) if math.isfinite(value) else value


def estimate_call_max_usd(
    model: str, input_chars: int, max_tokens: int, prices: Dict[str, ModelPrice]
) -> float:
    """ally-be `estimateCallMaxUsd`. An unpriced model reserves infinity: never runs."""
    price = prices.get(model)
    if price is None:
        return math.inf
    tokens = math.ceil(input_chars / 3) + 800
    return _round4(
        tokens / 1e6 * price.input_per_m + max_tokens / 1e6 * price.output_per_m
    )


def actual_call_usd(
    model: str,
    input_tokens: int,
    output_tokens: int,
    cached_tokens: int,
    prices: Dict[str, ModelPrice],
) -> float:
    """ally-be `actualCallUsd`: cache reads at their own rate when it is known."""
    price = prices.get(model)
    if price is None:
        return math.inf
    cached = max(0, min(cached_tokens, input_tokens))
    cache_rate = (
        price.cache_read_per_m
        if price.cache_read_per_m is not None
        else price.input_per_m
    )
    return _round4(
        (input_tokens - cached) / 1e6 * price.input_per_m
        + cached / 1e6 * cache_rate
        + output_tokens / 1e6 * price.output_per_m
    )


def default_models_factory(
    model: str, max_tokens: int, thinking_level: Optional[str] = None
) -> Optional[BaseChatModel]:
    """A LangChain chat model for `model`, or None when this environment has no key.
    `thinking_level` reaches Gemini 3+ only; other models ignore it."""
    from app.core.config import settings
    from app.core.llm.dispatch import (
        PROVIDER_ANTHROPIC,
        PROVIDER_GEMINI,
        PROVIDER_OPENAI,
        is_gemini_3_or_later,
    )

    from app.core.llm import router as _router
    from app.core.llm import openrouter_key

    if _router.is_openrouter_model(model):
        # 12-17: an OpenRouter catalog model, with Ally's key (fetched from ally-be
        # by `warm_openrouter_key` before the run) at the Standard privacy level: no
        # provider that trains on the data. No key: None, so the guard moves on to
        # the role's backup.
        key = openrouter_key.current()
        if not key:
            return None
        from langchain_openai import ChatOpenAI

        return ChatOpenAI(
            model=model,
            api_key=key,
            base_url=settings.OPENROUTER.BASE_URL,
            max_tokens=max_tokens,
            timeout=180,
            max_retries=0,
            extra_body={
                "provider": {
                    **_router.provider_prefs(_router.PRIVACY_STANDARD),
                    "allow_fallbacks": True,
                }
            },
        )

    provider = infer_provider_from_model(model)
    if provider == PROVIDER_OPENAI and settings.OPENAI.API_KEY:
        from langchain_openai import ChatOpenAI

        return ChatOpenAI(
            model=model,
            api_key=settings.OPENAI.API_KEY,
            organization=settings.OPENAI.ORGANIZATION_ID or None,
            max_tokens=max_tokens,
            timeout=180,
            max_retries=0,
        )
    if provider == PROVIDER_GEMINI and settings.GEMINI.API_KEY:
        from langchain_google_genai import ChatGoogleGenerativeAI

        thinking = (
            {"thinking_level": thinking_level}
            if thinking_level and is_gemini_3_or_later(model)
            else {}
        )
        return ChatGoogleGenerativeAI(
            model=model,
            google_api_key=settings.GEMINI.API_KEY,
            max_output_tokens=max_tokens,
            timeout=180,
            max_retries=0,
            **thinking,
        )
    if provider == PROVIDER_ANTHROPIC and settings.ANTHROPIC.API_KEY:
        from langchain_anthropic import ChatAnthropic

        return ChatAnthropic(
            model=model,
            api_key=settings.ANTHROPIC.API_KEY,
            max_tokens=max_tokens,
            timeout=180,
            max_retries=0,
        )
    return None


def _usage_provider(model: str) -> Optional[str]:
    """The provider a usage row names: ``openrouter`` for an OpenRouter id (12-17)."""
    from app.core.llm import router as _router

    if _router.is_openrouter_model(model):
        return "openrouter"
    return infer_provider_from_model(model)


async def warm_openrouter_key(models) -> None:
    """12-17: fetch Ally's OpenRouter key (ally-be holds it) before a run that uses
    an OpenRouter model, so the run's model builder, which cannot wait, finds it.
    Cached for 5 minutes."""
    from app.core.llm import router as _router
    from app.core.llm import openrouter_key

    if any(_router.is_openrouter_model(m) for m in models if m) and (
        openrouter_key.is_stale()
    ):
        await openrouter_key.refresh()


def models_in(value: Any) -> List[str]:
    """Every model id a request names (its ``model``, ``backup_model`` and
    ``backupModel`` keys)."""
    out: List[str] = []
    if isinstance(value, dict):
        for k, v in value.items():
            if k in ("model", "backup_model", "backupModel") and isinstance(v, str):
                out.append(v)
            else:
                out.extend(models_in(v))
    elif isinstance(value, (list, tuple)):
        for v in value:
            out.extend(models_in(v))
    return out


@dataclass
class GuardResult:
    status: str  # ok | budget | failed
    value: Optional[Dict[str, Any]] = None
    cost_usd: float = 0.0
    model: Optional[str] = None
    error: Optional[str] = None
    calls: List[Dict[str, Any]] = field(default_factory=list)


def _usage(raw: Any) -> Dict[str, int]:
    usage = getattr(raw, "usage_metadata", None) or {}
    details = usage.get("input_token_details") or {}
    return {
        "input": int(usage.get("input_tokens") or 0),
        "output": int(usage.get("output_tokens") or 0),
        "total": int(usage.get("total_tokens") or 0),
        "cached": int(details.get("cache_read") or 0),
    }


def _used_model(raw: Any, names: List[str]) -> str:
    meta = getattr(raw, "response_metadata", None) or {}
    used = str(meta.get("model_name") or meta.get("model") or "")
    # Providers answer with a dated name ("gpt-4.1-mini-2025-04-14").
    for name in names:
        if used == name or used.startswith(name) or used.endswith(name):
            return name
    return names[0]


class RunGuard:
    """One per run. Holds the run's cap, what it has reserved and spent."""

    def __init__(
        self,
        run_id: str,
        cap_usd: float,
        prices: Dict[str, ModelPrice],
        models_factory: ModelsFactory = default_models_factory,
        spent_usd: float = 0.0,
        usage_task: str = LLMTask.STRATEGY_AGENT.value,
        feature: str = "strategy-agent",
    ) -> None:
        self.run_id = run_id
        self.usage_task = usage_task
        self.feature = feature
        self.cap_usd = max(0.0, cap_usd)
        self.prices = prices
        self.models_factory = models_factory
        self.spent_usd = spent_usd

    @property
    def remaining_usd(self) -> float:
        return max(0.0, self.cap_usd - self.spent_usd)

    def charge(self, usd: float) -> bool:
        """A flat cost (a provider's per-search fee): reserved and spent at once."""
        if usd > self.remaining_usd:
            return False
        self.spent_usd += usd
        return True

    def models_for(self, role: RoleSpec) -> List[Tuple[str, BaseChatModel]]:
        """The role's priced models that can run here, circuit order first."""
        order: List[str] = []
        for name in models_to_try(role.model, role.backup_model):
            if name and name not in order and name in self.prices:
                order.append(name)
        # Only when set: a caller's own factory may take just (model, max_tokens).
        extra = {"thinking_level": role.thinking_level} if role.thinking_level else {}
        built = [(n, self.models_factory(n, role.max_tokens, **extra)) for n in order]
        return [(n, m) for n, m in built if m is not None]

    def can_start(self, names: List[str], input_chars: int, max_tokens: int) -> bool:
        """Reserve before spend: the worst case of every model in the order fits."""
        worst = max(
            estimate_call_max_usd(n, input_chars, max_tokens, self.prices)
            for n in names
        )
        return worst <= self.remaining_usd

    def book(
        self, role_name: str, role: RoleSpec, raw: Any, names: List[str], ms: int
    ) -> Dict[str, Any]:
        """Price one finished call, count it against the cap, emit its `llm_usage`."""
        used = _used_model(raw, names)
        if used != names[0]:
            record_model_failure(names[0])
        record_model_success(used)
        tokens = _usage(raw)
        cost = actual_call_usd(
            used, tokens["input"], tokens["output"], tokens["cached"], self.prices
        )
        self.spent_usd += cost
        emit_llm_usage(
            _usage_provider(used),
            used,
            self.usage_task,
            (tokens["input"], tokens["output"], tokens["total"]),
            cached_tokens=tokens["cached"] or None,
            metadata={
                "feature": self.feature,
                "aiTaskId": role.task_id,
                "promptCode": role.prompt_code,
                "runId": self.run_id,
                "role": role_name,
                "engine": "ai",
            },
        )
        return {
            "model": used,
            "inputTokens": tokens["input"],
            "outputTokens": tokens["output"],
            "cachedTokens": tokens["cached"],
            "costUsd": cost,
            "ms": ms,
        }

    async def structured(
        self, role_name: str, role: RoleSpec, user: str
    ) -> GuardResult:
        built = self.models_for(role)
        if not built:
            return GuardResult(
                "failed", error="No priced model of this role can run here."
            )
        names = [n for n, _ in built]
        schema = {
            "title": role.schema_name,
            "description": f"Answer by calling {role.schema_name} once.",
            **role.answer_schema,
        }
        runnables = [
            m.with_structured_output(schema, include_raw=True) for _, m in built
        ]
        chain = (
            runnables[0].with_fallbacks(runnables[1:])
            if len(runnables) > 1
            else runnables[0]
        )
        messages: List[BaseMessage] = [
            SystemMessage(content=role.system),
            HumanMessage(content=user),
        ]
        result = GuardResult("failed")
        for attempt in range(2):
            input_chars = (
                len(role.system)
                + sum(len(str(m.content)) for m in messages[1:])
                + len(json.dumps(schema))
            )
            if not self.can_start(names, input_chars, role.max_tokens):
                result.status = "budget"
                result.error = "The run reached its budget cap."
                return result
            started = time.monotonic()
            try:
                out = await chain.ainvoke(messages)
            except Exception as e:  # noqa: BLE001 - every model in the order failed
                for n in names:
                    record_model_failure(n)
                result.status = "failed"
                result.error = f"{type(e).__name__}: {e}"[:500]
                return result
            raw = out.get("raw") if isinstance(out, dict) else None
            call = self.book(
                role_name, role, raw, names, int((time.monotonic() - started) * 1000)
            )
            result.cost_usd += call["costUsd"]
            result.model = call["model"]
            result.calls.append(call)
            parsed = out.get("parsed") if isinstance(out, dict) else None
            stop = (getattr(raw, "response_metadata", None) or {}).get("finish_reason")
            problem: Optional[str] = None
            if stop in ("length", "MAX_TOKENS", "max_tokens"):
                problem = "Your answer was cut off. Answer more briefly."
            elif not isinstance(parsed, dict):
                problem = f"Answer by calling {role.schema_name} once."
            if problem is None:
                result.status = "ok"
                result.value = parsed
                return result
            if attempt == 1:
                result.error = f"Unusable answer: {problem}"
                return result
            # The one repair turn, as ally-be's `structured` gives.
            messages = messages + [
                # Its text only: a tool call without a result is refused by providers.
                AIMessage(content=str(getattr(raw, "content", "") or "(no answer)")),
                HumanMessage(
                    content=f"Fix this and call {role.schema_name} again: {problem}"
                ),
            ]
        return result
