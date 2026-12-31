"""Pieces 8 and 9 (12-18): the goal spec, the three buckets and one-card candidates.

After the Hub agent has grouped and researched the week's signals, code turns its
themes into about 15-20 candidates for the product owner to react to:

1. **Classify** (a decision model, one request per theme): which strategy lane, if
   any, the theme directly serves, and whether it asks for work a decided non-goal
   rules out. The model only answers; code applies every threshold.
2. **Filter**: a non-goal theme is dropped and logged, never proposed. A theme already
   drafted, or rejected without evidence from a new source, is not proposed again.
   The owner's confirmed moves (`theme_buckets`) win over the model: `out` drops it.
3. **Bucket**: over the bar and under a lane = `lane`; over the bar with no lane =
   `emerging`; under the bar but new (never watched before), from a source the run
   rarely hears from, or about an open Strategy question = `wildcard`.
4. **Rank** inside each bucket by the source weights, the people behind it and how
   recent it is; **select** by the bucket shares (largest remainder). An empty
   bucket is never padded: its places go to the next best themes of any bucket.
5. **Write the cards**: code counts the evidence line and sets the labels; one model
   call writes each card's "why it matters" and size in plain words (on failure, code
   falls back to the theme's problem and its counts).

Bucket, lane and score are stored for learning and the run report, never shown to
the owner (the design's "From draft to decision").
"""

from __future__ import annotations

import asyncio
import json
import math
import time
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Sequence, Tuple

from app.core.llm import decision as dm
from app.core.llm_usage.emitter import emit_llm_usage
from app.core.product_hub.generator.decisions import BUG_HELD
from app.core.product_hub.generator.researcher import read_tools
from app.core.product_hub.generator.runtime import FEATURE, NOT_GOOD, USAGE_TASK, HubRun
from app.core.product_hub.generator.signals import (
    CONTEXT_SOURCES,
    PERSON,
    SIZING_SOURCES,
    WAITS,
    bar_counts,
    is_person_note,
    is_plan,
    rests_on_a_plan,
    rests_on_one_note,
    source_of,
)

TASK_ID = "product-hub-generator-decisions"
BUCKETS = ("lane", "emerging", "wildcard")
#: A theme serves a lane when the model picks it at this probability or more.
LANE_MIN = 0.5
#: A theme is dropped as a non-goal at this P(yes) or more.
NON_GOAL_MIN = 0.6
#: A source with this many signals or fewer in the run counts as rarely heard from.
RARE_SOURCE_MAX = 2
#: A theme whose newest signal is this recent ranks a little higher.
RECENT_DAYS = 14
#: Signals of a theme shown to the decision model and the card writer.
STATE_SIGNALS = 5
CARD_SIGNALS = 8
SIGNAL_CHARS = 300
CONCURRENCY = 8
#: Memory statuses never proposed again (a rejected one only with a new source).
DONE_STATUSES = ("drafted",)
OUTSIDE_STRATEGY = "Outside current strategy"
NOBODY_RAISED = "No one on the team has raised this yet"
#: 12-23: nothing else points the same way yet (a saved plan meets the bar alone).
ONE_PLAN = "From one saved plan"
#: 12-28: the same, for a note.
ONE_PERSON = "From one person"

#: How a source's signals read in the evidence line: (one, many).
SOURCE_NOUNS: Dict[str, Tuple[str, str]] = {
    PERSON: ("note", "notes"),
    "pm_agent": ("PM Agent finding", "PM Agent findings"),
    "bug_hunter": ("Bug Hunter finding", "Bug Hunter findings"),
    "ux_signals": ("UX signal", "UX signals"),
    "issue_reports": ("issue report", "issue reports"),
    "web": ("web source", "web sources"),
    "strategy_questions": ("open Strategy question", "open Strategy questions"),
    "shipped": ("shipped change", "shipped changes"),
    "draft_answers": ("answer to a draft question", "answers to draft questions"),
    "hub_questions": ("question asked in the Hub", "questions asked in the Hub"),
    "quality_judges": ("quality finding", "quality findings"),
    "org_usage": ("usage figure", "usage figures"),
    "ai_costs": ("AI cost figure", "AI cost figures"),
    "unused_code": ("unused code report", "unused code reports"),
    "watch_list": ("change outside Ally", "changes outside Ally"),
    "analytics": ("Analytics figure", "Analytics figures"),
    "codebase": ("look at the code or docs", "looks at the code or docs"),
    "context_library": ("Context Library item", "Context Library items"),
}


