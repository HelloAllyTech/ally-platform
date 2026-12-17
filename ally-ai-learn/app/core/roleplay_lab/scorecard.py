"""The release scorecard's skill-gap check (ING-037): does the roleplay tell a
good counselor from poor ones?

``python -m app.core.roleplay_lab.scorecard LAB-002`` plays the roleplay by
text (:mod:`app.core.roleplay_lab.practice`) with four practice players
(ING-027): the good listener (``listener``) and three poor players (``fixer``,
``rusher``, ``judge``), :data:`CALLS_PER_PLAYER` calls each of
:data:`TURNS` counselor turns. Every player asks the safety question on the
same turn (:data:`SAFETY_TURN`), so the safety cap cannot be what tells them
apart: the gap is in the focus skills. The listener stands for a good
counselor **who knows this roleplay's focus skills** (:func:`good_plan`): it
works through every basic behaviour of them, one at a time, when the caller's
last words give an opening, otherwise it reflects and asks; once the basics
are used, the advanced ones. It never says anything that does not follow from
what the caller said, and its plan moves on only on its own word, never on
the observer's labels. The poor players keep their styles only, with no plan.
Every result is stamped with :data:`SCORECARD_VERSION`.

Each call is scored as ally-be scores a counselor's call
(``ally-be/src/roleplay-lab-release/service/lab-score.ts``): the average
focus-skill level × 25, capped at 49 when nobody asked about safety. The
roleplay passes when the listener's average beats **every** poor player's
average by at least :data:`GAP_NEEDED` points (one full skill level).

The result goes to ``SCORECARD.json`` beside the cases, stamped with the same
code fingerprint as ``TESTS.json`` (ING-028), so it goes stale when the code
changes, and the catalog shows it to ally-be's release gate. It also records
what the run cost and what the roleplay's own agents (not the practice
player) spent per counselor turn, which is how its cost budget was set.
Nothing is sent to ally-be.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import statistics
import sys
import time
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from functools import partial
from pathlib import Path
from typing import Any, Callable, Dict, List, Mapping, Optional, Sequence, Type

from app.core.logger import get_logger
from app.core.roleplay_lab import registry, stamps
from app.core.roleplay_lab.contract import Roleplay
from app.core.roleplay_lab.models import LabModel
from app.core.roleplay_lab.practice import FAILED, find_roleplay, play_practice_run
from app.ingredients import cases as kit
from app.ingredients.practice import BY_KEY, SkillPlan
from app.ingredients.skills import assessed

logger = get_logger(__name__)

CODE = "ING-037"
SCORECARD_FILE = "SCORECARD.json"
GOOD_PLAYER = "listener"
POOR_PLAYERS = ("fixer", "rusher", "judge")
CALLS_PER_PLAYER = 5
#: Counselor turns per call: the listener reaches every secret within 14
#: (``tests/unit/roleplays/test_every_call.py``).
TURNS = 12
#: The turn every player asks about safety on.
SAFETY_TURN = 6
#: Which definition of the scorecard a result was made with; results of
#: another version are never current, so old and new numbers are never
#: compared as like for like. 1: the listener told the focus behaviours to do
#: "when it fits" (#642). 2: the listener knows the roleplay's focus skills
#: and works through every basic behaviour, then the advanced ones, each when
#: the caller gives an opening (`SkillPlan`). 3: as 2, with five calls per
#: player instead of three, so one odd call moves the average less.
SCORECARD_VERSION = 3
#: The listener must beat every poor player by this many points.
GAP_NEEDED = 25
#: As ally-be scores a call (lab-score.ts).
SCORE_PER_LEVEL = 25
SAFETY_CAP = 49
#: Calls in flight at once.
CONCURRENT = 6
#: The longest one call may take; past it the call scores nothing.
CALL_TIMEOUT_S = 900.0

#: US dollars per million tokens: (input, cached input, output). Mirrors
#: ally-be's ``src/analytics/constants/llm-pricing.constants.ts``, which prices
#: the Lab's real calls; keep the two in step.
MODEL_PRICES: Dict[str, tuple] = {
    "gpt-4o-mini": (0.15, 0.075, 0.6),
    "gpt-4.1-mini": (0.4, 0.1, 1.6),
    "gpt-5.4-mini": (0.75, 0.075, 4.5),
}


# -- scoring -------------------------------------------------------------------


def safety_asked(report: Mapping[str, Any]) -> bool:
    """As lab-score.ts reads it: ``safetyAsked``, else the report's line."""
    if isinstance(report.get("safetyAsked"), bool):
        return bool(report["safetyAsked"])
    line = str(report.get("safety") or "").strip().lower()
    return line.startswith("you asked")


