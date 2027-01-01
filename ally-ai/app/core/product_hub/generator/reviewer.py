"""The reviewer subagent: the goal spec, checked per draft, side by side.

    plan --Send(draft)--> review_one (parallel) --> report

`review_one` is a graph of its own for each draft (12-25):

    tidy --> [rewrite] --> duplicates --> check --> judge --> settle --> done
                 ^             |                      |          |
                 +-------------+--- the one retry ----+     non_goal --> [ask]

At most one `rewrite` a draft: of answers left empty, or of what `judge` refused, and
then every step from `duplicates` or `check` runs again on the new version. `settle`
keeps the better version. Each paid call has its own step, so one tried again after an
error never repeats those before it. `rewrite` itself is never tried again: after an
error the draft goes on as it was.

Small slips are put right first (`slips.py`), and a sentence a signal does say is
cited (`sourcing.py`). A draft that fails a check a rewrite can fix gets one retry in
all (12-25): the check's own words say what went wrong, the draft is written again
with them, and every check runs again in full. What it still lacks may be asked of a
person instead of dropped (`asking.py`). Code checks come first (rule 3), and a draft
that fails any is dropped without a review:

- the summary has at most two sentences; every required PRD section is filled;
- every claim cites at least one signal of the draft; every note is from the run's
  inputs and every other signal came back from a gateway tool in this run;
- the theme meets the evidence bar on its own signals, unless a person picked it;
- every question has 2 to 4 proposed answers;
- not a theme it already proposed (its draft waits with the product owner, or became
  an Opportunity);
- like a rejected one (an Opportunity, or a draft the product owner rejected; the
  decision model, asked about every one, says the same change:
  decisions.SAME_CHANGE_MIN) only with a signal from a source the rejected one did
  not use.

Then one model call answers the goal spec's three judgement questions (supported,
not a duplicate, fits strategy). A "no" to the first or last drops the draft. A
duplicate needs both models (12-25, `overlap`): when only one says so, the draft goes
to the product owner with a remark naming the other work. Every drop keeps its reason
for the run report (owner, 12-15: a draft that fails is dropped).

With the Opportunity case's criteria (the checklist people edit in Settings), the same
call says whether each answer passes its check. The answers that don't are what the
retry rewrites, from the same signals. What still fails never drops the draft: it goes
to the product owner marked not met, and ally-be doesn't count it as evidence.

12-29: with metrics from ally-be, a draft also carries a one-page PRD (one_page.py).
Code checks its bet before the review is paid for, and the critic, another family of
model, reads what the review let through. Either may use the one retry.

`doubts` tell the product owner what a check was not sure about. A clear no still
drops the draft.
"""

from __future__ import annotations

import json
import re
import time
from datetime import datetime
from typing import Any, Dict, Iterable, List, Literal, NamedTuple, Optional, Set, Tuple

from langchain_core.messages import AIMessage, HumanMessage
from langgraph.errors import NodeError
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, Send

from app.core.product_hub.generator.asking import answer_source_ref, ask, kinds_left
from app.core.product_hub.generator.candidates import NON_GOAL_MIN, classify_one
from app.core.product_hub.generator.decisions import (
    SAME_CHANGE_MIN,
    SAME_CHANGE_SHOWN,
    same_change,
)
from app.core.product_hub.generator.drafter import read_claims, readable_ids
from app.core.product_hub.generator.lessons import read_by_writer
from app.core.product_hub.generator.memory import match_by_notes, note_ids_of
from app.core.product_hub.generator.mini_prd import (
    ITEMS_MAX,
    STORIES_MAX,
    released_near,
)
from app.core.product_hub.generator.one_page import (
    CRITIC_AGAIN,
    DIRECT_CRITIC_ASK,
    HOLDS,
    ONE_PAGE_FIX,
    SAID_CRITIC_ASK,
    WONT_DO,
    critic_schema,
    is_direct,
    metrics_shown,
    one_page_fault,
    page_schema,
    past_shown,
    read_critique,
    read_one_page,
    read_triage,
    said_shown,
    today_utc,
)
from app.core.product_hub.generator.prompts import BORDERLINE_ASK, FIX, READ_ASK
from app.core.product_hub.generator.runtime import (
    NOT_GOOD,
    RETRY,
    HubRun,
    not_judged,
    transient,
)
from app.core.product_hub.generator.schemas import CandidateIn
from app.core.product_hub.generator.signals import (
    BELOW_BAR,
    CONTEXT_SOURCES,
    PERSON,
    PERSON_SOURCES,
    SIZING_SOURCES,
    keys_named,
    meets_bar,
    packed_ref,
    rests_on_one_note,
    sentences,
    shown,
)
from app.core.product_hub.generator.slips import tidy
from app.core.product_hub.generator.sourcing import Repair, source_or_remove, unsourced
from app.core.product_hub.generator.state import ReviewOut, ReviewState, SubagentState
from app.core.product_hub.generator.todays_number import ask_today, only_counted, use_it

REVIEW_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        k: {
            "type": "object",
            "properties": {
                "answer": {"type": "string", "enum": ["yes", "no"]},
                "evidence": {"type": "string"},
            },
            "required": ["answer", "evidence"],
        }
        for k in ("supported", "not_duplicate", "fits_strategy")
    },
    "required": ["supported", "not_duplicate", "fits_strategy"],
}


CHECKLIST_ASK = (
    "\n\nAlso judge the draft's prd against caseCriteria, one entry per criterion key "
    "in `checklist`: yes only when the answer passes its check as worded. An answer "
    "that says something is unknown, or only restates the check, is a no. For a no, "
    "the evidence is one plain sentence saying what is missing."
)


#: 12-23: asked only when Settings' definitions came with the run.
GOOD_ASK = (
    "\n\nAlso answer good_opportunity: by the definitions, is this a good opportunity, "
    "neither too big nor too small? Say no only when a definition plainly rules it "
    "out; a missing detail is not a no, and neither is repeating other work, which is "
    "not_duplicate's question alone. For a no, the evidence is one plain sentence "
    'that starts "This looks too big, because", "This looks too small, because" or '
    '"This doesn\'t look like an opportunity yet, because" and names what shows it. '
    "problem says which of these it is, or none for a yes."
)
MISFITS = ["none", "too_big", "too_small", "not_yet"]


#: P(a non-goal rules the work out) at or above this is a doubt; at
#: `candidates.NON_GOAL_MIN` nobody is asked how to save the idea.
NON_GOAL_DOUBT = 0.4
#: 12-28: what the product owner reads when a single note is all there is.
ONE_PERSON_SO_FAR = (
    "One person raised this, and the agent has found nothing else that points to it "
    "yet."
)


