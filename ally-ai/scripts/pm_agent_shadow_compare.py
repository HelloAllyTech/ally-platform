"""Offline comparison judge for the PM Agent shadow (chunk 13g, G2).

ally-be stores one `pm_agent_shadow_runs` row per shadowed TypeScript run, with both
sets of findings and a deterministic word-overlap pairing (`comparison`). Word overlap
sees form, not meaning, so this script asks a pinned judge which shadow finding, if
any, proposes the same change as each TypeScript card, with a quoted reason. Code
computes every rate; the judge only pairs.

    # 1. export the rows (local or prod read-only), one JSON object per line
    psql ... -Atc "select row_to_json(r) from (select id, \\"tsRunId\\", status,
        \\"tsSpentUsd\\", \\"shadowSpentUsd\\", \\"tsFindings\\", \\"shadowFindings\\",
        comparison from pm_agent_shadow_runs where status = 'finished') r" > rows.jsonl
    # 2. judge them, and check the judge on planted pairs first
    poetry run python scripts/pm_agent_shadow_compare.py rows.jsonl --out out/

Writes to --out:
  - planted_judge.jsonl / planted_ref.jsonl: the judge's answers on planted pairs and
    the answers known by construction (`eval_stats.py agreement`, positive=same)
  - recall.jsonl: one line per TypeScript card, pass = the shadow has the same finding,
    cluster = TS run (`eval_stats.py ci --cluster-key cluster`)
  - precision.jsonl: one line per shadow finding, pass = a TypeScript card matches it
  - lexical_vs_judge.jsonl + lexical.jsonl: the stored word-overlap pairing against the
    judge's, per TypeScript card (`eval_stats.py agreement`)
  - cost.jsonl: per run, TS and shadow spend
  - summary.json

Planted pairs are built from the rows' own findings (or a small synthetic set when the
rows hold none): a card against a set holding a reworded copy of itself (must pair), and
against a set holding only other cards of the same kind and category (must not pair).

Model: gemini-2.5-pro, temperature 0, structured output, no fallback (registry row
`pm-agent-shadow-compare`). It reads only findings text: titles, headlines, changes and
Roadmap entries, never learner or patient data. The judge is a Google model, as is the
shadow (the product rule is Google models only), so it may favour the shadow's
phrasing; the planted pairs measure what it catches, not that bias.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import random
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

JUDGE_MODEL = "gemini-2.5-pro"
JUDGE_PROMPT_VERSION = "pm-shadow-compare-v1"
AI_TASK_ID = "pm-agent-shadow-compare"

SYSTEM = """You compare two sets of findings from two runs of a product-management \
agent over the same evidence. Set A is from the current agent; set B from a rebuilt one.

For each finding in A, name the ONE finding in B that makes the same point, or none.
"Same point" means: the same underlying problem or opportunity AND the same proposed \
change (or, for a question, the same thing being asked). Wording, length, title, \
priority, effort and evidence may all differ.

Not the same point (answer none):
- same area or category, but a different problem or a different change;
- one is a narrower or broader version that would lead to different work;
- B states the problem but proposes a materially different fix.

Most of B may match nothing; that is normal. Quote, from B's finding, the words that \
show it is the same point. Do not pair one B finding with two A findings unless they \
are duplicates of each other."""


class Pair(BaseModel):
    a_index: int = Field(description="Index of the finding in set A")
    b_index: Optional[int] = Field(
        default=None, description="Index in set B making the same point, or null"
    )
    quote: str = Field(
        default="", description="Words from B's finding that show the match, or ''"
    )
    reason: str = Field(description="One sentence")


class Pairs(BaseModel):
    pairs: List[Pair]


def _text(v: Any) -> str:
    if isinstance(v, list):
        return " ".join(_text(x) for x in v if x)
    if isinstance(v, dict):
        return " ".join(_text(x) for x in v.values() if x)
    return str(v or "").strip()


