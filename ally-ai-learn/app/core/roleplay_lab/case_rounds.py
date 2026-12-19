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
  time, then only the cases that failed or have no result, and, when they all
  pass, once more only the cases whose pass was on earlier code (the final
  confirmation). **A case that passed on this exact code never runs again**,
  not even with ``--all``; with nothing left, it runs nothing.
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
import re
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple, Type

from app.core.logger import get_logger
from app.core.roleplay_lab import build_lock
from app.core.roleplay_lab import case_runner as runner
from app.core.roleplay_lab.contract import Roleplay
from app.core.roleplay_lab.models import LabModel
from app.core.roleplay_lab.practice import FAILED, find_roleplay, play_practice_run
from app.core.roleplay_lab.scorecard import GOOD_PLAYER, POOR_PLAYERS
from app.ingredients import cases as kit
from app.ingredients.cases import Case
from app.ingredients.practice import BY_KEY

logger = get_logger(__name__)


#: The contrast (a good listener's whole call, a poor counselor's) is the point
#: of a roleplay and the most random of its cases: a character who gets it right
#: 7 calls in 10 passes 4 of 5 about half the time. In a build it plays 10 runs
#: and needs 8, which such a character does not pass by luck (a stricter bar
#: than the case runner's, so its results file still clears CI).
CONTRAST_RUNS = 10
CONTRAST_NEEDED = 8


def contrast(case: Case) -> bool:
    return case.player in (GOOD_PLAYER,) + tuple(POOR_PLAYERS)


def runs_of(case: Case, runs: int = kit.RUNS) -> int:
    """How many runs the case plays when ``runs`` are asked for."""
    return CONTRAST_RUNS if contrast(case) and runs == kit.RUNS else runs


def needed_of(case: Case, runs: int = kit.RUNS) -> int:
    """How many of them must pass."""
    return CONTRAST_NEEDED if contrast(case) and runs == kit.RUNS else case.needed


@dataclass
class TracedResult(runner.RunResult):
    """A played run, with how each counselor turn moved the gate feeling."""

    trail: Dict[str, Any] = field(default_factory=dict)


def trail_of(roleplay_cls: Type[Roleplay], turns: Sequence[Any]) -> Dict[str, Any]:
    """How the counselor's turns of a played call moved the feeling that opens
    the secrets: each turn's meant and landed move, the change, the level after
    it and the secrets it opened. Replayed on a fresh mind, so no model call."""
    state = kit.fresh_state(roleplay_cls)
    gates = tuple(getattr(state, "GATES", ()) or ())
    if state is None or not gates:
        return {}
    feeling = state.GATE_FEELING
    start = getattr(state, feeling)
    steps = []
    for turn in turns:
        if turn.landed is None:
            steps.append({"turn": turn.turn, "meant": turn.intended, "landed": None})
            continue
        before = getattr(state, feeling)
        opened = state.apply(turn.landed)
        after = getattr(state, feeling)
        steps.append(
            {
                "turn": turn.turn,
                "meant": turn.intended,
                "landed": turn.landed,
                "change": round(after - before, 3),
                "level": round(after, 3),
                "opened": [g.title for g in opened],
            }
        )
    return {
        "feeling": feeling,
        "start": start,
        "first": min(g.unlocks_at for g in gates),
        "steps": steps,
    }


async def run_played_traced(
    roleplay_cls: Type[Roleplay],
    case: Case,
    *,
    make_model: Callable[..., Any] = LabModel,
    judge_model: str = runner.JUDGE_MODEL,
) -> runner.RunResult:
    """:func:`case_runner.run_played`, keeping the call's trail. The same
    play, checks and judge: only the turns, which the case runner drops, are
    kept."""
    room = runner._room(case)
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
        return runner.RunResult(["the practice run broke partway"])
    state = roleplay.mind.state
    labels = sorted(b for b, n in roleplay.observer.tally.items() if n)
    failures = kit.outcome_failures(
        case,
        before=runner._feelings(start),
        after=runner._feelings(state),
        unlocked=state.unlocked,
        labels=labels,
    )
    lines = [
        ("counselor" if who == "counselor" else "character", text)
        for who, text in roleplay.transcript
    ]
    verdict = await runner._judge(
        case,
        roleplay,
        lines,
        make_model=make_model,
        judge_model=judge_model,
        room=room,
    )
    failures += kit.verdict_failures(case, verdict)
    return TracedResult(
        failures,
        lines,
        labels,
        verdict.reason if verdict is not None else "",
        trail=trail_of(roleplay_cls, run.turns),
    )


