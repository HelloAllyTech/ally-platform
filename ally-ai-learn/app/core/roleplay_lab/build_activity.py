"""What a build's agent is doing right now, for the person waiting on it.

Read from the agent's own tool calls (what it is running or editing), never from
what it says about itself, so the Build tab can always say something true:
``now`` is one of

* ``reading``: looking things up (files, the skill, the catalog);
* ``writing``: writing or changing the roleplay's files;
* ``tests``: writing or changing its test situations (``cases.py``);
* ``tidy``: tidying the code (``make fix``, ``make lint`` and the like);
* ``precheck``: trying the character out in a few short calls;
* ``cases``: running every test situation;
* ``retest``: re-running only the situations in ``cases``;
* ``check``: the final check;
* ``thinking``: nothing running: the model is deciding what to do next.

It also counts what tells a person the agent may be going in circles: code
tidied again and again with no test in between, and a situation re-run many
times. The Build tab turns these into plain words.
"""

from __future__ import annotations

import re
from pathlib import PurePosixPath
from typing import Any, Dict, List, Optional, Tuple

#: A tool call that ended this long ago no longer says what the agent is doing.
FRESH_MS = 60_000

EDITS = {"edit", "write", "patch", "multiedit"}
CASE = re.compile(r"--case[= ]+(\S+)")
#: A situation's line in the test runners' printed results.
RAN = re.compile(r"^(?:PASS|FAIL) (LAB-\d+-[A-Z]+\d+) ", re.M)
TIDY = re.compile(r"\bmake (fix|lint)\b|\bblack\b|\bflake8\b|\bisort\b|\bruff\b")
#: Kinds that are one stretch of work for "since when": editing and tidying
#: alternate, and the person sees that as one step.
WORK = {"reading", "writing", "tests", "tidy"}


def kind_of(part: Dict[str, Any]) -> Tuple[str, List[str]]:
    """One tool call's kind, and the situations it re-runs (``retest`` only)."""
    tool = str(part.get("tool") or "")
    given = (part.get("state") or {}).get("input") or {}
    if tool == "bash":
        command = str(given.get("command") or "")
        if "builder verify" in command:
            return "check", []
        if "case_runner" in command or "case_rounds" in command:
            ids = CASE.findall(command)
            return ("retest", ids) if ids else ("cases", [])
        if "precheck" in command:
            return "precheck", []
        if TIDY.search(command):
            return "tidy", []
        return "reading", []
    if tool in EDITS:
        path = PurePosixPath(str(given.get("filePath") or ""))
        return ("tests" if path.name == "cases.py" else "writing"), []
    return "reading", []


def ran_of(kind: str, cases: List[str], state: Dict[str, Any]) -> List[str]:
    """The situations a test run ran: those it names, or, when it lets the
    runner choose (``case_rounds`` with no ``--case`` runs the failing ones),
    those in its printed results."""
    if kind not in {"cases", "retest"}:
        return []
    if cases:
        return cases
    return RAN.findall(str(state.get("output") or ""))


def _calls(messages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    calls = []
    for message in messages or []:
        for part in message.get("parts") or []:
            if part.get("type") != "tool":
                continue
            state = part.get("state") or {}
            times = state.get("time") or {}
            kind, cases = kind_of(part)
            calls.append(
                {
                    "kind": kind,
                    "cases": cases,
                    "ran": ran_of(kind, cases, state),
                    "running": state.get("status") == "running",
                    "start": times.get("start"),
                    "end": times.get("end"),
                }
            )
    return calls


def _same_stretch(a: str, b: str) -> bool:
    return a == b or (a in WORK and b in WORK)


def read(messages: List[Dict[str, Any]], now_ms: int) -> Dict[str, Any]:
    """What the agent is doing as of ``now_ms`` (it is assumed busy)."""
    calls = _calls(messages)
    last = calls[-1] if calls else None
    fresh = last is not None and (
        last["running"] or (last["end"] or 0) >= now_ms - FRESH_MS
    )
    now = last["kind"] if fresh else "thinking"
    since: Optional[int] = None
    if fresh:
        for call in reversed(calls):
            if not _same_stretch(call["kind"], now):
                break
            since = call["start"] or since
    else:
        since = (last or {}).get("end")

    # Code tidied again and again, with no test run in between.
    tidy_runs = 0
    for call in reversed(calls):
        if call["kind"] in {"precheck", "cases", "retest", "check"}:
            break
        tidy_runs += call["kind"] == "tidy"
    # How often each situation has been re-run, and how often after a change
    # to the roleplay: a try at fixing it. Re-running it unchanged (to pool
    # runs) is not a try, and one run of several situations is one try for
    # each, whether the agent named them or the runner chose them (D10's
    # builder never named them, and 9 tries went uncounted).
    retests: Dict[str, int] = {}
    tries: Dict[str, int] = {}
    edited = False
    for call in calls:
        if call["kind"] in {"writing", "tests"}:
            edited = True
        elif call["kind"] in {"cases", "retest"}:
            for case in call["ran"]:
                retests[case] = retests.get(case, 0) + 1
                if edited:
                    tries[case] = tries.get(case, 0) + 1
            edited = False

    return {
        "now": now,
        "cases": last["cases"] if fresh and last else [],
        "sinceMs": since,
        "tidyRuns": tidy_runs,
        "retests": retests,
        "tries": tries,
    }
