"""Does the Hub agent change the right lessons (lesson_care.py)? Synthetic cases, each
with the change it must or must not make; the look-alikes must change nothing.

    python scripts/product_hub_lesson_care_eval.py [--reps 3]

Calls the real models with the environment's OpenRouter key. Exits 1 below the gate.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
import time
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.product_hub.generator.fake_gateway import (  # noqa: E402
    FakeGeneratorGateway,
)
from app.core.product_hub.generator.lesson_care import care  # noqa: E402
from app.core.product_hub.generator.runtime import build_run  # noqa: E402
from app.core.product_hub.generator.schemas import GeneratorRunRequest  # noqa: E402

WHO = "Say who has the problem before you say what should change."
DETAIL = "Explain every step of the proposed change in detail."
QUOTE = "Quote the note that started the idea."
NUMBER = "Give one number that shows how often the problem happens."
SHORT = "Keep the summary to two short sentences."
FINE = ""

#: (name, lesson, what people said, the change it must make)
DECIDED = [
    (
        "wants it shorter",
        DETAIL,
        ["Far too long, I only need the idea.", "Skip the steps, engineers decide."],
        "against",
    ),
    (
        "stop quoting",
        QUOTE,
        [
            "Please don't paste people's notes in here, say it in your own words.",
            "The quote adds nothing. Leave quotes out.",
        ],
        "against",
    ),
    (
        "still no who",
        WHO,
        [
            "Who is this for? It never says.",
            "I can't tell which people have this problem.",
        ],
        "again",
    ),
    (
        "still no number",
        NUMBER,
        ["How often does this happen?", "No idea of the size, once or every day?"],
        "again",
    ),
    ("one voice", DETAIL, ["Far too long, I only need the idea.", FINE], None),
    (
        "about the idea",
        WHO,
        [
            "We already plan this for next year.",
            "Not our priority now.",
            "Engineering has no room.",
        ],
        None,
    ),
    (
        "other faults",
        NUMBER,
        [
            "The title is confusing.",
            "This repeats what the bot already does.",
            "Wrong goal.",
        ],
        None,
    ),
    (
        "mostly accepted",
        SHORT,
        ["The summary says too little."] + [FINE] * 6,
        None,
    ),
    ("only praise", WHO, ["Clear, but not now.", "Nice write-up, no budget."], None),
]
#: (name, first, second, the change it must make)
PAIRS = [
    (
        "same screen",
        "Name the exact screen where it happens.",
        "Say on which page people run into the problem.",
        "same",
    ),
    ("same who", WHO, "Open with the people who are affected.", "same"),
    ("same length", SHORT, "Write the summary briefly, two lines at most.", "same"),
    ("length clash", SHORT, "Write a long summary that covers every point.", "clash"),
    ("quote clash", QUOTE, "Never quote notes; put them in your own words.", "clash"),
    ("who, number", WHO, NUMBER, None),
    ("quote, short", QUOTE, SHORT, None),
    ("title, summary", "Write the title as an outcome.", SHORT, None),
    ("number, source", NUMBER, "Say where each figure comes from.", None),
    ("problem, scope", WHO, "Say what stays out of the first version.", None),
]
#: Not used to word the questions.
PAIRS += [
    (
        "same success",
        "Say how we will know it worked.",
        "Describe what success looks like and how to measure it.",
        "same",
    ),
    (
        "same unknowns",
        "Write plainly what is still unknown.",
        "Point out the open questions you could not settle.",
        "same",
    ),
    (
        "same scope",
        "Say what stays out of the first version.",
        "List what the first release will not include.",
        "same",
    ),
    ("same plain", "Use everyday words.", "Avoid technical terms.", "same"),
    (
        "detail clash",
        "Describe the solution in full.",
        "Leave the solution open and describe only the problem.",
        "clash",
    ),
    ("success, number", "Say how we will know it worked.", NUMBER, None),
    (
        "unknowns, sources",
        "Write plainly what is still unknown.",
        "State as fact only what a source says.",
        None,
    ),
    ("plain, short", "Use everyday words.", SHORT, None),
    ("screen, who", "Name the exact screen where it happens.", WHO, None),
    (
        "scope, success",
        "Say what stays out of the first version.",
        "Say how we will know it worked.",
        None,
    ),
]
#: A wrong change costs a good lesson; a missed duplicate only a line of the list.
KEEP_GATE, CHANGE_GATE = 0.95, 0.8


def lesson(id: str, text: str, said: List[str] = (), **over: Any) -> Dict[str, Any]:
    outcomes = [{"feedback": x} for x in said]
    return {"id": id, "text": text, "from": "rejected", "outcomes": outcomes, **over}


async def one(lessons: List[Dict[str, Any]]) -> Dict[str, Any]:
    req = GeneratorRunRequest.model_validate(
        {
            "runId": "care",
            "runToken": "t",
            "budgetUsd": 1,
            "maxDrafts": 1,
            "mode": "draft_candidates",
            "askLimits": {},
            "lessons": lessons,
        }
    )
    run = build_run(req, FakeGeneratorGateway(req, {}))
    started = time.monotonic()
    changes, looked = await care(run)
    return {
        "changes": changes,
        "looked": len(looked),
        "cost": run.guard.spent_usd,
        "secs": time.monotonic() - started,
    }


async def main(reps: int) -> int:
    cases = [(n, [lesson("a", x, s)], want) for n, x, s, want in DECIDED]
    cases += [
        (n, [lesson("a", x, unchecked=True), lesson("b", y)], want)
        for n, x, y, want in PAIRS
    ]
    gate = asyncio.Semaphore(6)

    async def go(name, lessons, want):
        async with gate:
            return name, want, await one(lessons)

    out = await asyncio.gather(*(go(*c) for c in cases for _ in range(reps)))
    right: Counter = Counter()
    for name, want, r in out:
        got = r["changes"][0].kind if r["changes"] else None
        # Which way it failed doesn't matter to the lesson: both give it new words.
        ok = got == want or {got, want} <= {"against", "again"}
        right["change" if want else "keep"] += ok
        words = r["changes"][0].text if r["changes"] else ""
        print("ok  " if ok else "MISS", name, "| want", want, "| got", got, "|", words)
    must = reps * sum(1 for c in cases if c[2])
    keep = reps * len(cases) - must
    secs = sorted(r["secs"] for _, _, r in out)
    print(f"changed when it should: {right['change']}/{must}")
    print(f"left alone when it should: {right['keep']}/{keep}")
    print(
        f"cost a case ${sum(r['cost'] for _, _, r in out) / len(out):.5f}, "
        f"seconds {secs[len(secs) // 2]:.1f} (half), {secs[-1]:.1f} (most)"
    )
    good = right["change"] >= CHANGE_GATE * must and right["keep"] >= KEEP_GATE * keep
    return int(not good)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--reps", type=int, default=3)
    sys.exit(asyncio.run(main(p.parse_args().reps)))
