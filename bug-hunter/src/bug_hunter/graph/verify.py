"""Verification is code, not judgement (spec §5): the repro test must pass, the app's
checks may not add failures against the baseline, and the repro files must be the
ones reproduce wrote.
"""

from __future__ import annotations

import hashlib
from pathlib import Path

from bug_hunter.graph.baseline import Baseline
from bug_hunter.tools.runner import RunResult


def file_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def hashes_for(app_root: Path, rel_paths: list[str]) -> dict[str, str]:
    out: dict[str, str] = {}
    for rel in rel_paths:
        path = app_root / rel
        if path.is_file():
            out[rel] = file_hash(path)
    return out


def hashes_match(app_root: Path, expected: dict[str, str]) -> bool:
    return all(
        (app_root / rel).is_file() and file_hash(app_root / rel) == digest
        for rel, digest in expected.items()
    )


def ignored(test: str, ignore: set[str]) -> bool:
    """The repro test, matched by name with or without its describe prefix (Jest
    joins with `` › ``, Vitest with `` > ``)."""
    return test in ignore or any(
        i and (test.endswith(f" › {i}") or test.endswith(f" > {i}")) for i in ignore
    )


def new_failures(after: RunResult, baseline: Baseline, ignore: set[str]) -> list[str]:
    """Failing tests after the fix that did not fail on the untouched code.

    The repro test runs in both and fails on the untouched code by design, so a
    baseline whose only failure is the repro is a clean baseline: before 2026-12-23 it
    counted as "already failing" and every failure after the fix was excused (PR #758:
    7 broken ally-be tests reported as "0 new failures").
    """
    if after.passed:
        return []
    before = set(baseline.failing_tests)
    now = [t for t in after.failing_tests if t not in before and not ignored(t, ignore)]
    if now:
        return now
    pre_existing = [t for t in baseline.failing_tests if not ignored(t, ignore)]
    if pre_existing:
        return []  # the same failures the untouched code had
    if not baseline.passed and not baseline.failing_tests:
        return []  # the untouched code failed unparsably too: nothing to compare
    if after.exit_code != 0:
        # failed without a new parsable test name (compile error, crash): blame it
        return [f"{after.kind} failed without a parsable failing test (see excerpt)"]
    return []


def check_passes(after: RunResult, baseline: Baseline | None) -> bool:
    """lint / typecheck: a failure counts only if the untouched code passed."""
    if after.skipped or after.passed:
        return True
    return baseline is not None and not baseline.passed