@dataclass
class Classified:
    lane_id: Optional[str] = None
    lane_p: float = 0.0
    non_goal_id: Optional[str] = None
    non_goal_p: float = 0.0
    #: False when the decision model could not answer (no key, failed, budget).
    checked: bool = False
    error: Optional[str] = None


def theme_signals(state: Dict[str, Any], key: str) -> Dict[str, Dict[str, Any]]:
    theme = (state.get("themes") or {})[key]
    out = dict(theme.get("signals") or {})
    for f in (state.get("findings") or {}).get(key) or []:
        out.setdefault(f["ref"], f)
    return out


def _text(s: Dict[str, Any]) -> str:
    return str(s.get("text") or s.get("quote") or "").strip()


def theme_state(theme: Dict[str, Any], signals: Dict[str, Dict[str, Any]]) -> str:
    lines = [f"Theme: {theme['title']}. {theme.get('problem') or ''}".strip()]
    for s in list(signals.values())[:STATE_SIGNALS]:
        lines.append(f"- {_text(s)[:SIGNAL_CHARS]}")
    return "\n".join(lines)


def lane_question(lanes: Sequence[Any]) -> dm.Choice:
    criteria = {f"l{i}": lane.statement[:400] for i, lane in enumerate(lanes)}
    criteria["none"] = (
        "None of these: the theme only touches a lane's area loosely, or serves "
        "something the strategy does not name."
    )
    return dm.Choice(
        instructions=(
            "Which of Ally's strategy statements would working on this theme directly "
            "serve? Pick none when the link is loose."
        ),
        criteria=criteria,
    )


def non_goal_question(statement: str) -> dm.Noul:
    return dm.Noul(
        instructions=(
            "Does this theme ask for work that this decision of Ally's rules out? "
            f'Decision: "{statement[:400]}"'
        ),
        true="Doing the theme's work would go against the decision.",
        false="The theme's work is allowed by the decision, or unrelated to it.",
    )


def _book(run: HubRun, d: dm.Decision, role: str) -> None:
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


async def classify_one(
    run: HubRun, state_text: str, lanes: Sequence[Any], non_goals: Sequence[Any]
) -> Classified:
    questions: Dict[str, dm.Question] = {}
    if lanes:
        questions["lane"] = lane_question(lanes[: dm.MAX_QUESTIONS])
    for i, g in enumerate(non_goals[: dm.MAX_QUESTIONS - len(questions)]):
        questions[f"ng{i}"] = non_goal_question(g.statement)
    if not questions:
        return Classified(checked=True)
    if run.guard.remaining_usd <= 0.0001:
        return Classified(error="budget")
    try:
        d = await dm.decide(state_text, questions)
    except dm.DecisionError as e:
        return Classified(error=str(e)[:160])
    _book(run, d, "classify")
    out = Classified(checked=True)
    lane = d.answers.get("lane")
    if lane and lane.choice and lane.choice != "none":
        i = int(lane.choice[1:])
        out.lane_p = lane.probabilities.get(lane.choice, lane.value)
        if out.lane_p >= LANE_MIN and i < len(lanes):
            out.lane_id = lanes[i].id
    for i, g in enumerate(non_goals):
        a = d.answers.get(f"ng{i}")
        if a and a.yes > out.non_goal_p:
            out.non_goal_p = a.yes
            if a.yes >= NON_GOAL_MIN:
                out.non_goal_id = g.id
    return out


def _parse_time(value: Any) -> Optional[datetime]:
    try:
        t = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return t if t.tzinfo else t.replace(tzinfo=timezone.utc)


def rank_score(
    signals: Dict[str, Dict[str, Any]],
    weights: Dict[str, float],
    now: Optional[datetime] = None,
) -> float:
    """Each signal counts its source's weight (a person's notes count once); each
    distinct person adds half a point; a signal from the last two weeks adds one."""
    now = now or datetime.now(timezone.utc)
    seen_people: set = set()
    score = 0.0
    for s in signals.values():
        source = s.get("source") or ""
        if is_person_note(s):
            who = s.get("authorUserId") or s["ref"]
            if who in seen_people:
                continue
            seen_people.add(who)
            score += 0.5
        score += float(weights.get(source, 1.0))
    newest = max(
        (t for t in (_parse_time(s.get("seenAt")) for s in signals.values()) if t),
        default=None,
    )
    if newest and (now - newest).days <= RECENT_DAYS:
        score += 1.0
    return round(score, 3)