class Failed(NamedTuple):
    """The first acceptance check a draft failed: which kind, and in words."""

    kind: Literal["proposed", "empty", "unsourced", "bar", "nothing_new", "shape"]
    text: str


class Fault(NamedTuple):
    """What a draft's one retry is told: the failing answers (key -> what is missing;
    none: the whole draft), what went wrong and what to do about it."""

    failing: Dict[str, str]
    wrong: str
    fix: str


#: Checks a person may know the answer to; for the rest no answer could help.
MAY_KNOW = ("empty", "unsourced", "bar")
#: 12-29: refusals of the one page. The writer may fix the first two; nobody is asked.
BET, CRITIC = "bet", "critic"
ONE_PAGE_CHECKS = (BET, CRITIC, WONT_DO)
#: How a reason starts when no model read the draft; ally-be tries those again
#: (`neverJudged`).
UNREAD = "not reviewed"


def review_schema(
    keys: List[str], good: bool = False, doubts: bool = False
) -> Dict[str, Any]:
    """The review's answer, with one judgement per criterion when there are any, and
    one against the definitions when they were sent."""
    one = REVIEW_SCHEMA["properties"]["supported"]
    base = REVIEW_SCHEMA
    if good:
        answers = ["yes", "borderline", "no"] if doubts else ["yes", "no"]
        fit = {
            "type": "object",
            "properties": {
                **one["properties"],
                "answer": {"type": "string", "enum": answers},
                "problem": {"type": "string", "enum": MISFITS},
            },
            "required": [*one["required"], "problem"],
        }
        base = {
            **base,
            "properties": {**base["properties"], "good_opportunity": fit},
            "required": [*base["required"], "good_opportunity"],
        }
    if not keys:
        return base
    return {
        **base,
        "properties": {
            **base["properties"],
            "checklist": {
                "type": "object",
                "properties": {k: one for k in keys},
                "required": list(keys),
            },
        },
        "required": [*base["required"], "checklist"],
    }


#: What the rewrite is told went wrong: four checks and a note, in the critic's words.
WRONG_MAX = 3000


def rewrite_schema(
    keys: List[str], whole: bool = False, one_page: bool = False, direct: bool = False
) -> Dict[str, Any]:
    head = {
        "title": {"type": "string"},
        "summary": {"type": "string", "description": "At most two sentences."},
        "userStories": {"type": "array", "items": {"type": "string"}},
        "notIncluded": {"type": "array", "items": {"type": "string"}},
        **({"onePage": page_schema(direct)} if one_page else {}),
    }
    return {
        "type": "object",
        "properties": {
            **(head if whole else {}),
            "answers": {
                "type": "object",
                "properties": {k: {"type": "string"} for k in keys},
                "required": list(keys),
            },
            "claims": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "section": {"type": "string", "enum": list(keys)},
                        "text": {"type": "string"},
                        "signalRefs": {"type": "array", "items": {"type": "string"}},
                    },
                    "required": ["section", "text", "signalRefs"],
                },
            },
        },
        "required": [*(head if whole else {}), "answers", "claims"],
    }


def checklist_of(value: Dict[str, Any], keys: List[str]) -> List[Dict[str, Any]]:
    """Every criterion judged; one the reviewer left out is not met (never assumed)."""
    raw = value.get("checklist")
    raw = raw if isinstance(raw, dict) else {}
    out = []
    for k in keys:
        v = raw.get(k)
        v = v if isinstance(v, dict) else {}
        met = v.get("answer") == "yes"
        why = str(v.get("evidence") or "").strip()[:300]
        out.append(
            {"key": k, "met": met, "why": "" if met else why or "It was not checked."}
        )
    return out


def after(when: Any, since: Optional[str]) -> bool:
    """True when `when` is later than `since`; with no `since`, anything is."""
    if not since:
        return True
    try:
        a = datetime.fromisoformat(str(when).replace("Z", "+00:00"))
        b = datetime.fromisoformat(str(since).replace("Z", "+00:00"))
        if (a.tzinfo is None) != (b.tzinfo is None):
            a, b = a.replace(tzinfo=None), b.replace(tzinfo=None)
        return a > b
    except ValueError:
        return False


def code_checks(
    run: HubRun,
    draft: Dict[str, Any],
    theme: Dict[str, Any],
    rejected_sources: Optional[Set[str]],
    already_proposed: Optional[str] = None,
    rejected_at: Optional[str] = None,
    picked: bool = False,
) -> Optional[Failed]:
    """The first failed acceptance check, or None."""
    req = run.request
    if already_proposed:
        return Failed(
            "proposed",
            f"already proposed in {already_proposed} (waiting with the product owner "
            "or accepted)",
        )
    note_ids = {n.id for n in req.notes}
    packed_refs = {packed_ref(s.source_ref) for s in req.signals}
    if not draft.get("summary"):
        return Failed("shape", "no summary")
    if sentences(draft["summary"]) > 2:
        return Failed("shape", "summary is longer than two sentences")
    empty = [s for s, v in (draft.get("prd") or {}).items() if not v]
    if empty:
        return Failed("empty", f"PRD section(s) left empty: {', '.join(empty)}")
    signals = {s["ref"]: s for s in draft.get("signals") or []}
    # Piece 9: a 👍 candidate's stored signals are this draft run's inputs, and so is
    # what people answered while it waited.
    chosen = {x.ref for c in req.candidates for x in c.signals} | {
        packed_ref(answer_source_ref(c, a)) for c in req.candidates for a in c.answers
    }
    for s in signals.values():
        if s["ref"] in chosen:
            continue
        if s.get("noteId") and s["noteId"] not in note_ids:
            return Failed(
                "shape", f"signal {s['ref']} is not a note from this run's inputs"
            )
        if s.get("packed") and s["ref"] not in packed_refs:
            return Failed(
                "shape", f"signal {s['ref']} is not a signal from this run's inputs"
            )
        if (
            not s.get("noteId")
            and not s.get("packed")
            and s.get("sourceRef") not in run.returned_refs
        ):
            return Failed(
                "shape", f"signal {s['ref']} did not come from a tool in this run"
            )
    claims = draft.get("claims") or []
    if not claims:
        return Failed("shape", "no claims")
    bare = unsourced(draft)
    if bare:
        return Failed(
            "unsourced", f"claim without a cited signal: {bare[0]['text'][:60]!r}"
        )
    # ally-be's gate drops a draft whose claim cites a signal it does not list (12-18:
    # the drafter did that on 1 of 4 eval runs), so the reviewer sends it back first.
    stray = [r for c in claims for r in c.get("signalRefs") or [] if r not in signals]
    if stray:
        return Failed(
            "shape", f"a claim cites {stray[0]}, a signal the draft does not list"
        )
    support = [s for s in signals.values() if s.get("bears") != "contradicts"]
    # A person who picked it has weighed how little there is (ally-be's gate agrees).
    missing = None if picked else meets_bar(support, req.evidence_bar)
    if missing:
        return Failed("bar", f"{BELOW_BAR}: {missing}")
    for q in draft.get("questions") or []:
        if not 2 <= len(q.get("proposedAnswers") or []) <= 4:
            return Failed(
                "shape", f"question without 2 to 4 proposed answers: {q['text'][:60]!r}"
            )
    old = nothing_new(draft, rejected_sources, rejected_at)
    return Failed("nothing_new", old) if old else None


