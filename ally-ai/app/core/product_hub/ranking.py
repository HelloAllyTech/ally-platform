"""12-28: what the order of Decisions is worked out from.

For each proposal a decision model answers three questions: which strategy statement it
serves, how much it would change for the people it is for, and whether these product
owners would take it on, judging by what they accepted and turned down and why. It only
answers: ally-be adds the evidence, weighs the four and sorts (`ranking.rules.ts`).

The order is all this moves. Nothing is hidden or dropped for a low answer.
"""

from __future__ import annotations

import asyncio
from typing import Dict, List, Optional

from pydantic import Field

from app.core.llm import decision as dm
from app.core.llm_usage.emitter import emit_llm_usage
from app.core.product_hub.generator.candidates import LANE_MIN, lane_question
from app.core.product_hub.generator.runtime import FEATURE, USAGE_TASK
from app.core.product_hub.generator.schemas import LaneIn, _Camel

TASK_ID = "product-hub-ranking"
MAX_ITEMS = 60
#: Newest first; the text sent to the model is bounded (`dm.MAX_STATE_CHARS`).
MAX_DECISIONS = 20
CONCURRENCY = 8
#: A past decision is named beside a proposal at this probability or more.
LIKE_MIN = 0.5

IMPACT = [
    "Cosmetic, or it changes nothing anyone would notice.",
    "A small convenience for a few people.",
    "It removes a real, repeated difficulty for one group of people.",
    "It removes a serious problem, or stops harm, lost work or lost trust, for many.",
]


class RankItemIn(_Camel):
    id: str
    title: str
    summary: str = ""


class PastDecisionIn(_Camel):
    title: str
    summary: str = ""
    accepted: bool
    #: Why it was turned down, in the product owner's words.
    reason: str = ""
    #: 12-30: what came of it once released, when that is known.
    result: str = ""


class RankRequest(_Camel):
    items: List[RankItemIn] = Field(max_length=MAX_ITEMS)
    lanes: List[LaneIn] = Field(default_factory=list)
    #: Newest first.
    decisions: List[PastDecisionIn] = Field(default_factory=list)


class RankOut(_Camel):
    id: str
    #: False when the model could not answer: ally-be keeps what it had.
    checked: bool = False
    lane_id: Optional[str] = None
    #: 0 to 1 each. `owner` is None with no past decision to judge by.
    fit: float = 0.0
    impact: float = 0.0
    owner: Optional[float] = None
    #: The past decision it is most like, as an index into `decisions`.
    like: Optional[int] = None


class RankResponse(_Camel):
    items: List[RankOut]


def _decision_line(i: int, d: PastDecisionIn) -> str:
    said = "ACCEPTED" if d.accepted else "TURNED DOWN"
    line = f"{i + 1}. {said}: {d.title[:120]}. {d.summary[:120]}".strip()
    if d.accepted:
        return f"{line} After release: {d.result[:200]}" if d.result else line
    return f"{line} Why: {d.reason[:200] or 'not said'}"


def proposal(item: RankItemIn) -> str:
    return f"PROPOSAL: {item.title[:200]}\n{item.summary[:700]}"


def own_questions(lanes: List[LaneIn]) -> Dict[str, dm.Question]:
    out: Dict[str, dm.Question] = {
        "impact": dm.Score(
            instructions=(
                "How much would the PROPOSAL change for the people it is for? Judge "
                "what it says goes wrong today, not how well it is written."
            ),
            criteria=IMPACT,
        )
    }
    if lanes:
        out["lane"] = lane_question(lanes)
    return out


def past_questions(decisions: List[PastDecisionIn]) -> Dict[str, dm.Question]:
    return {
        "owner": dm.Noul(
            instructions=(
                "Judging only by what the product owners decided before and the "
                "reasons they gave, would they take the PROPOSAL on? A reason counts "
                "for every proposal it is also true of, not only for the same topic. "
                "Something they accepted that did not pay off after release counts "
                "against a proposal that hopes for the same."
            ),
            true="It is like what they accepted, or free of what they turned down.",
            false="A reason they turned something down for is true of it as well.",
        ),
        "like": dm.Choice(
            instructions=(
                "Which earlier decision is the PROPOSAL about the same thing as?"
            ),
            criteria={
                **{f"d{i}": d.title[:120] for i, d in enumerate(decisions)},
                "none": "None of them is about the same thing.",
            },
        ),
    }


async def _ask(state: str, questions: Dict[str, dm.Question]) -> Dict[str, dm.Answer]:
    d = await dm.decide(state, questions)
    emit_llm_usage(
        dm.PROVIDER,
        d.model,
        USAGE_TASK,
        (d.input_tokens, d.output_tokens, d.input_tokens + d.output_tokens),
        metadata={
            "feature": FEATURE,
            "aiTaskId": TASK_ID,
            "role": "rank",
            "engine": "ai",
        },
    )
    return d.answers


async def rank_one(
    item: RankItemIn, lanes: List[LaneIn], decisions: List[PastDecisionIn]
) -> RankOut:
    """Two requests: earlier decisions in the text pull the strategy answer off."""
    out = RankOut(id=item.id)
    text = proposal(item)
    asks = [_ask(text, own_questions(lanes))]
    if decisions:
        lines = [_decision_line(i, d) for i, d in enumerate(decisions)]
        past = "WHAT THE PRODUCT OWNERS DECIDED BEFORE:\n" + "\n".join(lines)
        asks.append(_ask(f"{text}\n\n{past}", past_questions(decisions)))
    try:
        answers = {k: a for got in await asyncio.gather(*asks) for k, a in got.items()}
    except dm.DecisionError:
        return out
    out.checked = True
    out.impact = round(answers["impact"].value / (len(IMPACT) - 1), 3)
    lane = answers.get("lane")
    if lane and lane.choice and lane.choice != "none":
        out.fit = round(1 - lane.probabilities.get("none", 1 - lane.value), 3)
        if lane.value >= LANE_MIN:
            out.lane_id = lanes[int(lane.choice[1:])].id
    owner, like = answers.get("owner"), answers.get("like")
    if owner:
        out.owner = round(owner.yes, 3)
    if like and like.choice and like.choice != "none" and like.value >= LIKE_MIN:
        out.like = int(like.choice[1:])
    return out


async def rank(req: RankRequest) -> RankResponse:
    lanes = req.lanes[: dm.MAX_QUESTIONS]
    decisions = req.decisions[:MAX_DECISIONS]
    sem = asyncio.Semaphore(CONCURRENCY)

    async def one(item: RankItemIn) -> RankOut:
        async with sem:
            return await rank_one(item, lanes, decisions)

    return RankResponse(items=await asyncio.gather(*(one(i) for i in req.items)))
