"""Offline eval for the Product Hub composer classifier (chunk 10c, CHUNK-10C-NOTES.md).

Renders ally-be's default `composer_intent` prompt over the synthetic cases in
`evals/product-hub/composer-intent-cases.json`, calls the model in JSON mode as
`LlmHubClassifier` does, and applies ally-be's `readClassifier` rule (an unreadable
answer or one under MIN_CONFIDENCE reads as a question). Reports accuracy, per-label
recall, the confusion table and the costly mistake: a non-request read as a request.

`--broken` (chunk 10l) offers the fourth label, "broken", as ally-be does while the
Hub setting `composerReportsBugs` is on, and adds `composer-intent-broken-cases.json`:
things that are broken (filed as bugs) and near misses that must stay ideas. A case's
`alsoOkWithBroken` lists readings that are also right once "broken" is offered (a
crash-like "idea" from chunk 10c's set). It also reports the costly mistakes of the
bug kind: an idea, question or request filed as a bug, and a bug read as an idea (it
would go into an interview).

    cd ally-ai && .venv/bin/python scripts/product_hub_composer_eval.py \
        --env-file <ally-ai .env> [--model gpt-4o-mini] [--rounds 1] [--broken]
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PROMPT = ROOT / "ally-be/src/prompts/product_hub/composer_intent.txt"
CASES = ROOT / "evals/product-hub/composer-intent-cases.json"
BROKEN_CASES = ROOT / "evals/product-hub/composer-intent-broken-cases.json"
BASE_LABELS = ("idea", "question", "request")
LABELS = BASE_LABELS
MIN_CONFIDENCE = 0.6  # ally-be FRONT_DOOR_LIMITS.MIN_CONFIDENCE
PRICES = {"gpt-4o-mini": (0.15, 0.6), "gpt-4.1-mini": (0.4, 1.6)}


def load_env(path: str) -> None:
    for line in Path(path).read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def read(text: str | None) -> tuple[str, str | None, float | None]:
    """ally-be `readClassifier`: (label used, model's label, confidence)."""
    try:
        obj = json.loads(text or "")
    except ValueError:
        obj = {}
    label = obj.get("label") if obj.get("label") in LABELS else None
    try:
        conf = float(obj.get("confidence"))
        conf = conf if 0 <= conf <= 1 else None
    except (TypeError, ValueError):
        conf = None
    if label is None or conf is None:
        return "question", label, conf
    return ("question" if conf < MIN_CONFIDENCE else label), label, conf


def labels_for_prompt(labels) -> str:
    """ally-be `labelsForPrompt`: the answer format's `{{labels}}`."""
    return " | ".join(f'"{label}"' for label in labels)


async def classify(client, model: str, template: str, words: str):
    res = await client.chat.completions.create(
        model=model,
        messages=[
            {
                "role": "user",
                "content": template.replace(
                    "{{labels}}", labels_for_prompt(LABELS)
                ).replace("{{words}}", words),
            }
        ],
        response_format={"type": "json_object"},
        max_tokens=60,
        temperature=0,
    )
    return res.choices[0].message.content, res.usage


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--env-file", required=True)
    ap.add_argument("--model", default="gpt-4o-mini")
    ap.add_argument("--rounds", type=int, default=1)
    ap.add_argument(
        "--broken", action="store_true", help="offer the chunk 10l bug label"
    )
    args = ap.parse_args()
    global LABELS
    if args.broken:
        LABELS = (*BASE_LABELS, "broken")
    load_env(args.env_file)
    from openai import AsyncOpenAI

    client = AsyncOpenAI(
        api_key=os.environ.get("OPENAI_API_KEY") or os.environ["OPENAI__API_KEY"]
    )
    template = PROMPT.read_text()
    cases = json.loads(CASES.read_text())["cases"]
    if args.broken:
        cases += json.loads(BROKEN_CASES.read_text())["cases"]
    else:
        cases = [c for c in cases if c["expect"] != "broken"]
    sem = asyncio.Semaphore(8)
    pin, pout = PRICES.get(args.model, (0.4, 1.6))

    async def one(case):
        async with sem:
            text, usage = await classify(client, args.model, template, case["words"])
        got, model_label, conf = read(text)
        also = case.get("alsoOk", []) + (
            case.get("alsoOkWithBroken", []) if args.broken else []
        )
        ok = got == case["expect"] or got in also
        cost = (usage.prompt_tokens * pin + usage.completion_tokens * pout) / 1e6
        return {
            **case,
            "got": got,
            "model": model_label,
            "conf": conf,
            "ok": ok,
            "cost": cost,
        }

    rows = []
    for _ in range(args.rounds):
        rows += await asyncio.gather(*(one(c) for c in cases))

    n = len(rows)
    right = sum(r["ok"] for r in rows)
    confusion = Counter((r["expect"], r["got"]) for r in rows)
    false_request = sum(
        1 for r in rows if r["got"] == "request" and r["expect"] != "request"
    )
    low = sum(1 for r in rows if r["model"] and r["model"] != r["got"])
    print(f"model {args.model}  cases {len(cases)} x {args.rounds} rounds = {n}")
    print(f"accuracy {right}/{n} = {right / n:.1%}")
    for label in LABELS:
        tot = sum(1 for r in rows if r["expect"] == label)
        hit = sum(1 for r in rows if r["expect"] == label and r["ok"])
        print(f"  {label:9} recall {hit}/{tot} = {hit / tot:.1%}" if tot else "")
    print("confusion (expected -> got):")
    for (e, g), k in sorted(confusion.items()):
        print(f"  {e:9} -> {g:9} {k}")
    print(f"non-request read as request: {false_request}")
    if args.broken:
        false_bug = sum(1 for r in rows if r["got"] == "broken" and not r["ok"])
        bug_as_idea = sum(
            1 for r in rows if r["expect"] == "broken" and r["got"] == "idea"
        )
        print(f"filed as a bug wrongly: {false_bug}")
        print(f"bug read as an idea (would be interviewed): {bug_as_idea}")
    print(f"low-confidence fallbacks to question: {low}")
    print(f"cost ${sum(r['cost'] for r in rows):.4f}")
    for r in rows:
        if not r["ok"]:
            print(
                f"  MISS {r['id']}: {r['words']!r} expected {r['expect']} got "
                f"{r['got']} (model {r['model']}, conf {r['conf']})"
            )


if __name__ == "__main__":
    asyncio.run(main())