#: How a run's failures begin when the judge failed it, and when a label it
#: asked for was missing (app.ingredients.cases).
JUDGE_FAILED = "the character did not do as expected"
UNLABELLED = "not labelled "
#: Failing calls whose trail a contrast case's result keeps.
TRAILS_KEPT = 2


def trails(results: Sequence[runner.RunResult]) -> Dict[str, Any]:
    """A contrast case's trails: how each meant move landed over all its runs,
    and the turn-by-turn trail of its first failing calls."""
    traced = [r for r in results if getattr(r, "trail", None)]
    if not traced:
        return {}
    landings: Dict[str, Dict[str, int]] = {}
    for r in traced:
        for step in r.trail["steps"]:
            row = landings.setdefault(step["meant"], {})
            key = step["landed"] or "unread"
            row[key] = row.get(key, 0) + 1
    first = traced[0].trail
    failed = [r for r in traced if not r.passed]
    labelled: Dict[str, int] = {}
    for r in results:
        for label in r.labels:
            labelled[label] = labelled.get(label, 0) + 1
    return {
        "feeling": first["feeling"],
        "start": first["start"],
        "first": first["first"],
        "landings": landings,
        "failing": [r.trail["steps"] for r in failed][:TRAILS_KEPT],
        # Calls the judge failed though the mind opened a secret all the same.
        "openedAnyway": sum(
            any(s.get("opened") for s in r.trail["steps"])
            and any(f.startswith(JUDGE_FAILED) for f in r.failures)
            for r in failed
        ),
        # The labels its calls got, and the ones they were asked for but lacked.
        "labelled": labelled,
        "unlabelled": sorted(
            {
                f[len(UNLABELLED) :]
                for r in failed
                for f in r.failures
                if f.startswith(UNLABELLED)
            }
        ),
    }


TRAIL_ADVICE = (
    "To part good from poor counseling, change what each landing earns or costs "
    "(EFFECTS in mind.py) or how the mind reads a move (its prompt), where the "
    "trail shows the line crossed; not where {feeling} starts or where a secret "
    "opens, which moves it for every counselor."
)


#: Said when a good listener's call fails though the mind opened the secret.
SILENT_ADVICE = (
    "In {n} of these failing calls his mind opened a secret and he still did "
    "not say it: the numbers are right, his words are not. Whatever stays in "
    "his prompt after a secret opens (persona.md, prompts/actor.md, the "
    "low-trust lines of describe_feelings) must not tell him to hide, stay "
    "vague or steer back to what he asked for: that belongs only in the "
    "secret's deflection, which leaves his prompt when the secret opens. Then "
    "let the secret's content say how it comes out once he feels understood, "
    'in his own terms ("You are desperate to get this off your chest. Once you '
    'feel understood, you admit it without waiting for a specific question."): '
    "it is in his prompt only once the secret opens, so a fixer never gets it. "
    "Never as an order (MUST)."
)


def describe_trail(trail: Dict[str, Any]) -> List[str]:
    if not trail:
        return []
    feeling = trail["feeling"]
    lines = ["     How the counselor's moves landed (meant: landed count):"]
    for meant, row in sorted(trail["landings"].items()):
        got = ", ".join(f"{k} {n}" for k, n in sorted(row.items(), key=lambda x: -x[1]))
        lines.append(f"       {meant}: {got}")
    for n, steps in enumerate(trail["failing"], 1):
        lines.append(
            f"     Failing call {n}: {feeling} starts {trail['start']:.2f}, the "
            f"first secret opens at {trail['first']:.2f}"
        )
        for s in steps:
            if s["landed"] is None:
                lines.append(f"       t{s['turn']} meant {s['meant']}, not read")
                continue
            opened = f" · opens: {', '.join(s['opened'])}" if s["opened"] else ""
            lines.append(
                f"       t{s['turn']} meant {s['meant']}, landed {s['landed']} "
                f"{s['change']:+.2f} → {s['level']:.2f}{opened}"
            )
    if trail.get("unlabelled"):
        got = ", ".join(
            f"{k} {n}"
            for k, n in sorted(trail.get("labelled", {}).items(), key=lambda x: -x[1])
        )
        lines.append(
            f"     Asked for {', '.join(trail['unlabelled'])}, which its calls did "
            f"not get; they got: {got or 'no labels'}. The player plays the same "
            "moves every time: ask for a label of the roleplay's focus skills that "
            "most of its calls got, not one it never does."
        )
    if trail.get("listener") and trail.get("openedAnyway"):
        lines.append("     " + SILENT_ADVICE.format(n=trail["openedAnyway"]))
    else:
        lines.append("     " + TRAIL_ADVICE.format(feeling=feeling))
    return lines


