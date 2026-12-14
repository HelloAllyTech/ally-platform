"""ING-032 Shared cases: a test case an ingredient gives every roleplay that
pins it, written when the same failure keeps coming back.

Failures are recorded in the Lab's private wisdom store in one taxonomy (too
polished, opened up too fast, repetitive…). When one kind recurs, three times
or more across two or more roleplays that pin the same ingredient, the store
proposes a **shared case** for that ingredient (``lab_failure_summary`` on the
Lab's MCP). Claude Code reviews the proposal and, if it holds, writes the case
here: a function that builds an ordinary :class:`~app.ingredients.cases.Case`
for any roleplay pinning the ingredient, from that roleplay's own character
and story. So the case is instantiated for every roleplay that pins it, today
and later.

Shared cases stay code in the repo, like every case. Their results go in
``SHARED_TESTS.json`` beside the roleplay's own ``TESTS.json`` (written by
``python -m app.core.roleplay_lab.wisdom.shared_runner LAB-002``), stamped
with the roleplay's fingerprint and the shared case's own, and a plain test
(``tests/unit/ingredients/test_shared_cases.py``) fails while any is missing,
stale or failing. A shared case's id is ``LAB-002-S01``: the roleplay's code
and the shared case's number, so it never clashes with the roleplay's own.
"""

from __future__ import annotations

import hashlib
import inspect
import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple, Type

from app.ingredients import cases as kit
from app.ingredients.cases import Case

CODE = "ING-032"
RESULTS_FILE = "SHARED_TESTS.json"
SHARED_ID = re.compile(r"^S\d{2}$")


@dataclass(frozen=True)
class SharedCase:
    #: ``S01``…: unique across all shared cases, never reused.
    id: str
    #: The ingredient that gives it: every roleplay pinning it gets the case.
    ingredient: str
    #: The failure kind it guards against (the wisdom store's taxonomy).
    guards: str
    title: str
    #: The failures that proposed it (``FAIL-12``…), for the record.
    from_failures: Tuple[str, ...]
    #: Builds the case for one roleplay: its id is given; None when the
    #: roleplay's story cannot hold it (say why in the function).
    build: Callable[[Type[Any], str], Optional[Case]]

    def case_id(self, roleplay_cls: Type[Any]) -> str:
        return f"{roleplay_cls.manifest.code}-{self.id}"

    def definition_hash(self) -> str:
        source = inspect.getsource(self.build)
        digest = hashlib.sha256(
            f"{self.id}|{self.ingredient}|{self.guards}|{self.title}|{source}".encode()
        )
        return digest.hexdigest()[:16]


#: Every shared case, by number. None yet: the first come from the failure
#: proposals once staff ratings and failure records collect.
SHARED_CASES: Tuple[SharedCase, ...] = ()


def pinned_codes(roleplay_cls: Type[Any]) -> List[str]:
    return [pin.split("@")[0] for pin in roleplay_cls.manifest.ingredients]


def for_roleplay(
    roleplay_cls: Type[Any], shared: Tuple[SharedCase, ...] = SHARED_CASES
) -> List[Tuple[SharedCase, Case]]:
    """The shared cases a roleplay gets: one per shared case of an ingredient
    it pins, built for it."""
    codes = set(pinned_codes(roleplay_cls))
    found = []
    for item in shared:
        if item.ingredient not in codes:
            continue
        case = item.build(roleplay_cls, item.case_id(roleplay_cls))
        if case is not None:
            found.append((item, case))
    return found


def fingerprint(roleplay_cls: Type[Any], items: List[Tuple[SharedCase, Case]]) -> str:
    """The roleplay's own fingerprint and each shared case's definition."""
    parts = [kit.fingerprint(roleplay_cls)] + sorted(
        f"{item.id}:{item.definition_hash()}" for item, _ in items
    )
    return "sha256:" + hashlib.sha256("|".join(parts).encode()).hexdigest()


def results_path(roleplay_cls: Type[Any]) -> Path:
    return kit.package_dir(roleplay_cls) / RESULTS_FILE


def load_results(roleplay_cls: Type[Any]) -> Optional[Dict[str, Any]]:
    path = results_path(roleplay_cls)
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def definition_problems(shared: Tuple[SharedCase, ...] = SHARED_CASES) -> List[str]:
    found = []
    ids = [s.id for s in shared]
    if len(set(ids)) != len(ids):
        found.append("two shared cases have the same id")
    for item in shared:
        if not SHARED_ID.match(item.id):
            found.append(f"{item.id}: a shared case id looks like S01")
        if not re.match(r"^ING-\d{3}$", item.ingredient):
            found.append(f"{item.id}: its ingredient looks like ING-005")
        if not item.from_failures:
            found.append(f"{item.id}: cite the failures that proposed it")
    return found


def problems(
    roleplay_cls: Type[Any], shared: Tuple[SharedCase, ...] = SHARED_CASES
) -> List[str]:
    """What stops a roleplay from shipping on its shared cases, for CI."""
    items = for_roleplay(roleplay_cls, shared)
    if not items:
        return []
    broken = definition_problems(shared)
    if broken:
        return broken
    code = roleplay_cls.manifest.code
    run = f"run: python -m app.core.roleplay_lab.wisdom.shared_runner {code}"
    results = load_results(roleplay_cls)
    if results is None:
        return [f"no {RESULTS_FILE}; {run}"]
    found = []
    if results.get("fingerprint") != fingerprint(roleplay_cls, items):
        found.append(f"{RESULTS_FILE} is for different code or cases; {run}")
    by_id = {r.get("id"): r for r in results.get("cases") or []}
    for _, case in items:
        result = by_id.get(case.id)
        if result is None:
            found.append(f"{case.id} has no result; {run}")
        elif result.get("runs", 0) < kit.RUNS or result.get("passes", 0) < case.needed:
            found.append(
                f"{case.id} passed {result.get('passes', 0)} of "
                f"{result.get('runs', 0)} runs"
            )
    return found


def reference() -> str:
    if not SHARED_CASES:
        return "## The shared cases\n\nNone yet."
    lines = [
        "## The shared cases",
        "",
        "| Id | Ingredient | Guards | Title |",
        "|---|---|---|---|",
    ]
    lines += [
        f"| {s.id} | {s.ingredient} | `{s.guards}` | {s.title} |" for s in SHARED_CASES
    ]
    return "\n".join(lines)
