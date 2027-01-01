"""Asking a person before an idea is dropped (12-25), only when the run has `askLimits`.

The models judge: whether an idea is promising enough to ask about, what is missing,
the question and its suggested answers (`ask`), and what each answer means
(`read_answers`). Code keeps the limits: how many questions an idea and a run get, that
the same thing is not asked again, who is asked first, what words people may read, and
how sure a reading must be to end an idea.

What a person can't change never gets here: already shipped or proposed, a strategy
question, rejected before with nothing new, a non-goal, not a good opportunity.

The idea waits in ally-be, for days; a later run takes it up with its answers. Each is
evidence from who gave it, once per person, and never a second source on their own note.
"""

from __future__ import annotations

import json
import re
import time
from typing import Any, Dict, List, Optional, get_args

from app.core.llm import decision as dm
from app.core.llm_usage.emitter import emit_llm_usage
from app.core.product_hub.generator.decisions import TASK_ID, same_change
from app.core.product_hub.generator.prompts import ASK_PERSON
from app.core.product_hub.generator.runtime import FEATURE, USAGE_TASK, HubRun
from app.core.product_hub.generator.schemas import AnswerIn, AskKind, CandidateIn
from app.core.product_hub.generator.signals import PERSON_SOURCES, packed_ref, shown

ANSWERS = "draft_answers"
#: P(an answer plainly ends the idea) at or above this stops it.
STOP_MIN = 0.8
#: A second Roadmap item this likely makes "it is the same as..." unclear.
UNCLEAR_MIN = 0.5
#: P(this person has the problem) at or above this counts them for the bar.
SEEN_MIN = 0.6
#: P(a reading) at or above this is taken as what the answer means.
MEANS_MIN = 0.6
#: ally-be's limits on a question and its suggested answers (generator.constants).
QUESTION_MAX = 300
OPTION_MAX = 120
LINE_MAX = 300
#: An idea past the run's questions stays in line; ally-be knows these words.
ASK_LATER = "waits to ask: enough questions in one run"
#: No usable question came back: nothing was decided, so ally-be tries again.
NOT_ASKED = "not reviewed (no question could be written)"

#: What people read never holds these.
SYSTEM_WORDS = re.compile(
    r"\b(signals?|claims?|candidates?|themes?|gates?|pipeline|payload|criteri\w+|refs?)"
    r"\b|\u2014|note:|sig:",
    re.I,
)

#: What is still missing, when the model's own line uses system words (12-25: 2 of 12
#: did, copying the check's words). A good question is never lost to it.
MISSING = {
    "evidence": "Whether other people have this problem too.",
    "answer": "A part of the proposal that the notes don't cover.",
    "source": "What shows that this is true.",
    "goal": "What solving this should achieve.",
    "overlap": "How this differs from other work on the Roadmap.",
}

MEANINGS = {
    "fills": "It answers what was asked, enough to go on.",
    "helps": "It says something useful, but what was asked is still not settled.",
    "not_a_problem": (
        "It is not a problem worth solving: it happened once, it is over, it was a "
        "mistake, or the people it is about are fine with how it is now."
    ),
    "same_as": "It is the same as an item that is already on the Roadmap.",
    "does_not_know": "They do not know, or have nothing to say about it.",
}


def ask_schema(kinds: List[str], parts: List[str]) -> Dict[str, Any]:
    text = {"type": "string"}
    props = {
        "worthAsking": {"type": "string", "enum": ["yes", "no"]},
        "why": text,
        "kind": {"type": "string", "enum": kinds},
        "question": text,
        "suggestedAnswers": {"type": "array", "items": text},
        "understood": text,
        "missing": text,
        "unsure": {
            "type": "array",
            "items": {**text, **({"enum": parts} if parts else {})},
        },
    }
    # A "no" needs only its reason.
    return {"type": "object", "properties": props, "required": ["worthAsking", "why"]}


def spent(run: HubRun, d: dm.Decision, role: str) -> None:
    """One decision call's cost, on the run and in the usage log."""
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
            "role": role,
            "engine": "ai",
        },
    )


# --- What the answers say ---------------------------------------------------------


def answer_source_ref(c: CandidateIn, a: AnswerIn) -> str:
    return f"draft_answer:{c.draft_id}:{a.question_id}"


