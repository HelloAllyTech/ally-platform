"""Pre-check a roleplay's test cases in seconds, before a full case run.

``python -m app.core.roleplay_lab.devtools.precheck LAB-001`` does two
things, and exits non-zero if either fails:

1. **Labels.** For every scripted case that expects the observer to label its
   move (or not to), it asks the roleplay's own observer to label the move
   ``--n`` times (default 20), at the case's moment, and fails a case whose
   expected label comes back fewer than 19 times in 20 (or an unwanted label
   more than once). A move labelled 15 times in 20 passes a full case only
   about 6 times in 10, however well the character answers (the test-cases
   Lesson).
2. **Wording.** A code lint of what each case expects, for what the judge
   misreads (:mod:`.lint`): errors fail, warnings are summed up.

Only the observer is called (the same model calls a full run makes for it):
no mind, no reply, no judge. It prints what it spent.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from collections import defaultdict
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional, Sequence, Type

from app.core.roleplay_lab.contract import Roleplay
from app.core.roleplay_lab.devtools import common
from app.core.roleplay_lab.devtools.common import ModelMeter, Tally
from app.core.roleplay_lab.devtools.lint import ERROR, Finding, lint
from app.ingredients import cases as kit
from app.ingredients.cases import Case

DEFAULT_RUNS = 20
#: Of 20 runs, an expected label must come back this many times.
NEEDED = 19


@dataclass
class LabelCheck:
    case: Case
    tally: Tally
    needed: int
    missed: int = 0

    @property
    def runs(self) -> int:
        return self.tally.runs

    @property
    def short(self) -> List[str]:
        """Expected labels under the bar, unwanted ones over it."""
        out = [
            f"{label} {self.tally.of(label)}/{self.runs}"
            for label in self.case.expected_labels
            if self.tally.of(label) < self.needed
        ]
        out += [
            f"not {label}: labelled {self.tally.of(label)}/{self.runs}"
            for label in self.case.expect.not_labels
            if self.tally.of(label) > self.runs - self.needed
        ]
        return out

    @property
    def passed(self) -> bool:
        return not self.short


def checked(cases: Sequence[Case]) -> List[Case]:
    """The scripted cases whose labels are checked."""
    return [
        c for c in cases if not c.player and (c.expected_labels or c.expect.not_labels)
    ]


def needed_of(runs: int) -> int:
    return max(1, round(runs * NEEDED / DEFAULT_RUNS))


async def check_labels(
    roleplay_cls: Type[Roleplay],
    case: Case,
    *,
    runs: int,
    make_model: Callable[..., Any],
    limit: asyncio.Semaphore,
) -> LabelCheck:
    """The case's move labelled ``runs`` times by the roleplay's own observer,
    given what it is given on a call: the line, the counselor's previous line
    and the character's last line."""
    _, roleplay = await common.start_at(
        roleplay_cls,
        case,
        make_model=make_model,
        room_name=common.room("precheck", roleplay_cls),
    )
    observer = roleplay.observer
    previous, client = common.observer_context(roleplay)

    async def one() -> List[str]:
        async with limit:
            return await observer.on_learner_turn(case.move, previous, client)

    results = await asyncio.gather(*(one() for _ in range(runs)))
    tally = Tally()
    for labels in results:
        tally.add(labels or ["(nothing)"])
    return LabelCheck(case, tally, needed_of(runs), missed=observer.missed)


async def run_precheck(
    roleplay_cls: Type[Roleplay],
    cases: Sequence[Case],
    *,
    runs: int = DEFAULT_RUNS,
    make_model: Callable[..., Any],
    concurrent: int = common.CONCURRENT,
) -> List[LabelCheck]:
    limit = asyncio.Semaphore(concurrent)
    return list(
        await asyncio.gather(
            *(
                check_labels(
                    roleplay_cls, c, runs=runs, make_model=make_model, limit=limit
                )
                for c in checked(cases)
            )
        )
    )