def nothing_new(
    draft: Dict[str, Any],
    rejected_sources: Optional[Set[str]],
    rejected_at: Optional[str] = None,
) -> Optional[str]:
    """Why the draft only repeats what the product owner turned down, or None."""
    support = [s for s in draft["signals"] if s.get("bears") != "contradicts"]
    for o in draft.get("duplicates") or []:
        # The decision model's P(same change) against every open Opportunity, never
        # cosine (12-17: unrelated pairs reached 0.86, true duplicates ranked 6th to
        # 39th). Work nobody turned down waits for the reviewer's word (`overlap`).
        if o["sameChange"] < SAME_CHANGE_MIN or not turned_down(o):
            continue
        # A manual Opportunity started as a person's idea: its known source is a person.
        known = PERSON_SOURCES | SIZING_SOURCES | CONTEXT_SOURCES
        if not ({s.get("source") for s in support} - known):
            return (
                f"like rejected {o.get('code') or 'an Opportunity'}, with no evidence "
                "from a source "
                "it did not use"
            )
    if rejected_sources is not None:
        # Only evidence that arrived after the decision can reopen it: a note
        # created since, from a source the rejected draft did not use. What
        # research happens to find differs run to run, so it never reopens one.
        new = {
            s.get("source")
            for s in support
            if (s.get("noteId") or s.get("packed"))
            and after(s.get("seenAt"), rejected_at)
        } - rejected_sources
        if not new:
            return (
                "the product owner rejected this theme before; no evidence from a "
                "new source"
            )
    return None


def remembered_as(
    memory_themes: Dict[str, Dict[str, Any]], key: str, refs: Iterable[str]
) -> Dict[str, Any]:
    """What memory holds of this theme, whatever it is called now."""
    known = memory_themes.get(key) or {}
    if known.get("status") in ("rejected", "drafted"):
        return known
    alias = match_by_notes(memory_themes, note_ids_of(refs))
    return memory_themes[alias] if alias else known


def rejected_on(remembered: Dict[str, Any]) -> Optional[Set[str]]:
    """The sources a rejected theme rested on; None when it was not rejected."""
    if remembered.get("status") != "rejected":
        return None
    return set(remembered.get("sources") or [PERSON])


def settled(draft: Dict[str, Any], remembered: Dict[str, Any]) -> bool:
    """Whether no answer could help: it was proposed before, it may repeat open or
    finished work, or it was turned down and nothing is new."""
    return bool(
        remembered.get("status") == "drafted"
        or any(
            o["sameChange"] >= SAME_CHANGE_MIN and not turned_down(o)
            for o in draft.get("duplicates") or []
        )
        or nothing_new(draft, rejected_on(remembered), remembered.get("rejectedAt"))
    )


def turned_down(o: Dict[str, Any]) -> bool:
    return bool(o.get("rejectedFeedback")) or str(o.get("stage") or "").lower() in (
        "rejected",
        "closed_rejected",
    )


def overlap(
    draft: Dict[str, Any], reviewer_says: bool, evidence: str
) -> Tuple[Optional[str], Optional[str]]:
    """What the other work means for this draft: (why it is dropped, or the remark it
    goes to the product owner with). The two models judge only whether it is the same
    change; both must say so to drop it, and code decides what its stage means."""
    found = [
        o
        for o in draft.get("duplicates") or []
        if o["sameChange"] >= SAME_CHANGE_MIN and not turned_down(o)
    ]
    support = [s for s in draft["signals"] if s.get("bears") != "contradicts"]

    def released(o: Dict[str, Any]) -> bool:
        return str(o.get("stage") or "").lower() == "released"

    def raised_since(o: Dict[str, Any]) -> bool:
        """Someone wrote about it after it was released."""
        return any(
            s.get("noteId") and after(s.get("seenAt"), o.get("releasedAt"))
            for s in support
        )

    def name(o: Dict[str, Any]) -> str:
        title = str(o["title"]).strip()[:80]
        code = f"{o['code']}, " if o.get("code") else ""
        return f"{code}\u201c{title}\u201d"

    if reviewer_says:
        for o in found:
            if not released(o):
                return (
                    f"duplicate of {o.get('code') or 'an Opportunity'} "
                    f"({o['title'][:60]})",
                    None,
                )
            if not raised_since(o):
                return f"already released as {o.get('code')} ({o['title'][:60]})", None
    elif not found:
        return None, None
    # What the reviewer named, when the decision model found nothing.
    codes = re.findall(r"OPP-\d+", evidence)
    named = found or [
        o
        for o in [*(draft.get("duplicates") or []), *(draft.get("similar") or [])]
        if o.get("code") in codes
    ]
    if not named:
        return None, "This may overlap with other work on the Roadmap."
    # Open work matters more to the decision than finished work.
    o = sorted(named, key=released)[0]
    if released(o):
        return None, f"This may overlap with {name(o)}, which is already released."
    if turned_down(o):
        return None, f"This may overlap with {name(o)}, which was turned down."
    return None, f"This may overlap with {name(o)}."


async def duplicates_of(
    run: HubRun, key: str, draft: Dict[str, Any]
) -> List[Dict[str, Any]]:
    """The open Opportunities the decision model calls possibly the same change as
    this finished draft (its title and summary), most likely first; [] when the
    check could not run."""
    opps = run.request.opportunities
    ps = await same_change(
        run,
        key,
        f"{draft.get('title') or ''}. {draft.get('summary') or ''}",
        [(o.title, o.problem) for o in opps],
    )
    if ps is None:
        return []
    found = [
        {
            "code": o.code,
            "title": o.title,
            "problem": o.problem[:400],
            "stage": o.stage,
            "rejectedFeedback": o.rejected_feedback,
            "releasedAt": o.released_at,
            "sameChange": round(p, 3),
        }
        for o, p in zip(opps, ps)
        if p >= SAME_CHANGE_SHOWN
    ]
    return sorted(found, key=lambda o: -o["sameChange"])


