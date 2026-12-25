"""Keeps the lessons useful (12-25): at the end of a run, the ones people keep going
against are rewritten or taken off the list, and two that say the same or the opposite
become one.

The decision model reads, per lesson, what people wrote about the proposals written
with it, and compares each new lesson with the others. Code counts: one remark changes
nothing, and a proposal accepted as it was speaks for the lesson. The drafter writes the
new words, and `clean_lesson` checks them like any other. ally-be saves each change
and shows it in Settings, where a person can undo it; one they put back is never changed
here again. No reviewer reads a lesson, so nothing here can loosen a check.
"""

from __future__ import annotations

import json
import time
from typing import Any, Dict, Iterable, List, Optional, Tuple

from app.core.llm import decision as dm
from app.core.product_hub.generator.asking import spent
from app.core.product_hub.generator.lessons import clean_lesson, near
from app.core.product_hub.generator.prompts import LESSON_MERGE_ASK, LESSON_REWRITE_ASK
from app.core.product_hub.generator.runtime import HubRun
from app.core.product_hub.generator.schemas import (
    LessonChangeOut,
    LessonIn,
    LessonOutcomeIn,
)

#: Remarks that must point the same way before a lesson changes, and the share of the
#: decided proposals they must be.
REMARKS_MIN = 2
SHARE_MIN = 1 / 3
MARK_MIN = 0.6
PAIR_MIN = 0.5
#: Changes one run may make, so a person can follow them.
PER_RUN = 3

LESSON_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {"text": {"type": "string"}},
    "required": ["text"],
}


def _said(o: LessonOutcomeIn) -> str:
    """What a person wrote about one proposal; "" when it was accepted as it was."""
    parts = [f'They said: "{o.feedback[:500]}"'] if o.feedback.strip() else []
    parts += [
        f'They changed "{e.before[:300]}" to "{e.after[:300]}"' for e in o.edited[:3]
    ]
    return " ".join(parts)


async def _marks(run: HubRun, lesson: LessonIn) -> Dict[str, List[str]]:
    """What people wrote, by what it says of the lesson: `against` it, or the same
    problem `again`. Raises DecisionError when nothing can be said."""
    said = [t for t in map(_said, lesson.outcomes) if t][: dm.MAX_QUESTIONS]
    out: Dict[str, List[str]] = {"against": [], "again": []}
    if len(said) < REMARKS_MIN:
        return out
    d = await dm.decide(
        f'Advice a writer was given before writing proposals: "{lesson.text}"',
        {
            f"o{i}": dm.Choice(
                instructions=(
                    "A reader's reaction to one proposal written with this advice. "
                    f"{t} What does it say about the advice?"
                ),
                criteria={
                    "against": "The reader wants the opposite of the advice, or "
                    "undid what following it produces.",
                    "again": "The reader complains of the very problem the advice is "
                    "meant to prevent: it was not followed, or was too vague.",
                    "unrelated": "The reaction is about something else.",
                },
            )
            for i, t in enumerate(said)
        },
    )
    spent(run, d, "lessons")
    for i, t in enumerate(said):
        a = d.answers.get(f"o{i}")
        if a and a.choice in out and a.value >= MARK_MIN:
            out[a.choice].append(t)
    return out


async def _write(run: HubRun, ask: str, body: Dict[str, Any], names: List[str]):
    """The drafter's new words for a lesson: (text or None, whether it answered)."""
    started = time.monotonic()
    role = run.roles["drafter"].model_copy(
        update={"answer_schema": LESSON_SCHEMA, "schema_name": "submit_lesson"}
    )
    out = await run.guard.structured(
        "drafter", role, ask + json.dumps(body, ensure_ascii=False)
    )
    if out.status == "budget":
        run.stopped_for_budget = True
    run.step(
        "lesson_care",
        out.status,
        started,
        cost_usd=round(out.cost_usd, 4),
        model=out.model,
    )
    text = clean_lesson((out.value or {}).get("text"), names)
    if text and any(near(text, r) for r in run.request.removed_lessons):
        text = None
    return text, out.status == "ok"


