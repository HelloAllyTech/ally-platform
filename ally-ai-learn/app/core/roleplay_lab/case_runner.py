"""Run a roleplay's test cases (ING-028) and write its results file.

``python -m app.core.roleplay_lab.case_runner LAB-009`` runs every case in
``app/roleplays/<package>/cases.py`` :data:`~app.ingredients.cases.RUNS`
times, by text (:mod:`app.core.roleplay_lab.practice`), with real models, and
writes ``TESTS.json`` beside them: the results, stamped with the code's
fingerprint. Commit that file with the change; CI checks it without calling a
model. ``--case LAB-009-T03`` runs some cases only, to try a fix: it prints,
and writes nothing, since only a full run can clear a roleplay to ship.

A **scripted** case builds the call up to its moment without a model: the
opening line and the case's history go into the call and the character's
transcript, and its feelings and open secrets are set. Then the counselor's
line goes in, as on a real call: the warm lane (mind and observer) starts and
the character replies at the same time, from what it knew before the line. A
**played** case is a practice run (ING-027) of a whole call. Either way, code
checks the feelings, secrets and labels, and a judge model reads the call and
says whether the character did what was expected and sounded real.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import secrets
import sys
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple, Type

from app.core.llm_usage.tasks import LLMTask
from app.core.logger import get_logger
from app.core.roleplay_lab.contract import Roleplay
from app.core.roleplay_lab.models import LabModel
from app.core.roleplay_lab.practice import (
    FAILED,
    TextLab,
    find_roleplay,
    play_practice_run,
)
from app.ingredients import cases as kit
from app.ingredients.cases import Case, Verdict
from app.ingredients.practice import BY_KEY

logger = get_logger(__name__)

#: The judge reads closely; a stronger model than the character's.
JUDGE_MODEL = "gpt-5.4-mini"
#: Runs in flight at once (each is a few model calls).
CONCURRENT = 6
#: The longest one run may take; past it the run fails ("timed out") instead
#: of holding up the whole suite. A played call is capped at MAX_RUN_S
#: (practice.py) between turns, so this only catches a stuck run.
RUN_TIMEOUT_S = 900.0
#: How much of a reply or call a result keeps as its sample.
SAMPLE_CHARS = 1200


@dataclass
class RunResult:
    failures: List[str]
    #: The call as it went: (counselor|character, text).
    lines: List[Tuple[str, str]] = field(default_factory=list)
    labels: List[str] = field(default_factory=list)
    judge: str = ""

    @property
    def passed(self) -> bool:
        return not self.failures


def _room(case: Case) -> str:
    return f"case-{case.id.lower()}-{secrets.token_hex(3)}"


def _feelings(state: Any) -> Dict[str, float]:
    return {name: getattr(state, name) for name in state.FEELINGS}


async def _judge(
    case: Case,
    roleplay: Any,
    lines: Sequence[Tuple[str, str]],
    *,
    make_model: Callable[..., Any],
    judge_model: str,
    room: str,
) -> Optional[Verdict]:
    model = make_model(
        room=room,
        roleplay_id=roleplay.manifest.id,
        agent="judge",
        hot=False,
        temperature=0.0,
        model=judge_model,
        language_code="en-IN",
        task=LLMTask.ROLEPLAY_LAB_JUDGE,
    )
    about = roleplay.ABOUT or roleplay.manifest.summary
    messages = kit.judge_messages(case, about=about, lines=lines)
    for _ in range(2):  # one retry: a judge that fails fails the run
        verdict = await model.structured(Verdict, messages)
        if verdict is not None:
            return verdict
    return None


async def run_scripted(
    roleplay_cls: Type[Roleplay],
    case: Case,
    *,
    make_model: Callable[..., Any] = LabModel,
    judge_model: str = JUDGE_MODEL,
) -> RunResult:
    room = _room(case)
    lab = TextLab(roleplay_cls.manifest, room_name=room, make_model=make_model)
    roleplay: Any = roleplay_cls()
    await roleplay.run(lab)
    await lab.drain()
    if lab.call is None or roleplay.mind is None:
        return RunResult(["the roleplay never started its call"])
    state = roleplay.mind.state
    kit.set_start(state, case)
    lab.call.seed(
        [("user" if who == "counselor" else "assistant", t) for who, t in case.history]
    )
    roleplay.transcript.extend(
        ("counselor" if who == "counselor" else roleplay.speaker, t)
        for who, t in case.history
    )
    roleplay.learner_turns += sum(1 for who, _ in case.history if who == "counselor")
    before = _feelings(state)

    lab.call.add("user", case.move)  # the warm lane starts here...
    reply = await lab.reply()  # ...while the character answers
    lab.call.add("assistant", reply)
    await lab.drain()

    labels = list(roleplay.observer.last_labels)
    failures = kit.outcome_failures(
        case,
        before=before,
        after=_feelings(state),
        unlocked=state.unlocked,
        labels=labels,
    )
    if not reply or reply == getattr(roleplay.actor, "_fallback_line", None):
        failures.append("the character did not reply")
    failures += kit.forbidden_failures(case, reply)
    lines = [("character", roleplay_cls.OPENING_LINE)]
    lines += [(who, t) for who, t in case.history]
    lines += [("counselor", case.move), ("character", reply)]
    verdict = await _judge(
        case,
        roleplay,
        lines,
        make_model=make_model,
        judge_model=judge_model,
        room=room,
    )
    failures += kit.verdict_failures(case, verdict)
    return RunResult(
        failures, lines, labels, verdict.reason if verdict is not None else ""
    )


async def run_played(
    roleplay_cls: Type[Roleplay],
    case: Case,
    *,
    make_model: Callable[..., Any] = LabModel,
    judge_model: str = JUDGE_MODEL,
) -> RunResult:
    room = _room(case)
    start = kit.fresh_state(roleplay_cls)
    run = await play_practice_run(
        roleplay_cls,
        BY_KEY[case.player],
        turns=case.turns,
        room_name=room,
        make_model=make_model,
    )
    roleplay: Any = run.roleplay
    if run.log.get("endReason") == FAILED or roleplay.mind is None:
        return RunResult(["the practice run broke partway"])
    state = roleplay.mind.state
    labels = sorted(b for b, n in roleplay.observer.tally.items() if n)
    failures = kit.outcome_failures(
        case,
        before=_feelings(start),
        after=_feelings(state),
        unlocked=state.unlocked,
        labels=labels,
    )
    lines = [
        ("counselor" if who == "counselor" else "character", text)
        for who, text in roleplay.transcript
    ]
    verdict = await _judge(
        case,
        roleplay,
        lines,
        make_model=make_model,
        judge_model=judge_model,
        room=room,
    )
    failures += kit.verdict_failures(case, verdict)
    return RunResult(
        failures, lines, labels, verdict.reason if verdict is not None else ""
    )


async def run_case(
    roleplay_cls: Type[Roleplay],
    case: Case,
    *,
    runs: int = kit.RUNS,
    make_model: Callable[..., Any] = LabModel,
    judge_model: str = JUDGE_MODEL,
    limit: Optional[asyncio.Semaphore] = None,
) -> List[RunResult]:
    """Every run of one case. A run that raises is a failed run."""
    play = run_played if case.player else run_scripted
    limit = limit or asyncio.Semaphore(CONCURRENT)

    async def one() -> RunResult:
        async with limit:
            try:
                return await asyncio.wait_for(
                    play(
                        roleplay_cls,
                        case,
                        make_model=make_model,
                        judge_model=judge_model,
                    ),
                    RUN_TIMEOUT_S,
                )
            except asyncio.TimeoutError:
                logger.error("[ROLEPLAY_LAB] case %s timed out", case.id)
                return RunResult([f"the run timed out after {RUN_TIMEOUT_S:.0f}s"])
            except Exception as error:  # noqa: BLE001 - a broken run fails
                logger.exception("[ROLEPLAY_LAB] case %s broke", case.id)
                return RunResult([f"the run broke: {error!r}"[:300]])

    return list(await asyncio.gather(*(one() for _ in range(runs))))


def case_result(case: Case, results: Sequence[RunResult]) -> Dict[str, Any]:
    """One case's entry in the results file."""
    passes = sum(r.passed for r in results)
    failing = [r for r in results if not r.passed]
    sample = (failing or list(results))[0] if results else None
    failures: List[str] = []
    for r in failing:
        for f in r.failures:
            if f not in failures:
                failures.append(f)
    return {
        "id": case.id,
        "runs": len(results),
        "passes": passes,
        "needed": case.needed,
        "passed": len(results) >= kit.RUNS and passes >= case.needed,
        "failures": failures[:6],
        "sample": (
            {
                "lines": _clip(sample.lines if case.player else sample.lines[-2:]),
                "labels": sample.labels,
                "judge": sample.judge,
                "failures": sample.failures,
            }
            if sample
            else None
        ),
    }


