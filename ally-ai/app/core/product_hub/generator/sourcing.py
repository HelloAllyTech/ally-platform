"""One repair try for a claim with no source (12-25), before the draft's checks.

    check: source_or_remove(draft) -> every code check -> the reviewer

On live, 4 of 12 dropped drafts fell on one sentence without a source, and each one only
repeated a strategy statement: the drafter had listed a goal as if it were evidence.
The rule stays (no unsourced claim reaches a product owner); the draft gets one try:

1. The decision model reads each unsourced sentence beside every signal of the draft
   and every strategy statement: does this source, on its own, say it? A signal that
   does is cited. No model proposes a source, so none can be made up.
2. A sentence a strategy statement says is no claim about users: it leaves the claims
   (the draft names its goal in `strategyGoalId`) and may stay in the text.
3. Any other is removed, with the text that relies on it, by one call of the drafter's
   model. The decision model then reads the new text for each removed sentence: still
   there, or not checked, and the draft is dropped as before.

Who has the problem and what hurts must still have a sourced claim if a claim of theirs
was taken out. Measured on 43 made-up sentences x 3, each against nine sources: at
`SUPPORT_MIN` it never took a source that did not say the sentence (0 of 87 near
misses, 0 of 1,032 unrelated); it found 26 of 42 true ones, and a miss is removed.
"""

from __future__ import annotations

import asyncio
import json
import time
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Sequence

from app.core.llm import decision as dm
from app.core.llm_usage.emitter import emit_llm_usage
from app.core.product_hub.generator.runtime import FEATURE, USAGE_TASK, HubRun
from app.core.product_hub.generator.signals import (
    CONTEXT_SOURCES,
    SIZING_SOURCES,
    shown,
)

TASK_ID = "product-hub-generator-decisions"
#: P(this source says the sentence) at or above this cites it.
SUPPORT_MIN = 0.6
#: P(the text still says a removed sentence) at or above this fails the repair.
STILL_SAID_MIN = 0.5
SOURCE_CHARS = 4000
CONCURRENCY = 8
#: Criteria that always need a source: who has the problem, and what hurts.
MUST_SOURCE = ("who_it_affects", "pain_or_gain", "users", "problem")

REMOVE_ASK = (
    "Some sentences of your draft have no source, so they can't be used. Write the "
    "title, the summary, the user stories and each answer in `answers` again without "
    "them and without anything that rests on them. Keep every other word as it is, and "
    "add no new fact. Where an answer has nothing left, say plainly what is "
    "unknown.\n\n"
)


def unsourced(draft: Dict[str, Any]) -> List[Dict[str, Any]]:
    return [c for c in draft.get("claims") or [] if not c.get("signalRefs")]


def says_question(source: str) -> dm.Noul:
    return dm.Noul(
        instructions=(
            "Does this source, on its own, say what the sentence says? "
            f'Source: "{source[:SOURCE_CHARS]}"'
        ),
        true="The source states every fact in the sentence, in the same or other "
        "words.",
        false=(
            "The source is only about the same subject, says less than the sentence, "
            "says something different, or asks it as a question."
        ),
    )


def still_said_question(sentence: str) -> dm.Noul:
    return dm.Noul(
        instructions=f'Does this text still say, or rely on, this? "{sentence[:600]}"',
        true="The text says it as a fact, in the same or other words, or builds on it.",
        false="The text does not say it, or says it is unknown.",
    )


async def _ask(run: HubRun, state: str, texts: Sequence[dm.Noul]) -> List[float]:
    """P(yes) per question, in order. Raises `DecisionError` when any went unanswered:
    a partial answer could hide the one that matters."""
    out: List[float] = []
    for i in range(0, len(texts), dm.MAX_QUESTIONS):
        if run.guard.remaining_usd <= 0.0001:
            raise dm.DecisionError("budget")
        chunk = {f"q{j}": q for j, q in enumerate(texts[i : i + dm.MAX_QUESTIONS])}
        d = await dm.decide(state, chunk)
        run.guard.charge(d.cost_usd)
        emit_llm_usage(
            dm.PROVIDER,
            d.model,
            USAGE_TASK,
            (d.input_tokens, d.output_tokens, d.input_tokens + d.output_tokens),
            metadata={
                "feature": FEATURE,
                "aiTaskId": TASK_ID,
                "runId": run.request.run_id,
                "role": "sourcing",
                "engine": "ai",
            },
        )
        out += [d.answers[k].yes for k in chunk]
    return out


def _stories(draft: Dict[str, Any]) -> List[str]:
    return list((draft.get("miniPrd") or {}).get("userStories") or [])


def draft_text(draft: Dict[str, Any]) -> str:
    return "\n".join(
        [draft["title"], draft["summary"], *draft["prd"].values(), *_stories(draft)]
    )


