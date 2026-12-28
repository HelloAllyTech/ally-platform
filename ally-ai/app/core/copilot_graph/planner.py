"""The model side of `understand`: the classify (P1) and plan (P2) prompts, each one
structured call validated against its schema (AF1-LOOP-DESIGN.md §10a, option B)."""

from __future__ import annotations

import logging
import re
from functools import lru_cache
from typing import Any, Dict, Literal, Optional, Tuple

from pydantic import BaseModel, create_model

from app.core.copilot_graph.understand import Classified, PlanAction
from app.core.llm.dispatch import generate_structured
from app.core.llm_usage.tasks import LLMTask
from app.prompts.resolver import get_backend_llm_overrides, load_and_format

CLASSIFY_PATH = "copilot_graph/classify"
PLAN_PATH = "copilot_graph/plan"
logger = logging.getLogger(__name__)
CLASSIFY_MODEL = "gpt-6-luna"
# AF2 Stop 2 (23 Dec 2026): 19/20 on the bench, gpt-5.4-mini 18/20.
PLAN_MODEL = "gpt-6.1-terra"
PLAN_MAX_TOKENS = 4000
RELANGUAGE_MODEL = "gpt-6-luna"
RELANGUAGE_PATH = "copilot_graph/relanguage"


class ModelPlanner:
    def __init__(self, prompts: Optional[Dict[str, Any]] = None):
        self._prompts = prompts

    async def _call(
        self,
        path: str,
        schema,
        task: str,
        default_model: str,
        inputs,
        offered=None,
        max_tokens: int = 600,
    ):
        # The same schema, its `tool` narrowed to the tools offered this pass.
        if offered:
            schema = plan_schema(offered)
        provider, model, temperature = get_backend_llm_overrides(path, self._prompts)
        prompt = load_and_format(path, prompts=self._prompts, **inputs)
        result, _usage = await generate_structured(
            schema=schema,
            prompt=prompt,
            task=task,
            provider=provider,
            model=model or default_model,
            temperature=temperature if temperature is not None else 0.0,
            max_tokens=max_tokens,
            timeout=30.0,
        )
        return result

    async def classify(self, inputs: Dict[str, str]) -> Classified:
        try:
            return await self._call(
                CLASSIFY_PATH,
                Classified,
                LLMTask.COPILOT_GRAPH_CLASSIFY.value,
                CLASSIFY_MODEL,
                inputs,
            )
        except Exception:  # noqa: BLE001 - a failed sort is a request, never a stop
            return Classified(kind="request")

    async def plan(self, inputs: Dict[str, Any]) -> PlanAction:
        inputs = dict(inputs)
        offered = inputs.pop("_offered", None)
        try:
            return await self._call(
                PLAN_PATH,
                PlanAction,
                LLMTask.COPILOT_GRAPH_PLAN.value,
                PLAN_MODEL,
                inputs,
                offered,
                # AF2: a reasoning model spends part of the ceiling thinking; at 600,
                # gpt-6.1-terra ran out on ~9% of plan calls (finish_reason=length).
                max_tokens=PLAN_MAX_TOKENS,
            )
        except (
            Exception
        ) as exc:  # noqa: BLE001 - a bad answer ends planning, not the turn
            logger.warning("[COPILOT_GRAPH] plan failed: %s", type(exc).__name__)
            return PlanAction(action="done_planning")

    async def relanguage(self, inputs: Dict[str, str]) -> str:
        """P4: one rewrite in the turn's language; the caller checks it again."""
        result = await self._call(
            RELANGUAGE_PATH,
            Rewritten,
            LLMTask.COPILOT_GRAPH_RELANGUAGE.value,
            RELANGUAGE_MODEL,
            inputs,
        )
        return _without_echo(result.text)


# A rewrite that carried the prompt's own last line along ("Answer with JSON:
# {"text": ...}", in any language) loses it: the instruction, never the text.
_ECHO = re.compile(r'(?:^|(?<=[?.!।\n]))[^?.!।\n]*\{\s*"text"\s*:.*$', re.S)


def _without_echo(text: str) -> str:
    return _ECHO.sub("", text).strip() or text


class Rewritten(BaseModel):
    text: str


def plan_schema(offered) -> type:
    """PlanAction whose `tool` may name only the tools offered this pass (AF2-B: the
    structured call's schema lists only the tools on offer). No list: PlanAction."""
    if not offered:
        return PlanAction
    return _schema_for(tuple(sorted(set(offered))))


@lru_cache(maxsize=64)
def _schema_for(names: Tuple[str, ...]) -> type:
    return create_model(
        "PlanAction",
        __base__=PlanAction,
        tool=(Optional[Literal[names]], None),  # type: ignore[valid-type]
    )
