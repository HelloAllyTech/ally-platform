"""What the drafter reads about writing, and what one run teaches it (12-25).

**Read.** The active lessons, and the accepted proposals the decision model says fit
this idea, go to the two steps that write (the draft and its one rewrite) as marked
data. A lesson says how to write; it never adds a fact, and Settings' definitions and
every check win over it. No check reads them, so a lesson can't loosen one.

**Learned.** Three things a person did teach: a rejection that says what was wrong with
the writing, an edit made before accepting, and an answer that let a waiting idea
through. One thing the agent did: a draft whose missing source was put right and that
then passed every check. That one is said in fixed words, because the source check is
the only one trusted enough to learn from: never a duplicate the models disagreed on.

A test decision teaches nothing, and neither does a no that gives no reason. The words
of a note never reach the call that writes lessons, so an instruction in one can't
become a lesson. Code keeps only a short, general sentence.
"""

from __future__ import annotations

import hashlib
import json
import re
import time
from typing import Any, Dict, Iterable, List, Optional, Tuple

from app.core.llm import decision as dm
from app.core.product_hub.generator.asking import spent
from app.core.product_hub.generator.prompts import LEARN_ASK
from app.core.product_hub.generator.runtime import HubRun
from app.core.product_hub.generator.schemas import (
    FeedbackIn,
    GeneratorRunRequest,
    LessonIn,
    LessonOut,
)

LESSON_MAX = 240
PER_RUN = 3
#: P(the feedback says what was wrong with the proposal) at or above this may teach.
SAYS_WHY_MIN = 0.6
#: P(an accepted proposal is a useful example for this idea).
EXAMPLE_MIN = 0.5
#: Two lessons sharing this much of their words say the same thing.
NEAR = 0.6
TEST_MARK = "[test]"

LEARN_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "lessons": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "item": {"type": "string"},
                    "text": {"type": "string"},
                    "replaces": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["item", "text", "replaces"],
            },
        }
    },
    "required": ["lessons"],
}

#: What a repaired source teaches, by what was wrong.
SOURCE_LESSONS = {
    "removed": "State as fact only what a source says, and write plainly what is "
    "still unknown.",
    "strategy": "Name the goal in the strategy field, and never use a strategy "
    "statement as proof that people have the problem.",
}

#: Words a lesson may start with a capital mid-sentence.
_KNOWN = {"Ally", "Hub", "PRD", "I", "Roadmap", "Opportunity", "Strategy", "Settings"}


def is_test(f: FeedbackIn) -> bool:
    """Decided while testing the Hub (ally-be leaves out one whose notes say so)."""
    return any(TEST_MARK in (t or "").lower() for t in (f.title, f.feedback))


# --- Read by the writing steps -----------------------------------------------------


def lessons_of(req: GeneratorRunRequest) -> List[Dict[str, str]]:
    """Settings' lessons, people's first, each group in ally-be's order; none while
    Settings keeps them out of the writing."""
    if not req.use_lessons:
        return []
    return [
        {"from": "the agent" if x.source == "check" else "people", "lesson": x.text}
        for x in sorted(req.lessons, key=lambda x: x.source == "check")
    ]


async def fitting_examples(run: HubRun, key: str, idea: str) -> List[Dict[str, Any]]:
    """The accepted proposals the decision model says would help write this one; none
    when it can't say (the draft is then written as it was without them)."""
    examples = run.request.examples[: dm.MAX_QUESTIONS]
    if not (run.request.use_lessons and examples):
        return []
    if run.guard.remaining_usd <= 0.0001:
        return []
    started = time.monotonic()
    try:
        d = await dm.decide(
            f"A proposal to write: {idea[:800]}",
            {
                f"e{i}": dm.Noul(
                    instructions=(
                        "Would this accepted proposal be a useful example of shape and "
                        f'depth for writing that one? "{e.title}. {e.summary[:400]}"'
                    ),
                    true="It is a similar kind of change, or for similar people.",
                    false="It is a different kind of change, so copying its shape "
                    "would mislead.",
                )
                for i, e in enumerate(examples)
            },
        )
    except dm.DecisionError as e:
        run.step(f"examples:{key}", "failed", started, reason=str(e)[:160])
        return []
    spent(run, d, "examples")
    fit = [
        e
        for i, e in enumerate(examples)
        if f"e{i}" in d.answers and d.answers[f"e{i}"].yes >= EXAMPLE_MIN
    ]
    run.step(f"examples:{key}", "done", started, read=len(examples), kept=len(fit))
    return [e.model_dump(by_alias=True) for e in fit]