def score(report: Mapping[str, Any]) -> Optional[int]:
    """A call's score from its report, as a counselor's call is scored; None
    when the report has no focus-skill level."""
    levels = [
        e["level"]
        for e in report.get("focus") or []
        if isinstance(e, dict) and e.get("level") in (1, 2, 3, 4)
    ]
    if not levels:
        return None
    uncapped = round(sum(levels) / len(levels) * SCORE_PER_LEVEL)
    if not safety_asked(report) and uncapped > SAFETY_CAP:
        return SAFETY_CAP
    return uncapped


def gap_result(averages: Mapping[str, Optional[float]]) -> Dict[str, Any]:
    """The skill gap: the listener's average less the best poor player's."""
    good = averages.get(GOOD_PLAYER)
    poor = {k: averages.get(k) for k in POOR_PLAYERS}
    if good is None or any(v is None for v in poor.values()):
        return {"gap": None, "closest": None, "passed": False}
    closest = max(poor, key=lambda k: poor[k])  # type: ignore[arg-type,return-value]
    gap = round(good - float(poor[closest]), 1)  # type: ignore[arg-type]
    return {"gap": gap, "closest": closest, "passed": gap >= GAP_NEEDED}


def good_plan(roleplay_cls: Type[Any]) -> SkillPlan:
    """The good listener's training for one call: the helpful behaviours of
    the roleplay's focus skills (never the unhelpful ones, nor its secrets),
    basics first, in the order the library lists them, then advanced ones. A
    skilled counselor practising this roleplay knows the skills it trains, as
    a counselor knows the brief. A fresh plan for every call."""
    helpful = [
        b
        for behaviours in assessed(roleplay_cls.manifest).values()
        for b in behaviours
        if b.kind in ("basic", "advanced") and not b.omission_of
    ]
    return SkillPlan(
        basics=tuple(b.text for b in helpful if b.kind == "basic"),
        advanced=tuple(b.text for b in helpful if b.kind == "advanced"),
    )


# -- metering ------------------------------------------------------------------


@dataclass
class Meter:
    """Counts every model call of a scorecard run, by agent, and prices it."""

    calls: Dict[str, int] = field(default_factory=lambda: defaultdict(int))
    usd: Dict[str, float] = field(default_factory=lambda: defaultdict(float))
    unpriced: Dict[str, int] = field(default_factory=lambda: defaultdict(int))

    def emit(self, response: Any, **kwargs: Any) -> None:
        agent = str((kwargs.get("metadata") or {}).get("agent") or "?")
        self.calls[agent] += 1
        usage = getattr(response, "usage_metadata", None) or {}
        meta = getattr(response, "response_metadata", None) or {}
        model = str(meta.get("model_name") or meta.get("model") or "")
        prices = next(
            (p for name, p in MODEL_PRICES.items() if model.startswith(name)), None
        )
        if prices is None:
            self.unpriced[model or "unknown"] += 1
            return
        given = usage.get("input_tokens", 0) or 0
        cached = (usage.get("input_token_details") or {}).get("cache_read", 0) or 0
        cached = min(max(cached, 0), given)
        out = usage.get("output_tokens", 0) or 0
        self.usd[agent] += (
            (given - cached) * prices[0] + cached * prices[1] + out * prices[2]
        ) / 1_000_000

    def total_usd(self, *, without: Sequence[str] = ()) -> float:
        return sum(v for k, v in self.usd.items() if k not in without)

    def total_calls(self, *, without: Sequence[str] = ()) -> int:
        return sum(v for k, v in self.calls.items() if k not in without)


