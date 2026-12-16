"""Check the skill observer (ING-002) against the staff gold set.

Staff label counselor turns with the behaviours they hear in the Lab's run
review; those labels are the **gold set**. The store already reports how the
observer that ran in each call agreed with staff (``lab_gold_set``). This
command re-runs the **current** observer, from your working copy, on every
gold-set turn of a roleplay, so a change to the observer, its prompt or a
roleplay's behaviours can be checked before it ships:

``python -m app.core.roleplay_lab.wisdom.goldset LAB-002`` prints agreement
per behaviour for the stored labels (the observer as it ran) and for the
re-run (as it is now), side by side.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from typing import Any, Dict, List, Optional, Sequence, Tuple

from app.core.roleplay_lab.models import LabModel
from app.core.roleplay_lab.practice import find_roleplay
from app.core.roleplay_lab.wisdom.client import WisdomClient, WisdomError
from app.core.roleplay_lab.wisdom.meter import CostMeter

CONCURRENT = 6
TOO_FEW = 10


class _QuietLog:
    def emit(self, *args: Any, **kwargs: Any) -> None:
        return None

    def signal(self, *args: Any, **kwargs: Any) -> None:
        return None


def agreement(
    items: Sequence[Tuple[Sequence[str], Sequence[str]]],
) -> Dict[str, Dict[str, Any]]:
    """Per behaviour: turns both said it, only staff, only the observer, and
    the share of turns they agree on (the same counting as the store's)."""
    ids = sorted({b for staff, other in items for b in [*staff, *other]})
    rows = {}
    for b in ids:
        both = sum(1 for s, o in items if b in s and b in o)
        staff_only = sum(1 for s, o in items if b in s and b not in o)
        other_only = sum(1 for s, o in items if b not in s and b in o)
        n = len(items)
        rows[b] = {
            "both": both,
            "staffOnly": staff_only,
            "observerOnly": other_only,
            "agreement": round((n - staff_only - other_only) / n, 3) if n else None,
            "tooFew": both + staff_only + other_only < TOO_FEW,
        }
    return rows


async def rerun(
    roleplay_cls: Any, items: Sequence[Dict[str, Any]], make_model: Any
) -> List[List[str]]:
    """The current observer's labels for each gold-set turn."""
    limit = asyncio.Semaphore(CONCURRENT)
    roleplay = roleplay_cls()

    async def one(item: Dict[str, Any]) -> List[str]:
        async with limit:
            model = make_model(
                room=f"goldset-{item['run']}",
                roleplay_id=roleplay_cls.manifest.id,
                agent="observer",
                hot=False,
                temperature=0.0,
                model=getattr(roleplay, "OBSERVER_MODEL", None),
                language_code="en-IN",
            )
            observer = roleplay.create_observer(model, _QuietLog())
            return await observer.on_learner_turn(
                item.get("counselor", ""), "", item.get("characterBefore") or ""
            )

    return list(await asyncio.gather(*(one(i) for i in items)))


def _fmt(row: Dict[str, Any]) -> str:
    value = row.get("agreement")
    return "-" if value is None else f"{value:.2f}"


def table(stored: Dict[str, Any], now: Dict[str, Any]) -> str:
    lines = [f"{'behaviour':<12} {'as it ran':>10} {'now':>10}  notes"]
    for b in sorted(set(stored) | set(now)):
        s, n = stored.get(b, {}), now.get(b, {})
        note = "too few" if (s.get("tooFew", True) and n.get("tooFew", True)) else ""
        lines.append(f"{b:<12} {_fmt(s):>10} {_fmt(n):>10}  {note}")
    return "\n".join(lines)


async def _cli(args: argparse.Namespace) -> int:
    roleplay_cls = find_roleplay(args.roleplay)
    if roleplay_cls is None or not hasattr(roleplay_cls, "create_observer"):
        print(f"No roleplay with an observer: {args.roleplay}", file=sys.stderr)
        return 2
    try:
        gold = WisdomClient().call(
            "lab_gold_set",
            {
                "code": roleplay_cls.manifest.code,
                "withTurns": True,
                "limit": args.limit,
            },
        )
    except WisdomError as error:
        print(error, file=sys.stderr)
        return 2
    items = gold.get("items") or []
    if not items:
        print(f"No staff-labelled turns for {roleplay_cls.manifest.code} yet.")
        return 0
    meter = CostMeter(LabModel)
    labels = await rerun(roleplay_cls, items, meter)
    stored = agreement([(i["staff"], i["observer"]) for i in items])
    now = agreement([(i["staff"], got) for i, got in zip(items, labels)])
    print(f"{len(items)} staff-labelled turns of {roleplay_cls.manifest.code}")
    print(table(stored, now))
    print(f"\nCost: ${meter.usd:.2f}")
    return 0


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("roleplay")
    parser.add_argument("--limit", type=int, default=200)
    return asyncio.run(_cli(parser.parse_args(argv)))


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