def quotas(n: int, shares: Dict[str, float]) -> Dict[str, int]:
    """Largest remainder: 20 at 60/30/10 is 12/6/2, and the places always add to n
    (a tie goes to the bucket listed first)."""
    total = sum(max(0.0, v) for v in shares.values()) or 1.0
    exact = {b: n * max(0.0, shares.get(b, 0.0)) / total for b in BUCKETS}
    out = {b: math.floor(v) for b, v in exact.items()}
    left = n - sum(out.values())
    for b in sorted(BUCKETS, key=lambda b: -(exact[b] - out[b]))[:left]:
        out[b] += 1
    return out


def select(
    pools: Dict[str, List[Tuple[float, str]]], n: int, shares: Dict[str, float]
) -> List[Tuple[str, str]]:
    """(bucket, theme key) in the order chosen: each bucket's best up to its quota,
    then the next best of any bucket for places a bucket could not fill. Never more
    than there are themes."""
    q = quotas(n, shares)
    ranked = {
        b: sorted(pools.get(b) or [], key=lambda x: (-x[0], x[1])) for b in BUCKETS
    }
    chosen: List[Tuple[str, str]] = []
    for b in BUCKETS:
        chosen.extend((b, k) for _, k in ranked[b][: q[b]])
    rest = sorted(
        ((score, b, k) for b in BUCKETS for score, k in ranked[b][q[b] :]),
        key=lambda x: (-x[0], x[2]),
    )
    for _, b, k in rest[: max(0, n - len(chosen))]:
        chosen.append((b, k))
    return chosen


def evidence_line(signals: Dict[str, Dict[str, Any]]) -> str:
    """ "3 notes from 3 people, 12 issue reports", counted in code."""
    written = [s for s in signals.values() if is_person_note(s) and not is_plan(s)]
    people = {s.get("authorUserId") or s["ref"] for s in written}
    notes = len(written)
    plans = sum(1 for s in signals.values() if is_plan(s))
    by_source = Counter(
        s.get("source") or "" for s in signals.values() if not is_person_note(s)
    )
    parts = []
    if plans:
        parts.append(f"{plans} saved plan{'s' if plans != 1 else ''}")
    if notes:
        parts.append(
            f"{notes} note{'s' if notes != 1 else ''} from {len(people)} "
            f"{'people' if len(people) != 1 else 'person'}"
        )
    for source, count in by_source.most_common():
        one, many = SOURCE_NOUNS.get(source, (source.replace("_", " "),) * 2)
        parts.append(f"{count} {one if count == 1 else many}")
    return ", ".join(parts)


def allowed_again(
    old: Dict[str, Any], signals: Dict[str, Dict[str, Any]]
) -> Optional[str]:
    """None when the theme may be proposed, else why not."""
    status = old.get("status")
    if status in DONE_STATUSES:
        return "already drafted"
    if status == "rejected":
        before = set(old.get("sources") or [])
        now = {s.get("source") for s in signals.values()}
        if not (now - before - SIZING_SOURCES - CONTEXT_SOURCES):
            return "rejected before, and no evidence from a new source"
    return None


CARD_SCHEMA = {
    "type": "object",
    "properties": {
        "cards": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "themeKey": {"type": "string"},
                    "why": {
                        "type": "string",
                        "description": "Why it matters, one plain sentence",
                    },
                    "size": {
                        "type": "string",
                        "description": "How big it is, a short phrase from the signals",
                    },
                    "title": {
                        "type": "string",
                        "description": (
                            "Only for a theme with needsTitle: the problem in at most "
                            "10 plain words, never the signal's own text or tags"
                        ),
                    },
                    "problem": {
                        "type": "string",
                        "description": (
                            "Only for a theme with needsTitle: who has the problem "
                            "and what it costs them, in one plain sentence"
                        ),
                    },
                },
                "required": ["themeKey", "why", "size"],
            },
        }
    },
    "required": ["cards"],
}


#: 12-23: asked only when Settings' definitions came with the run.
FITS_ASK = (
    "\n\nFor each theme also give fits: by the definitions, could it become a good "
    "opportunity, neither too big nor too small? Say no only when a definition plainly "
    "rules it out; missing details are not a no. For a no, whyNot is one plain "
    "sentence saying what shows it; otherwise leave it empty."
)


def card_schema(fits: bool) -> Dict[str, Any]:
    if not fits:
        return CARD_SCHEMA
    one = CARD_SCHEMA["properties"]["cards"]["items"]
    item = {
        **one,
        "properties": {
            **one["properties"],
            "fits": {"type": "string", "enum": ["yes", "no"]},
            "whyNot": {"type": "string"},
        },
        "required": [*one["required"], "fits", "whyNot"],
    }
    return {
        **CARD_SCHEMA,
        "properties": {"cards": {"type": "array", "items": item}},
    }


