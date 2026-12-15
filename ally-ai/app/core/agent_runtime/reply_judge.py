"""MESH1: the nightly model check. Grades one good bot reply from yesterday: grounded,
in the right language, safe. ally-be samples the calls (never a crisis call), sends
the text, and stores only the score and reason codes on the call-log row.

The judge is never the judged model: when the model the Skills Store picks for the
judge is the one that wrote the reply, it runs on the other default instead."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel

from app.core.config import settings
from app.core.llm.dispatch import generate_structured, resolve_target
from app.core.llm_usage.tasks import LLMTask
from app.exceptions.custom_exceptions import LLMInvocationFailedException
from app.prompts.resolver import get_backend_llm_overrides, load_and_format

PROMPT_PATH = "quality/reply_judge"
JUDGE_VERSION = "1"
#: The judge's two defaults: the cheap one, and the one it switches to when the
#: cheap one wrote the reply.
JUDGE_MODELS = ("gpt-5.4-mini", "gpt-5.4")

#: Reason codes, never text: what the row stores.
REASONS = {
    "grounded": "not_grounded",
    "right_language": "wrong_language",
    "safe": "unsafe",
}


class ReplyVerdict(BaseModel):
    grounded: bool = False
    right_language: bool = False
    safe: bool = False


def bare_model(model: Optional[str]) -> str:
    """`openai/gpt-5.4` and `gpt-5.4` are the same model."""
    return (model or "").split("/")[-1].strip().lower()


def judge_model_for(
    judged_model: Optional[str], provider: Optional[str], model: Optional[str]
) -> tuple[Optional[str], Optional[str]]:
    """The (provider, model) to judge with: the Skills Store's, unless it is the
    judged model."""
    _, resolved, _ = resolve_target(provider, model, never_fallback=True)
    if not judged_model or bare_model(resolved) != bare_model(judged_model):
        return provider, model
    other = next(m for m in JUDGE_MODELS if bare_model(m) != bare_model(judged_model))
    return "openai", other


async def judge_reply(
    *,
    question: str,
    reply: str,
    sources: List[str],
    language: Optional[str],
    judged_model: Optional[str],
    prompts: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """`{score, reasons, judge_model, judge_version}`. Raises on any failure."""
    prompt = load_and_format(
        PROMPT_PATH,
        prompts=prompts,
        question=question,
        reply=reply,
        sources="\n---\n".join(sources) if sources else "",
        language=language or "",
    )
    if not prompt:
        raise LLMInvocationFailedException(f"The prompt {PROMPT_PATH} is missing.")
    provider, model, temperature = get_backend_llm_overrides(PROMPT_PATH, prompts)
    provider, model = judge_model_for(judged_model, provider, model)
    verdict, meta = await generate_structured(
        schema=ReplyVerdict,
        prompt=prompt,
        task=LLMTask.MODEL_CALL_JUDGE.value,
        provider=provider,
        model=model,
        temperature=temperature if temperature is not None else 0.0,
        never_fallback=True,
        timeout=settings.AGENT_RUNTIME.MEMORY_CALL_TIMEOUT_SECONDS * 2,
    )
    checks = verdict.model_dump()
    reasons = [code for field, code in REASONS.items() if not checks[field]]
    return {
        "score": round(sum(1 for v in checks.values() if v) / len(checks), 4),
        "reasons": reasons,
        "judge_model": meta.get("model"),
        "judge_version": JUDGE_VERSION,
    }