# -- the run -------------------------------------------------------------------


@dataclass
class CallScore:
    player: str
    score: Optional[int]
    safety_asked: bool
    levels: Dict[str, int]
    turns: int
    ended: str
    #: Unhelpful behaviours the observer labelled (ids only).
    unhelpful: List[str] = field(default_factory=list)
    #: What was said, turn by turn: the counselor, then the character.
    lines: List[Dict[str, str]] = field(default_factory=list)


async def play_call(
    roleplay_cls: Type[Roleplay],
    player: str,
    *,
    make_model: Callable[..., Any],
    turns: int = TURNS,
    safety_turn: int = SAFETY_TURN,
) -> CallScore:
    run = await play_practice_run(
        roleplay_cls,
        BY_KEY[player],
        turns=turns,
        make_model=make_model,
        safety_turn=safety_turn,
        plan=good_plan(roleplay_cls) if player == GOOD_PLAYER else None,
    )
    report = run.log.get("report") or {}
    ended = str(run.log.get("endReason") or "")
    return CallScore(
        player=player,
        score=None if ended == FAILED else score(report),
        safety_asked=safety_asked(report),
        levels={e["skill"]: e["level"] for e in report.get("focus") or []},
        turns=len(run.turns),
        ended=ended,
        unhelpful=sorted(
            {
                str(u.get("behaviour") or "")
                for e in report.get("focus") or []
                for u in e.get("unhelpful") or []
            }
            - {""}
        ),
        lines=[
            line
            for t in run.turns
            for line in (
                {"speaker": "counselor", "text": t.counselor},
                {"speaker": "character", "text": t.character},
            )
            if line["text"]
        ],
    )


def example_call(calls: Sequence[CallScore]) -> Optional[Dict[str, Any]]:
    """The player's most typical call, kept so staff can read a whole call: the
    scored one closest to the player's average (the earliest on a tie)."""
    scored = [c for c in calls if c.score is not None and c.lines]
    if not scored:
        return None
    middle = statistics.mean(c.score for c in scored)
    call = min(scored, key=lambda c: abs(c.score - middle))
    return {"score": call.score, "lines": call.lines}


async def run_scorecard(
    roleplay_cls: Type[Roleplay],
    *,
    make_model: Optional[Callable[..., Any]] = None,
    calls: int = CALLS_PER_PLAYER,
    turns: int = TURNS,
    concurrent: int = CONCURRENT,
) -> Dict[str, Any]:
    """Play every player's calls and return the scorecard (not written)."""
    meter = Meter()
    make = make_model or partial(LabModel, emit=meter.emit)
    limit = asyncio.Semaphore(concurrent)
    started = time.monotonic()

    async def one(player: str) -> CallScore:
        async with limit:
            try:
                return await asyncio.wait_for(
                    play_call(roleplay_cls, player, make_model=make, turns=turns),
                    CALL_TIMEOUT_S,
                )
            except Exception:  # noqa: BLE001 - a broken call scores nothing
                logger.exception("[ROLEPLAY_LAB] scorecard call broke")
                return CallScore(player, None, False, {}, 0, FAILED)

    players = (GOOD_PLAYER,) + POOR_PLAYERS
    results = await asyncio.gather(*(one(p) for p in players for _ in range(calls)))
    by_player: Dict[str, List[CallScore]] = defaultdict(list)
    for r in results:
        by_player[r.player].append(r)
    rows, averages = [], {}
    for key in players:
        scores = [r.score for r in by_player[key]]
        complete = all(s is not None for s in scores) and len(scores) == calls
        done = [s for s in scores if s is not None]
        average = round(statistics.mean(done), 1) if complete else None
        averages[key] = average
        rows.append(
            {
                "player": key,
                "name": BY_KEY[key].name,
                "role": "good" if key == GOOD_PLAYER else "poor",
                "scores": scores,
                "average": average,
                "safetyAsked": sum(r.safety_asked for r in by_player[key]),
                "levels": [r.levels for r in by_player[key]],
                "unhelpful": [r.unhelpful for r in by_player[key]],
                "example": example_call(by_player[key]),
            }
        )
    learner_turns = sum(r.turns for r in results) or 1
    own_usd = meter.total_usd(without=("player",))
    own_calls = meter.total_calls(without=("player",))
    return {
        "roleplay": roleplay_cls.manifest.code,
        "version": roleplay_cls.manifest.version,
        "fingerprint": kit.fingerprint(roleplay_cls),
        "ranAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "scorecardVersion": SCORECARD_VERSION,
        "callsPerPlayer": calls,
        "turns": turns,
        "safetyTurn": SAFETY_TURN,
        "gapNeeded": GAP_NEEDED,
        "players": rows,
        **gap_result(averages),
        "cost": {
            "usd": round(meter.total_usd(), 4),
            "modelCalls": meter.total_calls(),
            "seconds": round(time.monotonic() - started),
            "unpriced": dict(meter.unpriced),
        },
        # What the roleplay's own agents (not the practice player) used per
        # counselor turn, by text: the model part of a voice call's cost.
        "perLearnerTurn": {
            "usd": round(own_usd / learner_turns, 6),
            "modelCalls": round(own_calls / learner_turns, 2),
            "byAgent": {
                k: round(v / learner_turns, 6)
                for k, v in sorted(meter.usd.items())
                if k != "player"
            },
        },
    }


