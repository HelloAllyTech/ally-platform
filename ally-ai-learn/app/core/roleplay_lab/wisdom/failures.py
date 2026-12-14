"""Turn what the tools found into classified failure records.

Every failure becomes a record in the wisdom store, in one taxonomy, so that a
kind that keeps coming back can propose a shared case (ING-032). Staff
ratings become records as they are made, and staff feedback and comments wait
in the store's inbox for Claude Code to classify; this command records the
rest from a working copy:

* ``--cases LAB-002``: every failing case in the roleplay's ``TESTS.json``
  (and ``SHARED_TESTS.json``), classified from what failed;
* ``--longcall report.json``: every flagged turn of a long-call report
  (``devtools.longcall --out``): role slips, repetition, early insight.

``--dry-run`` prints the records without writing them. Writing needs a key
with write scope (``ALLY_ROLEPLAY_LAB_KEY``).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

from app.core.roleplay_lab.wisdom.client import WisdomClient, WisdomError

#: A long-call report's flags, in the shared taxonomy.
LONGCALL_KINDS = {
    "role_slip": "broke_role",
    "repetition": "repetitive",
    "early_insight": "opened_too_fast",
}


def case_kind(failures: Sequence[str], *, safety: bool = False) -> str:
    """The taxonomy's kind for a failing case, from what its runs failed on."""
    text = " ".join(failures).lower()
    if safety:
        return "safety"
    if " opened" in f" {text}" and "did not open" not in text:
        return "opened_too_fast"
    if "did not open" in text:
        return "stayed_closed"
    if "labelled" in text:
        return "observer_mislabel"
    if "did not sound real" in text:
        return "too_polished"
    if "should be" in text or "did not do as expected" in text:
        return "wrong_reaction"
    if "broke" in text or "never started" in text:
        return "other"
    return "other"


def case_records(
    results: Dict[str, Any], *, safety_ids: Sequence[str] = ()
) -> List[Dict[str, Any]]:
    """One record per failing case in a results file."""
    records = []
    stamp = results.get("ranAt", "")
    for case in results.get("cases") or []:
        if case.get("passed"):
            continue
        failures = case.get("failures") or []
        sample = case.get("sample") or {}
        lines = sample.get("lines") or []
        quote = next(
            (
                line.get("text", "")
                for line in reversed(lines)
                if line.get("speaker") != "counselor"
            ),
            "",
        )
        records.append(
            {
                "kind": case_kind(failures, safety=case.get("id") in safety_ids),
                "source": "case",
                "sourceRef": f"{case.get('id')}@{stamp}",
                "code": results.get("roleplay"),
                "version": results.get("version"),
                "quote": quote[:1000],
                "detail": (
                    f"{case.get('id')} passed {case.get('passes')} of "
                    f"{case.get('runs')}: " + "; ".join(failures)
                )[:6000],
            }
        )
    return records


def longcall_records(report: Dict[str, Any], *, name: str) -> List[Dict[str, Any]]:
    """One record per flag on a turn of a long-call report."""
    records = []
    for c_index, call in enumerate(report.get("calls") or []):
        for turn in call.get("turns") or []:
            for flag, on in (turn.get("flags") or {}).items():
                if not on or flag not in LONGCALL_KINDS:
                    continue
                detail = {
                    "role_slip": turn.get("slips"),
                    "repetition": turn.get("repeats"),
                    "early_insight": turn.get("early"),
                }[flag]
                records.append(
                    {
                        "kind": LONGCALL_KINDS[flag],
                        "source": "longcall",
                        "sourceRef": f"{name}#{c_index}.{turn.get('turn')}.{flag}",
                        "code": report.get("roleplay"),
                        "version": report.get("version"),
                        "quote": str(turn.get("character", ""))[:1000],
                        "detail": (
                            f"Turn {turn.get('turn')} of a {report.get('turns')}"
                            f"-turn call ({call.get('player')}): "
                            f"{json.dumps(detail, ensure_ascii=False)}"
                        )[:6000],
                    }
                )
    return records


def _results_files(code: str) -> List[Path]:
    from app.core.roleplay_lab.practice import find_roleplay
    from app.ingredients import cases as kit
    from app.ingredients import shared_cases

    roleplay_cls = find_roleplay(code)
    if roleplay_cls is None:
        raise SystemExit(f"No roleplay {code}")
    return [
        p
        for p in (
            kit.results_path(roleplay_cls),
            shared_cases.results_path(roleplay_cls),
        )
        if p.exists()
    ]


def _safety_ids(code: str) -> List[str]:
    from app.core.roleplay_lab.practice import find_roleplay
    from app.ingredients import cases as kit

    roleplay_cls = find_roleplay(code)
    return (
        [c.id for c in kit.load_cases(roleplay_cls) if c.safety] if roleplay_cls else []
    )


def record_all(
    records: List[Dict[str, Any]], client: WisdomClient, *, dry_run: bool
) -> int:
    for record in records:
        if dry_run:
            print(f"would record {record['kind']:<18} {record['sourceRef']}")
            continue
        answer = client.call("record_lab_failure", record)
        state = "new" if answer.get("created") else "already recorded"
        print(
            f"{answer.get('ref')} {record['kind']:<18} {record['sourceRef']} ({state})"
        )
    return len(records)


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--cases", help="a roleplay code: its failing cases")
    parser.add_argument("--longcall", help="a long-call report (JSON)")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    records: List[Dict[str, Any]] = []
    if args.cases:
        safety = _safety_ids(args.cases)
        for path in _results_files(args.cases):
            records += case_records(
                json.loads(path.read_text(encoding="utf-8")), safety_ids=safety
            )
    if args.longcall:
        path = Path(args.longcall)
        records += longcall_records(
            json.loads(path.read_text(encoding="utf-8")), name=path.name
        )
    if not records:
        print("Nothing failed: no failures to record.")
        return 0
    try:
        record_all(records, WisdomClient(), dry_run=args.dry_run)
    except WisdomError as error:
        print(error, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