def _writers(c: CandidateIn) -> List[str]:
    """Who wrote its notes, the first one first."""
    return list(
        dict.fromkeys(
            s.author_user_id
            for s in c.signals
            if s.author_user_id and s.source in PERSON_SOURCES
        )
    )


def _own(c: CandidateIn, a: AnswerIn) -> bool:
    """Whether they answered about a note they wrote."""
    return a.own_note or a.user_id in _writers(c)


def answer_signals(run: HubRun, c: CandidateIn) -> Dict[str, Dict[str, Any]]:
    """Each answer as evidence from who gave it. It counts toward the bar only when
    someone else has the problem too; it can be cited either way. "I don't know" is
    not evidence of anything."""
    out = {}
    for a in c.answers:
        read = run.readings.get(a.question_id) or {}
        if read.get("does_not_know", 0.0) >= MEANS_MIN:
            continue
        ref = packed_ref(answer_source_ref(c, a))
        who = a.name or "Someone"
        out[ref] = {
            "ref": ref,
            "source": ANSWERS,
            "sourceRef": answer_source_ref(c, a),
            "seenAt": a.at,
            "quote": a.answer[:280],
            "text": f"{who} answered on {a.at[:10]}. Asked: {a.question} "
            f"Answer: {a.answer}",
            "authorUserId": a.user_id,
            "packed": True,
            **(
                {"uncounted": True}
                if _own(c, a) or read.get("seen", 0.0) < SEEN_MIN
                else {}
            ),
        }
    return out