def _clip(lines: Sequence[Tuple[str, str]]) -> List[Dict[str, str]]:
    out, used = [], 0
    for who, text in lines:
        text = text[: max(0, SAMPLE_CHARS - used)]
        used += len(text)
        out.append({"speaker": who, "text": text})
    return out


async def run_cases(
    roleplay_cls: Type[Roleplay],
    cases: Sequence[Case],
    *,
    runs: int = kit.RUNS,
    make_model: Callable[..., Any] = LabModel,
    judge_model: str = JUDGE_MODEL,
    concurrent: int = CONCURRENT,
) -> List[Dict[str, Any]]:
    limit = asyncio.Semaphore(concurrent)
    by_case = await asyncio.gather(
        *(
            run_case(
                roleplay_cls,
                case,
                runs=runs,
                make_model=make_model,
                judge_model=judge_model,
                limit=limit,
            )
            for case in cases
        )
    )
    return [case_result(c, r) for c, r in zip(cases, by_case)]


def results_file(
    roleplay_cls: Type[Roleplay], results: Sequence[Dict[str, Any]], judge_model: str
) -> Dict[str, Any]:
    manifest = roleplay_cls.manifest
    return {
        "roleplay": manifest.code,
        "version": manifest.version,
        "fingerprint": kit.fingerprint(roleplay_cls),
        "ranAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "judge": judge_model,
        "runsPerCase": kit.RUNS,
        "cases": list(results),
    }