def _hopeless(case: Case, results: Sequence[runner.RunResult], runs: int) -> bool:
    """Whether the case can no longer reach the passes it needs."""
    failed = sum(not r.passed for r in results)
    return failed > runs_of(case, runs) - needed_of(case, runs)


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
    plays = play or {"played": run_played_traced, "scripted": runner.run_scripted}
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
    most = max((runs_of(c, runs) for c in cases), default=0)
    await asyncio.gather(
        *(one(c) for n in range(most) for c in cases if n < runs_of(c, runs))
    )
    tell(finished=True)
    found = []
    for case in cases:
        entry = runner.case_result(case, done[case.id])
        if contrast(case) and runs == kit.RUNS:
            need = needed_of(case, runs)
            entry["needed"] = need
            entry["passed"] = (
                len(done[case.id]) >= runs_of(case, runs) and entry["passes"] >= need
            )
        entry["stoppedEarly"] = skipped[case.id]
        if contrast(case):
            trail = trails(done[case.id])
            if trail:
                trail["listener"] = case.player == GOOD_PLAYER
                entry["trail"] = trail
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
                "needed": needed_of(case, runs),
                "passed": marks.count("p") >= needed_of(case, runs),
                "failed": _hopeless(case, done[case.id], runs),
            }
        )
    calls = sum(runs_of(c, runs) for c in cases)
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
#: The contrast cases as they were at a build's first full run, in the service
#: folder the agent runs in (never part of a roleplay). Written only in a build.
LOCK_FILE = ".lab_contrast_lock.json"
#: What a contrast case may not change once locked: who plays, how long, and
#: what must open or stay shut. Its description may still be reworded.
LOCKED = ("player", "turns", "opens", "stays_shut")


def _locked_view(case: Case) -> Dict[str, Any]:
    return {
        "player": case.player,
        "turns": case.turns,
        "opens": sorted(case.expect.opens),
        "stays_shut": sorted(case.expect.stays_shut),
    }


def lock_problems(cases: Sequence[Case], path: Optional[Path] = None) -> List[str]:
    """How the contrast cases differ from the lock: one line each."""
    path = path or Path(LOCK_FILE)
    try:
        locked = json.loads(path.read_text())
    except (OSError, ValueError):
        return []
    now = {c.id: c for c in cases}
    found = []
    for case_id, was in locked.items():
        case = now.get(case_id)
        if case is None:
            found.append(f"{case_id} was removed")
            continue
        view = _locked_view(case)
        for key in LOCKED:
            if view[key] != was.get(key):
                found.append(f"{case_id} {key} is {view[key]!r}, was {was.get(key)!r}")
    return found


def write_lock(cases: Sequence[Case], path: Optional[Path] = None) -> None:
    """Lock the contrast cases not yet locked (a new one is locked as it is)."""
    path = path or Path(LOCK_FILE)
    try:
        locked = json.loads(path.read_text())
    except (OSError, ValueError):
        locked = {}
    for case in cases:
        if contrast(case) and case.id not in locked:
            locked[case.id] = _locked_view(case)
    path.write_text(json.dumps(locked, indent=1))


def _in_a_build() -> bool:
    return bool(os.environ.get("ROLEPLAY_LAB_BUILD_BASE"))


#: The unit tests a roleplay's own files must pass, which the final check runs
#: with the rest: every call's shared checks (its persona's fixed facts, voice,
#: portrait), its own test file, and every journal's. D11 found ten of these
#: failing at minute 45, each from a file written at minute 5.
STRUCTURE_TESTS = (
    "tests/unit/roleplays/test_every_call.py",
    "tests/unit/ingredients/test_journal.py",
)


def structure_problems(roleplay_cls: Type[Roleplay]) -> List[str]:
    """The failing unit tests of a roleplay's own files (``FAILED ...`` lines),
    run as the final check runs them; none when they pass."""
    import subprocess

    package = kit.package_dir(roleplay_cls).name
    own = Path("tests/unit/roleplays") / f"test_{package}.py"
    paths = list(STRUCTURE_TESTS) + ([str(own)] if own.exists() else [])
    code = roleplay_cls.manifest.code
    done = subprocess.run(
        [sys.executable, "-m", "pytest", *paths, "-q", "--no-cov"]
        + ["-p", "no:cacheprovider", "-k", f"{code} or not LAB-"],
        capture_output=True,
        text=True,
        timeout=600,
    )
    if done.returncode == 0:
        return []
    failed = [
        line.strip()
        for line in done.stdout.splitlines()
        if line.startswith(("FAILED", "ERROR"))
    ]
    return failed or done.stdout.strip().splitlines()[-12:]


