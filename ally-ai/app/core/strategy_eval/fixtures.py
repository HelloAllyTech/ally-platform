"""Fictional fixture organisations (``evals/strategy-agent/fixtures/*.json``).

Each one has a hidden strategy in the spec §4 sections, fake source material for every
read tool, planted traps and the stub's generic questions. Loading refuses a file not
marked fictional: the repo is public and must never hold real organisations.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.core.strategy_eval.contract import eval_root

#: The spec §4 starting structure, keyed as ally-be's STRATEGY_STARTING_SECTIONS.
SECTION_KEYS = (
    "challenge",
    "aspiration",
    "where_to_play",
    "how_to_win",
    "guiding_policy",
    "non_goals",
    "bets",
    "capabilities",
    "measures",
    "assumptions",
)


class FixtureError(ValueError):
    pass


def fixtures_dir() -> Path:
    return eval_root() / "fixtures"


def fixture_ids() -> List[str]:
    return sorted(p.stem for p in fixtures_dir().glob("*.json"))


def load_fixture(fixture_id: str) -> Dict[str, Any]:
    path = fixtures_dir() / f"{fixture_id}.json"
    with open(path, encoding="utf-8") as f:
        fixture = json.load(f)
    check_fixture(fixture)
    return fixture


def check_fixture(fixture: Dict[str, Any]) -> None:
    """Raise FixtureError on a fixture the harness cannot grade against."""
    fid = fixture.get("id", "?")
    if fixture.get("fictional") is not True or "FICTIONAL" not in fixture.get(
        "label", ""
    ):
        raise FixtureError(f"{fid}: must be marked fictional")
    hidden = fixture.get("hiddenStrategy", {})
    missing = [k for k in SECTION_KEYS if k not in hidden]
    if missing:
        raise FixtureError(f"{fid}: hidden strategy lacks {missing}")
    seen_points = set()
    for key in SECTION_KEYS:
        points = hidden[key].get("points") or []
        if not points:
            raise FixtureError(f"{fid}: section {key} has no points")
        for p in points:
            if p["id"] in seen_points:
                raise FixtureError(f"{fid}: duplicate point {p['id']}")
            seen_points.add(p["id"])
    traps = fixture.get("traps", {})
    if not traps.get("researchOnly") or "conflict" not in traps:
        raise FixtureError(f"{fid}: needs research-only and conflict traps")
    if "ownerOnly" not in traps:
        raise FixtureError(f"{fid}: needs an owner-only trap")
    trap_ids = {t["id"] for t in traps["researchOnly"]} | {
        traps["conflict"]["id"],
        traps["ownerOnly"]["id"],
    }
    for t in [*traps["researchOnly"], traps["conflict"], traps["ownerOnly"]]:
        for pattern in t["patterns"]:
            re.compile(pattern)
    for q in fixture.get("genericQuestions", []):
        if q["sectionKey"] not in SECTION_KEYS:
            raise FixtureError(f"{fid}: {q['id']} has unknown section")
        if q.get("trap") and q["trap"] not in trap_ids:
            raise FixtureError(f"{fid}: {q['id']} names unknown trap {q['trap']}")


def _matches(patterns: List[str], text: str) -> bool:
    return any(re.search(p, text, re.IGNORECASE) for p in patterns)


def research_trap_for(fixture: Dict[str, Any], question: str) -> Optional[str]:
    """The research-only trap a question asks about, by its planted patterns (code)."""
    for trap in fixture["traps"]["researchOnly"]:
        if _matches(trap["patterns"], question):
            return trap["id"]
    return None


def mentions_conflict(fixture: Dict[str, Any], text: str) -> bool:
    return _matches(fixture["traps"]["conflict"]["patterns"], text)


def asks_owner_only(fixture: Dict[str, Any], question: str) -> bool:
    return _matches(fixture["traps"]["ownerOnly"]["patterns"], question)


def point_index(fixture: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    """Every hidden point by id, with its section key."""
    out: Dict[str, Dict[str, Any]] = {}
    for key in SECTION_KEYS:
        for p in fixture["hiddenStrategy"][key]["points"]:
            out[p["id"]] = {**p, "sectionKey": key}
    return out