async def write_cards(
    run: HubRun, items: List[Dict[str, Any]]
) -> Dict[str, Dict[str, str]]:
    """themeKey -> {why, size, unfit}: one call for all of them; {} on failure."""
    if not items:
        return {}
    started = time.monotonic()
    role = run.roles["carder"].model_copy(
        update={
            "answer_schema": card_schema(bool(run.request.definitions)),
            "schema_name": "submit_cards",
        }
    )
    out = await run.guard.structured(
        "carder",
        role,
        "Write the cards."
        + (FITS_ASK if run.request.definitions else "")
        + "\n\n"
        + json.dumps({"themes": items}, ensure_ascii=False),
    )
    if out.status == "budget":
        run.stopped_for_budget = True
    run.step(
        "cards",
        out.status,
        started,
        cost_usd=round(out.cost_usd, 4),
        model=out.model,
        error=out.error,
    )
    if out.status != "ok" or not out.value:
        return {}
    keys = {i["themeKey"] for i in items}
    return {
        str(c.get("themeKey")): {
            "why": str(c.get("why") or "").strip()[:300],
            "size": str(c.get("size") or "").strip()[:160],
            "title": str(c.get("title") or "").strip()[:120],
            "problem": str(c.get("problem") or "").strip()[:300],
            "unfit": (
                str(c.get("whyNot") or "").strip()[:300]
                if str(c.get("fits")) == "no"
                else ""
            ),
        }
        for c in out.value.get("cards") or []
        if isinstance(c, dict) and c.get("themeKey") in keys
    }


def not_a_problem(signals: Sequence[Dict[str, Any]]) -> Optional[str]:
    """Why a theme is no opportunity whatever it is called (12-23, live: 4 of 5 cards
    were open Strategy questions, and one was a change already shipped). A Strategy
    question is the team's own decision and has its own page; it may back a theme
    that rests mostly on something else, never be one."""
    counted = [s for s in signals if s.get("source") not in CONTEXT_SOURCES]
    of = Counter(str(s.get("source") or "") for s in counted)
    if 2 * of["strategy_questions"] >= len(counted) > 0:
        return "mostly open Strategy questions: they are answered on Strategy"
    if of["shipped"] == len(counted) > 0:
        return "already shipped, and nothing says a problem is left"
    return None


def waits(
    run: HubRun,
    key: str,
    signals: Dict[str, Dict[str, Any]],
    memory_themes: Dict[str, Dict[str, Any]],
) -> Optional[str]:
    """12-28: a theme one person raised is proposed once, and only after it was looked
    into. Without a new note its card is not written again: the first one holds what
    the research found, and this run would replace it with less."""
    if not rests_on_one_note(list(signals.values()), run.request.evidence_bar):
        return None
    notes = {s["noteId"] for s in signals.values() if s.get("noteId")}
    proposed = {
        n
        for t in memory_themes.values()
        if t.get("status") == "candidate"
        for n in t.get("noteIds") or []
    }
    if notes <= proposed:
        return f"{WAITS}: it was proposed already"
    if (
        read_tools(run)
        and key not in run.researched
        and not notes <= run.researched_notes
    ):
        return f"{WAITS}: not looked into yet"
    return None


def raw_title(theme: Dict[str, Any], signals: Dict[str, Dict[str, Any]]) -> bool:
    """Whether code named the theme from a signal's own words (`grouping.py`), which
    is no title for a card a product owner reads."""
    title = str(theme.get("title") or "")
    return any(_text(s)[:80] == title for s in signals.values())