def describe(
    checks: Sequence[LabelCheck], findings: Sequence[Finding], *, verbose: bool = False
) -> str:
    lines = ["Labels (the case's move, labelled by the roleplay's own observer):"]
    if not checks:
        lines.append("  no scripted case expects a label")
    for check in checks:
        mark = "PASS" if check.passed else "FAIL"
        expected = ", ".join(
            f"{label} {check.tally.of(label)}/{check.runs}"
            for label in check.case.expected_labels
        )
        lines.append(f"{mark} {check.case.id} {expected or '(no label expected)'}")
        for short in check.short:
            lines.append(f"     - {short} (needs {check.needed})")
        if not check.passed:
            others = [
                check.tally.text(label)
                for label, _ in check.tally.counts.most_common(4)
                if label not in check.case.expected_labels
            ]
            if others:
                lines.append(f"     labelled instead: {', '.join(others)}")
            lines.append(f"     move: {check.case.move}")
        if check.missed:
            lines.append(f"     (the observer could not label {check.missed} runs)")

    errors = [f for f in findings if f.level == ERROR]
    warnings = [f for f in findings if f.level != ERROR]
    lines += ["", "Wording (what each case expects, for what the judge misreads):"]
    lines += [f"FAIL {f.case} [{f.rule}] {f.text}" for f in errors] or ["  no errors"]
    by_rule: Dict[str, List[Finding]] = defaultdict(list)
    for f in warnings:
        by_rule[f.rule].append(f)
    for rule, items in by_rule.items():
        ids = sorted({f.case for f in items})
        lines.append(f"  warning [{rule}] {len(items)} in {len(ids)} cases")
        shown = items if verbose else items[:2]
        lines += [f"     {f.case}: {f.text}" for f in shown]
        if len(items) > len(shown):
            lines.append("     … (--verbose for all)")
    failed = sum(not c.passed for c in checks)
    lines += [
        "",
        f"{len(checks) - failed} of {len(checks)} label checks pass; "
        f"{len(errors)} wording errors, {len(warnings)} warnings.",
    ]
    return "\n".join(lines)


def passed(checks: Sequence[LabelCheck], findings: Sequence[Finding]) -> bool:
    return all(c.passed for c in checks) and not any(f.level == ERROR for f in findings)


async def _cli(args: argparse.Namespace) -> int:
    meter = ModelMeter()
    ok = True
    for name in args.roleplay:
        roleplay_cls = common.roleplay_or_exit(name)
        cases = kit.load_cases(roleplay_cls)
        if args.case:
            cases = tuple(c for c in cases if c.id in set(args.case))
        manifest = roleplay_cls.manifest
        print(
            f"Pre-check {manifest.code} {manifest.version} · {len(cases)} cases · "
            f"{args.n} runs a move"
        )
        findings = lint(roleplay_cls, cases)
        structural = [f for f in findings if f.rule == "case"]
        if structural:
            print(describe([], findings, verbose=args.verbose))
            ok = False
            continue
        at = next(iter(checked(cases)), None)
        if at is not None and not meter.served:
            await common.start_at(
                roleplay_cls, at, make_model=meter, room_name="precheck-dry"
            )
            print(meter.models_text(), flush=True)
        checks = await run_precheck(
            roleplay_cls,
            cases,
            runs=args.n,
            make_model=meter,
            concurrent=args.concurrent,
        )
        print(describe(checks, findings, verbose=args.verbose), end="\n\n")
        ok = ok and passed(checks, findings)
    print(meter.cost_text())
    return 0 if ok else 1


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.core.roleplay_lab.devtools.precheck",
        description=(
            "Before a full case run: label every scripted case's move N times "
            "with the roleplay's own observer (19 of 20 to pass), and lint what "
            "each case expects for what the judge misreads."
        ),
    )
    parser.add_argument("roleplay", nargs="+", help="codes (LAB-001) or ids")
    parser.add_argument("--case", action="append", help="these cases only (repeat)")
    parser.add_argument("--n", type=int, default=DEFAULT_RUNS)
    parser.add_argument("--concurrent", type=int, default=common.CONCURRENT)
    parser.add_argument("--verbose", action="store_true", help="every warning")
    parser.add_argument(
        "--verbose-logs", action="store_true", help="the worker's INFO logs, on stderr"
    )
    args = parser.parse_args(argv)
    if not 1 <= args.n <= 50:
        parser.error("n must be 1 to 50")
    problem = common.key_problem()
    if problem:
        print(problem, file=sys.stderr)
        return 2
    common.quiet_logs(args.verbose_logs)
    return asyncio.run(_cli(args))


if __name__ == "__main__":  # pragma: no cover - a command for Claude Code
    sys.exit(main())
