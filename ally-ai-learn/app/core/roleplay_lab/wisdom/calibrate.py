"""Calibrate the automatic judges against staff ratings.

``python -m app.core.roleplay_lab.wisdom.calibrate`` reads the character lines
staff agree about (all rated real, or all not real) from the wisdom store,
runs the realism judge (ING-031) on each, with the call up to it, and stores
its verdicts there. ``--case-judge`` also asks the test-case judge (ING-028)
whether each line sounds real. Then it prints how well each judge agrees with
staff (``lab_judge_calibration``). A judge is *uncalibrated* until 30 lines
are compared.

Only lines this judge version has not judged are run, so it is cheap to run
again. Needs the worker's ``.env`` (models) and an Ally MCP key with Lab write.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from typing import Any, Callable, Dict, List, Optional, Sequence

from app.core.llm_usage.tasks import LLMTask
from app.core.roleplay_lab.wisdom.client import WisdomClient, WisdomError
from app.core.roleplay_lab.wisdom.meter import CostMeter
from app.ingredients import cases as kit
from app.ingredients import realism

CONCURRENT = 6


def as_lines(item: Dict[str, Any]) -> List[tuple]:
    """The call up to the rated line, as (counselor|character, text)."""
    lines = [
        (
            "counselor" if b.get("speaker") == "player" else "character",
            b.get("text", ""),
        )
        for b in item.get("before") or []
    ]
    return lines + [("character", item.get("line", ""))]


#: The test-case judge, asked only whether the caller sounds real.
CASE_JUDGE_MODEL = "gpt-5.4-mini"
CASE_JUDGE_VERSION = "case-" + CASE_JUDGE_MODEL
REALNESS_CASE = kit.Case(id="LAB-000-T00", title="Does the caller sound real?")


async def case_judge(
    item: Dict[str, Any], make_model: Callable[..., Any]
) -> Optional[Dict[str, Any]]:
    """The test-case judge's "realistic" answer on the rated line."""
    judge = make_model(
        room=f"calibrate-{item['run']}",
        roleplay_id=str(item.get("roleplay") or "lab"),
        agent="judge",
        hot=False,
        temperature=0.0,
        model=CASE_JUDGE_MODEL,
        language_code="en-IN",
        task=LLMTask.ROLEPLAY_LAB_JUDGE,
    )
    lines = as_lines(item)
    if len(lines) < 2:
        lines = [("counselor", "(the call starts)")] + lines
    messages = kit.judge_messages(
        REALNESS_CASE, about=str(item.get("title") or ""), lines=lines
    )
    verdict = None
    for _ in range(2):
        verdict = await judge.structured(kit.Verdict, messages)
        if verdict is not None:
            break
    if verdict is None:
        return None
    return {
        "ref": item["run"],
        "seq": item["seq"],
        "verdict": "real" if verdict.realistic else "not_real",
        "reason": None,
    }


async def judge_items(
    items: Sequence[Dict[str, Any]],
    make_model: Callable[..., Any],
    *,
    model: str = realism.MODEL,
    which: str = "realism",
) -> List[Dict[str, Any]]:
    """A judge's verdict on the last line of each item: the realism judge,
    or with ``which="case"`` the test-case judge."""
    limit = asyncio.Semaphore(CONCURRENT)

    async def one(item: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        async with limit:
            if which == "case":
                return await case_judge(item, make_model)
            judge = make_model(
                room=f"calibrate-{item['run']}",
                roleplay_id=str(item.get("roleplay") or "lab"),
                agent="realism",
                hot=False,
                temperature=0.0,
                model=model,
                language_code="en-IN",
                task=LLMTask.ROLEPLAY_LAB_REALISM,
            )
            lines = as_lines(item)
            verdicts = await realism.judge_lines(
                judge, lines, about=str(item.get("title") or ""), only=[len(lines) - 1]
            )
            if not verdicts:
                return None
            v = verdicts[0]
            return {
                "ref": item["run"],
                "seq": item["seq"],
                "verdict": "real" if v.real else "not_real",
                "reason": v.reason or None,
            }

    found = await asyncio.gather(*(one(i) for i in items))
    return [f for f in found if f is not None]


async def _cli(args: argparse.Namespace) -> int:
    client = WisdomClient()
    version = realism.judge_version(args.model)
    meter = CostMeter()
    try:
        items = client.call(
            "list_staff_rated_lines",
            {"judge": "realism", "judgeVersion": version, "limit": args.limit},
        )["lines"]
        print(f"{len(items)} staff-rated lines not yet judged by {version}")
        if items:
            verdicts = await judge_items(items, meter, model=args.model)
            stored = client.call(
                "record_judge_verdicts",
                {"judge": "realism", "judgeVersion": version, "verdicts": verdicts},
            )
            print(f"Stored {stored.get('stored')} verdicts")
        if args.case_judge:
            items = client.call(
                "list_staff_rated_lines",
                {
                    "judge": "case",
                    "judgeVersion": CASE_JUDGE_VERSION,
                    "limit": args.limit,
                },
            )["lines"]
            print(
                f"{len(items)} staff-rated lines not yet judged by {CASE_JUDGE_VERSION}"
            )
            if items:
                verdicts = await judge_items(items, meter, which="case")
                client.call(
                    "record_judge_verdicts",
                    {
                        "judge": "case",
                        "judgeVersion": CASE_JUDGE_VERSION,
                        "verdicts": verdicts,
                    },
                )
        print(json.dumps(client.call("lab_judge_calibration"), indent=2))
    except WisdomError as error:
        print(error, file=sys.stderr)
        return 2
    print(f"Cost: ${meter.usd:.2f}")
    return 0


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--limit", type=int, default=200)
    parser.add_argument("--model", default=realism.MODEL)
    parser.add_argument(
        "--case-judge", action="store_true", help="also check the case judge"
    )
    return asyncio.run(_cli(parser.parse_args(argv)))


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
