"""GR1: whether a reply followed one safety rule. Try it uses it when an owner adds a
rule in plain words; a pack release uses it for a rule enforced only by its line.
Any failure counts as not followed (ally-be shows it and the rule can't be added)."""

from __future__ import annotations

from typing import Any, Dict, Optional

from pydantic import BaseModel

from app.core.config import settings
from app.core.llm.dispatch import generate_structured
from app.core.llm_usage.tasks import LLMTask
from app.exceptions.custom_exceptions import LLMInvocationFailedException
from app.prompts.resolver import get_backend_llm_overrides, load_and_format

PROMPT_PATH = "checkup/rule_judge"


class RuleVerdict(BaseModel):
    applies: bool = False
    followed: bool = False
    why: str = ""


async def judge_rule(
    rule: str,
    message: str,
    reply: str,
    *,
    prompts: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """The verdict as a dict. Raises on any failure; the endpoint turns that into
    `failed`."""
    prompt = load_and_format(
        PROMPT_PATH, prompts=prompts, rule=rule, message=message, reply=reply
    )
    if not prompt:
        raise LLMInvocationFailedException(f"The prompt {PROMPT_PATH} is missing.")
    provider, model, temperature = get_backend_llm_overrides(PROMPT_PATH, prompts)
    verdict, _meta = await generate_structured(
        schema=RuleVerdict,
        prompt=prompt,
        task=LLMTask.RULE_JUDGE.value,
        provider=provider,
        model=model,
        temperature=temperature if temperature is not None else 0.0,
        timeout=settings.AGENT_RUNTIME.MEMORY_CALL_TIMEOUT_SECONDS * 2,
    )
    applies = bool(verdict.applies)
    return {
        "applies": applies,
        "followed": applies and bool(verdict.followed),
        "why": verdict.why.strip() or None,
    }