def _schema(keys: List[str]) -> Dict[str, Any]:
    one = {"type": "string"}
    return {
        "type": "object",
        "properties": {
            "title": one,
            "summary": {"type": "string", "description": "At most two sentences."},
            "answers": {
                "type": "object",
                "properties": {k: one for k in keys},
                "required": keys,
            },
            "userStories": {"type": "array", "items": one},
        },
        "required": ["title", "summary", "answers", "userStories"],
    }


async def _without(
    run: HubRun, draft: Dict[str, Any], gone: List[str]
) -> Optional[Dict[str, Any]]:
    """The draft written again without these sentences, or None."""
    keys = list(draft["prd"])
    role = run.roles["drafter"].model_copy(
        update={"answer_schema": _schema(keys), "schema_name": "submit_without"}
    )
    out = await run.guard.structured(
        "drafter",
        role,
        REMOVE_ASK
        + json.dumps(
            {
                "remove": gone,
                "title": draft["title"],
                "summary": draft["summary"],
                "answers": draft["prd"],
                "userStories": _stories(draft),
            },
            ensure_ascii=False,
        ),
    )
    if out.status == "budget":
        run.stopped_for_budget = True
    v = out.value or {}
    given = v.get("answers") if isinstance(v.get("answers"), dict) else {}
    prd = {k: str(given.get(k) or "").strip() for k in keys}
    title = str(v.get("title") or "").strip()
    summary = str(v.get("summary") or "").strip()
    if out.status != "ok" or not title or not summary or not all(prd.values()):
        return None
    new = {**draft, "title": title, "summary": summary, "prd": prd}
    if draft.get("miniPrd"):
        stories = [str(s).strip() for s in v.get("userStories") or [] if str(s).strip()]
        # Never more stories than it had: this call only takes away.
        new["miniPrd"] = {
            **draft["miniPrd"],
            "userStories": stories[: len(_stories(draft))],
        }
    return new


@dataclass
class Repair:
    """What a repair did besides the draft it returns."""

    #: It used the draft's one retry, whether or not that helped.
    retried: bool = False
    slip: Optional[str] = None


async def source_or_remove(
    run: HubRun,
    key: str,
    draft: Dict[str, Any],
    rewrite: bool = True,
    did: Optional[Repair] = None,
) -> Optional[Dict[str, Any]]:
    """The draft with every claim sourced, or None when the one try failed. Taking a
    sentence out is the draft's one retry; without `rewrite` it was already used."""
    did = did or Repair()
    started = time.monotonic()
    bad = unsourced(draft)
    # What Ally has and how much it is used never show that someone has a problem.
    signals = [
        s
        for s in draft["signals"]
        if s.get("bears") != "contradicts"
        and s.get("source") not in CONTEXT_SOURCES | SIZING_SOURCES
        and shown(s)
    ]
    goals = run.request.strategy.goals
    questions = [says_question(shown(s)) for s in signals]
    questions += [says_question(g.statement) for g in goals]
    gate = asyncio.Semaphore(CONCURRENCY)

    async def find(claim: Dict[str, Any]) -> List[float]:
        async with gate:
            return await _ask(run, f"Sentence: {claim['text']}", questions)

    def failed(why: str) -> None:
        run.step(f"source:{key}", "failed", started, reason=why, claims=len(bad))

    try:
        found = await asyncio.gather(*(find(c) for c in bad))
        cited: Dict[int, List[str]] = {}
        gone: List[Dict[str, Any]] = []
        for c, ps in zip(bad, found):
            refs = [s["ref"] for s, p in zip(signals, ps) if p >= SUPPORT_MIN]
            if refs:
                cited[id(c)] = refs
            elif not any(p >= SUPPORT_MIN for p in ps[len(signals) :]):
                gone.append(c)
        claims = [
            {**c, "signalRefs": cited[id(c)]} if id(c) in cited else c
            for c in draft["claims"]
            if c.get("signalRefs") or id(c) in cited
        ]
        kept = {c["section"] for c in claims}
        for c in bad:
            if c["section"] in MUST_SOURCE and c["section"] not in kept:
                failed(f"nothing supports {c['section']}")
                return None
        new: Optional[Dict[str, Any]] = {**draft, "claims": claims}
        if gone:
            if not rewrite:
                failed("already written again once")
                return None
            did.retried = True
            words = [c["text"] for c in gone]
            new = await _without(run, {**draft, "claims": claims}, words)
            if new is None:
                failed("not written again")
                return None
            still = await _ask(
                run, draft_text(new), [still_said_question(w) for w in words]
            )
            if any(p >= STILL_SAID_MIN for p in still):
                failed("the text still says it")
                return None
    except dm.DecisionError as e:
        failed(str(e)[:160])
        return None
    except Exception as e:  # noqa: BLE001 - raised again below
        # Once the rewrite began, trying the step again would pay for it twice.
        if not did.retried:
            raise
        failed(type(e).__name__)
        return None
    if gone or len(cited) < len(bad):
        did.slip = "removed" if gone else "strategy"
    run.step(
        f"source:{key}",
        "ok",
        started,
        cited=len(cited),
        strategy=len(bad) - len(cited) - len(gone),
        removed=len(gone),
    )
    return new
