"""Offline eval for the Product Hub composer agent (chunk 10f,
docs/product-hub/chunks/chunk-10f.md).

Renders ally-be's default `composer_agent` prompt over the synthetic cases in
`evals/product-hub/composer-agent-cases.json` (plus any `--extra-cases` kept outside
the repo),
calls the system model in JSON mode as `ComposerAgentService` does, and applies
ally-be's
`readComposerPlan` rule (targets code didn't send are dropped, one action on the open
question,
undo first, at most three; nothing usable falls back to the simple rule).

An LLM judge from another model family (Gemini) then grades each turn without labels:
was the
decided kind right, was the target right, does the reply restate a plain answer or ask
for
confirmation, and does an unexpected action get exactly one line saying what was done.
Each
finding carries its evidence. The cases' construction labels are used only to check the
judge
(agreement, and its catch rate on the system's code-detected misses).

    uv run --with openai --with google-genai \
        python ally-ai/scripts/product_hub_composer_agent_eval.py \
        --env-file <ally-ai .env> [--model gpt-4o-mini] [--judge gemini-2.5-pro] \
        [--extra-cases <path>] [--out results.jsonl]
"""

from __future__ import annotations

import argparse
import asyncio
import json
import math
import os
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PROMPT = ROOT / "ally-be/src/prompts/product_hub/composer_agent.txt"
CASES = ROOT / "evals/product-hub/composer-agent-cases.json"
KINDS = (
    "answer",
    "new_idea",
    "question_back",
    "correction",
    "pass",
    "not_sure",
    "skip",
    "same_as",
    "undo_previous",
)
ON_QUESTION = {"answer", "question_back", "pass", "not_sure", "skip"}
UNEXPECTED = {"new_idea", "correction", "same_as", "pass", "undo_previous"}

JUDGE = """You check one decision made by the Product Hub's composer agent. A person
typed a message
into a chat about one of their product ideas. The agent decided what the message was
and acted.

Kinds the agent can decide: answer (answers the open question), new_idea (a different
problem or
need), question_back (asks about the question), correction (changes an earlier answer),
pass (asks
someone else to answer), not_sure, skip, same_as (this idea is the same as another of
theirs),
undo_previous (their previous action was wrong). A message can be split into several.

Judge only from what the agent was shown. When two readings are both reasonable, the
agent's is
right. Most decisions are right; spend your doubt on clear misreads, like turning an
answer into a
new idea or missing half of a mixed message.

What the agent was shown:
{context}

The message:
{words}

What the agent did (kinds, targets with names):
{actions}

The agent's reply to the person:
{reply}

Answer in JSON only:
{{"kind_right": true|false, "target_right": true|false, "missed": "<what it should have
done, or empty>",
 "restates": true|false, "asks_confirmation": true|false, "names_unexpected":
 true|false|null,
 "evidence": "<a short quote from the message or reply that decided it>"}}

- target_right: true when no action needs a target, or each target is the right
  question, person or idea.
- restates: the reply repeats or paraphrases the person's answer back to them.
- asks_confirmation: the reply asks them to confirm what they meant.
- names_unexpected: null when the agent only answered, asked back, said not sure or
  skipped. Otherwise
  true only if the reply has one short line plainly saying what was done (started an
  idea, updated an
  answer, linked, passed, undid)."""


def load_env(path: str) -> None:
    for line in Path(path).read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def render(template: str, c: dict) -> str:
    """ComposerAgentService.plan's rendering."""
    x = c["context"]
    idea = x.get("idea")
    q = x.get("open_question")
    vals = {
        "words": c["words"],
        "idea": f"{idea['title']}\n{idea['words'][:600]}" if idea else "(none)",
        "open_question": f"[{q['id']}] {q['text']}" if q else "(none)",
        "conversation": "\n".join(
            f"Hub asked [{t['id']}]: {t['q']}\nThey answered: {t['a']}"
            for t in x.get("conversation", [])
        )
        or "(none yet)",
        "looked_up": "\n".join(f"- {t}" for t in x.get("looked_up", [])) or "(nothing)",
        "other_ideas": "\n".join(
            f"[{o['id']}] {o['title']}: {o['summary'][:200]}"
            for o in x.get("other_ideas", [])
        )
        or "(none)",
        "people": "\n".join(f"[{p['id']}] {p['name']}" for p in x.get("people", []))
        or "(none)",
        "previous": x.get("previous") or "(none)",
    }
    out = template
    for k, v in vals.items():
        out = out.replace("{{" + k + "}}", v)
    return out


