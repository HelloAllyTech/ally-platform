"""MESH5 §2c, the fact-checker helper: the last step of the reply check.

Built on the check, not beside it: it runs only on a reply the check already passed,
reads the same passages (documents and list entries) the run answered from, and may
only correct a value to one the sources hold or remove it. Code then refuses any
number, link or email that is in neither the draft nor the sources; a refusal, a
failure or its time budget passing sends the checked reply as it was.

Runs only when ally-be asks for it (`bot.helpers` names `fact_check`, which needs
MESH_HELPERS_ENABLED there). ally-be never uses a run's reply on a crisis turn, and a
decline, a clarifying question or small talk is never checked.
"""

from __future__ import annotations

import asyncio
import re
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

from pydantic import BaseModel, Field

from app.core.llm.dispatch import generate_structured
from app.core.llm_usage.tasks import LLMTask
from app.prompts.resolver import get_backend_llm_overrides, load_and_format
from app.utils.logger import get_logger

logger = get_logger(__name__)

PROMPT_PATH = "helper/fact_check"
#: Its share of the run's time; ally-be's budget for it is the same.
BUDGET_SECONDS = 5.0
MAX_SOURCE_CHARS = 12_000

_DIGIT_BLOCKS = (
    0x0966,
    0x09E6,
    0x0A66,
    0x0AE6,
    0x0B66,
    0x0BE6,
    0x0C66,
    0x0CE6,
    0x0D66,
    0x0660,
    0x06F0,
)
_URL = re.compile(r"\b(?:https?://|www\.)[^\s<>()\"']+", re.I)
_EMAIL = re.compile(r"\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b")
_NUMBER = re.compile(r"\d(?:[\d,.]*\d)?(?:[ -]\d{2,}(?:[\d,.]*\d)?)*")


class FactCheckOut(BaseModel):
    ok: bool = True
    corrected_reply: str = ""
    issues: List[str] = Field(default_factory=list)


def ascii_digits(text: str) -> str:
    """Every Indian script's digits as ASCII ("५००" is "500"), as ally-be's guard."""
    out = []
    for ch in text:
        code = ord(ch)
        block = next((b for b in _DIGIT_BLOCKS if b <= code <= b + 9), None)
        out.append(ch if block is None else str(code - block))
    return "".join(out)


def tokens_of(text: str) -> Set[str]:
    """The links, emails and numbers in a text, normalised to compare."""
    plain = ascii_digits(text or "")
    links = {u.rstrip(".,;:!?)").lower() for u in _URL.findall(plain)}
    emails = {e.lower() for e in _EMAIL.findall(plain)}
    rest = _EMAIL.sub(" ", _URL.sub(" ", plain))
    numbers = set()
    for n in _NUMBER.findall(rest):
        key = re.sub(r"[^\d.]", "", n).rstrip(".")
        if re.search(r"\d", key):
            numbers.add(key)
    return (
        {f"l:{x}" for x in links}
        | {f"e:{x}" for x in emails}
        | {f"n:{x}" for x in numbers}
    )


def adds_nothing(draft: str, corrected: str, sources: str) -> Tuple[bool, List[str]]:
    """Whether every value in the correction is in the draft or the sources."""
    allowed = tokens_of(draft) | tokens_of(sources)
    added = sorted(t for t in tokens_of(corrected) if t not in allowed)
    return (not added, added)


def sources_of(passages: Iterable[Dict[str, Any]]) -> str:
    text = "\n\n".join(
        str(p.get("text") or "").strip() for p in passages if p and p.get("text")
    )
    return text[:MAX_SOURCE_CHARS]


def worth_checking(answer: str) -> bool:
    """A reply with no number, link or email has nothing for it to check."""
    return bool(tokens_of(answer))


async def fact_check(
    answer: str,
    passages: List[Dict[str, Any]],
    *,
    prompts: Optional[Dict[str, Any]] = None,
    budget_s: float = BUDGET_SECONDS,
) -> Tuple[str, str]:
    """The reply to send and what happened: `unchanged`, `corrected`, `skipped`,
    `refused` (the guard), `failed` or `timeout`. Never raises."""
    sources = sources_of(passages)
    if not answer.strip() or not sources or not worth_checking(answer):
        return answer, "skipped"
    try:
        prompt = load_and_format(
            PROMPT_PATH, prompts=prompts, reply=answer, sources=sources
        )
        if not prompt:
            return answer, "failed"
        provider, model, temperature = get_backend_llm_overrides(PROMPT_PATH, prompts)
        parsed, _meta = await asyncio.wait_for(
            generate_structured(
                schema=FactCheckOut,
                prompt=prompt,
                task=LLMTask.HELPER_FACT_CHECK.value,
                provider=provider,
                model=model,
                temperature=temperature if temperature is not None else 0.0,
                timeout=budget_s,
            ),
            timeout=budget_s,
        )
    except asyncio.TimeoutError:
        logger.warning("Fact-checker past its budget; the checked reply goes as it was")
        return answer, "timeout"
    except Exception as exc:  # noqa: BLE001 - a helper never fails the reply
        logger.warning(
            "Fact-checker failed (%s); the checked reply goes as it was",
            type(exc).__name__,
        )
        return answer, "failed"
    corrected = (parsed.corrected_reply or "").strip()
    if parsed.ok or not corrected or corrected == answer.strip():
        return answer, "unchanged"
    fine, added = adds_nothing(answer, corrected, sources)
    if not fine:
        # Counts only: the values may be personal.
        logger.warning(
            "Fact-checker added %d values not in the sources; refused", len(added)
        )
        return answer, "refused"
    return corrected, "corrected"