async def read_answers(run: HubRun, c: CandidateIn) -> None:
    """What each answer means, on `run.readings`. Nothing when the check could not run,
    so nothing is stopped and nobody is counted on a guess."""
    answers = c.answers[: dm.MAX_QUESTIONS // 2]
    if not answers or run.guard.remaining_usd <= 0.0001:
        return
    questions: Dict[str, Any] = {}
    for i, a in enumerate(answers):
        said = f'Asked: "{a.question[:300]}" Answer: "{a.answer[:600]}"'
        questions[f"m{i}"] = dm.Choice(
            instructions=f"What does this person's answer mean for the idea? {said}",
            criteria=MEANINGS,
        )
        questions[f"s{i}"] = dm.Noul(
            instructions=f"Does this person say the problem is real? {said}",
            true="They, or people they name, have had it.",
            false="They have not seen it, do not know, or do not say.",
        )
    started = time.monotonic()
    try:
        d = await dm.decide(f"Idea: {c.title}. {c.problem}", questions)
    except dm.DecisionError as e:
        run.step(f"answers:{c.theme_key}", "failed", started, reason=str(e)[:160])
        return
    spent(run, d, "answers")
    for i, a in enumerate(answers):
        means, seen = d.answers.get(f"m{i}"), d.answers.get(f"s{i}")
        run.readings[a.question_id] = {
            **(dict(means.probabilities) if means else {}),
            "seen": seen.yes if seen else 0.0,
        }
    run.step(f"answers:{c.theme_key}", "done", started, read=len(answers))


async def stop_of(run: HubRun, c: CandidateIn) -> Optional[Dict[str, Any]]:
    """The answer that plainly ends the idea, or None. Another person who says the
    problem is real keeps it going: the product owner then sees both."""
    for a in c.answers:
        p = run.readings.get(a.question_id) or {}
        kind = max(("not_a_problem", "same_as"), key=lambda k: p.get(k, 0.0))
        if p.get(kind, 0.0) < STOP_MIN:
            continue
        if any(
            (run.readings.get(b.question_id) or {}).get("seen", 0.0) >= SEEN_MIN
            for b in c.answers
            if b.user_id != a.user_id
        ):
            continue
        stop = {
            "candidateDraftId": c.draft_id,
            "kind": kind,
            "questionId": a.question_id,
        }
        if kind == "not_a_problem":
            return stop
        code = await named_item(run, c, a.answer)
        if code:
            return {**stop, "opportunityCode": code}
    return None


def _means_item(title: str, problem: str) -> dm.Noul:
    text = f"{title}. {problem}".strip()[:600]
    return dm.Noul(
        instructions=(
            "A person said the idea in the state is the same as something already on "
            f'the Roadmap. Is this the item they mean? Item: "{text}"'
        ),
        true="What they describe is this item.",
        false="They mean something else, or it isn't clear.",
    )


async def named_item(run: HubRun, c: CandidateIn, answer: str) -> Optional[str]:
    """The one Roadmap item the answer means: by its code, or else the only one the
    decision model matches to their words. None when it is released (what people wrote
    is then new evidence) or was turned down, or when it isn't clear which."""
    items = [o for o in run.request.opportunities if o.code]
    codes = {x.upper() for x in re.findall(r"\bOPP-\d+\b", answer, re.I)}
    if codes:
        meant = [o for o in items if o.code.upper() in codes]
        clear = len(codes) == 1 and len(meant) == 1
    else:
        ps = await same_change(
            run,
            c.theme_key,
            f"{c.title}. {c.problem} The person said: {answer[:600]}",
            [(o.title, o.problem) for o in items],
            question=_means_item,
            role="same_item",
        )
        likely = [(p, o) for p, o in zip(ps or [], items) if p >= UNCLEAR_MIN]
        meant = [o for _, o in likely]
        clear = len(likely) == 1 and likely[0][0] >= STOP_MIN
    if not clear:
        return None
    o = meant[0]
    ended = o.rejected or o.stage.lower() in ("released", "not_pursuing")
    return None if ended else o.code


# --- Asking -----------------------------------------------------------------------


def _same(text: str) -> str:
    return re.sub(r"\W+", " ", text.lower()).strip()


def kinds_left(run: HubRun, c: Optional[CandidateIn]) -> List[str]:
    """What this idea may still be asked about; [] when its questions are used up. The
    same thing comes up again only when the answer to it did not settle it."""
    limits = run.request.ask_limits
    if not limits or c is None or run.stopped_for_budget:
        return []
    if len(c.answers) >= limits.per_idea:
        return []

    def still_open(a: AnswerIn) -> bool:
        if a.kind == "evidence" and _own(c, a):
            # The writer could only say who else: that person may be asked in turn.
            return True
        read = run.readings.get(a.question_id) or {}
        return max(read.get("helps", 0), read.get("does_not_know", 0)) >= MEANS_MIN

    return [
        k
        for k in get_args(AskKind)
        if all(still_open(a) for a in c.answers if a.kind == k)
    ]


def _plain(value: Any, most: int) -> str:
    text = re.sub(r"\s+", " ", str(value or "")).strip()
    return "" if len(text) > most or SYSTEM_WORDS.search(text) else text


def _faults(v: Dict[str, Any]) -> List[str]:
    """What keeps a question that is worth asking from being asked, for one more try."""
    if v.get("worthAsking") != "yes":
        return []
    options = v.get("suggestedAnswers")
    texts = [
        ("question", v.get("question"), QUESTION_MAX),
        *(
            ("a suggested answer", x, OPTION_MAX)
            for x in (options if isinstance(options, list) else [])
        ),
    ]
    out = []
    for name, value, most in texts:
        text = str(value or "").strip()
        word = SYSTEM_WORDS.search(text)
        if not text:
            out.append(f"{name} is empty")
        elif len(text) > most:
            out.append(f"{name} is longer than {most} characters: ask one thing")
        elif word:
            out.append(f'{name} says "{word.group(0)}": use an everyday word')
    good = [x for x in options or [] if _plain(x, OPTION_MAX)]
    if len(good) < 2 and not out:
        out.append("suggestedAnswers needs two to four short answers")
    return out[:4]


async def ask(
    run: HubRun,
    c: CandidateIn,
    failed: str,
    signals: List[Dict[str, Any]],
    draft: Optional[Dict[str, Any]] = None,
    empty: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """The verdict of an idea a check stopped (`failed`: the check's own words): it
    waits for a person's answer, or is dropped as it would have been."""
    kinds = kinds_left(run, c)
    if not kinds:
        return {"passed": False, "reason": failed}
    limits = run.request.ask_limits
    if limits and len(run.held) >= limits.per_run:
        return {"passed": False, "reason": ASK_LATER}
    # Taken before the call, so ideas judged side by side can't pass the limit.
    run.held.add(c.theme_key)
    verdict: Dict[str, Any] = {}
    try:
        verdict = await _ask(run, c, failed, signals, draft or {}, empty or [], kinds)
    finally:
        if not verdict.get("held"):
            run.held.discard(c.theme_key)
    return verdict


async def _ask(
    run: HubRun,
    c: CandidateIn,
    failed: str,
    signals: List[Dict[str, Any]],
    draft: Dict[str, Any],
    empty: List[str],
    kinds: List[str],
) -> Dict[str, Any]:
    started = time.monotonic()
    req = run.request
    labels = {x.key: x.label for x in req.case_criteria}
    writer_said = any(a.kind == "evidence" and _own(c, a) for a in c.answers)
    role = run.roles["drafter"].model_copy(
        update={
            "answer_schema": ask_schema(kinds, list(labels)),
            "schema_name": "submit_question",
        }
    )
    body = {
        "idea": {
            "title": draft.get("title") or c.title,
            "problem": c.problem,
            "summary": draft.get("summary") or "",
        },
        "checkFailed": failed[:600],
        "leftEmpty": empty,
        "kinds": kinds,
        "parts": labels,
        "askedOf": (
            "someone who did not write any of these notes"
            if writer_said
            else "the person who wrote the note, or who knows this area"
        ),
        "notes": [
            {"source": s.get("source"), "text": shown(s)}
            for s in signals
            if s.get("source") != ANSWERS
        ],
        "answersSoFar": [
            {"about": a.kind, "asked": a.question, "said": a.answer} for a in c.answers
        ],
        "goals": [g.statement for g in req.strategy.goals],
    }
    cost, v = 0.0, {}
    for _ in range(2):
        out = await run.guard.structured(
            "drafter", role, ASK_PERSON + json.dumps(body, ensure_ascii=False)
        )
        cost += out.cost_usd
        if out.status == "budget":
            run.stopped_for_budget = True
        v = out.value if out.status == "ok" and out.value else {}
        faults = _faults(v)
        if not faults:
            break
        # A good question was lost for one word, or for its length, without a trace.
        body["lastTry"] = {"question": v.get("question"), "putRight": faults}
    worth, kind = v.get("worthAsking"), v.get("kind")
    why = str(v.get("why") or "").strip()[:300]
    run.step(
        f"ask:{c.theme_key}",
        out.status,
        started,
        cost_usd=round(cost, 4),
        model=out.model,
        worth=worth,
        kind=kind,
        reason=why or failed[:300],
    )
    if worth == "no":
        return {"passed": False, "reason": f"{failed}; nobody was asked: {why}"}
    text = _plain(v.get("question"), QUESTION_MAX)
    options = [_plain(x, OPTION_MAX) for x in v.get("suggestedAnswers") or []]
    options = list(dict.fromkeys(x for x in options if x))[:4]
    missing = _plain(v.get("missing"), LINE_MAX) or MISSING.get(str(kind), "")
    if (
        worth != "yes"
        or kind not in kinds
        or not text
        or len(options) < 2
        or _same(text) in {_same(a.question) for a in c.answers}
    ):
        return {"passed": False, "reason": NOT_ASKED}
    unsure = [k for k in v.get("unsure") or [] if k in labels] or empty
    recipients = [] if writer_said else _writers(c)[:3]
    refs = {s["ref"] for s in signals if s.get("bears") != "contradicts"}
    return {
        "passed": False,
        "reason": f"asks a person first: {kind}",
        "held": {
            "candidateDraftId": c.draft_id,
            "title": draft.get("title") or c.title,
            "summary": draft.get("summary") or "",
            "prd": {k: t for k, t in (draft.get("prd") or {}).items() if t},
            "claims": [
                x
                for x in draft.get("claims") or []
                if x["signalRefs"] and set(x["signalRefs"]) <= refs
            ],
            "signals": [s for s in signals if s["ref"] in refs],
            "questions": [
                {
                    "text": text,
                    "proposedAnswers": options,
                    # ally-be knows who comes after the writers.
                    "recipients": [{"userId": u, "why": "author"} for u in recipients],
                    **(
                        {"criterionKey": unsure[0]}
                        if kind == "answer" and unsure
                        else {}
                    ),
                }
            ],
            "waiting": {
                "kind": kind,
                "understood": _plain(v.get("understood"), LINE_MAX)
                or c.problem
                or None,
                "missing": missing,
                "unsure": unsure,
            },
        },
    }