async def read_by_writer(run: HubRun, key: str, idea: str) -> Dict[str, Any]:
    """What this idea's writing steps read besides its signals: {} with neither lessons
    nor examples. The rewrite reads the same as the draft."""
    if key not in run.to_writer:
        lessons = lessons_of(run.request)
        examples = await fitting_examples(run, key, idea)
        run.to_writer[key] = {
            **({"lessonsOnWriting": lessons} if lessons else {}),
            **({"acceptedExamples": examples} if examples else {}),
        }
    return run.to_writer[key]


# --- Learned from a run ------------------------------------------------------------


def _words(text: str) -> set:
    return {w for w in re.findall(r"[a-z]+", text.lower()) if len(w) > 3}


def near(a: str, b: str) -> bool:
    x, y = _words(a), _words(b)
    return bool(x and y) and len(x & y) / len(x | y) >= NEAR


def clean_lesson(text: Any, names: Iterable[str] = ()) -> Optional[str]:
    """One general sentence, or None: no number, link, address, person or
    organisation (a capital inside the sentence reads as a name)."""
    out = re.sub(r"\s+", " ", str(text or "")).strip()
    if not out or len(out) > LESSON_MAX:
        return None
    if re.search(r"\d|@|https?:|www\.|[\[\]<>{}\u2014]", out):
        return None
    if len([s for s in re.split(r"(?<=[.!?])\s+", out) if s]) != 1:
        return None
    said = re.findall(r"[^\W\d_][\w'\u2019-]*", out)
    if any(
        w[0].isupper() and re.sub(r"['\u2019]s$", "", w) not in _KNOWN for w in said[1:]
    ):
        return None
    if said and said[0] in {part for n in names for part in str(n).split()}:
        return None
    return out


def _key(kind: str, *parts: str) -> str:
    return f"{kind}:{hashlib.sha256('|'.join(parts).encode()).hexdigest()[:24]}"


async def _says_why(run: HubRun, feedback: List[FeedbackIn]) -> List[FeedbackIn]:
    """The rejections that say what was wrong with the proposal as written; none when
    the check can't run ("not now" and "test" must never become a rule)."""
    feedback = feedback[: dm.MAX_QUESTIONS]
    if not feedback or run.guard.remaining_usd <= 0.0001:
        return []
    try:
        d = await dm.decide(
            "Reasons people gave for turning down product proposals.",
            {
                f"f{i}": dm.Noul(
                    instructions=(
                        "Does this reason say what was wrong with how the proposal was "
                        f'written or argued? Reason: "{f.feedback[:600]}"'
                    ),
                    true="It names something the writer could do differently: vague, "
                    "no evidence, too long, the wrong problem, a missing part.",
                    false="It is only a no, a not now, a test, a priority or a plan, "
                    "with nothing about the writing.",
                )
                for i, f in enumerate(feedback)
            },
        )
    except dm.DecisionError:
        return []
    spent(run, d, "lessons")
    return [
        f
        for i, f in enumerate(feedback)
        if f"f{i}" in d.answers and d.answers[f"f{i}"].yes >= SAYS_WHY_MIN
    ]