def normalize(f: Dict[str, Any]) -> Dict[str, Any]:
    """One flat shape for both engines: ally-be stores TS cards as PmShadowFinding
    (title, whyHeadline, change[], description) and shadow findings as candidates
    (kind, category, payload{title, why, change, askedBecause, options, opportunity}).
    """
    p = {**(f.get("payload") or {}), **{k: v for k, v in f.items() if k != "payload"}}
    why = p.get("whyHeadline") or p.get("headline") or p.get("why")
    if isinstance(why, dict):
        why = why.get("headline") or _text(why)
    if not why and p.get("askedBecause"):
        why = p["askedBecause"]
    change = p.get("change") or p.get("usedFor")
    opts = p.get("options")
    if not change and isinstance(opts, list):
        change = "Options: " + "; ".join(
            str(o.get("label")) for o in opts if isinstance(o, dict)
        )
    opp = p.get("opportunity") if isinstance(p.get("opportunity"), dict) else {}
    return {
        "ref": p.get("ref"),
        "kind": p.get("kind"),
        "category": p.get("category"),
        "title": _text(p.get("title")),
        "headline": _text(why),
        "change": _text(change),
        "description": _text(p.get("description") or opp.get("description"))[:1200],
    }


def finding_text(f: Dict[str, Any]) -> str:
    """The parts of a finding a reader would use to decide what it proposes."""
    keys = ("kind", "category", "title", "headline", "change", "description")
    parts = [f"{k}: {f[k]}" for k in keys if f.get(k)]
    return "\n".join(parts)


def render(name: str, findings: List[Dict[str, Any]]) -> str:
    if not findings:
        return f"## Set {name}\n(empty)"
    return f"## Set {name}\n" + "\n\n".join(
        f"[{i}]\n{finding_text(f)}" for i, f in enumerate(findings)
    )


class Judge:
    def __init__(self, run_tag: str) -> None:
        from langchain_google_genai import ChatGoogleGenerativeAI

        from app.core.config import settings

        if not settings.GEMINI.API_KEY:
            raise SystemExit("GEMINI__API_KEY is not set")
        self.model = ChatGoogleGenerativeAI(
            model=JUDGE_MODEL,
            google_api_key=settings.GEMINI.API_KEY,
            temperature=0,
            max_tokens=8000,
            max_retries=2,
            timeout=300,
        ).with_structured_output(Pairs, include_raw=True)
        self.run_tag = run_tag
        self.calls = 0

    async def pair(
        self, a: List[Dict[str, Any]], b: List[Dict[str, Any]], case_id: str
    ) -> Dict[int, Pair]:
        from langchain_core.messages import HumanMessage, SystemMessage

        from app.core.llm_usage.emitter import emit_llm_usage
        from app.core.llm_usage.tasks import LLMTask

        if not a:
            return {}
        if not b:
            return {i: Pair(a_index=i, reason="set B is empty") for i in range(len(a))}
        out = await self.model.ainvoke(
            [
                SystemMessage(content=SYSTEM),
                HumanMessage(content=render("A", a) + "\n\n" + render("B", b)),
            ]
        )
        self.calls += 1
        raw = out.get("raw")
        usage = getattr(raw, "usage_metadata", None) or {}
        emit_llm_usage(
            "gemini",
            JUDGE_MODEL,
            LLMTask.PRODUCT_HUB_PM_AGENT_SHADOW.value,
            (
                usage.get("input_tokens", 0),
                usage.get("output_tokens", 0),
                usage.get("total_tokens", 0),
            ),
            metadata={
                "feature": "pm-agent-shadow",
                "aiTaskId": AI_TASK_ID,
                "promptVersion": JUDGE_PROMPT_VERSION,
                "runId": case_id,
                "engine": "ai",
            },
        )
        parsed: Optional[Pairs] = out.get("parsed")
        if parsed is None:
            raise RuntimeError(f"{case_id}: judge answer did not parse")
        res: Dict[int, Pair] = {}
        for p in parsed.pairs:
            if 0 <= p.a_index < len(a):
                if p.b_index is not None and not 0 <= p.b_index < len(b):
                    p.b_index = None
                res[p.a_index] = p
        for i in range(len(a)):
            res.setdefault(i, Pair(a_index=i, reason="no answer: counted as none"))
        return res


# ---------------------------------------------------------------- planted pairs

