"""Every model call of a shadow run: priced, reserved, bounded and metered.

The port of ally-be `PmAgentLlmService.step` (pipeline/pm-agent-llm.service.ts), per
call: estimate the worst case, RESERVE it in the run's ledger (no reservation, no call),
call the model with a deadline, settle to the actual cost, emit one `llm_usage` row
(task `product_hub_pm_agent_shadow`, metadata as ally-be writes it plus `engine: "ai"`).
A failed call is retried once on the backup model, which is Google too (Google models
only, owner 12-10).
"""

from __future__ import annotations

import asyncio
import json
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional

from langchain_core.messages import AIMessage, BaseMessage, SystemMessage

from app.core.llm.dispatch import infer_provider_from_model
from app.core.llm_usage.emitter import emit_llm_usage
from app.core.llm_usage.tasks import LLMTask
from app.core.product_pm_agent.ledger import (
    RunLedger,
    actual_call_usd,
    estimate_call_max_usd,
)
from app.core.product_pm_agent.schemas import ModelChoice, ModelPrice, ToolDef
from app.core.strategy_agent.guard import default_models_factory

#: Keys Gemini's function declarations accept; anything else is dropped from a tool
#: schema.
_SCHEMA_KEYS = {"type", "description", "enum", "properties", "required", "items"}


def gemini_schema(schema: Any) -> Any:
    """A JSON schema reduced to what Gemini's function calling reads. Meaning is kept:
    `additionalProperties` is a validation rule ally-be's own check enforces anyway."""
    if not isinstance(schema, dict):
        return schema
    out: Dict[str, Any] = {}
    for key, value in schema.items():
        if key not in _SCHEMA_KEYS:
            continue
        if key == "properties" and isinstance(value, dict):
            out[key] = {name: gemini_schema(sub) for name, sub in value.items()}
        elif key == "items":
            out[key] = gemini_schema(value)
        else:
            out[key] = value
    enum = out.get("enum")
    if enum is not None and not all(isinstance(v, str) for v in enum):
        # Gemini's enum takes strings only (`days: 7 | 30` failed every infra_cost pass
        # locally, 12-16): say it in words instead; ally-be's validator still checks.
        del out["enum"]
        choices = ", ".join(json.dumps(v) for v in enum)
        out["description"] = (
            f"{out.get('description') or ''} One of: {choices}.".strip()
        )
    if out.get("type") == "object" and not out.get("properties"):
        # Gemini refuses an object with no properties; a free-form object is described
        # instead.
        out = {
            "type": "string",
            "description": (out.get("description") or "")
            + " (A JSON object, written as a string.)",
        }
    return out


def restore_args(schema: Any, value: Any) -> Any:
    """Undo `gemini_schema` on a call's arguments: a free-form object the model was
    asked to write as a JSON string is parsed back, so ally-be's validator sees the
    object it expects. Anything that does not parse is left as it came."""
    if not isinstance(schema, dict):
        return value
    kind = schema.get("type")
    if kind == "object" and not schema.get("properties"):
        if isinstance(value, str):
            try:
                parsed = json.loads(value)
            except ValueError:
                return value
            return parsed if isinstance(parsed, dict) else value
        return value
    if kind == "object" and isinstance(value, dict):
        props = schema.get("properties") or {}
        return {k: restore_args(props.get(k), v) for k, v in value.items()}
    if kind == "array" and isinstance(value, list):
        return [restore_args(schema.get("items"), v) for v in value]
    return value


def tool_dicts(tools: List[ToolDef]) -> List[Dict[str, Any]]:
    out = []
    for tool in tools:
        params = gemini_schema(
            tool.input_schema or {"type": "object", "properties": {}}
        )
        if params.get("type") != "object":
            params = {"type": "object", "properties": {}}
        out.append(
            {
                "type": "function",
                "function": {
                    "name": tool.name,
                    "description": tool.description,
                    "parameters": params,
                },
            }
        )
    return out


def _chars(value: Any) -> int:
    try:
        return len(json.dumps(value, default=str))
    except Exception:  # noqa: BLE001
        return len(str(value))


def _usage(msg: Any) -> Dict[str, int]:
    usage = getattr(msg, "usage_metadata", None) or {}
    details = usage.get("input_token_details") or {}
    return {
        "input": int(usage.get("input_tokens") or 0),
        "output": int(usage.get("output_tokens") or 0),
        "total": int(usage.get("total_tokens") or 0),
        "cached": int(details.get("cache_read") or 0),
    }


