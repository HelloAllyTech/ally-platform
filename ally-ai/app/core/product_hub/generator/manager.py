"""The product manager (01-01): strategy, then goals, then what to work on.

`plan(run)` works from the top down, before any proposal is written:

1. **Strategy**: the owner's decided statements and measures as one coherent strategy
   with at most `GOALS_MAX` measured goals. Written once, read by an independent critic,
   mended once. Only measures ally-be sent can be goals; contradictions become questions
   for the owner, never silent choices.
2. **Goal reviews**, side by side: one agent per goal with every research desk. It
   breaks the number into steps, finds the weakest one, asks why, and names
   opportunities with their arithmetic.
3. **Choice**: which opportunities are worth a session now, as one plan, and what the
   reviews teach about the strategy.

Each chosen opportunity is one PRD session's start (`session.py`), with the facts found
here as its signals. Facts are held to the desks' rule: a ref the tool returned in this
run, in the tool's own words.
"""

from __future__ import annotations

import asyncio
import json
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from app.core.product_hub.generator.desks import ask_desk, desks_of
from app.core.product_hub.generator.manager_skills import (
    CHOICE_SCHEMA,
    CHOICE_SYSTEM,
    COHERENCE_SCHEMA,
    COHERENCE_SYSTEM,
    GOAL_SYSTEM,
    GOALS_MAX,
    OPPORTUNITIES_PER_GOAL,
    REVIEW_FIELDS,
    STRATEGY_SCHEMA,
    STRATEGY_SYSTEM,
)
from app.core.product_hub.generator.one_page import whole
from app.core.product_hub.generator.runtime import HubRun
from app.core.product_hub.generator.session import (
    Session,
    agent_tool,
    research_tool,
    run_agent,
    think,
)
from app.core.product_hub.generator.signals import bar_counts, note_signal

#: A goal review may not end before it asked these, when they are there.
ASK_FIRST = ("analytics", "web")
OUR_PRODUCT = ("manual", "wiki", "code")
REVIEW_SHOWN = (
    "goal",
    "today",
    "steps",
    "weakest",
    "causes",
    "repairs",
    "unknown",
)
TASKS_MAX = 5
#: Asked of the code about every opportunity before one is chosen. Two of the first four
#: live ones were built already, and a session each found that out (01-01).
THERE_ASK = (
    "Which parts of this exist already, for whom, since when, what happens in them "
    "step by step, and which switch turns each on? {way}"
)
THERE_CHARS = 400
PEOPLE_SHOWN = 80
REVIEW_TOKENS = 9000
STRATEGY_TOKENS = 12000
#: The facts a chosen opportunity brings into its session, at most.
FACTS_HANDED_ON = 30

#: What a card of ally-be's gate has room for (`generator.constants.ts`).
TITLE_CHARS, PROBLEM_CHARS, WHY_CHARS, SIZE_CHARS = 120, 600, 300, 160
OPPORTUNITY_PARTS = (
    "who",
    "need",
    "cause",
    "way",
    "effect",
    "effort",
    "riskiest",
    "against",
)
OPPORTUNITY_CHARS = 1500
NOTE_CHARS = 400


def today() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def measures_of(run: HubRun) -> List[Dict[str, Any]]:
    return [m.model_dump(by_alias=True) for m in run.request.metrics]


def tried_of(run: HubRun, goal: Optional[str] = None) -> Dict[str, Any]:
    """What earlier plans chose (for this goal), and what became of it."""
    told = run.request.manage.tried if run.request.manage else []
    told = [t for t in told if goal is None or t.get("goal") == goal]
    shown = [{k: v for k, v in t.items() if k != "goal"} for t in told]
    return {"tried": shown} if shown else {}


def spoken(value: Any, names: Dict[str, str], pattern: str) -> Any:
    """The same with what only the model sees (an id, a place in a list) said in words:
    the owner reads it on Strategy › Plan."""
    if isinstance(value, str):
        return re.sub(
            pattern,
            lambda m: f"“{names[m[1]][:90]}”" if m[1] in names else m[0],
            value,
        )
    if isinstance(value, list):
        return [spoken(v, names, pattern) for v in value]
    if isinstance(value, dict):
        return {
            k: v if k == "statementIds" else spoken(v, names, pattern)
            for k, v in value.items()
        }
    return value