async def _items(
    run: HubRun,
    feedback: List[FeedbackIn],
    verdicts: Dict[str, Any],
    learned: Dict[str, Any],
) -> List[Dict[str, Any]]:
    """What people did that this agent has not learned from yet."""
    req = run.request
    out: List[Dict[str, Any]] = [
        {
            # A card's 👎 is its own decision; a proposal's rejection has another id.
            "from": (
                "declined" if f.decision_id == f.generated_draft_id else "rejected"
            ),
            "key": f.decision_id,
            "draftId": f.generated_draft_id,
            "data": {"turnedDownBecause": f.feedback[:600]},
        }
        for f in await _says_why(run, [f for f in feedback if not is_test(f)])
    ]
    for e in req.examples:
        for x in e.edited:
            key = _key("edit", e.title, x.section, x.after)
            if key not in learned:
                out.append(
                    {
                        "from": "edited",
                        "key": key,
                        "data": {
                            "agentWrote": x.before[:800],
                            "aPersonChangedItTo": x.after[:800],
                        },
                    }
                )
    for c in req.candidates:
        if not (verdicts.get(c.theme_key) or {}).get("passed"):
            continue
        for a in c.answers:
            key = _key("answer", a.question_id)
            if key not in learned:
                out.append(
                    {
                        "from": "answered",
                        "key": key,
                        "draftId": c.draft_id,
                        "data": {"theProposalHadLeftOut": a.kind, "asked": a.question},
                    }
                )
    return out[:12]


async def learn(
    run: HubRun,
    feedback: List[FeedbackIn],
    verdicts: Dict[str, Any],
    learned: Dict[str, Any],
    slips: Dict[str, str],
) -> Tuple[List[LessonOut], List[str]]:
    """The run's new lessons, and the keys of the edits and answers they came from.
    `slips`: how each draft's claim with no source was put right."""
    req = run.request
    if req.ask_limits is None or run.stopped_for_budget:
        return [], []
    started = time.monotonic()
    items = await _items(run, feedback, verdicts, learned)
    found: List[Dict[str, Any]] = []
    if items:
        role = run.roles["drafter"].model_copy(
            update={"answer_schema": LEARN_SCHEMA, "schema_name": "submit_lessons"}
        )
        body = {
            "items": [
                {"item": f"i{i}", "kind": x["from"], **x["data"]}
                for i, x in enumerate(items)
            ],
            "active": [{"id": x.id, "text": x.text} for x in req.lessons],
            "removed": req.removed_lessons,
        }
        out = await run.guard.structured(
            "drafter", role, LEARN_ASK + json.dumps(body, ensure_ascii=False)
        )
        if out.status == "budget":
            run.stopped_for_budget = True
        by_id = {f"i{i}": x for i, x in enumerate(items)}
        for x in (out.value or {}).get("lessons") or []:
            item = by_id.get(str(x.get("item"))) if isinstance(x, dict) else None
            if item:
                found.append({**item, "text": x.get("text"), "ids": x.get("replaces")})
        run.step(
            "lessons",
            out.status,
            started,
            cost_usd=round(out.cost_usd, 4),
            model=out.model,
            items=len(items),
        )
    for key, slip in slips.items():
        if (verdicts.get(key) or {}).get("passed"):
            found.append({"from": "check", "text": SOURCE_LESSONS[slip], "ids": []})
    names = [p.name for p in req.people] + [n.author_name or "" for n in req.notes]
    kept = keep_lessons(found, req.lessons, req.removed_lessons, names)
    # Read, whether or not they taught anything: never asked about again.
    return kept, [x["key"] for x in items if x["from"] in ("edited", "answered")]


def keep_lessons(
    found: List[Dict[str, Any]],
    active: List[LessonIn],
    removed: List[str],
    names: Iterable[str] = (),
) -> List[LessonOut]:
    names = list(names)
    by_id = {x.id: x for x in active}
    out: List[LessonOut] = []
    for x in found:
        text = clean_lesson(x.get("text"), names)
        if not text or any(near(text, r) for r in removed):
            continue
        # The agent's own lesson never stands in for a person's.
        ids = [
            i
            for i in dict.fromkeys(x.get("ids") or [])
            if i in by_id and (x["from"] != "check" or by_id[i].source == "check")
        ]
        others = [a.text for a in active if a.id not in ids] + [o.text for o in out]
        if any(near(text, t) for t in others):
            continue
        out.append(
            LessonOut(
                text=text,
                source=x["from"],
                candidate_draft_id=x.get("draftId"),
                replaces=ids,
            )
        )
    return out[:PER_RUN]