def stop_reason(msg: Any) -> str:
    meta = getattr(msg, "response_metadata", None) or {}
    reason = str(meta.get("finish_reason") or meta.get("stop_reason") or "")
    if reason.upper() in ("MAX_TOKENS", "LENGTH"):
        return "max_tokens"
    if reason.upper() in ("MALFORMED_FUNCTION_CALL", "UNEXPECTED_TOOL_CALL"):
        return "invalid_tool_call"
    return reason.lower() or "stop"


@dataclass
class StepResult:
    status: str  # ok | budget | failed
    message: Optional[AIMessage] = None
    model: Optional[str] = None
    cost_usd: float = 0.0
    error: Optional[str] = None
    calls: List[Dict[str, Any]] = field(default_factory=list)


ModelsFactory = Callable[..., Any]


@dataclass
class ShadowLlm:
    run_id: str
    ledger: RunLedger
    prices: Dict[str, ModelPrice]
    models_factory: ModelsFactory = default_models_factory

    async def step(
        self,
        *,
        scope: str,
        lane: str,
        choice: ModelChoice,
        task_id: str,
        prompt_code: str,
        system: str,
        messages: List[BaseMessage],
        tools: List[ToolDef],
        max_tokens: int,
        timeout_s: float,
        final: bool = False,
    ) -> StepResult:
        order = [choice.model]
        if choice.backup_model and choice.backup_model != choice.model:
            order.append(choice.backup_model)
        result = StepResult("failed")
        for index, model in enumerate(order):
            attempt = await self._attempt(
                scope=scope,
                lane=lane,
                model=model,
                task_id=task_id,
                prompt_code=prompt_code,
                system=system,
                messages=messages,
                tools=tools,
                max_tokens=max_tokens,
                timeout_s=timeout_s,
                final=final,
            )
            result.calls.extend(attempt.calls)
            if attempt.status != "failed" or index == len(order) - 1:
                attempt.calls = result.calls
                return attempt
            result.error = attempt.error
        return result

    async def _attempt(
        self,
        *,
        scope: str,
        lane: str,
        model: str,
        task_id: str,
        prompt_code: str,
        system: str,
        messages: List[BaseMessage],
        tools: List[ToolDef],
        max_tokens: int,
        timeout_s: float,
        final: bool,
    ) -> StepResult:
        dicts = tool_dicts(tools)
        input_chars = (
            len(system) + sum(_chars(m.content) for m in messages) + _chars(dicts)
        )
        max_usd = estimate_call_max_usd(model, input_chars, max_tokens, self.prices)
        reservation = self.ledger.reserve(scope, lane, max_usd)
        if reservation is None:
            return StepResult("budget", model=model, error="could not reserve")
        # The submit pass only writes up what was researched: low thinking leaves the
        # output budget for the cards (ally-be SUBMIT_EFFORT = low).
        extra = {"thinking_level": "low"} if final else {}
        chat = self.models_factory(model, max_tokens, **extra)
        if chat is None:
            self.ledger.release(reservation)
            return StepResult("failed", model=model, error=f"no key for {model}")
        bound = (
            chat.bind_tools(
                dicts, tool_choice="any" if final and len(dicts) == 1 else None
            )
            if dicts
            else chat
        )
        started = time.monotonic()
        try:
            msg = await asyncio.wait_for(
                bound.ainvoke([SystemMessage(content=system), *messages]),
                timeout=max(5.0, timeout_s),
            )
        except Exception as e:  # noqa: BLE001 - nothing billable came back
            self.ledger.release(reservation)
            return StepResult(
                "failed",
                model=model,
                error=f"{type(e).__name__}: {e}"[:500],
                calls=[{"model": model, "outcome": "failed", "lane": lane}],
            )
        tokens = _usage(msg)
        cost = actual_call_usd(
            model, tokens["input"], tokens["output"], tokens["cached"], self.prices
        )
        self.ledger.settle(reservation, cost)
        emit_llm_usage(
            infer_provider_from_model(model),
            model,
            LLMTask.PRODUCT_HUB_PM_AGENT_SHADOW.value,
            (tokens["input"], tokens["output"], tokens["total"]),
            cached_tokens=tokens["cached"] or None,
            metadata={
                "feature": "pm-agent-shadow",
                "aiTaskId": task_id,
                "promptCode": prompt_code,
                "runId": self.run_id,
                "lane": lane,
                "engine": "ai",
            },
        )
        call = {
            "model": model,
            "lane": lane,
            "outcome": "ok",
            "inputTokens": tokens["input"],
            "outputTokens": tokens["output"],
            "costUsd": cost,
            "ms": int((time.monotonic() - started) * 1000),
            "stop": stop_reason(msg),
        }
        return StepResult("ok", message=msg, model=model, cost_usd=cost, calls=[call])