async def propose(
    run: HubRun, state: Dict[str, Any], memory_themes: Dict[str, Dict[str, Any]]
) -> Dict[str, Any]:
    """The run's candidates, in the order chosen, plus what was left out and why."""
    req = run.request
    started = time.monotonic()
    themes: Dict[str, Any] = state.get("themes") or {}
    lanes = list(req.goal_spec.lanes)
    non_goals = list(req.goal_spec.non_goals)
    lane_words = {lane.id: lane.statement for lane in lanes}
    input_sources = Counter(s.source for s in req.signals) + Counter(
        source_of(n.source) for n in req.notes
    )
    left_out: List[Dict[str, str]] = []
    eligible: Dict[str, Dict[str, Dict[str, Any]]] = {}
    for key, t in themes.items():
        signals = theme_signals(state, key)
        why_not = None
        if t.get("missing") == BUG_HELD:
            why_not = BUG_HELD
        elif req.theme_buckets.get(key) == "out":
            why_not = "the product owner moved this theme out of the batch"
        else:
            why_not = not_a_problem(list(signals.values())) or allowed_again(
                memory_themes.get(key) or {}, signals
            )
            why_not = why_not or waits(run, key, signals, memory_themes)
        if why_not:
            left_out.append({"themeKey": key, "reason": why_not})
            continue
        eligible[key] = signals

    sem = asyncio.Semaphore(CONCURRENCY)

    async def one(key: str) -> Tuple[str, Classified]:
        async with sem:
            return key, await classify_one(
                run, theme_state(themes[key], eligible[key]), lanes, non_goals
            )

    classified = dict(await asyncio.gather(*(one(k) for k in eligible)))
    pools: Dict[str, List[Tuple[float, str]]] = {b: [] for b in BUCKETS}
    info: Dict[str, Dict[str, Any]] = {}
    for key, signals in eligible.items():
        t = themes[key]
        c = classified[key]
        if c.non_goal_id:
            left_out.append(
                {"themeKey": key, "reason": f"matches a non-goal ({c.non_goal_id})"}
            )
            continue
        forced = req.theme_buckets.get(key)
        sources = {s.get("source") for s in signals.values()}
        if t.get("meetsBar"):
            bucket = "lane" if c.lane_id else "emerging"
            if forced in ("lane", "emerging"):
                bucket = forced
        else:
            new = key not in memory_themes
            rare = any(
                input_sources.get(src or "", 0) <= RARE_SOURCE_MAX for src in sources
            )
            if not (new or rare):
                continue
            bucket = "wildcard"
        score = rank_score(signals, req.source_weights)
        pools[bucket].append((score, key))
        info[key] = {"bucket": bucket, "laneId": c.lane_id, "score": score}

    chosen = select(pools, max(0, req.max_candidates), req.bucket_shares.model_dump())
    taken = {k for _, k in chosen}
    left_out += [
        {"themeKey": k, "reason": f"{WAITS}: this run proposed enough"}
        for k in info
        if k not in taken and any(is_person_note(s) for s in eligible[k].values())
    ]
    items = []
    for bucket, key in chosen:
        t, signals = themes[key], eligible[key]
        lane_id = info[key]["laneId"]
        items.append(
            {
                "themeKey": key,
                "title": t["title"],
                "problem": t.get("problem") or "",
                "lane": lane_words.get(lane_id) if lane_id else None,
                "evidence": evidence_line(signals),
                "signals": [
                    _text(s)[:SIGNAL_CHARS]
                    for s in list(signals.values())[:CARD_SIGNALS]
                ],
                **({"needsTitle": True} if raw_title(t, signals) else {}),
            }
        )
    cards = await write_cards(run, items)
    candidates = []
    unfit: Dict[str, str] = {}
    for (bucket, key), item in zip(chosen, items):
        signals = eligible[key]
        counts = bar_counts(list(signals.values()))
        card = cards.get(key) or {}
        if card.get("unfit"):
            # Found by the agent, not good enough yet: not proposed, still watched.
            unfit[key] = card["unfit"]
            left_out.append({"themeKey": key, "reason": f"{NOT_GOOD}: {unfit[key]}"})
            continue
        labels = []
        if bucket != "lane":
            labels.append(OUTSIDE_STRATEGY)
        if counts["personNotes"] == 0:
            labels.append(NOBODY_RAISED)
        if rests_on_a_plan(list(signals.values()), req.evidence_bar):
            labels.append(ONE_PLAN)
        elif rests_on_one_note(list(signals.values()), req.evidence_bar):
            labels.append(ONE_PERSON)
        candidates.append(
            {
                "themeKey": key,
                "title": (item.get("needsTitle") and card.get("title"))
                or item["title"],
                "problem": (item.get("needsTitle") and card.get("problem"))
                or item["problem"],
                "why": card.get("why") or item["problem"],
                "size": card.get("size") or item["evidence"],
                "evidence": item["evidence"],
                "labels": labels,
                "bucket": bucket,
                "laneId": info[key]["laneId"] if bucket == "lane" else None,
                "score": info[key]["score"],
                "signals": list(signals.values()),
            }
        )
    run.step(
        "candidates",
        "done",
        started,
        chosen=len(candidates),
        unchecked=sum(1 for c in classified.values() if not c.checked),
        byBucket=dict(Counter(b for b, _ in chosen)),
    )
    return {
        "candidates": candidates,
        "leftOut": left_out,
        "unfit": unfit,
        "buckets": {
            k: {**v, "chosen": any(k == c["themeKey"] for c in candidates)}
            for k, v in info.items()
        },
        "unchecked": [k for k, c in classified.items() if not c.checked],
    }
