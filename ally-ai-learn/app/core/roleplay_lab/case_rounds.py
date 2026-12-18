"""Run a roleplay's test cases the fast way, for the Build tab's builder.

``python -m app.core.roleplay_lab.case_rounds LAB-009`` plays the same cases as
:mod:`app.core.roleplay_lab.case_runner`, with the same runs, judge and
results file, but spends fewer calls and keeps what it learns:

- **Rounds, not cases.** Run 1 of every case goes first, then run 2, and so
  on, so a case that is clearly failing is known early.
- **A failing case stops early.** Once a case cannot reach the passes it needs
  (two failures of five), its remaining runs are not played. A passing case
  plays all its runs, so a pass means what it means in the case runner.
- **It decides what to run.** Without ``--case`` it runs every case the first
  time, then only the cases that failed or have no result, and every case once
  more when they all pass on code changed since the last full run (the final
  confirmation); with nothing left, it runs nothing.
- **``--case`` saves.** Re-running some cases writes their results into
  ``TESTS.json``. If the roleplay is unchanged since their last result, the
  runs are pooled (3/5, then 5/5 = 8/10) and the case passes only at the same
  rate the case runner asks for; if it changed, the new result replaces the
  old one. The file's fingerprint stays that of the last full run, so the
  final check still asks for one full run of the finished roleplay.

Nothing here changes how a case is played or judged (that is the case runner,
which every roleplay's fingerprint covers); this file only decides which runs
to play and how to keep their results.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple, Type

from app.core.logger import get_logger
from app.core.roleplay_lab import build_lock
from app.core.roleplay_lab import case_runner as runner
from app.core.roleplay_lab.contract import Roleplay
from app.core.roleplay_lab.models import LabModel
from app.core.roleplay_lab.practice import find_roleplay
from app.ingredients import cases as kit
from app.ingredients.cases import Case

logger = get_logger(__name__)


def _hopeless(case: Case, results: Sequence[runner.RunResult], runs: int) -> bool:
    """Whether the case can no longer reach the passes it needs."""
    failed = sum(not r.passed for r in results)
    return failed > runs - case.needed


async def run_rounds(
    roleplay_cls: Type[Roleplay],
    cases: Sequence[Case],
    *,
    runs: int = kit.RUNS,
    make_model: Callable[..., Any] = LabModel,
    judge_model: str = runner.JUDGE_MODEL,
    concurrent: int = runner.CONCURRENT,
    play: Optional[Dict[str, Callable[..., Any]]] = None,
    report: Optional[Callable[[Dict[str, Any]], None]] = None,
) -> List[Dict[str, Any]]:
    """Each case's result, as the case runner writes it, with fewer runs
    played for the cases that fail. ``report`` gets the run's live state
    (:func:`live_state`) each time a run starts or ends."""
    limit = asyncio.Semaphore(concurrent)
    done: Dict[str, List[runner.RunResult]] = {c.id: [] for c in cases}
    skipped: Dict[str, int] = {c.id: 0 for c in cases}
    running: Dict[str, int] = {c.id: 0 for c in cases}
    plays = play or {"played": runner.run_played, "scripted": runner.run_scripted}
    started = time.time()

    def tell(finished: bool = False) -> None:
        if report is None:
            return
        try:
            report(live_state(cases, done, skipped, running, runs, started, finished))
        except Exception:  # noqa: BLE001 - progress never stops a run
            logger.exception("[ROLEPLAY_LAB] could not write case progress")

    async def one(case: Case) -> None:
        async with limit:
            # Decided while it waited for a slot: do not play it.
            if _hopeless(case, done[case.id], runs):
                skipped[case.id] += 1
                tell()
                return
            running[case.id] += 1
            tell()
            how = plays["played" if case.player else "scripted"]
            try:
                result = await asyncio.wait_for(
                    how(
                        roleplay_cls,
                        case,
                        make_model=make_model,
                        judge_model=judge_model,
                    ),
                    runner.RUN_TIMEOUT_S,
                )
            except asyncio.TimeoutError:
                logger.error("[ROLEPLAY_LAB] case %s timed out", case.id)
                result = runner.RunResult(
                    [f"the run timed out after {runner.RUN_TIMEOUT_S:.0f}s"]
                )
            except Exception as error:  # noqa: BLE001 - a broken run fails
                logger.exception("[ROLEPLAY_LAB] case %s broke", case.id)
                result = runner.RunResult([f"the run broke: {error!r}"[:300]])
            running[case.id] -= 1
            done[case.id].append(result)
            tell()

    tell()
    # Round by round: every case's first run is queued before any second run.
    await asyncio.gather(*(one(c) for _ in range(runs) for c in cases))
    tell(finished=True)
    found = []
    for case in cases:
        entry = runner.case_result(case, done[case.id])
        entry["stoppedEarly"] = skipped[case.id]
        found.append(entry)
    return found


def live_state(
    cases: Sequence[Case],
    done: Dict[str, List[runner.RunResult]],
    skipped: Dict[str, int],
    running: Dict[str, int],
    runs: int,
    started: float,
    finished: bool = False,
) -> Dict[str, Any]:
    """A run in progress, for the Build tab: each case's runs so far as
    "p"/"f" marks, how many are playing and how many were skipped, and the
    totals. Times are seconds since the epoch."""
    rows = []
    for case in cases:
        marks = "".join("p" if r.passed else "f" for r in done[case.id])
        rows.append(
            {
                "id": case.id,
                "title": getattr(case, "title", None),
                "marks": marks,
                "running": running[case.id],
                "skipped": skipped[case.id],
                "needed": case.needed,
                "passed": marks.count("p") >= case.needed,
                "failed": _hopeless(case, done[case.id], runs),
            }
        )
    calls = runs * len(cases)
    played = sum(len(r["marks"]) for r in rows)
    return {
        "startedAt": started,
        "updatedAt": time.time(),
        "finished": finished,
        "runs": runs,
        "calls": calls,
        "played": played,
        "skipped": sum(skipped.values()),
        "playing": sum(running.values()),
        "cases": rows,
    }


#: Where a run in progress is written, in the service folder the builder's
#: agent runs in, for the Build tab to show (never part of a roleplay).
PROGRESS_FILE = ".lab_case_progress.json"
#: Said when a full run passes every case: the character is finished.
FINISHED = (
    "Every case passes on this code: the character is finished. Change nothing "
    "in it now; write the story and the scorecard and do the final check. If one "
    "of those asks for a change in the character, make the smallest one and run "
    "this again: every case runs again before the build can be ready."
)


def write_progress(state: Dict[str, Any], path: Optional[Path] = None) -> None:
    """Write the live state whole, so a reader never sees half a file."""
    path = path or Path(PROGRESS_FILE)
    temp = path.with_name(path.name + ".tmp")
    temp.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
    os.replace(temp, path)


def _pooled(
    case: Case, old: Dict[str, Any], new: Dict[str, Any], *, runs: int = kit.RUNS
) -> Dict[str, Any]:
    """One case's old and new runs of the same code, as one result: it passes
    only at the rate the case runner asks for (needed of runs)."""
    total = int(old.get("runs", 0)) + int(new.get("runs", 0))
    passes = int(old.get("passes", 0)) + int(new.get("passes", 0))
    merged = dict(new)
    merged["runs"] = total
    merged["passes"] = passes
    merged["passed"] = total >= runs and passes * runs >= case.needed * total
    merged["pooled"] = True
    return merged


def merge(
    roleplay_cls: Type[Roleplay],
    previous: Optional[Dict[str, Any]],
    cases: Sequence[Case],
    fresh: Sequence[Dict[str, Any]],
    judge_model: str,
    *,
    current: Optional[str] = None,
) -> Dict[str, Any]:
    """The results file with some cases' fresh results written in. The file
    keeps the fingerprint of its last full run (None before one)."""
    current = current or kit.fingerprint(roleplay_cls)
    data = dict(previous or {})
    if not data:
        data = runner.results_file(roleplay_cls, [], judge_model)
        data["fingerprint"] = None
    by_id = {c.id: c for c in cases}
    entries = {r.get("id"): r for r in data.get("cases") or []}
    for result in fresh:
        result = dict(result, fingerprint=current)
        old = entries.get(result["id"])
        # A result from a full run carries the file's fingerprint.
        old_code = old and old.get("fingerprint", data.get("fingerprint"))
        if old is not None and old_code == current and not old.get("passed"):
            result = _pooled(by_id[result["id"]], old, result)
        entries[result["id"]] = result
    # In the cases' order; a result for a case that no longer exists goes.
    data["cases"] = [entries[c.id] for c in cases if c.id in entries]
    data["partial"] = True
    return data


def plan(
    cases: Sequence[Case], previous: Optional[Dict[str, Any]], current: str
) -> Tuple[str, List[Case]]:
    """What a run without --case plays, decided here rather than by the
    builder (which re-ran every case after each fix, 8 minutes a time):

    - "full": no results yet, or every case passes on its latest result but
      the code changed since the last full run (the final confirmation);
    - "some": only the cases that failed or have no result yet;
    - "none": every case passes on this code; nothing to run.
    """
    if not previous or not previous.get("cases"):
        return "full", list(cases)
    latest = {r.get("id"): r for r in previous.get("cases") or []}
    need = [c for c in cases if not (latest.get(c.id) or {}).get("passed")]
    if need:
        return "some", need
    if previous.get("fingerprint") == current:
        # Passing re-runs of the very code of the last full run: nothing new.
        return "none", []
    return "full", list(cases)


def stamp(results: Sequence[Dict[str, Any]], current: str) -> List[Dict[str, Any]]:
    return [dict(r, fingerprint=current) for r in results]


def describe(cases: Sequence[Case], results: Sequence[Dict[str, Any]]) -> str:
    text = runner.describe(cases, results)
    stopped = [r["id"] for r in results if r.get("stoppedEarly")]
    pooled = [r["id"] for r in results if r.get("pooled")]
    if stopped:
        text += "\nStopped early (could no longer pass): " + ", ".join(stopped)
    if pooled:
        text += "\nPooled with the last runs of the same code: " + ", ".join(pooled)
    return text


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
    current = kit.fingerprint(roleplay_cls)
    # What the character is as these runs start, for the Build tab to tell
    # when it changed after its cases passed (``build_lock``).
    played = build_lock.behaviour_sha(kit.package_dir(roleplay_cls))
    previous = kit.load_results(roleplay_cls)
    if args.case:
        unknown = set(args.case) - {c.id for c in cases}
        if unknown:
            print(f"No case {sorted(unknown)}.", file=sys.stderr)
            return 2
        how, chosen = "some", [c for c in cases if c.id in args.case]
    else:
        how, chosen = plan(cases, previous, current)
        if args.all and how == "some":
            # The final run: every case on this code, so the results are for it.
            how, chosen = "full", list(cases)
    if how == "none":
        print(
            f"Every case passes on this code ({len(cases)} cases); nothing to run. "
            "Go on to the final check."
        )
        return 0
    if how == "some" and not args.case:
        print(
            f"Running only the {len(chosen)} cases that failed or have no result: "
            + ", ".join(c.id for c in chosen)
            + ". Every case runs again once these all pass."
        )
    results = await run_rounds(
        roleplay_cls,
        chosen,
        judge_model=args.judge_model,
        concurrent=args.concurrent,
        report=write_progress,
    )
    if how == "some":
        data = merge(
            roleplay_cls, previous, cases, results, args.judge_model, current=current
        )
        ids = {c.id for c in chosen}
        shown = [r for r in data["cases"] if r.get("id") in ids]
        print(describe(chosen, shown))
        passing = sum(1 for r in data["cases"] if r.get("passed"))
        print(f"{passing} of {len(cases)} cases pass on their latest result.")
    else:
        data = runner.results_file(
            roleplay_cls, stamp(results, current), args.judge_model
        )
        shown = data["cases"]
        print(describe(chosen, shown))
        data["fullSha"] = played
    data["packageSha"] = played
    runner.write_results(roleplay_cls, data)
    print(f"Wrote {kit.results_path(roleplay_cls)}")
    if how == "full":
        left = kit.coverage_problems(roleplay_cls, cases)
        if left:
            print("Still missing:", *left, sep="\n  ")
        elif all(r.get("passed") for r in shown):
            print(FINISHED)
    return 0 if all(r.get("passed") for r in shown) else 1


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.core.roleplay_lab.case_rounds",
        description=(
            "Run what a Lab roleplay's test cases need: every case the first "
            "time, then only the cases that failed or are new, and every case "
            "once more when they all pass. Results are saved in TESTS.json."
        ),
    )
    parser.add_argument("roleplay", help="its code (LAB-009) or id (vikram-few-words)")
    parser.add_argument(
        "--case", action="append", help="run this case only (repeat); saved"
    )
    parser.add_argument(
        "--all",
        action="store_true",
        help="run every case (unless all already pass on this code): the final run",
    )
    parser.add_argument("--judge-model", default=runner.JUDGE_MODEL)
    parser.add_argument("--concurrent", type=int, default=runner.CONCURRENT)
    args = parser.parse_args(argv)
    if not 1 <= args.concurrent <= 20:
        parser.error("concurrent must be 1 to 20")
    return asyncio.run(_cli(args))


if __name__ == "__main__":  # pragma: no cover - a command for the builder
    sys.exit(main())