def tidy_problems(roleplay_cls: Type[Roleplay]) -> List[str]:
    """Format the roleplay's files as ``make fix`` does, then the flake8
    problems left (lines too long), before its version is stamped. D14 passed
    every case, then ``make fix`` and two re-wrapped lines changed the files,
    so its results were for other code and the re-run cost the build."""
    import subprocess

    package = kit.package_dir(roleplay_cls)
    own = Path("tests/unit/roleplays") / f"test_{package.name}.py"
    paths = [str(package)] + ([str(own)] if own.exists() else [])
    for tool in ("isort", "black"):
        subprocess.run(
            [sys.executable, "-m", tool, "-q", *paths],
            capture_output=True,
            text=True,
            timeout=120,
        )
    done = subprocess.run(
        [sys.executable, "-m", "flake8", *paths],
        capture_output=True,
        text=True,
        timeout=120,
    )
    return [line.strip() for line in done.stdout.splitlines() if line.strip()]


#: Practice calls at once for the scorecard run alongside a full run, which
#: has the case calls to share the rate limits with.
SCORECARD_ALONGSIDE_CONCURRENT = 10


async def start_scorecard(roleplay_cls: Type[Roleplay]) -> Optional[Any]:
    """Start the release scorecard (ING-037) beside a full run of the cases in
    a build, unless it is already for this code. D15 passed every case, then
    its scorecard's skill gap fell short, and the mind it retuned for that ran
    every case again at minute 40: run alongside, the gap comes with the
    first failures, and a scorecard on the final code is already written."""
    from app.core.roleplay_lab import scorecard

    now = scorecard.summary(roleplay_cls)
    if now is not None and now.get("current"):
        return None
    return await asyncio.create_subprocess_exec(
        sys.executable,
        "-m",
        "app.core.roleplay_lab.scorecard",
        roleplay_cls.manifest.code,
        "--concurrent",
        str(SCORECARD_ALONGSIDE_CONCURRENT),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )


#: What the scorecard's output keeps: the players' averages and the verdict.
_SCORECARD_LINES = re.compile(r"^\s+\S.* average |^(PASS|FAIL) skill gap ")


async def scorecard_said(process: Any) -> str:
    out, _ = await process.communicate()
    kept = [
        line.rstrip()
        for line in (out or b"").decode(errors="replace").splitlines()
        if _SCORECARD_LINES.match(line)
    ]
    if not kept:
        return "The release scorecard (run alongside) did not finish."
    verdict = kept[-1]
    tail = (
        ""
        if verdict.startswith("PASS")
        else (
            "\nThe final check needs this gap: fix it with the failing cases, in "
            "the character (how much each poor move costs), not the cases."
        )
    )
    return "Release scorecard, run alongside (ING-037):\n" + "\n".join(kept) + tail