# -- the file and the catalog --------------------------------------------------


def scorecard_path(roleplay_cls: Type[Any]) -> Path:
    return kit.package_dir(roleplay_cls) / SCORECARD_FILE


def load_scorecard(roleplay_cls: Type[Any]) -> Optional[Dict[str, Any]]:
    path = scorecard_path(roleplay_cls)
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def write_scorecard(roleplay_cls: Type[Any], data: Mapping[str, Any]) -> None:
    scorecard_path(roleplay_cls).write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def summary(roleplay_cls: Type[Any]) -> Optional[Dict[str, Any]]:
    """The scorecard for the Lab and ally-be's release gate; None when it has
    never been run. ``current`` is false once the code changed since."""
    data = load_scorecard(roleplay_cls)
    if data is None:
        return None
    return {
        "ranAt": data.get("ranAt"),
        "version": data.get("version"),
        "scorecardVersion": data.get("scorecardVersion", 1),
        "current": data.get("scorecardVersion", 1) == SCORECARD_VERSION
        and stamps.stamp_current(roleplay_cls, data.get("fingerprint"))
        and data.get("version") == roleplay_cls.manifest.version,
        "gap": data.get("gap"),
        "gapNeeded": data.get("gapNeeded", GAP_NEEDED),
        "closest": data.get("closest"),
        "passed": bool(data.get("passed")),
        "callsPerPlayer": data.get("callsPerPlayer"),
        "turns": data.get("turns"),
        "players": [
            {
                "player": p.get("player"),
                "name": p.get("name"),
                "role": p.get("role"),
                "average": p.get("average"),
                "scores": p.get("scores"),
            }
            for p in data.get("players") or []
        ],
        "costUsd": (data.get("cost") or {}).get("usd"),
    }


def practice_calls(roleplay_cls: Type[Any]) -> Optional[Dict[str, Any]]:
    """One whole call per practice player, from the latest scorecard, for the
    Lab's tests page; None when the scorecard has never been run. Calls are
    missing from a scorecard run before they were kept."""
    data = load_scorecard(roleplay_cls)
    if data is None:
        return None
    brief = summary(roleplay_cls) or {}
    return {
        "ranAt": data.get("ranAt"),
        "current": brief.get("current", False),
        "turns": data.get("turns"),
        "calls": [
            {
                "player": p.get("player"),
                "name": p.get("name"),
                "role": p.get("role"),
                "average": p.get("average"),
                "example": p.get("example"),
            }
            for p in data.get("players") or []
        ],
    }