SYNTHETIC = [
    {
        "kind": "recommendation",
        "category": "reliability",
        "title": "Retry failed transcription uploads before marking them lost",
        "headline": "3% of voice notes end as failed uploads after one network blip.",
        "change": "Retry the S3 upload three times with backoff before failing.",
    },
    {
        "kind": "recommendation",
        "category": "reliability",
        "title": "Alert when the transcription queue backs up",
        "headline": "Queue depth reached 400 twice last week with nobody told.",
        "change": "Page on-call when queue depth stays above 100 for 10 minutes.",
    },
    {
        "kind": "recommendation",
        "category": "growth",
        "title": "Show the roleplay score trend on the learner home screen",
        "headline": "Learners who see progress return 20% more often.",
        "change": "Add a 5-session score sparkline to the home screen.",
    },
    {
        "kind": "question",
        "category": "growth",
        "title": "Which orgs should get the Hindi roleplay pack first?",
        "headline": "Two orgs asked; translation budget covers one this month.",
        "change": "Owner to choose the first org.",
    },
]


def reworded(f: Dict[str, Any]) -> Dict[str, Any]:
    """The same finding, said differently: title from the change, headline first."""
    g = dict(f)
    change = str(f.get("change") or f.get("headline") or f.get("title") or "")
    g["title"] = change[:140] or str(f.get("title") or "")
    g["headline"] = f"{f.get('title') or ''}. {f.get('headline') or ''}".strip(". ")
    g["change"] = f"Proposed: {change}" if change else g.get("change")
    g.pop("description", None)
    return g


def _words(f: Dict[str, Any]) -> set:
    text = f"{f.get('title') or ''} {f.get('change') or ''}".lower()
    return {
        w
        for w in "".join(c if c.isalnum() else " " for c in text).split()
        if len(w) > 3
    }


def overlap(f: Dict[str, Any], g: Dict[str, Any]) -> float:
    a, b = _words(f), _words(g)
    return len(a & b) / max(1, len(a | b))


#: A negative must share fewer words than this with the card: the engines repeat
#: near-identical findings run to run, and such a pair is not "different" by
#: construction.
NEGATIVE_MAX_OVERLAP = 0.25


def planted_cases(pool: List[Dict[str, Any]], seed: int, limit: int) -> List[dict]:
    rng = random.Random(seed)
    cases = []
    for i, f in enumerate(pool):
        others = [
            g
            for j, g in enumerate(pool)
            if j != i and overlap(f, g) < NEGATIVE_MAX_OVERLAP
        ]
        look = [
            g
            for g in others
            if g.get("kind") == f.get("kind") and g.get("category") == f.get("category")
        ]
        rest = [g for g in others if g not in look]
        distract = rng.sample(rest, min(2, len(rest)))
        b_same = distract + [reworded(f)]
        rng.shuffle(b_same)
        cases.append({"id": f"p{i}-same", "a": f, "b": b_same, "same": True})
        if look:
            b_not = look[:2] + distract[:1]
            cases.append({"id": f"p{i}-look", "a": f, "b": b_not, "same": False})
        elif distract:
            cases.append({"id": f"p{i}-other", "a": f, "b": distract, "same": False})
    rng.shuffle(cases)
    return cases[:limit]


# ---------------------------------------------------------------------- main


def load_rows(path: str) -> List[dict]:
    rows = []
    for line in Path(path).read_text().splitlines():
        line = line.strip()
        if line:
            rows.append(json.loads(line))
    return rows


def write_jsonl(path: Path, rows: List[dict]) -> None:
    path.write_text("".join(json.dumps(r) + "\n" for r in rows))