def precheck_problems(roleplay_cls: Type[Roleplay]) -> List[str]:
    """The pre-check's failures (its wording errors and the labels each
    scripted move gets), before the first full run of a build: D12's builder
    never ran it, and 5 of its 8 failing cases were labels it would have
    caught in half a minute."""
    import subprocess

    done = subprocess.run(
        [
            sys.executable,
            "-m",
            "app.core.roleplay_lab.devtools.precheck",
            roleplay_cls.manifest.code,
        ],
        capture_output=True,
        text=True,
        timeout=900,
    )
    if done.returncode == 0:
        return []
    failed: List[str] = []
    keep = False
    for line in done.stdout.splitlines():
        if line.startswith(("FAIL", "ERROR")):
            keep = True
            failed.append(line.strip())
        elif keep and line.startswith("     "):
            failed.append("  " + line.strip())  # what it got instead, its move
        else:
            keep = False
    return failed or done.stdout.strip().splitlines()[-15:]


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
    least, need = runs_of(case, runs), needed_of(case, runs)
    merged = dict(new)
    merged["runs"] = total
    merged["passes"] = passes
    merged["passed"] = total >= least and passes * least >= need * total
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
    played: str = "",
) -> Dict[str, Any]:
    """The results file with some cases' fresh results written in. The file
    keeps the fingerprint of its last full run (None before one). Each fresh
    result carries ``packageSha``, the roleplay it ran on (``build_lock``), so
    a pass on an earlier version is not counted as one on this."""
    current = current or kit.fingerprint(roleplay_cls)
    data = dict(previous or {})
    if not data:
        data = runner.results_file(roleplay_cls, [], judge_model)
        data["fingerprint"] = None
    by_id = {c.id: c for c in cases}
    entries = {r.get("id"): r for r in data.get("cases") or []}
    for result in fresh:
        result = dict(result, fingerprint=current, packageSha=played)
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

    - "full": no results yet: every case;
    - "some": only the cases that failed or have no result yet;
    - "confirm": every case passes on its latest result, so once more only the
      cases whose pass was on earlier code (the final confirmation);
    - "none": every case passes on this code; nothing to run.

    A case that passed on this exact code is never played again: its result
    already is one for the code as it stands.
    """
    if not previous or not previous.get("cases"):
        return "full", list(cases)
    latest = {r.get("id"): r for r in previous.get("cases") or []}
    need = [c for c in cases if not (latest.get(c.id) or {}).get("passed")]
    if need:
        return "some", need
    stale = [c for c in cases if not passed_on(latest.get(c.id), previous, current)]
    if not stale:
        return "none", []
    return "confirm", stale


def passed_on(
    result: Optional[Dict[str, Any]], previous: Dict[str, Any], current: str
) -> bool:
    """Whether ``result`` is a pass on the code ``current`` (a result from a
    full run carries the file's fingerprint)."""
    if not result or not result.get("passed"):
        return False
    return result.get("fingerprint", previous.get("fingerprint")) == current


def to_confirm(
    cases: Sequence[Case], previous: Optional[Dict[str, Any]], current: str
) -> List[Case]:
    """What ``--all`` plays: every case without a pass on this code."""
    if not previous or not previous.get("cases"):
        return list(cases)
    latest = {r.get("id"): r for r in previous.get("cases") or []}
    return [c for c in cases if not passed_on(latest.get(c.id), previous, current)]


def confirmed(data: Dict[str, Any], cases: Sequence[Case], current: str) -> bool:
    """Whether every case has a pass on the code ``current``: the results then
    stand for it as a full run's would."""
    latest = {r.get("id"): r for r in data.get("cases") or []}
    return all(passed_on(latest.get(c.id), data, current) for c in cases)


def stamp(
    results: Sequence[Dict[str, Any]], current: str, played: str = ""
) -> List[Dict[str, Any]]:
    return [dict(r, fingerprint=current, packageSha=played) for r in results]


def on_this_version(result: Dict[str, Any], played: str) -> bool:
    """Whether a result ran on the roleplay as it is now (a result with no
    stamp, from before this was kept, is taken as is)."""
    return not result.get("packageSha") or not played or result["packageSha"] == played


def describe(cases: Sequence[Case], results: Sequence[Dict[str, Any]]) -> str:
    text = runner.describe(cases, results)
    for r in results:  # the case runner prints a case's own bar
        case = next((c for c in cases if c.id == r["id"]), None)
        if case is not None and r.get("needed") not in (None, case.needed):
            text = text.replace(
                f"{r['id']} {r['passes']}/{r['runs']} (needs {case.needed})",
                f"{r['id']} {r['passes']}/{r['runs']} (needs {r['needed']})",
            )
    for r in results:
        if not r.get("passed") and r.get("trail"):
            text += f"\n{r['id']}:\n" + "\n".join(describe_trail(r["trail"]))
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
    if _in_a_build():
        untidy = tidy_problems(roleplay_cls)
        if untidy:
            print(
                "Formatted the roleplay's files (as make fix does); fix what "
                "flake8 still finds before the cases run, so the passing run "
                "is on the final code:",
                *untidy,
                sep="\n  ",
                file=sys.stderr,
            )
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
        latest = {r.get("id"): r for r in (previous or {}).get("cases") or []}
        again = [c.id for c in chosen if passed_on(latest.get(c.id), previous, current)]
        if again:
            print(
                "Not run again, they already passed on this code: "
                + ", ".join(again)
                + ". Change the character first if one of them is wrong."
            )
            chosen = [c for c in chosen if c.id not in again]
            if not chosen:
                return 0
    else:
        how, chosen = plan(cases, previous, current)
        if args.all and how == "some":
            # The final run: every case without a pass on this code; a case
            # that already passed on it is not played again.
            how, chosen = "confirm", to_confirm(cases, previous, current)
    if _in_a_build() and how in ("full", "confirm"):
        broken = structure_problems(roleplay_cls)
        if not broken and not (previous or {}).get("fingerprint"):
            broken = precheck_problems(roleplay_cls)
        if broken:
            print(
                "Fix these before the cases run: the roleplay's own unit tests "
                "(the final check runs them) and, before its first full run, "
                "the pre-check (its wording and the labels each move gets).",
                *broken,
                sep="\n  ",
                file=sys.stderr,
            )
            return 2
    if _in_a_build():
        locked = lock_problems(cases)
        if locked:
            print(
                "The good listener, fixer and rusher cases are locked since the "
                "first full run: put them back as they were, and fix the "
                "character instead. If one truly cannot be right, ask the person.",
                *locked,
                sep="\n  ",
                file=sys.stderr,
            )
            return 2
    if how == "none":
        print(
            f"Every case passes on this code ({len(cases)} cases); nothing to run. "
            "Go on to the final check."
        )
        return 0
    if how == "confirm":
        skipped = len(cases) - len(chosen)
        print(
            f"Running the {len(chosen)} cases without a pass on this code: "
            + ", ".join(c.id for c in chosen)
            + (
                f". The {skipped} that already passed on it are not run again."
                if skipped
                else "."
            )
        )
    if how == "some" and not args.case:
        print(
            f"Running only the {len(chosen)} cases that failed or have no result: "
            + ", ".join(c.id for c in chosen)
            + ". Every case runs again once these all pass."
        )
    alongside = (
        await start_scorecard(roleplay_cls)
        if _in_a_build() and how in ("full", "confirm")
        else None
    )
    results = await run_rounds(
        roleplay_cls,
        chosen,
        judge_model=args.judge_model,
        concurrent=args.concurrent,
        report=write_progress,
    )
    if alongside is not None:
        print(await scorecard_said(alongside))
    if how in ("some", "confirm"):
        data = merge(
            roleplay_cls,
            previous,
            cases,
            results,
            args.judge_model,
            current=current,
            played=played,
        )
        ids = {c.id for c in chosen}
        shown = [r for r in data["cases"] if r.get("id") in ids]
        print(describe(chosen, shown))
        if confirmed(data, cases, current):
            # Every case has a pass on this very code: the file stands for it.
            data.update(
                runner.results_file(roleplay_cls, data["cases"], args.judge_model),
                fingerprint=current,
                fullSha=played,
            )
            data.pop("partial", None)
            how = "confirmed"
        here = [r for r in data["cases"] if on_this_version(r, played)]
        passing = sum(1 for r in here if r.get("passed"))
        earlier = sum(1 for r in data["cases"] if not on_this_version(r, played))
        print(
            f"{passing} of {len(cases)} cases pass on this version of the roleplay"
            + (
                f"; {earlier} passed on an earlier version and run again once "
                "the rest pass."
                if earlier
                else "."
            )
        )
    else:
        data = runner.results_file(
            roleplay_cls, stamp(results, current, played), args.judge_model
        )
        shown = data["cases"]
        print(describe(chosen, shown))
        data["fullSha"] = played
        if _in_a_build():
            write_lock(cases)
    data["packageSha"] = played
    runner.write_results(roleplay_cls, data)
    print(f"Wrote {kit.results_path(roleplay_cls)}")
    if how in ("full", "confirmed"):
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
            "time, then only the cases that failed or are new, and, when they "
            "all pass, the cases whose pass was on earlier code. A case that "
            "passed on this code never runs again. Results are saved in "
            "TESTS.json."
        ),
    )
    parser.add_argument("roleplay", help="its code (LAB-009) or id (vikram-few-words)")
    parser.add_argument(
        "--case", action="append", help="run this case only (repeat); saved"
    )
    parser.add_argument(
        "--all",
        action="store_true",
        help="the final run: every case without a pass on this code",
    )
    parser.add_argument("--judge-model", default=runner.JUDGE_MODEL)
    parser.add_argument("--concurrent", type=int, default=runner.CONCURRENT)
    args = parser.parse_args(argv)
    if not 1 <= args.concurrent <= 20:
        parser.error("concurrent must be 1 to 20")
    return asyncio.run(_cli(args))


if __name__ == "__main__":  # pragma: no cover - a command for the builder
    sys.exit(main())