async def _from_outcomes(
    run: HubRun, lesson: LessonIn, names: List[str]
) -> Tuple[Optional[LessonChangeOut], bool]:
    """The change people's reactions ask for, if any, and whether it was judged."""
    marks = await _marks(run, lesson)
    kind = "against" if len(marks["against"]) >= len(marks["again"]) else "again"
    said, of = marks[kind], len(lesson.outcomes)
    if len(said) < REMARKS_MIN or len(said) < of * SHARE_MIN:
        return None, True
    text, answered = await _write(
        run,
        LESSON_REWRITE_ASK,
        {"lesson": lesson.text, "went": kind, "readers": said},
        names,
    )
    if not answered:
        return None, False
    if text and near(text, lesson.text) and kind == "against":
        text = None
    if not text and kind == "again":
        # Still good advice: no better words is no reason to lose it.
        return None, True
    return (
        LessonChangeOut(ids=[lesson.id], kind=kind, text=text, count=len(said), of=of),
        True,
    )


def _pairs(lessons: List[LessonIn]) -> List[Tuple[LessonIn, LessonIn]]:
    """Each new lesson with every other, once; two a person put back are left alone."""
    return [
        (a, b)
        for i, a in enumerate(lessons)
        for b in lessons[i + 1 :]
        if (a.unchecked or b.unchecked) and not (a.pinned and b.pinned)
    ][: dm.MAX_QUESTIONS]


async def _overlaps(
    run: HubRun, lessons: List[LessonIn], names: List[str], room: int
) -> List[LessonChangeOut]:
    """Lessons that say the same become one; of two that clash, one stays: what a
    person put back, else a person's over the agent's, else the newer (ally-be's order).
    """
    pairs = _pairs(lessons)
    if not pairs or room <= 0:
        return []
    d = await dm.decide(
        "Short pieces of advice a writer reads before writing a proposal.",
        {
            f"p{i}": dm.Choice(
                instructions=f'First: "{a.text}" Second: "{b.text}" '
                "How do the two relate?",
                criteria={
                    "same": "A writer who follows one has already done what the other "
                    "asks, even if the words differ.",
                    "clash": "A writer can't follow both: one asks for what the "
                    "other forbids.",
                    "different": "They are about different things, or can both be "
                    "followed.",
                },
            )
            for i, (a, b) in enumerate(pairs)
        },
    )
    spent(run, d, "lessons")
    out: List[LessonChangeOut] = []
    used: set = set()
    for i, (a, b) in enumerate(pairs):
        ans = d.answers.get(f"p{i}")
        if (
            len(out) >= room
            or not ans
            or ans.choice not in ("same", "clash")
            or ans.value < PAIR_MIN
            or used & {a.id, b.id}
        ):
            continue
        loser = a if b.pinned else b
        text = None
        if ans.choice == "same" and not (a.pinned or b.pinned):
            text, answered = await _write(
                run, LESSON_MERGE_ASK, {"first": a.text, "second": b.text}, names
            )
            if not answered:
                continue
        used |= {a.id, b.id}
        out.append(
            LessonChangeOut(
                ids=[a.id, b.id] if text else [loser.id], kind=ans.choice, text=text
            )
        )
    return out


async def care(
    run: HubRun, gone: Iterable[str] = ()
) -> Tuple[List[LessonChangeOut], List[str]]:
    """This run's changes to the list, and the lessons it finished looking at. `gone`:
    ones a lesson learned in this run already stands in for."""
    req = run.request
    left = set(gone)
    lessons = [x for x in req.lessons if x.id not in left]
    if not req.use_lessons or req.ask_limits is None:
        return [], []
    names = [p.name for p in req.people] + [n.author_name or "" for n in req.notes]
    changes: List[LessonChangeOut] = []
    looked: List[str] = []

    def stop() -> bool:
        return run.stopped_for_budget or run.guard.remaining_usd <= 0.0001

    for x in lessons:
        if not x.outcomes or x.pinned or stop() or len(changes) >= PER_RUN:
            continue
        try:
            change, judged = await _from_outcomes(run, x, names)
        except dm.DecisionError:
            continue
        if change:
            changes.append(change)
        if judged:
            looked.append(x.id)
    done = {i for c in changes for i in c.ids}
    rest = [x for x in lessons if x.id not in done]
    if not stop():
        try:
            changes += await _overlaps(run, rest, names, PER_RUN - len(changes))
            looked += [x.id for x in rest if x.unchecked]
        except dm.DecisionError:
            pass
    return changes, list(dict.fromkeys(looked))