async def settled_first(
    run: HubRun,
    memory_themes: Dict[str, Dict[str, Any]],
    c: CandidateIn,
    theme: Dict[str, Any],
) -> bool:
    """`settled`, for an idea that has no draft yet."""
    idea = {
        "title": c.title,
        "summary": c.problem,
        "signals": list(theme["signals"].values()),
    }
    if run.request.decision_checks and run.request.opportunities:
        idea["duplicates"] = await duplicates_of(run, c.theme_key, idea)
    return settled(idea, remembered_as(memory_themes, c.theme_key, theme["refs"]))


async def look_at(
    run: HubRun,
    memory_themes: Dict[str, Dict[str, Any]],
    key: str,
    draft: Dict[str, Any],
    theme: Dict[str, Any],
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """A session's reviewer and critic: the draft as they leave it, and the verdict."""
    out = await build_reviewer_graph(run, memory_themes, only_look=True).ainvoke(
        {
            "messages": [HumanMessage(content=f"Review {key}")],
            "drafts": {key: draft},
            "themes": {key: theme},
            "verdicts": {},
            "retries": {},
            "source_slips": {},
        }
    )
    return out["drafts"].get(key, draft), out["verdicts"][key]


def one_per_cause(verdicts: Dict[str, Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """The passed drafts to drop: each has the root cause of an earlier one in this run
    that passed too. The first of a chain has none before it, so one always stays."""
    return {
        k: {"passed": False, "reason": v["same_as"]["reason"]}
        for k, v in verdicts.items()
        if v.get("passed")
        and v.get("same_as")
        and (verdicts.get(v["same_as"]["key"]) or {}).get("passed")
    }


def build_reviewer_graph(
    run: HubRun, memory_themes: Dict[str, Dict[str, Any]], only_look: bool = False
):
    """`only_look`: judges a draft as it is, for a session that decides itself what to
    do about it: nothing is rewritten and nobody is asked."""
    req = run.request
    case = list(req.case_criteria)
    case_keys = [c.key for c in case]
    required = {c.key for c in case if c.required}
    optional = set(case_keys) - required
    by_key = {c.theme_key: c for c in req.candidates}
    led = {c.theme_key for c in req.candidates if c.opportunity}
    #: The themes a person picked; the agent's own picks keep every rule.
    picked = {
        c.theme_key
        for c in req.candidates
        if (req.owner_chosen if c.picked is None else c.picked)
    }

    async def rewrite(
        key: str, draft: Dict[str, Any], failing: Dict[str, str], wrong: str, fix: str
    ) -> Optional[Dict[str, Any]]:
        """The draft's one retry: the `failing` answers (key -> what is missing), or
        the whole draft with none, written again from the same signals with a note on
        what went wrong. None when the call gave nothing new."""
        started = time.monotonic()
        whole = not failing
        keys = list(failing) or list(draft["prd"])
        role = run.roles["drafter"].model_copy(
            update={
                "answer_schema": rewrite_schema(
                    keys, whole, bool(req.metrics), is_direct(req)
                ),
                "schema_name": "submit_rewrite",
            }
        )
        words = {c.key: c for c in case}
        mini = draft.get("miniPrd") or {}
        body = {
            # Every point: cut at 600, the later ones were never read (12-31).
            "whatWentWrong": wrong[:WRONG_MAX],
            "whatToDoDifferently": fix,
            "title": draft["title"],
            "summary": draft["summary"],
            "answers": draft["prd"],
            **(
                {
                    "userStories": mini.get("userStories") or [],
                    "notIncluded": mini.get("notIncluded") or [],
                    **(
                        {
                            "onePage": draft.get("onePage"),
                            "today": today_utc().isoformat(),
                            "metrics": metrics_shown(req),
                            **past_shown(req.past_bets),
                            **said_shown(req.owner_said),
                            **(
                                {"released": done}
                                if is_direct(req) and (done := released_near(draft))
                                else {}
                            ),
                        }
                        if req.metrics
                        else {}
                    ),
                }
                if whole
                else {}
            ),
            "failed": [
                {
                    "key": k,
                    "label": words[k].label if k in words else k,
                    "check": words[k].check if k in words else "",
                    "missing": failing.get(k, ""),
                }
                for k in keys
            ],
            "signals": [
                {
                    "ref": s["ref"],
                    "source": s.get("source"),
                    "text": shown(s),
                }
                for s in draft["signals"]
            ],
            "strategyGoals": [
                {"id": g.id, "statement": g.statement} for g in req.strategy.goals
            ],
        }
        learned = await read_by_writer(
            run, key, f"{draft['title']}. {draft['summary']}"
        )
        body.update(learned)
        out = await run.guard.structured(
            "drafter",
            role,
            (
                "Your draft failed a check. Write it again, every answer included, "
                if whole
                else "These answers of your draft failed their checks. Write only "
                "those again, "
            )
            + "from the signals only, in one to three plain sentences each. Where the "
            "signals can't settle one, say plainly what is unknown: never invent it. "
            "Add a claim, with its refs, for each fact you newly rely on."
            + (READ_ASK if learned else "")
            + "\n\n"
            + json.dumps(body, ensure_ascii=False),
        )
        if out.status == "budget":
            run.stopped_for_budget = True
        run.step(
            f"rewrite:{key}",
            out.status,
            started,
            cost_usd=round(out.cost_usd, 4),
            model=out.model,
            error=out.error,
            reason=wrong[:300],
        )
        v = out.value or {}
        goals = {g.id: g.statement for g in req.strategy.goals}
        given = v.get("answers") if isinstance(v.get("answers"), dict) else {}
        answers = {
            k: readable_ids(str(given.get(k) or "").strip(), goals) for k in keys
        }
        answers = {k: t for k, t in answers.items() if t and t != draft["prd"].get(k)}
        # The one page may be all that had to change.
        paged = whole and req.metrics and isinstance(v.get("onePage"), dict)
        if out.status != "ok" or not (answers or paged):
            return None
        claims = [
            c
            for c in read_claims(
                v.get("claims"), {s["ref"]: s for s in draft["signals"]}
            )
            if c["section"] in answers and c["signalRefs"]
        ]
        better = {
            **draft,
            "prd": {**draft["prd"], **answers},
            # A rewritten answer's old claims no longer describe it.
            "claims": [c for c in draft["claims"] if c["section"] not in answers]
            + claims,
        }
        if whole:
            for k in ("title", "summary"):
                better[k] = readable_ids(str(v.get(k) or "").strip(), goals) or draft[k]
            lines = {
                k: [str(x).strip() for x in v.get(k) or [] if str(x).strip()][:most]
                for k, most in (
                    ("userStories", STORIES_MAX),
                    ("notIncluded", ITEMS_MAX),
                )
            }
            better["miniPrd"] = {**mini, **{k: x for k, x in lines.items() if x}}
            if req.metrics and isinstance(v.get("onePage"), dict):
                better["onePage"] = read_one_page(
                    v["onePage"],
                    req,
                    [
                        s["ref"]
                        for s in draft["signals"]
                        if s.get("bears") != "contradicts"
                    ],
                    lambda t: readable_ids(t, goals),
                )
        return better

    def plan(state: SubagentState):
        drafts = state.get("drafts") or {}
        done = state.get("verdicts") or {}
        retries = state.get("retries") or {}
        asked = state["messages"][-1].content if state.get("messages") else ""
        keys = keys_named(str(asked), list(drafts)) or list(drafts)
        keys = [k for k in keys if k not in done]
        if not keys:
            return [Send("report", {"key": ""})]
        return [
            Send(
                "review_one",
                {
                    "key": k,
                    "draft": drafts[k],
                    "theme": (state.get("themes") or {}).get(k) or {},
                    "retries": {x: v for x, v in retries.items() if x == k},
                },
            )
            for k in keys
        ]

    def remembered_of(state: ReviewState) -> Dict[str, Any]:
        refs = state["theme"].get("refs") or []
        known = remembered_as(memory_themes, state["key"], refs)
        c = by_key.get(state["key"])
        # Written again on purpose: that it was proposed before is no news.
        # Nor for one the product manager chose: the plan sees what waits and what was
        # tried, and an old PRD on the same notes may be long thrown away.
        if c and (c.again or c.opportunity) and known.get("status") == "drafted":
            return {**known, "status": "watching"}
        return known

    def proposed_in(remembered: Dict[str, Any]) -> Optional[str]:
        if remembered.get("status") != "drafted":
            return None
        return str(remembered.get("runId") or "an earlier run")

    def failed_check(state: ReviewState, d: Dict[str, Any]) -> Optional[Failed]:
        remembered = remembered_of(state)
        return code_checks(
            run,
            d,
            state["theme"],
            rejected_on(remembered),
            proposed_in(remembered),
            rejected_at=remembered.get("rejectedAt"),
            picked=state["key"] in picked,
        )

    def may_retry(state: ReviewState) -> bool:
        used = state["key"] in (state.get("retries") or {})
        return not only_look and not used and not run.stopped_for_budget

    def retry(key: str, fault: Fault) -> Dict[str, Any]:
        """Counted before the call: a rewrite that fails was still the one try."""
        return {"fault": fault._asdict(), "retries": {key: False}}

    def tidy_up(state: ReviewState) -> Dict[str, Any]:
        draft = tidy(state["draft"], optional)
        out = {"draft": draft, "started": time.monotonic()}
        blank = {k: "It was left empty." for k in empty_answers(draft)}
        if blank and not proposed_in(remembered_of(state)) and may_retry(state):
            wrong = f"Left empty: {', '.join(blank)}."
            out.update(retry(state["key"], Fault(blank, wrong, FIX["blank"])))
        return out

    async def write_again(state: ReviewState) -> Dict[str, Any]:
        draft, verdict = state["draft"], state.get("verdict")
        better = await rewrite(state["key"], draft, **state["fault"])
        if not verdict:
            return {"draft": better or draft}
        if not better:
            return {}
        return {
            "first": {"draft": draft, "verdict": verdict},
            "draft": tidy(better, optional),
        }

    async def find_duplicates(state: ReviewState) -> Dict[str, Any]:
        draft = state["draft"]
        if (
            not req.decision_checks
            or not req.opportunities
            or proposed_in(remembered_of(state))
        ):
            return {}
        found = await duplicates_of(run, state["key"], draft)
        return {"draft": {**draft, "duplicates": found}}

    async def check(state: ReviewState) -> Dict[str, Any]:
        key, draft, again = state["key"], state["draft"], "first" in state
        reason = failed_check(state, draft)
        did = Repair()
        if unsourced(draft) and (again or not run.stopped_for_budget):
            # One try, unless the draft fails another check anyway.
            sourced = [c for c in draft["claims"] if c.get("signalRefs")]
            other = (
                failed_check(state, {**draft, "claims": sourced})
                if sourced and not again
                else None
            )
            fixed = (
                None
                if other
                else await source_or_remove(
                    run, key, draft, rewrite=may_retry(state), did=did
                )
            )
            if fixed:
                draft = fixed if again else tidy(fixed, optional)
                reason = failed_check(state, draft)
            else:
                reason = other or reason
        if reason and not again:
            run.step(f"review:{key}", "dropped", state["started"], reason=reason.text)
        return {
            "draft": draft,
            "why": reason.text if reason else None,
            "may_know": bool(reason) and reason.kind in MAY_KNOW,
            **({"retries": {key: False}} if did.retried else {}),
            **({"source_slips": {key: did.slip}} if did.slip else {}),
        }

    async def find_figure(state: ReviewState) -> Dict[str, Any]:
        """Today's number, for the one rewrite. A draft that had it already used up its
        rewrite, or a budget that is spent, goes on as it is."""
        if not is_direct(req):
            return {}
        draft = only_counted(state["draft"])
        if "first" in state or not may_retry(state):
            return {"draft": draft}
        found = await ask_today(run, state["key"], draft)
        if not found:
            return {"draft": draft}
        return {
            "draft": {**draft, "signals": [*draft["signals"], found]},
            "figure": found["ref"],
        }

    async def judge_it(state: ReviewState) -> Dict[str, Any]:
        key, remembered = state["key"], remembered_of(state)
        wrong = one_page_fault(
            req,
            state["draft"].get("onePage"),
            # What exists, or what others did, is never how our users fare today.
            said_by={
                s["ref"]: shown(s)
                for s in state["draft"]["signals"]
                if s.get("source") not in CONTEXT_SOURCES
            },
        )
        if req.metrics and wrong:
            run.step(f"bet:{key}", "dropped", time.monotonic(), reason=wrong)
            verdict = {"passed": False, "failed": [BET], "reason": wrong}
        else:
            verdict = await judge(
                key, state["draft"], remembered, rejected_on(remembered)
            )
            if req.metrics and verdict["passed"]:
                asked = (state.get("first") or {}).get("verdict") or {}
                verdict = await criticise(
                    key, state["draft"], verdict, asked.get("critic_asked")
                )
        figure = state.get("figure") if "first" not in state else None
        if figure and verdict["passed"]:
            verdict["critic_asked"] = [
                use_it(figure),
                *(verdict.get("critic_asked") or []),
            ]
        out = {"verdict": verdict, "fault": None}
        if "first" in state:
            return out
        out["early"] = key in (state.get("retries") or {})
        fault = to_fix(verdict)
        if fault and may_retry(state):
            out.update(retry(key, fault))
        return out

    def settle(state: ReviewState) -> Dict[str, Any]:
        """Which version goes on; a refused one may still be asked about."""
        key, draft, why = state["key"], state["draft"], state.get("why")
        verdict, helped = state.get("verdict"), state.get("early")
        may_know, empty = state.get("may_know"), []
        first = state.get("first")
        if first:
            # The rewrite may not break a rule the first version kept, and a good
            # draft is never lost to its rewrite.
            old = first["verdict"]
            helped = not why and (
                not old["passed"]
                or (
                    verdict["passed"]
                    and (
                        unmet_count(verdict) < unmet_count(old)
                        or bool(old.get("critic_asked"))
                    )
                )
            )
            if not helped:
                draft, verdict = first["draft"], old
        elif why:
            verdict, empty = {"passed": False, "reason": why}, empty_answers(draft)
        if verdict["passed"]:
            passed = {"retries": {key: True}} if helped else {}
            return {"draft": draft, "verdict": verdict, "asks": False, **passed}
        if verdict.get("unfit"):
            return {"draft": draft, "verdict": verdict, "asks": False}
        if first or not why:
            failed = verdict.get("failed") or []
            may_know = (
                bool(failed)
                and "not_duplicate" not in failed
                and not set(failed) & set(ONE_PAGE_CHECKS)
            )
        candidate = by_key.get(key)
        asks = bool(
            may_know
            and not only_look
            and candidate
            and kinds_left(run, candidate)
            and not settled(draft, remembered_of(state))
        )
        return {
            "draft": draft,
            "verdict": {
                "passed": False,
                "reason": verdict["reason"],
                **(
                    {k: verdict.get(k) or [] for k in ("failed", "critic_asked")}
                    if only_look
                    else {}
                ),
            },
            "asks": asks,
            "empty": empty,
        }

    async def non_goal(state: ReviewState) -> Dict[str, Any]:
        p = await non_goal_p(state["draft"]) if req.ask_limits else 0.0
        return {"non_goal_p": p}

    async def ask_person(state: ReviewState) -> Dict[str, Any]:
        draft, why = state["draft"], state["verdict"]["reason"]
        c = by_key[state["key"]]
        return {
            "verdict": await ask(run, c, why, draft["signals"], draft, state["empty"])
        }

    def done(state: ReviewState) -> Dict[str, Any]:
        key, draft, verdict = state["key"], state["draft"], state["verdict"]
        if not verdict["passed"]:
            return {"verdicts": {key: verdict}}
        doubts = list(verdict["doubts"])
        if state["non_goal_p"] >= NON_GOAL_DOUBT:
            doubts.append(
                {"check": "non_goal", "text": "This may be work we said we won't do."}
            )
        support = [s for s in draft["signals"] if s.get("bears") != "contradicts"]
        if rests_on_one_note(support, req.evidence_bar):
            doubts.append({"check": "sources", "text": ONE_PERSON_SO_FAR})
        elif key in picked and meets_bar(support, req.evidence_bar):
            doubts.append(
                {"check": "sources", "text": "Few people or sources are behind this."}
            )
        return {
            "verdicts": {key: {**verdict, "doubts": doubts}},
            "drafts": {
                key: (
                    {
                        **draft,
                        "onePage": {**draft["onePage"], "critic": verdict["critic"]},
                    }
                    if verdict.get("critic")
                    else draft
                )
            },
        }

    def after_tidy(state: ReviewState) -> Literal["rewrite", "duplicates"]:
        return "rewrite" if state.get("fault") else "duplicates"

    def after_rewrite(
        state: ReviewState,
    ) -> Literal["duplicates", "check", "settle"]:
        if not state.get("verdict"):
            return "duplicates"
        if "first" not in state:
            return "settle"
        # Only a draft written again as a whole can have become other work.
        return "check" if state["fault"]["failing"] else "duplicates"

    def after_check(state: ReviewState) -> Literal["figure", "settle"]:
        return "settle" if state["why"] else "figure"

    def after_judge(state: ReviewState) -> Literal["rewrite", "settle"]:
        return "rewrite" if state["fault"] else "settle"

    def after_settle(state: ReviewState) -> Literal["non_goal", "done"]:
        return "non_goal" if state["asks"] or state["verdict"]["passed"] else "done"

    def after_non_goal(state: ReviewState) -> Literal["ask", "done"]:
        return "ask" if state["asks"] and state["non_goal_p"] < NON_GOAL_MIN else "done"

    def empty_answers(draft: Dict[str, Any]) -> List[str]:
        return [k for k in case_keys if k in draft["prd"] and not draft["prd"][k]]

    async def non_goal_p(draft: Dict[str, Any]) -> float:
        """How likely a decided non-goal rules this work out (0 when not checked)."""
        goals = req.goal_spec.non_goals
        if not goals or not req.decision_checks:
            return 0.0
        text = f"Theme: {draft['title']}. {draft['summary']}"
        return (await classify_one(run, text, [], goals)).non_goal_p

    def to_fix(
        verdict: Dict[str, Any],
    ) -> Optional[Fault]:
        """What the retry is told: the failing answers (none: the whole draft), what
        went wrong and what to do about it. None for what a rewrite can't fix."""
        failed = verdict.get("failed") or []
        why = str(verdict.get("reason") or "")
        if verdict["passed"]:
            unmet = {
                x["key"]: x["why"]
                for x in (verdict.get("reviewer") or {}).get("checklist") or []
                if not x["met"] and x["key"] in required
            }
            asked = verdict.get("critic_asked")
            if asked:
                # Worth deciding on, and it can be better: one try at all of it.
                return Fault({}, " ".join([*asked, *unmet.values()]), ONE_PAGE_FIX)
            if not unmet:
                return None
            return Fault(unmet, " ".join(unmet.values()), FIX["checklist"])
        if verdict.get("problem") == "too_big":
            return Fault({}, verdict["unfit"], FIX["too_big"])
        if WONT_DO in failed:
            return None
        if set(failed) & set(ONE_PAGE_CHECKS):
            return Fault({}, why, ONE_PAGE_FIX)
        if failed and "not_duplicate" not in failed:
            return Fault({}, why, " ".join(FIX[k] for k in failed))
        return None

    def unmet_count(verdict: Dict[str, Any]) -> int:
        items = (verdict.get("reviewer") or {}).get("checklist") or []
        return sum(1 for x in items if not x["met"] and x["key"] in required)

    async def judge(
        key: str,
        draft: Dict[str, Any],
        remembered: Dict[str, Any],
        rejected_sources: Optional[Set[str]],
    ) -> Dict[str, Any]:
        """One model review of one version of a draft, as a verdict."""
        started = time.monotonic()
        role = run.roles["reviewer"].model_copy(
            update={
                "answer_schema": review_schema(
                    case_keys, bool(req.definitions), bool(req.ask_limits)
                ),
                "schema_name": "submit_review",
            }
        )
        body = {
            "draft": {
                k: draft[k]
                for k in ("title", "summary", "prd", "miniPrd", "claims", "questions")
                if k in draft
            },
            **(
                {
                    "caseCriteria": [
                        {"key": c.key, "label": c.label, "check": c.check} for c in case
                    ]
                }
                if case
                else {}
            ),
            "strategyGoal": next(
                (
                    g.statement
                    for g in req.strategy.goals
                    if g.id == draft.get("strategyGoalId")
                ),
                None,
            ),
            "signals": [
                {
                    "ref": s["ref"],
                    "source": s.get("source"),
                    "text": shown(s),
                }
                for s in draft["signals"]
            ],
            "similarOpportunities": (draft.get("duplicates") or [])
            + (draft.get("similar") or []),
            "rejectedBefore": (
                {
                    "title": remembered.get("title"),
                    "feedback": remembered.get("rejectedFeedback"),
                    "sources": sorted(rejected_sources or []),
                }
                if rejected_sources is not None
                else None
            ),
        }
        out = await run.guard.structured(
            "reviewer",
            role,
            "Review this draft against the goal spec."
            + (CHECKLIST_ASK if case else "")
            + (GOOD_ASK if req.definitions else "")
            + (BORDERLINE_ASK if req.definitions and req.ask_limits else "")
            + "\n\n"
            + json.dumps(body, ensure_ascii=False),
        )
        if out.status != "ok" or not out.value:
            if out.status == "budget":
                run.stopped_for_budget = True
            reason = f"not reviewed ({out.status})"
            run.step(f"review:{key}", out.status, started, reason=reason)
            return {"passed": False, "reason": reason}
        v = out.value
        yes = {
            k: str((v.get(k) or {}).get("answer")) == "yes"
            for k in ("supported", "not_duplicate", "fits_strategy")
        }
        notes = "; ".join(
            f"{k}: {(v.get(k) or {}).get('evidence', '')}"[:200] for k in yes
        )
        drop, remark = overlap(
            draft,
            not yes["not_duplicate"],
            str((v.get("not_duplicate") or {}).get("evidence") or ""),
        )
        yes["not_duplicate"] = drop is None
        # 01-01: the session's evaluator judges the evidence of an idea chosen for a
        # goal, on a stronger model; this reading asks for what it then mends.
        loose = []
        if key in led and not yes["supported"]:
            yes["supported"] = True
            said = str((v.get("supported") or {}).get("evidence") or "")[:400]
            loose = [f"A reader found this not carried by its sources: {said}"]
        reviewer = {
            "supported": yes["supported"],
            "notDuplicate": yes["not_duplicate"],
            "fitsStrategy": yes["fits_strategy"],
            "notes": notes[:600],
            **({"checklist": checklist_of(v, case_keys)} if case else {}),
        }
        failed = [k for k, ok in yes.items() if not ok]
        good = v.get("good_opportunity") or {}
        said_of_it = str(good.get("answer")) if req.definitions else "yes"
        misfit = (
            str(good.get("evidence") or "").strip()[:500] or NOT_GOOD
            if said_of_it in ("no", "borderline")
            else None
        )
        doubts = [{"check": "overlap", "text": remark}] if remark else []
        if misfit and (key in picked or said_of_it == "borderline"):
            # The product owner asked for this one, or the definitions pull both ways:
            # they read why it may not fit.
            remark = " ".join(x for x in (misfit, remark) if x)
            doubts.insert(0, {"check": "not_good", "text": misfit})
            misfit = None
        if remark:
            reviewer["remark"] = remark
        if misfit and not failed:
            run.step(f"review:{key}", "dropped", started, reason=misfit)
            return {
                "passed": False,
                "reason": f"{NOT_GOOD}: {misfit}",
                "unfit": misfit,
                "problem": good.get("problem"),
            }
        said = "; ".join(
            str((v.get(k) or {}).get("evidence", ""))[:160]
            for k in failed
            if k != "not_duplicate"
        )
        verdict = {
            "passed": not failed,
            "failed": failed,
            "loose": loose,
            "doubts": doubts,
            "reviewer": reviewer,
            "reason": (
                drop
                or (
                    f"reviewer said no to {', '.join(failed)}: {said}"
                    if failed
                    else None
                )
            ),
        }
        run.step(
            f"review:{key}",
            "passed" if not failed else "dropped",
            started,
            cost_usd=round(out.cost_usd, 4),
            model=out.model,
            reason=verdict["reason"],
        )
        return verdict

    def also_waiting(key: str) -> Dict[str, Dict[str, Optional[str]]]:
        """What this one may repeat: the PRDs that wait, and the ideas before it in this
        run (only those, so two never drop each other). `key`: the idea's, or None."""
        out: Dict[str, Dict[str, Optional[str]]] = {
            f"w{i}": {"title": w.title, "about": w.summary, "key": None}
            for i, w in enumerate(req.waiting_prds)
        }
        for i, c in enumerate(req.candidates):
            if c.theme_key == key:
                break
            out[f"n{i}"] = {"title": c.title, "about": c.problem, "key": c.theme_key}
        return out

    async def criticise(
        key: str,
        draft: Dict[str, Any],
        verdict: Dict[str, Any],
        asked: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """The critic's word on a draft the review let through. `asked`: what it said of
        the version before this one, so a rewrite is not met with new points."""
        started = time.monotonic()
        wont_do = {g.id: g.statement for g in req.goal_spec.non_goals}
        direct = is_direct(req)
        waiting = also_waiting(key) if direct else {}
        role = run.roles["critic"].model_copy(
            update={
                "answer_schema": critic_schema(
                    list(wont_do), list(waiting) if direct else None
                ),
                "schema_name": "submit_critique",
            }
        )
        metric = draft["onePage"]["bet"]["metricId"]
        body = {
            "proposal": {
                k: draft.get(k)
                for k in ("title", "summary", "onePage", "miniPrd", "prd")
            },
            "today": today_utc().isoformat(),
            "metric": next(m for m in metrics_shown(req) if m["id"] == metric),
            "wontDo": [{"id": i, "statement": s} for i, s in wont_do.items()],
            **past_shown(req.past_bets),
            **said_shown(req.owner_said),
            **({"youAskedFor": asked} if asked else {}),
            **(
                {
                    "alsoWaiting": [
                        {"id": i, "title": w["title"], "about": w["about"]}
                        for i, w in waiting.items()
                    ]
                }
                if waiting
                else {}
            ),
            **({"released": done} if direct and (done := released_near(draft)) else {}),
            "signals": [
                {"ref": s["ref"], "source": s.get("source"), "text": shown(s)}
                for s in draft["signals"]
            ],
        }
        out = await run.guard.structured(
            "critic",
            role,
            "Criticise this proposal."
            + (f" {CRITIC_AGAIN}" if asked else "")
            + (DIRECT_CRITIC_ASK if direct else "")
            + (SAID_CRITIC_ASK if req.owner_said else "")
            + "\n\n"
            + json.dumps(body, ensure_ascii=False),
        )
        if out.status != "ok" or not out.value:
            if out.status == "budget":
                run.stopped_for_budget = True
            reason = f"{UNREAD} ({out.status})"
            why = f"{reason}: {out.error or ''}"[:300]
            run.step(f"critic:{key}", out.status, started, reason=why)
            return {"passed": False, "reason": reason}

        # Its doubts are shown, never a reason to hide the PRD: the product owner
        # weighs them (12-30). Only work we won't do, or already have, is dropped.
        said = read_critique(out.value, wont_do, last=False)
        triage = read_triage(out.value, list(waiting) if direct else [])
        wants = said.wants + [triage.lost] * bool(triage.lost)
        # First: another number changes the rest of the page.
        wants = [triage.weak_result] * bool(triage.weak_result) + wants
        # One a person asked for is never dropped for these: they read the doubt.
        c = by_key.get(key)
        asked_for = key in picked or bool(c and c.owner_comment)
        same = waiting[triage.same_as] if triage.same_as else None
        same_said = (
            f"\u201c{same['title']}\u201d would already solve this." if same else ""
        )
        doubts = list(verdict["doubts"])
        if asked_for and direct:
            has = {d["check"] for d in doubts}
            not_ours = (
                f"Only a bug fix: {triage.bug}"
                if triage.bug
                else triage.internal and f"A decision for the team: {triage.internal}"
            )
            if not_ours and "not_good" not in has:
                doubts.append({"check": "not_good", "text": not_ours})
            if same and "overlap" not in has:
                doubts.append({"check": "overlap", "text": same_said})
        if said.broken:
            refusal = {
                "failed": [WONT_DO],
                "reason": f"we said we won't do this: \u201c{said.broken}\u201d",
            }
        elif said.answers["not_built"] == "no":
            why = said.words["not_built"] or "the critic found it in the product."
            refusal = {"failed": [CRITIC], "reason": f"Ally already has this: {why}"}
        elif triage.bug and not asked_for:
            refusal = {
                "failed": [WONT_DO],
                "reason": f"This is only a bug fix, for Bug Hunter: {triage.bug}",
            }
        elif triage.internal and not asked_for:
            refusal = {
                "failed": [WONT_DO],
                "reason": f"This is a decision for the team, not a change to the "
                f"product: {triage.internal}",
            }
        elif same and not same["key"] and not asked_for:
            refusal = {"failed": [WONT_DO], "reason": same_said}
        else:
            refusal = None
        run.step(
            f"critic:{key}",
            "dropped" if refusal else "passed",
            started,
            cost_usd=round(out.cost_usd, 4),
            model=out.model,
            reason=refusal["reason"] if refusal else " ".join(wants)[:300] or None,
        )
        if refusal:
            return {**verdict, "passed": False, "critic_asked": wants, **refusal}
        return {
            **verdict,
            "doubts": doubts,
            # Settled in `report`, once it is known whether that one passed.
            **(
                {"same_as": {"key": same["key"], "reason": same_said}}
                if same and same["key"] and not asked_for
                else {}
            ),
            "critic_asked": wants,
            "critic": {
                "model": out.model,
                **said.kept,
                "open": wants,
                "doubted": said.answers["believable"] not in HOLDS
                or bool(said.stops or triage.weak_result),
            },
        }

    def report(state: SubagentState) -> Dict[str, Any]:
        verdicts = dict(state.get("verdicts") or {})
        repeats = one_per_cause(verdicts)
        for k, v in repeats.items():
            run.step(f"cause:{k}", "dropped", time.monotonic(), reason=v["reason"])
        verdicts.update(repeats)
        lines: List[str] = [
            f"- {k}: " + ("passed" if v["passed"] else f"dropped ({v['reason']})")
            for k, v in verdicts.items()
        ]
        text = "Reviewed:\n" + "\n".join(lines) if lines else "Nothing to review."
        return {
            "messages": [AIMessage(content=text)],
            **({"verdicts": repeats} if repeats else {}),
        }

    one = StateGraph(ReviewState, output_schema=ReviewOut)
    # A step that keeps failing costs only its idea.
    failing = not_judged(run, "review_one", goto=END)
    for name, step in (
        ("tidy", tidy_up),
        ("duplicates", find_duplicates),
        ("check", check),
        ("figure", find_figure),
        ("judge", judge_it),
        ("settle", settle),
        ("non_goal", non_goal),
        ("ask", ask_person),
        ("done", done),
    ):
        one.add_node(name, step, retry_policy=RETRY, error_handler=failing)

    def not_rewritten(state: ReviewState, error: NodeError) -> Command:
        """The one try is used up: the draft goes on as it was."""
        if not transient(error.error):
            return failing(state, error)
        return Command(goto=after_rewrite(state))

    one.add_node("rewrite", write_again, error_handler=not_rewritten)
    one.add_edge(START, "tidy")
    one.add_conditional_edges("tidy", after_tidy)
    one.add_conditional_edges("rewrite", after_rewrite)
    one.add_edge("duplicates", "check")
    one.add_conditional_edges("check", after_check)
    one.add_edge("figure", "judge")
    one.add_conditional_edges("judge", after_judge)
    one.add_conditional_edges("settle", after_settle)
    one.add_conditional_edges("non_goal", after_non_goal)
    one.add_edge("ask", "done")
    one.add_edge("done", END)

    g = StateGraph(SubagentState)
    g.add_node(
        "review_one", one.compile(name="review_one"), error_handler=not_judged(run)
    )
    g.add_node("report", report, defer=True)
    g.add_conditional_edges(START, plan, ["review_one", "report"])
    g.add_edge("review_one", "report")
    g.add_edge("report", END)
    return g.compile(name="product_hub_reviewer")