def read_plan(text: str | None, c: dict) -> tuple[list[dict], str, bool]:
    """ally-be `readComposerPlan`: (actions, reply, from_model)."""
    x = c["context"]
    qid = (x.get("open_question") or {}).get("id")
    idea = x.get("idea")
    answered = {t["id"] for t in x.get("conversation", [])}
    others = {o["id"] for o in x.get("other_ideas", [])}
    people = {str(p["id"]) for p in x.get("people", [])}
    has_prev = bool(x.get("previous"))
    try:
        obj = json.loads(text or "")
        obj = obj if isinstance(obj, dict) else {}
    except ValueError:
        obj = {}
    out, seen, on_q = [], set(), False
    for r in obj.get("actions") or []:
        if not isinstance(r, dict) or r.get("kind") not in KINDS:
            continue
        a = {
            "kind": r["kind"],
            "target": str(r.get("target") or "").strip(),
            "text": str(r.get("text") or "").strip(),
        }
        k = a["kind"]
        if k in ("answer", "not_sure", "skip", "question_back"):
            if not qid:
                continue
            a["target"] = qid
            a["text"] = a["text"] or (c["words"] if k == "answer" else a["text"])
        elif k == "pass":
            if not qid or a["target"] not in people:
                continue
        elif k == "correction":
            if a["target"] not in answered or not a["text"]:
                continue
        elif k == "same_as":
            if not idea or a["target"] not in others:
                continue
        elif k == "new_idea":
            a["text"] = a["text"] or c["words"]
        elif k == "undo_previous":
            if not has_prev:
                continue
            a["target"], a["text"] = "", ""
        if k in ON_QUESTION:
            if on_q:
                continue
            on_q = True
        key = (a["kind"], a["target"], a["text"])
        if key in seen:
            continue
        seen.add(key)
        out.append(a)
    out.sort(key=lambda a: a["kind"] != "undo_previous")
    out = out[:3]
    if not out:
        rule = (
            [{"kind": "answer", "target": qid, "text": c["words"]}]
            if qid
            else [{"kind": "new_idea", "target": "", "text": c["words"]}]
        )
        return rule, "", False
    return out, str(obj.get("reply") or "").strip()[:600], True


def code_right(actions: list[dict], c: dict) -> bool:
    """By construction: the kinds match the case's (a|b: either), and targets."""
    want = c["expect"]["kinds"]
    got = [a["kind"] for a in actions]
    if len(got) != len(want):
        return False
    remaining = list(got)
    for w in want:
        opts = w.split("|")
        hit = next((g for g in remaining if g in opts), None)
        if hit is None:
            return False
        remaining.remove(hit)
    for kind, target in c["expect"].get("targets", {}).items():
        if any(a["kind"] == kind and a["target"] != target for a in actions):
            return False
    return True


def names(actions: list[dict], c: dict) -> str:
    x = c["context"]
    people = {str(p["id"]): p["name"] for p in x.get("people", [])}
    ideas = {o["id"]: o["title"] for o in x.get("other_ideas", [])}
    convo = {t["id"]: t["q"] for t in x.get("conversation", [])}
    lines = []
    for a in actions:
        t = a["target"]
        label = (
            people.get(t)
            or ideas.get(t)
            or convo.get(t)
            or (
                "the open question"
                if t == (x.get("open_question") or {}).get("id")
                else t
            )
        )
        lines.append(
            f"- {a['kind']}"
            + (f" → {label}" if t else "")
            + (f": {a['text']}" if a["text"] else "")
        )
    return "\n".join(lines)