def clean_strategy(
    value: Dict[str, Any], measures: Dict[str, Dict[str, Any]], statements: List[Any]
) -> Optional[Dict[str, Any]]:
    """The strategy with real measures as goals, at most one of them not counted yet,
    and real statements in its conflicts; None when no goal is left."""
    goals, seen = [], set()
    for g in value.get("goals") or []:
        m = measures.get(str(g.get("measureId") or ""))
        if not m or m["id"] in seen:
            continue
        seen.add(m["id"])
        uncounted = m.get("value") is None
        if uncounted and any(x["measure"].get("value") is None for x in goals):
            continue
        goals.append({**g, "measure": m})
    if not goals:
        return None
    ids = {s["id"] for s in statements}
    conflicts = [
        {**c, "statementIds": [i for i in c.get("statementIds") or [] if i in ids]}
        for c in value.get("conflicts") or []
    ]
    said = {str(s["id"]): str(s.get("says") or s["id"]) for s in statements}
    return spoken(
        {
            **value,
            "goals": goals[:GOALS_MAX],
            "conflicts": [c for c in conflicts if len(c["statementIds"]) >= 2],
        },
        said,
        r"\b(s\d+)\b",
    )


async def set_strategy(
    run: HubRun,
    statements: List[Dict[str, Any]],
    last: Optional[Dict[str, Any]] = None,
    learned: Optional[List[Any]] = None,
) -> Optional[Dict[str, Any]]:
    measures = {m["id"]: m for m in measures_of(run)}
    body: Dict[str, Any] = {
        "today": today(),
        "statements": statements,
        "measures": list(measures.values()),
        **({"last": last} if last else {}),
        **({"learned": learned} if learned else {}),
    }

    async def write(more: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        value = await think(
            run,
            "manager:strategy",
            "drafter",
            STRATEGY_SYSTEM,
            "submit_strategy",
            STRATEGY_SCHEMA,
            "Write the strategy the team works from now.",
            {**body, **more},
            "high",
            STRATEGY_TOKENS,
        )
        return clean_strategy(value, measures, statements) if value else None

    first = await write({})
    if not first:
        return None
    read = await think(
        run,
        "manager:coherence",
        "critic",
        COHERENCE_SYSTEM,
        "submit_reading",
        COHERENCE_SCHEMA,
        "Is this a good strategy?",
        {**body, "strategy": first},
        None,
    )
    if read.get("good") == "no" and read.get("fix"):
        again = await write({"lastVersion": first, "whatMustChange": read["fix"]})
        return {**(again or first), "read": read}
    return {**first, "read": read}


def shown_strategy(s: Dict[str, Any]) -> Dict[str, Any]:
    """The strategy as the people who work from it read it."""
    return {
        "challenge": s["challenge"],
        "approach": s["approach"],
        "goals": [
            {"goal": g["measure"]["name"], "why": g["why"], "leadsTo": g["leadsTo"]}
            for g in s["goals"]
        ],
        "limits": s.get("limits") or [],
        "notNow": s.get("notNow") or [],
    }


def _missing(s: Session) -> List[str]:
    """What a review still has to ask; a second look at the weakest step among it, once
    the numbers can be had at all."""
    desks = desks_of(s.run)
    counts = [x for x in s.log if x["what"] == "research:analytics"]
    if len(counts) == 1 and any(a["found"] != "no" for a in counts[0]["answers"]):
        return ["analytics, about the weakest step alone: who gets past it, who not"]
    out = [d for d in ASK_FIRST if d in desks and d not in s.asked]
    inside = [d for d in OUR_PRODUCT if d in desks]
    if inside and not s.asked & set(inside):
        out.append(f"one of {', '.join(inside)}")
    return out


async def review_goal(
    run: HubRun,
    goal: Dict[str, Any],
    strategy: Dict[str, Any],
    people: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """One goal's review: {goal, today, steps, weakest, causes, opportunities, ...}."""
    m = goal["measure"]
    key = f"goal-{m['id'][:8]}"
    s = Session(
        run=run,
        key=key,
        theme={"title": f"The goal '{m['name']}'", "problem": m.get("how") or ""},
        signals={},
        near=[],
        write=_never,
        review=_never,
        started_usd=run.guard.spent_usd,
    )
    review: Dict[str, Any] = {}

    async def submit(**value: Any) -> str:
        missing = _missing(s)
        if missing and s.send_back("review"):
            return s.reply({"error": "Too early.", "askFirst": missing})
        kept = []
        for o in value.get("opportunities") or []:
            o = o if isinstance(o, dict) else {}
            refs = [r for r in o.get("refs") or [] if r in s.signals]
            if o.get("title") and refs:
                kept.append({**o, "refs": refs})
        if not kept and s.send_back("no_opportunity"):
            error = "No opportunity has a ref that a desk returned. Name them exactly."
            return s.reply({"error": error, "refs": list(s.signals)})
        review.update({**value, "opportunities": kept[:OPPORTUNITIES_PER_GOAL]})
        s.done = True
        s.note("review", weakest=str(value.get("weakest") or "")[:500])
        return s.reply({"ok": True})

    async with run.session_slots:
        broke = await run_agent(
            s,
            f"review:{key}",
            GOAL_SYSTEM,
            [
                research_tool(s),
                agent_tool(
                    "submit_review",
                    "Hand in the review. Ends your work.",
                    submit,
                    **REVIEW_FIELDS,
                ),
            ],
            "Review this goal.\n\n"
            + json.dumps(
                {
                    "goal": {k: v for k, v in m.items() if v not in (None, "")},
                    "whyItMatters": goal["why"],
                    "today": today(),
                    "strategy": shown_strategy(strategy),
                    "people": [
                        {"n": n, **p} for n, p in enumerate(people[:PEOPLE_SHOWN], 1)
                    ],
                    "waiting": [
                        {"title": w.title, "about": w.summary}
                        for w in run.request.waiting_prds
                    ][:20],
                    **tried_of(run, m["id"]),
                },
                ensure_ascii=False,
            ),
            REVIEW_TOKENS,
        )
    return {
        "goal": {"id": m["id"], "name": m["name"]},
        **review,
        "signals": s.signals,
        "log": s.log,
        **({"broke": broke or "no review"} if not review else {}),
    }


async def _never(*_: Any, **__: Any) -> Any:
    raise RuntimeError("a goal review writes no proposal")


async def _there(run: HubRun, o: Dict[str, Any]) -> str:
    """What the code says exists of an opportunity already; "" when it can't say."""
    desks = desks_of(run)
    if "code" not in desks:
        return ""
    way = str(o.get("way") or o.get("title"))[:THERE_CHARS]
    who = str(o.get("who") or "")[:THERE_CHARS]
    key, frame = f"there-{_slug(str(o.get('title')))}", f"Who it is for: {who}"
    said = await ask_desk(
        run, key, "code", desks["code"], [THERE_ASK.format(way=way)], frame
    )
    return " ".join(a["answer"] for a in said if a["found"] != "no")[:800]


async def choose(
    run: HubRun, strategy: Dict[str, Any], reviews: List[Dict[str, Any]], room: int
) -> Dict[str, Any]:
    """What to work on now: {plan, judged, chosen, learned}; each chosen one carries
    its opportunity, its goal and the facts behind it."""
    numbered: List[Tuple[Dict[str, Any], Dict[str, Any]]] = [
        (r, o) for r in reviews for o in r.get("opportunities") or []
    ]
    if not numbered:
        return {"plan": "", "judged": [], "chosen": [], "tasks": [], "learned": []}
    there = await asyncio.gather(*(_there(run, o) for _, o in numbered))
    value = await think(
        run,
        "manager:choice",
        "drafter",
        CHOICE_SYSTEM,
        "submit_choice",
        CHOICE_SCHEMA,
        "What does the team work on next?",
        {
            "strategy": shown_strategy(strategy),
            "measures": [g["measure"] for g in strategy["goals"]],
            "room": room,
            "reviews": [{k: r.get(k) for k in REVIEW_SHOWN} for r in reviews],
            "opportunities": [
                {
                    "number": i,
                    "goal": r["goal"]["name"],
                    **o,
                    "alreadyThere": there[i - 1] or "the code desk could not say",
                }
                for i, (r, o) in enumerate(numbered, 1)
            ],
            "waiting": [
                {"title": w.title, "about": w.summary} for w in run.request.waiting_prds
            ][:20],
            **tried_of(run),
        },
        "high",
        REVIEW_TOKENS,
    )
    titles = {str(i): str(o.get("title")) for i, (_, o) in enumerate(numbered, 1)}
    value = spoken(value, titles, r"(?i)\bopportunity #?(\d+)\b")
    chosen, seen = [], set()
    for c in value.get("chosen") or []:
        n = c.get("opportunity")
        if not isinstance(n, int) or not 1 <= n <= len(numbered) or n in seen:
            continue
        seen.add(n)
        r, o = numbered[n - 1]
        chosen.append({**c, "goal": r["goal"], "what": o, "facts": facts_for(r, o)})
    return {
        "plan": value.get("plan") or "",
        "judged": value.get("judged") or [],
        "chosen": chosen[:room],
        "tasks": (value.get("tasks") or [])[:TASKS_MAX],
        "learned": value.get("learned") or [],
    }


def facts_for(review: Dict[str, Any], o: Dict[str, Any]) -> List[Dict[str, Any]]:
    """The facts an opportunity rests on, then those of the steps and the causes."""
    refs = [
        *o["refs"],
        *(r for x in review.get("steps") or [] for r in x.get("refs") or []),
        *(r for x in review.get("causes") or [] for r in x.get("refs") or []),
    ]
    known = review["signals"]
    return [known[r] for r in dict.fromkeys(refs) if r in known][:FACTS_HANDED_ON]


async def plan(
    run: HubRun,
    statements: List[Dict[str, Any]],
    people: List[Dict[str, Any]],
    room: int,
    last: Optional[Dict[str, Any]] = None,
    learned: Optional[List[Any]] = None,
) -> Dict[str, Any]:
    strategy = await set_strategy(run, statements, last, learned)
    if not strategy:
        return {"strategy": None, "reviews": [], "choice": None}
    reviews = await asyncio.gather(
        *(review_goal(run, g, strategy, people) for g in strategy["goals"])
    )
    choice = await choose(run, strategy, list(reviews), room)
    return {"strategy": strategy, "reviews": list(reviews), "choice": choice}


def _slug(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:60]


def candidate_of(c: Dict[str, Any], place: int) -> Dict[str, Any]:
    """A chosen opportunity as a candidate card, with what its session starts from."""
    o, goal = c["what"], c["goal"]
    found = len(c["facts"])
    return {
        "themeKey": f"goal-{goal['id'][:8]}-{_slug(o['title'])}",
        "title": whole(o["title"], TITLE_CHARS),
        "problem": whole(o.get("need") or o["title"], PROBLEM_CHARS),
        "why": whole(c.get("why") or o.get("need") or o["title"], WHY_CHARS),
        "size": whole(o.get("who") or "not counted", SIZE_CHARS),
        "evidence": f"{found} facts from the review of the goal “{goal['name']}”",
        "labels": [],
        "bucket": "lane",
        "laneId": None,
        # The plan's own order.
        "score": round(1 - place / 100, 2),
        "signals": c["facts"],
        "opportunity": {
            "measureId": goal["id"],
            **{k: str(o.get(k) or "")[:OPPORTUNITY_CHARS] for k in OPPORTUNITY_PARTS},
            "brief": str(c.get("brief") or "")[:OPPORTUNITY_CHARS],
            "why": str(c.get("why") or "")[:OPPORTUNITY_CHARS],
        },
    }


async def manage(run: HubRun) -> Dict[str, Any]:
    """A run that starts from the goals: its candidates, and the plan behind them."""
    asked = run.request.manage
    assert asked is not None
    # Short ids: a model copies "s12" without a slip.
    ids = {f"s{i}": s.id for i, s in enumerate(asked.statements, 1)}
    statements = [
        {
            "id": short,
            "section": s.section,
            "status": s.status,
            "says": s.says,
            "ownersOwnEdit": s.owners_own_edit,
        }
        for short, s in zip(ids, asked.statements)
    ]
    notes = [n for n in run.request.notes if n.body.strip()][:PEOPLE_SHOWN]
    people = [{"says": n.body[:NOTE_CHARS]} for n in notes]
    out = await plan(
        run, statements, people, asked.room, asked.last, asked.learned or None
    )
    strategy, choice = out["strategy"], out["choice"] or {}
    if not strategy:
        return {"candidates": [], "leftOut": [], "plan": None}
    for c in strategy["conflicts"]:
        c["statementIds"] = [ids[i] for i in c["statementIds"]]
    for c in choice.get("chosen") or []:
        # The people who asked for it: their notes are behind it, and hear of it.
        said = c["what"].get("answers") or []
        asked_for = [
            note_signal(notes[n - 1])
            for n in dict.fromkeys(said)
            if isinstance(n, int) and 1 <= n <= len(notes)
        ]
        c["facts"] = [*asked_for, *c["facts"]]
    return {
        "candidates": [
            candidate_of(c, i) for i, c in enumerate(choice.get("chosen") or [])
        ],
        "leftOut": [],
        "plan": {
            "strategy": {
                **{k: v for k, v in strategy.items() if k != "goals"},
                "goals": [
                    {
                        "measureId": g["measure"]["id"],
                        "name": g["measure"]["name"],
                        "why": g["why"],
                        "leadsTo": g["leadsTo"],
                    }
                    for g in strategy["goals"]
                ],
            },
            "reviews": [
                {
                    k: r.get(k)
                    for k in (*REVIEW_SHOWN, "opportunities", "broke")
                    if r.get(k)
                }
                for r in out["reviews"]
            ],
            **{k: choice.get(k) for k in ("plan", "judged", "tasks", "learned")},
        },
    }


def themes_of(proposal: Dict[str, Any]) -> Dict[str, Any]:
    """The chosen ones as the run's themes: what a note's page says came of it."""
    out = {}
    for c in proposal["candidates"]:
        signals = {s["ref"]: s for s in c["signals"]}
        out[c["themeKey"]] = {
            "key": c["themeKey"],
            "title": c["title"],
            "problem": c["problem"],
            "refs": list(signals),
            "signals": signals,
            "counts": bar_counts(list(signals.values())),
            "meetsBar": True,
            "missing": None,
        }
    return out