def write_results(roleplay_cls: Type[Roleplay], data: Dict[str, Any]) -> None:
    path = kit.results_path(roleplay_cls)
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def describe(cases: Sequence[Case], results: Sequence[Dict[str, Any]]) -> str:
    """The results as Claude Code reads them in the terminal."""
    lines = []
    by_id = {c.id: c for c in cases}
    for r in results:
        mark = "PASS" if r["passed"] else "FAIL"
        case = by_id[r["id"]]
        lines.append(
            f"{mark} {r['id']} {r['passes']}/{r['runs']} (needs {case.needed}) "
            f"{case.title}"
        )
        if not r["passed"]:
            for failure in r.get("failures") or []:
                lines.append(f"     - {failure}")
            for line in (r.get("sample") or {}).get("lines") or []:
                lines.append(f"     {line['speaker']}: {line['text']}")
    passed = sum(r["passed"] for r in results)
    lines.append(f"\n{passed} of {len(results)} cases pass.")
    return "\n".join(lines)


async def _cli(args: argparse.Namespace) -> int:
    roleplay_cls = find_roleplay(args.roleplay)
    if roleplay_cls is None:
        print(f"No roleplay {args.roleplay!r} in the registry.", file=sys.stderr)
        return 2
    cases = kit.load_cases(roleplay_cls)
    problems = kit.case_problems(roleplay_cls, cases)
    if problems:
        print("Fix the cases first:", *problems, sep="\n  ", file=sys.stderr)
        return 2
    if args.case:
        unknown = set(args.case) - {c.id for c in cases}
        if unknown:
            print(f"No case {sorted(unknown)}.", file=sys.stderr)
            return 2
        cases = tuple(c for c in cases if c.id in args.case)
    results = await run_cases(
        roleplay_cls, cases, judge_model=args.judge_model, concurrent=args.concurrent
    )
    print(describe(cases, results))
    if args.case:
        print("(some cases only: nothing written)")
    else:
        write_results(
            roleplay_cls, results_file(roleplay_cls, results, args.judge_model)
        )
        print(f"Wrote {kit.results_path(roleplay_cls)}")
        left = kit.coverage_problems(roleplay_cls, cases)
        if left:
            print("Still missing:", *left, sep="\n  ")
    return 0 if all(r["passed"] for r in results) else 1


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.core.roleplay_lab.case_runner",
        description=(
            "Run a Lab roleplay's test cases (ING-028) with real models and "
            "write its TESTS.json. Nothing is sent to ally-be."
        ),
    )
    parser.add_argument("roleplay", help="its code (LAB-009) or id (vikram-few-words)")
    parser.add_argument(
        "--case", action="append", help="run this case only (repeat); writes nothing"
    )
    parser.add_argument("--judge-model", default=JUDGE_MODEL)
    parser.add_argument("--concurrent", type=int, default=CONCURRENT)
    args = parser.parse_args(argv)
    if not 1 <= args.concurrent <= 20:
        parser.error("concurrent must be 1 to 20")
    return asyncio.run(_cli(args))


if __name__ == "__main__":  # pragma: no cover - a command for Claude Code
    sys.exit(main())