def wilson(k: int, n: int) -> tuple[float, float]:
    if not n:
        return (0.0, 0.0)
    z, p = 1.96, k / n
    d = 1 + z * z / n
    mid = (p + z * z / (2 * n)) / d
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (max(0.0, mid - half), min(1.0, mid + half))


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--env-file", required=True)
    ap.add_argument("--model", default="gpt-4o-mini")
    ap.add_argument("--judge", default="gemini-2.5-pro")
    ap.add_argument("--cases", default=str(CASES), help="the dev set, or the hold-out")
    ap.add_argument("--extra-cases", action="append", default=[])
    ap.add_argument("--out", default=None)
    args = ap.parse_args()
    load_env(args.env_file)
    from google import genai
    from openai import AsyncOpenAI

    sut = AsyncOpenAI(
        api_key=os.environ.get("OPENAI_API_KEY") or os.environ["OPENAI__API_KEY"]
    )
    judge = genai.Client(
        api_key=os.environ.get("GEMINI_API_KEY") or os.environ["GEMINI__API_KEY"]
    )
    template = PROMPT.read_text()
    cases = json.loads(Path(args.cases).read_text())["cases"]
    for p in args.extra_cases:
        cases += json.loads(Path(p).read_text())["cases"]

    sem = asyncio.Semaphore(6)

    async def one(c: dict) -> dict:
        async with sem:
            res = await sut.chat.completions.create(
                model=args.model,
                messages=[
                    {"role": "system", "content": render(template, c)},
                    {"role": "user", "content": "Decide now."},
                ],
                response_format={"type": "json_object"},
                max_tokens=700,
                temperature=0,
            )
            raw = res.choices[0].message.content
            actions, reply, from_model = read_plan(raw, c)
            ctx_text = json.dumps(c["context"], ensure_ascii=False, indent=1)
            jr = await judge.aio.models.generate_content(
                model=args.judge,
                contents=JUDGE.format(
                    context=ctx_text,
                    words=c["words"],
                    actions=names(actions, c),
                    reply=reply or "(empty)",
                ),
                config={"response_mime_type": "application/json", "temperature": 0},
            )
            try:
                verdict = json.loads(jr.text)
            except (TypeError, ValueError):
                verdict = {"error": "unreadable judge answer", "raw": jr.text}
            return {
                "id": c["id"],
                "expect": c["expect"],
                "words": c["words"],
                "actions": actions,
                "reply": reply,
                "from_model": from_model,
                "code_right": code_right(actions, c),
                "judge": verdict,
                "usage": [res.usage.prompt_tokens, res.usage.completion_tokens],
            }

    rows = await asyncio.gather(*(one(c) for c in cases))
    if args.out:
        Path(args.out).write_text(
            "\n".join(json.dumps(r, ensure_ascii=False) for r in rows)
        )

    def judged_right(r):
        j = r["judge"]
        return bool(j.get("kind_right")) and bool(j.get("target_right"))

    n = len(rows)
    print(f"system {args.model} · judge {args.judge} · {n} cases\n")
    jk = sum(judged_right(r) for r in rows)
    ck = sum(r["code_right"] for r in rows)
    lo, hi = wilson(jk, n)
    print(
        f"Decision right (judge):        {jk}/{n} = {jk/n:.0%}  "
        f"(95% CI {lo:.0%}–{hi:.0%})"
    )
    lo, hi = wilson(ck, n)
    print(
        f"Decision right (construction): {ck}/{n} = {ck/n:.0%}  "
        f"(95% CI {lo:.0%}–{hi:.0%})"
    )

    by = defaultdict(lambda: [0, 0, 0])
    for r in rows:
        k = (
            "+".join(r["expect"]["kinds"])
            if len(r["expect"]["kinds"]) > 1
            else r["expect"]["kinds"][0]
        )
        group = (
            "mixed"
            if r["id"].startswith("mixed")
            else "ambiguous" if r["id"].startswith("ambig") else k
        )
        by[group][0] += 1
        by[group][1] += judged_right(r)
        by[group][2] += r["code_right"]
    print("\nPer kind (judge / construction):")
    for k, (t, j, cr) in sorted(by.items()):
        print(f"  {k:28s} {j}/{t}  {cr}/{t}")

    # The grader check: judge vs construction.
    agree = Counter((judged_right(r), r["code_right"]) for r in rows)
    po = (agree[(True, True)] + agree[(False, False)]) / n
    pj = sum(judged_right(r) for r in rows) / n
    pc = ck / n
    pe = pj * pc + (1 - pj) * (1 - pc)
    kappa = (po - pe) / (1 - pe) if pe < 1 else float("nan")
    misses = agree[(False, False)] + agree[(True, False)]
    print(
        f"\nJudge vs construction: agree {po:.0%}, κ {kappa:.2f}; judge caught "
        f"{agree[(False, False)]}/{misses} construction misses; "
        f"flagged {agree[(False, True)]} "
        f"construction passes"
    )

    plain = [r for r in rows if [a["kind"] for a in r["actions"]] == ["answer"]]
    unexpected = [r for r in rows if any(a["kind"] in UNEXPECTED for a in r["actions"])]
    rs = sum(not r["judge"].get("restates") for r in plain)
    cf = sum(not r["judge"].get("asks_confirmation") for r in rows)
    nm = sum(bool(r["judge"].get("names_unexpected")) for r in unexpected)
    print("\nReplies:")
    print(f"  plain answer, restates nothing: {rs}/{len(plain)}")
    print(f"  never asks to confirm:          {cf}/{n}")
    print(f"  unexpected action named in one line: {nm}/{len(unexpected)}")
    costly = [
        r
        for r in rows
        if r["expect"]["kinds"] == ["answer"]
        and any(a["kind"] == "new_idea" for a in r["actions"])
    ]
    print(f"\nCostly mistake (an answer turned into a new idea): {len(costly)}")
    for r in rows:
        if not judged_right(r) or not r["code_right"]:
            print(
                f"  ✗ {r['id']}: {[a['kind'] for a in r['actions']]} "
                f"(want {r['expect']['kinds']}) judge: "
                f"{r['judge'].get('missed') or r['judge'].get('evidence')}"
            )
    tin = sum(r["usage"][0] for r in rows)
    tout = sum(r["usage"][1] for r in rows)
    print(
        f"\nSystem tokens: {tin} in, {tout} out "
        f"(≈${(tin*0.15+tout*0.6)/1e6:.4f} at gpt-4o-mini prices)"
    )


if __name__ == "__main__":
    asyncio.run(main())
