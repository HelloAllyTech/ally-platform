"""Run a roleplay's shared cases (ING-032) and write ``SHARED_TESTS.json``.

``python -m app.core.roleplay_lab.wisdom.shared_runner LAB-002`` runs every
shared case the roleplay gets from the ingredients it pins, with real models,
exactly as its own cases run (``case_runner``), and writes the results beside
its ``TESTS.json``. Commit the file with the change; CI checks it.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from datetime import datetime, timezone
from typing import Optional, Sequence

from app.core.roleplay_lab import case_runner
from app.core.roleplay_lab.practice import find_roleplay
from app.ingredients import shared_cases


async def _cli(args: argparse.Namespace) -> int:
    roleplay_cls = find_roleplay(args.roleplay)
    if roleplay_cls is None:
        print(f"No roleplay {args.roleplay}", file=sys.stderr)
        return 2
    items = shared_cases.for_roleplay(roleplay_cls)
    if not items:
        print(f"{roleplay_cls.manifest.code} gets no shared cases.")
        return 0
    cases = [case for _, case in items]
    results = await case_runner.run_cases(roleplay_cls, cases)
    print(case_runner.describe(cases, results))
    data = {
        "roleplay": roleplay_cls.manifest.code,
        "version": roleplay_cls.manifest.version,
        "fingerprint": shared_cases.fingerprint(roleplay_cls, items),
        "ranAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "cases": results,
    }
    path = shared_cases.results_path(roleplay_cls)
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Wrote {path}")
    return 0 if all(r["passed"] for r in results) else 1


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("roleplay", help="LAB-002 or its id")
    return asyncio.run(_cli(parser.parse_args(argv)))


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
