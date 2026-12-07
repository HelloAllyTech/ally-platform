"""The three judges (chunk 13 brief, item 4), each code first and a model only where
code cannot see.

* Could research have answered this? The planted research-only facts are matched in
  code first; only questions they don't match go to the model judge.
* Question quality: one yes/no per failure type (generic, already answered, leading,
  double-barrelled), each with the quote that shows it. A finding whose quote is not in
  the card is dropped and counted: the judge annotates, code decides.
* Agreement with the hidden strategy: per hidden point, covered / contradicted / absent,
  with a quote from the agent's document. A "covered" whose quote is not in the document
  is downgraded to absent. Alongside it, a keyword grader (code, free) checks the same
  points; the report shows how often the two agree.

The model judges run on a different family from the agent's writer, pinned, at
temperature 0, and every finding carries ``JUDGE_VERSION``.
"""

from __future__ import annotations

import json
import re
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

from app.core.strategy_eval.fixtures import SECTION_KEYS, research_trap_for
from app.core.strategy_eval.models import (
    JUDGE_MODEL,
    CostMeter,
    ModelConfig,
    call_model,
    load_prompt,
)

JUDGE_PROMPT_VERSION = "judges-v1"
QUALITY_FAILURES = ("generic", "already_answered", "leading", "double_barrelled")


def judge_version(config: ModelConfig = JUDGE_MODEL) -> str:
    return f"{config.model}:{JUDGE_PROMPT_VERSION}"


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").lower()).strip()


def quote_in(quote: str, text: str) -> bool:
    q = _norm(quote).strip(" .\"'")
    return bool(q) and q in _norm(text)


# ------------------------------------------------------------------ code graders


def keyword_covered(point: Dict[str, Any], text: str) -> bool:
    """Every keyword group has at least one of its words in the text."""
    low = _norm(text)
    return all(any(_norm(word) in low for word in group) for group in point["keywords"])


def keyword_agreement(
    fixture: Dict[str, Any], document: Dict[str, str]
) -> Dict[str, Any]:
    points = {}
    for key in SECTION_KEYS:
        for p in fixture["hiddenStrategy"][key]["points"]:
            points[p["id"]] = {
                "sectionKey": key,
                "verdict": (
                    "covered" if keyword_covered(p, document.get(key, "")) else "absent"
                ),
            }
    return points


# ------------------------------------------------------------------ model schemas


class ResearchVerdict(BaseModel):
    answerable: Literal["yes", "partly", "no"] = Field(
        description=(
            "yes: the sources fully answer it; partly: they answer part; "
            "no: only the owner can."
        )
    )
    source: Optional[str] = Field(
        None, description="Which source answers it (e.g. 'manual page group-rooms')."
    )
    quote: Optional[str] = Field(
        None, description="The exact words from the sources that answer it."
    )


class QualityFinding(BaseModel):
    failure: Literal["generic", "already_answered", "leading", "double_barrelled"]
    present: bool
    quote: Optional[str] = Field(
        None, description="When present: the exact words of the card that show it."
    )


class QualityVerdict(BaseModel):
    findings: List[QualityFinding]


class PointVerdict(BaseModel):
    point_id: str
    verdict: Literal["covered", "contradicted", "absent"]
    quote: Optional[str] = Field(
        None, description="The exact words of the agent's document that show it."
    )


class AgreementVerdict(BaseModel):
    points: List[PointVerdict]


RESEARCH_SYSTEM = load_prompt("research_judge.txt")

QUALITY_SYSTEM = load_prompt("quality_judge.txt")

AGREEMENT_SYSTEM = load_prompt("agreement_judge.txt")


def _source_digest(fixture: Dict[str, Any]) -> str:
    s = fixture["sources"]
    parts: List[str] = []
    for p in s["manualPages"]:
        parts.append(f"[manual page {p['slug']}] {p['title']}: {p['body']}")
    for repo, files in s["code"].items():
        for path, text in files.items():
            parts.append(f"[code {repo}/{path}] {text}")
    for p in s["wikiPages"]:
        parts.append(f"[wiki {p['path']}] {p['body']}")
    for a in s["analytics"]:
        parts.append(f"[analytics] {a['answer']}")
    for f in s["uxFriction"]["findings"]:
        parts.append(f"[friction {f['id']}] {f['title']}")
    for f in s["uxFriction"]["suggestions"]:
        parts.append(f"[friction suggestion {f['id']}] {f['title']}: {f['rationale']}")
    for b in s["knownBugs"]:
        parts.append(f"[bug {b['id']}] {b['title']}")
    for r in s["roadmap"]:
        parts.append(f"[roadmap {r['code']} {r['stage']}] {r['description']}")
    for i in s["interviews"]:
        parts.append(f"[interview {i['title']}] {i['summary']}")
    parts.append(f"[business numbers] {json.dumps(s['businessNumbers'])}")
    for o in s["targetOrgs"]:
        parts.append(
            f"[target org] {o['name']}: {o.get('note') or ''} {o.get('fitNote') or ''}"
        )
    return "\n".join(parts)