async def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("rows")
    ap.add_argument("--out", default="out/pm_shadow_compare")
    ap.add_argument("--planted", type=int, default=24, help="max planted cases")
    ap.add_argument("--seed", type=int, default=7)
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    rows = load_rows(args.rows)
    judge = Judge(run_tag=os.path.basename(args.rows))

    pool: List[Dict[str, Any]] = []
    for r in rows:
        pool += [
            normalize(f)
            for f in list(r.get("tsFindings") or [])
            + list(r.get("shadowFindings") or [])
        ]
    seen, unique = set(), []
    for f in pool:
        key = (f.get("kind"), f.get("title"))
        if key not in seen:
            seen.add(key)
            unique.append(f)
    pool = unique
    synthetic = len(pool) < 4
    if synthetic:
        pool = pool + SYNTHETIC

    planted = planted_cases(pool, args.seed, args.planted)
    pj, pr, disagreements = [], [], []
    for c in planted:
        got = (await judge.pair([c["a"]], c["b"], c["id"]))[0]
        same = got.b_index is not None
        if c["same"] and same:
            # Paired, but with the right one? A wrong pick counts as a miss.
            same = c["b"][got.b_index].get("title") == reworded(c["a"]).get("title")
        pj.append({"id": c["id"], "label": "same" if same else "none"})
        if same != c["same"]:
            disagreements.append(
                {
                    "id": c["id"],
                    "expected": "same" if c["same"] else "none",
                    "a": c["a"],
                    "judge_pick": (
                        c["b"][got.b_index] if got.b_index is not None else None
                    ),
                    "quote": got.quote,
                    "reason": got.reason,
                }
            )
        pr.append({"id": c["id"], "label": "same" if c["same"] else "none"})
    write_jsonl(out / "planted_judge.jsonl", pj)
    write_jsonl(out / "planted_ref.jsonl", pr)
    (out / "planted_disagreements.json").write_text(json.dumps(disagreements, indent=2))

    recall, precision, lexical, lex_judge, cost = [], [], [], [], []
    examples = {"ts_only": [], "shadow_only": []}
    for r in rows:
        ts = [normalize(f) for f in r.get("tsFindings") or []]
        sh = [normalize(f) for f in r.get("shadowFindings") or []]
        run = r.get("tsRunId") or r.get("id")
        cost.append(
            {
                "id": run,
                "ts_usd": float(r.get("tsSpentUsd") or 0),
                "shadow_usd": float(r.get("shadowSpentUsd") or 0),
                "ts_findings": len(ts),
                "shadow_findings": len(sh),
            }
        )
        pairs = await judge.pair(ts, sh, str(run)) if ts and sh else {}
        matched_b = set()
        lex_refs = {
            str(m.get("ts")) for m in ((r.get("comparison") or {}).get("matched") or [])
        }
        for i, f in enumerate(ts):
            p = pairs.get(i)
            hit = bool(p and p.b_index is not None)
            if hit:
                matched_b.add(p.b_index)
            elif len(examples["ts_only"]) < 5:
                examples["ts_only"].append(f.get("title"))
            cid = f"{run}:ts{i}"
            recall.append({"id": cid, "pass": hit, "cluster": run})
            lex_judge.append({"id": cid, "label": "same" if hit else "none"})
            lexical.append(
                {
                    "id": cid,
                    "label": "same" if str(f.get("ref")) in lex_refs else "none",
                }
            )
        for j, f in enumerate(sh):
            hit = j in matched_b
            if not hit and len(examples["shadow_only"]) < 5:
                examples["shadow_only"].append(f.get("title"))
            precision.append({"id": f"{run}:sh{j}", "pass": hit, "cluster": run})
    write_jsonl(out / "recall.jsonl", recall)
    write_jsonl(out / "precision.jsonl", precision)
    write_jsonl(out / "lexical_vs_judge.jsonl", lex_judge)
    write_jsonl(out / "lexical.jsonl", lexical)
    write_jsonl(out / "cost.jsonl", cost)
    summary = {
        "judge_version": [JUDGE_MODEL, JUDGE_PROMPT_VERSION],
        "rows": len(rows),
        "runs_with_both_sides": sum(
            1 for r in rows if r.get("tsFindings") and r.get("shadowFindings")
        ),
        "ts_findings": len(recall),
        "shadow_findings": len(precision),
        "planted_cases": len(planted),
        "planted_from_synthetic": synthetic,
        "judge_calls": judge.calls,
        "ts_usd": round(sum(c["ts_usd"] for c in cost), 4),
        "shadow_usd": round(sum(c["shadow_usd"] for c in cost), 4),
        "examples": examples,
    }
    (out / "summary.json").write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
