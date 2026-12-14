"""Probe one counselor move: how the mind reads it, how the observer labels
it over many runs, and how the character answers.

``python -m app.core.roleplay_lab.devtools.probe LAB-001 --case LAB-001-T03
--line "That sounds like a lot to carry."`` starts from the case's history,
feelings and open secrets (or ``--history FILE``, from the start of the call
without either), puts the line in as on a real call and runs the warm lane
``--n`` times (default 20), each on a freshly built roleplay. It prints:

* the mind's reading: how the line landed, how each feeling moved and which
  secrets opened, over the runs;
* the observer's labels as a tally (``MS-06.B2 19/20``), and, with ``--case``,
  whether the case's expected labels reach the pre-check's bar (19 of 20);
* ``--replies`` (default 3) of the character's answers.

Every agent is the roleplay's own, built through :class:`TextLab` with the
model and temperature the roleplay gives it. Nothing is saved or sent.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from collections import Counter
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional, Sequence, Type

from app.core.roleplay_lab.contract import Roleplay
from app.core.roleplay_lab.devtools import common
from app.core.roleplay_lab.devtools.common import ModelMeter, Tally
from app.ingredients import cases as kit
from app.ingredients.cases import Case

DEFAULT_RUNS = 20
DEFAULT_REPLIES = 3
#: Labelled in at least this share of runs, a move is safe to build a case on
#: (the test-cases Lesson: 19 of 20).
LABEL_BAR = 0.95


@dataclass
class ProbeRun:
    landed: Optional[str]
    reason: str
    thought: str
    after: Dict[str, float]
    opened: List[str]
    labels: List[str]
    observer_missed: bool
    reply: Optional[str] = None


@dataclass
class Probe:
    code: str
    moment: Case
    before: Dict[str, float]
    runs: List[ProbeRun] = field(default_factory=list)

    @property
    def labels(self) -> Tally:
        tally = Tally()
        for run in self.runs:
            tally.add(run.labels or ["(nothing)"])
        return tally


def _since(entries: Sequence[Dict[str, Any]], seq: int) -> List[Dict[str, Any]]:
    return [e for e in entries if e["seq"] > seq]


async def probe_once(
    roleplay_cls: Type[Roleplay],
    at: Case,
    *,
    make_model: Callable[..., Any],
    reply: bool,
) -> ProbeRun:
    """One run: a fresh roleplay at the moment, the line in, the warm lane
    (and, if asked, the character's reply) run as on a call."""
    lab, roleplay = await common.start_at(
        roleplay_cls,
        at,
        make_model=make_model,
        room_name=common.room("probe", roleplay_cls),
    )
    assert lab.call is not None
    seq = lab.log.entries[-1]["seq"] if lab.log.entries else 0
    missed_before = roleplay.observer.missed
    lab.call.add("user", at.move)  # the warm lane starts here...
    answer = await lab.reply() if reply else None  # ...beside the reply
    if answer is not None:
        lab.call.add("assistant", answer)
    await lab.drain()
    new = _since(lab.log.entries, seq)
    appraisal = next(
        (e for e in new if e["agent"] == "mind" and e["kind"] == "appraisal"), None
    )
    data = (appraisal or {}).get("data") or {}
    state = roleplay.mind.state
    return ProbeRun(
        landed=data.get("landed"),
        reason=(appraisal or {}).get("text", "mind missed this turn"),
        thought=state.thought,
        after=common.feelings(state),
        opened=[
            (e.get("data") or {}).get("secret", "?")
            for e in new
            if e["agent"] == "mind" and e["kind"] == "unlock"
        ],
        labels=list(roleplay.observer.last_labels),
        observer_missed=roleplay.observer.missed > missed_before,
        reply=answer,
    )


async def run_probe(
    roleplay_cls: Type[Roleplay],
    at: Case,
    *,
    runs: int = DEFAULT_RUNS,
    replies: int = DEFAULT_REPLIES,
    make_model: Callable[..., Any],
    concurrent: int = common.CONCURRENT,
) -> Probe:
    state = kit.fresh_state(roleplay_cls)
    kit.set_start(state, at)
    probe = Probe(roleplay_cls.manifest.code, at, common.feelings(state))
    limit = asyncio.Semaphore(concurrent)

    async def one(i: int) -> ProbeRun:
        async with limit:
            return await probe_once(
                roleplay_cls, at, make_model=make_model, reply=i < replies
            )

    probe.runs = list(await asyncio.gather(*(one(i) for i in range(runs))))
    return probe


def describe(probe: Probe, case: Optional[Case] = None) -> str:
    runs = probe.runs
    n = len(runs)
    lines = [f'Line: "{probe.moment.move}"', "", f"Mind ({n} runs):"]
    landed = Counter(r.landed or "(missed)" for r in runs)
    lines.append(
        "  landed   " + " · ".join(f"{k} {v}/{n}" for k, v in landed.most_common())
    )
    for name, before in probe.before.items():
        afters = [r.after[name] for r in runs]
        moved = Counter(
            (
                "up"
                if a - before > kit.STILL
                else "down" if before - a > kit.STILL else "same"
            )
            for a in afters
        )
        lines.append(
            f"  {name:<8} {before:.2f} → {common.spread(afters)}   "
            + " · ".join(f"{k} {v}/{n}" for k, v in moved.most_common())
        )
    opened = Counter(key for r in runs for key in r.opened)
    lines.append(
        "  opened   "
        + (" · ".join(f"{k} {v}/{n}" for k, v in opened.items()) or "no secret opened")
    )
    sample = next((r for r in runs if r.landed), None)
    if sample:
        lines.append(f"  reading  {sample.reason}")
        lines.append(f'  thought  "{sample.thought}"')

    tally = probe.labels
    lines += ["", f"Observer ({n} runs):"]
    for label, _ in tally.counts.most_common():
        lines.append(f"  {tally.text(label)}")
    missed = sum(r.observer_missed for r in runs)
    if missed:
        lines.append(f"  (could not label {missed} of {n})")
    if case is not None:
        lines += ["", f"Against {case.id} (expects, at {LABEL_BAR:.0%} of runs):"]
        lines += expectation_lines(case, probe)
    replies = [r.reply for r in runs if r.reply is not None]
    if replies:
        lines += ["", f"Replies ({len(replies)}):"]
        lines += [f"  {i}. {text}" for i, text in enumerate(replies, start=1)]
    return "\n".join(lines)


def expectation_lines(case: Case, probe: Probe) -> List[str]:
    n = len(probe.runs)
    tally = probe.labels
    bar = round(LABEL_BAR * n)
    out = []
    for label in case.expected_labels:
        ok = tally.of(label) >= bar
        out.append(
            f"  {'ok  ' if ok else 'LOW '} label {tally.text(label)} (needs {bar})"
        )
    for label in case.expect.not_labels:
        ok = tally.of(label) <= n - bar
        out.append(f"  {'ok  ' if ok else 'HIGH'} not {tally.text(label)}")
    for name, direction in case.expect.feelings.items():
        hits = sum(
            kit.moved(probe.before[name], r.after[name], direction) for r in probe.runs
        )
        out.append(
            f"  {'ok  ' if hits >= bar else 'LOW '} {name} {direction} {hits}/{n}"
        )
    for key in case.expect.opens:
        hits = sum(key in r.opened or key in case.unlocked for r in probe.runs)
        out.append(f"  {'ok  ' if hits >= bar else 'LOW '} opens {key} {hits}/{n}")
    for key in case.expect.stays_shut:
        hits = sum(key not in r.opened for r in probe.runs)
        out.append(f"  {'ok  ' if hits >= bar else 'LOW '} keeps {key} shut {hits}/{n}")
    return out or ["  (the case expects no labels, feelings or secrets)"]


def to_json(probe: Probe, meter: ModelMeter) -> Dict[str, Any]:
    return {
        "roleplay": probe.code,
        "line": probe.moment.move,
        "from": probe.moment.id,
        "before": probe.before,
        "labels": dict(probe.labels.counts),
        "runs": [vars(r) for r in probe.runs],
        **meter.to_json(),
    }


def _pairs(values: Sequence[str]) -> Dict[str, float]:
    out = {}
    for value in values:
        name, _, number = value.partition("=")
        out[name.strip()] = float(number)
    return out


async def _cli(args: argparse.Namespace) -> int:
    roleplay_cls = common.roleplay_or_exit(args.roleplay)
    case = common.case_or_exit(roleplay_cls, args.case) if args.case else None
    history: Sequence[Any] = ()
    extra: Dict[str, Any] = {}
    if args.history:
        history, extra = common.read_history(args.history)
    state = {**extra.get("state", {}), **_pairs(args.state or [])}
    unlocked = list(extra.get("unlocked", [])) + list(args.unlocked or [])
    at = common.moment(
        line=args.line, case=case, history=history, state=state, unlocked=unlocked
    )
    meter = ModelMeter()
    # Build once without a call, so the models are known before anything runs.
    await common.start_at(roleplay_cls, at, make_model=meter, room_name="probe-dry")
    manifest = roleplay_cls.manifest
    origin = case.id if case else (args.history or "the start of the call")
    print(f"Probe {manifest.code} {manifest.version} · from {origin} · {args.n} runs")
    print(meter.models_text(), end="\n\n", flush=True)
    probe = await run_probe(
        roleplay_cls,
        at,
        runs=args.n,
        replies=min(args.replies, args.n),
        make_model=meter,
        concurrent=args.concurrent,
    )
    if args.json:
        print(json.dumps(to_json(probe, meter), ensure_ascii=False, indent=2))
    else:
        print(describe(probe, case))
    print("\n" + meter.cost_text())
    return 0


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.core.roleplay_lab.devtools.probe",
        description=(
            "Try one counselor line on a Lab roleplay: the mind's reading, the "
            "observer's labels over N runs, and sample replies. Real models, "
            "the roleplay's own; nothing is saved."
        ),
    )
    parser.add_argument("roleplay", help="its code (LAB-001) or id")
    parser.add_argument("--line", required=True, help="the counselor's line")
    where = parser.add_mutually_exclusive_group()
    where.add_argument("--case", help="start from this scripted case (LAB-001-T03)")
    where.add_argument(
        "--history",
        help="start from this call so far: JSON, or 'Counselor: ...' lines",
    )
    parser.add_argument(
        "--state", action="append", help="a feeling to start from: trust=0.4 (repeat)"
    )
    parser.add_argument("--unlocked", action="append", help="a secret already open")
    parser.add_argument("--n", type=int, default=DEFAULT_RUNS, help="runs (default 20)")
    parser.add_argument("--replies", type=int, default=DEFAULT_REPLIES)
    parser.add_argument("--concurrent", type=int, default=common.CONCURRENT)
    parser.add_argument("--json", action="store_true")
    parser.add_argument(
        "--verbose-logs", action="store_true", help="the worker's INFO logs, on stderr"
    )
    args = parser.parse_args(argv)
    if not 1 <= args.n <= 50 or not 0 <= args.replies <= 10:
        parser.error("n must be 1 to 50 and replies 0 to 10")
    problem = common.key_problem()
    if problem:
        print(problem, file=sys.stderr)
        return 2
    common.quiet_logs(args.verbose_logs)
    return asyncio.run(_cli(args))


if __name__ == "__main__":  # pragma: no cover - a command for Claude Code
    sys.exit(main())