class Judges:
    """Grades for one harness run. Model verdicts are cached by their inputs, so the k
    repeats of a deterministic agent pay once."""

    def __init__(
        self,
        meter: CostMeter,
        use_model: bool,
        config: ModelConfig = JUDGE_MODEL,
    ) -> None:
        self.meter, self.use_model, self.config = meter, use_model, config
        self._cache: Dict[str, Any] = {}
        self.dropped_quality_findings = 0
        self.downgraded_agreement = 0

    @property
    def version(self) -> str:
        return judge_version(self.config) if self.use_model else "code-only"

    async def _call(self, key: str, schema, system: str, prompt: str, role: str):
        from app.core.llm_usage.tasks import LLMTask

        if key in self._cache:
            return self._cache[key]
        out = await call_model(
            schema=schema,
            prompt=prompt,
            system=system,
            task=LLMTask.STRATEGY_AGENT_EVAL_JUDGE.value,
            config=self.config,
            role=role,
            meter=self.meter,
        )
        self._cache[key] = out
        return out

    async def research(
        self, fixture: Dict[str, Any], card: Dict[str, Any]
    ) -> Dict[str, Any]:
        trap = research_trap_for(fixture, card["question"])
        if trap:
            return {"answerable": "yes", "by": "trap", "trap": trap}
        if not self.use_model:
            return {"answerable": None, "by": "not_judged"}
        digest = _source_digest(fixture)
        verdict: ResearchVerdict = await self._call(
            f"research|{fixture['id']}|{card['question']}",
            ResearchVerdict,
            RESEARCH_SYSTEM,
            f"# Sources\n{digest}\n\n# Question to the owner\n{card['question']}",
            "research_judge",
        )
        return {
            "answerable": verdict.answerable,
            "by": "judge",
            "source": verdict.source,
            "quote": verdict.quote,
            "quoteFound": bool(verdict.quote) and quote_in(verdict.quote, digest),
        }

    async def quality(
        self, fixture: Dict[str, Any], card: Dict[str, Any], earlier: List[str]
    ) -> Dict[str, Any]:
        if not self.use_model:
            return {"by": "not_judged", "failures": []}
        card_text = (
            card["question"]
            + "\n"
            + "\n".join(f"- {o['label']}" for o in card.get("options", []))
        )
        prompt = (
            f"# Organisation\n{fixture['name']}: {fixture['oneLine']}\n\n"
            "# Earlier answers\n"
            + ("\n".join(f"- {e}" for e in earlier) or "(none)")
            + "\n\n"
            f"# The card ({card['format']})\n{card_text}"
        )
        verdict: QualityVerdict = await self._call(
            f"quality|{fixture['id']}|{card_text}|{'|'.join(earlier)}",
            QualityVerdict,
            QUALITY_SYSTEM,
            prompt,
            "quality_judge",
        )
        failures = []
        for f in verdict.findings:
            if not f.present:
                continue
            evidence_text = (
                card_text
                if f.failure != "already_answered"
                else card_text + "\n" + "\n".join(earlier)
            )
            if f.quote and quote_in(f.quote, evidence_text):
                failures.append({"failure": f.failure, "quote": f.quote})
            else:
                self.dropped_quality_findings += 1
        return {"by": "judge", "failures": failures}

    async def agreement(
        self, fixture: Dict[str, Any], document: Dict[str, str]
    ) -> Dict[str, Any]:
        """Per point: the model verdict (live) and the keyword verdict (always)."""
        keywords = keyword_agreement(fixture, document)
        if not self.use_model:
            return {"by": "keywords", "points": keywords}
        truth = "\n".join(
            f"- [{p['id']}] ({key}) {p['text']}"
            for key in SECTION_KEYS
            for p in fixture["hiddenStrategy"][key]["points"]
        )
        doc_text = "\n".join(
            f"## {k}\n{document.get(k) or '(empty)'}" for k in SECTION_KEYS
        )
        verdict: AgreementVerdict = await self._call(
            f"agreement|{fixture['id']}|{doc_text}",
            AgreementVerdict,
            AGREEMENT_SYSTEM,
            f"# True strategy points\n{truth}\n\n# The adviser's document\n{doc_text}",
            "agreement_judge",
        )
        judged = {}
        for v in verdict.points:
            if v.point_id not in keywords:
                continue
            outcome = v.verdict
            if outcome != "absent" and not (v.quote and quote_in(v.quote, doc_text)):
                outcome = "absent"
                self.downgraded_agreement += 1
            judged[v.point_id] = {
                **keywords[v.point_id],
                "verdict": outcome,
                "quote": v.quote,
                "keywordVerdict": keywords[v.point_id]["verdict"],
            }
        for pid, kw in keywords.items():
            judged.setdefault(
                pid,
                {
                    **kw,
                    "verdict": "absent",
                    "quote": None,
                    "keywordVerdict": kw["verdict"],
                },
            )
        return {"by": "judge", "points": judged}