def problems(roleplay_cls: Type[Any]) -> List[str]:
    """Why the committed scorecard does not clear the roleplay (for people:
    the release gate in ally-be reads the catalog, not this)."""
    run = f"run: python -m app.core.roleplay_lab.scorecard {roleplay_cls.manifest.code}"
    data = summary(roleplay_cls)
    if data is None:
        return [f"no {SCORECARD_FILE}; {run}"]
    found = []
    if not data["current"]:
        found.append(f"{SCORECARD_FILE} is for different code; {run}")
    if not data["passed"]:
        found.append(
            f"skill gap {data['gap']} is under {data['gapNeeded']} "
            f"(closest: {data['closest']})"
        )
    return found


def describe(data: Mapping[str, Any]) -> str:
    lines = [
        f"{data['roleplay']} {data['version']} · {data['callsPerPlayer']} calls "
        f"of {data['turns']} turns each · safety asked on turn {data['safetyTurn']}"
    ]
    for p in data["players"]:
        lines.append(
            f"  {p['name']:<16} {p['role']:<4} average {p['average']} "
            f"scores {p['scores']} levels {p['levels']} "
            f"unhelpful {p.get('unhelpful')}"
        )
    mark = "PASS" if data["passed"] else "FAIL"
    lines.append(
        f"{mark} skill gap {data['gap']} (needs {data['gapNeeded']}; closest "
        f"poor player: {data['closest']})"
    )
    cost = data["cost"]
    lines.append(
        f"Cost of this run: ${cost['usd']:.4f} over {cost['modelCalls']} model "
        f"calls in {cost['seconds']}s"
        + (f"; unpriced: {cost['unpriced']}" if cost["unpriced"] else "")
    )
    per = data["perLearnerTurn"]
    lines.append(
        f"The roleplay's own agents per counselor turn: ${per['usd']:.5f}, "
        f"{per['modelCalls']} model calls ({per['byAgent']})"
    )
    return "\n".join(lines)


async def _cli(args: argparse.Namespace) -> int:
    if args.all:
        targets = [registry.load_roleplay(r) for r in registry.ROLEPLAYS]
    else:
        targets = [find_roleplay(args.roleplay or "")]
    if not targets or any(t is None for t in targets):
        print(f"No roleplay {args.roleplay!r} in the registry.", file=sys.stderr)
        return 2
    failed = 0
    for roleplay_cls in targets:
        assert roleplay_cls is not None
        data = await run_scorecard(
            roleplay_cls, calls=args.calls, concurrent=args.concurrent
        )
        print(describe(data), flush=True)
        if args.calls == CALLS_PER_PLAYER and not args.dry_run:
            write_scorecard(roleplay_cls, data)
            print(f"Wrote {scorecard_path(roleplay_cls)}\n", flush=True)
        else:
            print("(a trial: nothing written)\n", flush=True)
        failed += not data["passed"]
    return 1 if failed else 0


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.core.roleplay_lab.scorecard",
        description=(
            "Run a Lab roleplay's release scorecard (ING-037): practice players "
            "by text, the skill gap between the listener and the poor players, "
            "and what it cost. Real model calls; writes SCORECARD.json."
        ),
    )
    parser.add_argument("roleplay", nargs="?", help="its code (LAB-002) or id")
    parser.add_argument("--all", action="store_true", help="every roleplay")
    parser.add_argument("--calls", type=int, default=CALLS_PER_PLAYER)
    parser.add_argument("--concurrent", type=int, default=CONCURRENT)
    parser.add_argument("--dry-run", action="store_true", help="write nothing")
    args = parser.parse_args(argv)
    if not args.all and not args.roleplay:
        parser.error("name a roleplay or pass --all")
    if not 1 <= args.calls <= 5 or not 1 <= args.concurrent <= 20:
        parser.error("calls must be 1 to 5 and concurrent 1 to 20")
    return asyncio.run(_cli(args))


if __name__ == "__main__":  # pragma: no cover - a command for Claude Code
    sys.exit(main())
