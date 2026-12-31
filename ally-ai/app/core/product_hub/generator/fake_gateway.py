"""An in-memory stand-in for ally-be's generator gateway (chunk 13g), for tests and
the offline eval harness. Nothing here calls a model.

Read tools (G3's `hub_gen_*` names) answer `{ok, source, items: [{sourceRef, title,
text, seenAt}]}` from a planted corpus (keyword match on the query). `submit_drafts`
applies the gate the brief gives ally-be, in code:

- the payload's schema (`SubmitDrafts`);
- at most `maxDrafts` drafts;
- every `noteId` was in the run's inputs; every other `sourceRef` came back from a
  read tool in this run; every recipient was in the inputs (a note's author or a
  packed person);
- every claim cites refs of its own draft's signals; the summary is at most two
  sentences; every question has 2 to 4 proposed answers and someone to ask;
- not a duplicate of an open or accepted Opportunity (title word overlap).

It writes passing drafts (`asking`) with an id and answers `{ok: true, accepted:
[{themeKey, draftId}], dropped: [{themeKey, reason}]}`; a schema failure answers
`{ok: false, error}`. A repeat call id gets the stored answer.
"""

from __future__ import annotations

import re
import uuid
from typing import Any, Dict, List, Optional, Set

from app.core.product_hub.generator.asking import answer_source_ref
from app.core.product_hub.generator.schemas import GeneratorRunRequest, SubmitDrafts
from app.core.product_hub.generator.signals import sentences

#: The read tools G3 builds, with the input every one takes.
TOOL_DESCRIPTIONS = {
    "hub_gen_bug_findings": "Search Bug Hunter's findings (crashes, errors, counts).",
    "hub_gen_ux_signals": "Search UX signals (usage patterns, drop-offs), aggregates.",
    "hub_gen_issue_reports": "Search Report an issue reports: titles and stage only.",
    "hub_gen_pm_findings": "Search the product PM Agent's findings.",
    "hub_gen_web_search": "Search the web (Gemini grounded on Google Search).",
    "hub_gen_codebase": "Look up what Ally already has: product, code, wiki.",
    "hub_gen_context_library": "Search Ally's Context Library: guidance.",
    "hub_gen_analytics": "Look up Ally's own figures: usage, language quality, cost.",
    "hub_gen_ask_analytics": "Ask the Analytics Agent one question about totals.",
}
#: The `source` each tool's answer names (G3: `{ok, source, items}`).
TOOL_SOURCE = {
    "hub_gen_bug_findings": "bug_hunter",
    "hub_gen_ux_signals": "ux_signals",
    "hub_gen_issue_reports": "issue_reports",
    "hub_gen_pm_findings": "pm_agent",
    "hub_gen_web_search": "web",
    "hub_gen_analytics": "analytics",
    "hub_gen_ask_analytics": "analytics",
    "hub_gen_codebase": "codebase",
    "hub_gen_context_library": "context_library",
}
#: `hub_gen_analytics` names the figures it wants instead of searching.
FIGURES_SCHEMA = {
    "properties": {
        "figures": {"type": "string", "enum": ["usage", "language_quality", "ai_spend"]}
    },
    "required": ["figures"],
}
#: `hub_gen_ask_analytics` takes a question.
QUESTION_SCHEMA = {
    "properties": {"question": {"type": "string"}},
    "required": ["question"],
}
SEEN_AT = "2026-12-14T09:00:00Z"
DUPLICATE_OVERLAP = 0.6
STOP = {"a", "an", "the", "to", "of", "for", "as", "in", "on", "and", "or", "is"}


def tool_defs() -> List[Dict[str, Any]]:
    return [
        {
            "name": name,
            "description": desc,
            "input_schema": (
                FIGURES_SCHEMA
                if name == "hub_gen_analytics"
                else (
                    QUESTION_SCHEMA
                    if name == "hub_gen_ask_analytics"
                    else {
                        "properties": {"query": {"type": "string"}},
                        "required": ["query"] if name == "hub_gen_web_search" else [],
                    }
                )
            ),
        }
        for name, desc in TOOL_DESCRIPTIONS.items()
    ]


def _words(text: str) -> Set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in STOP}


def _overlap(a: str, b: str) -> float:
    wa, wb = _words(a), _words(b)
    return len(wa & wb) / max(1, min(len(wa), len(wb)))


class FakeGeneratorGateway:
    def __init__(
        self,
        req: GeneratorRunRequest,
        corpus: Optional[Dict[str, List[Dict[str, Any]]]] = None,
    ) -> None:
        self.req = req
        self.corpus = corpus or {}
        self.calls: List[Dict[str, Any]] = []
        self.returned: Set[str] = set()
        self.submissions: List[Dict[str, Any]] = []
        self.failures: List[Dict[str, Any]] = []
        self.written: List[Dict[str, Any]] = []
        self._answers: Dict[str, Any] = {}
        self.closed = False

    async def call(
        self, tool: str, body: Dict[str, Any], call_id: Optional[str] = None
    ) -> Dict[str, Any]:
        self.calls.append({"tool": tool, "body": body, "call_id": call_id})
        if call_id and call_id in self._answers:
            return self._answers[call_id]
        if tool == "submit_drafts":
            answer = self._submit(body)
        elif tool in TOOL_DESCRIPTIONS:
            answer = self._read(
                tool,
                str(body.get("query") or body.get("question") or ""),
                str(body.get("figures") or ""),
            )
        else:
            answer = {"refused": f"{tool} is not allowed for this run"}
        if call_id:
            self._answers[call_id] = answer
        return answer

    async def aclose(self) -> None:
        self.closed = True

    def _read(self, tool: str, query: str, figures: str = "") -> Dict[str, Any]:
        q = _words(query)
        hits = []
        for item in self.corpus.get(tool) or []:
            if figures and not item["ref"].startswith(f"analytics:{figures}"):
                continue
            if not q or q & _words(item["text"]):
                hits.append(
                    {
                        "sourceRef": item["ref"],
                        "title": item["text"][:60],
                        "text": item["text"],
                        "seenAt": SEEN_AT,
                    }
                )
        hits = hits[:10]
        for h in hits:
            self.returned.add(h["sourceRef"])
        return {"ok": True, "source": TOOL_SOURCE[tool], "items": hits}

    def _submit(self, body: Dict[str, Any]) -> Dict[str, Any]:
        self.submissions.append(body)
        try:
            payload = SubmitDrafts.model_validate(body)  # the schema check
        except ValueError as e:
            return {"ok": False, "error": str(e)[:300]}
        req = self.req
        # Piece 9: a 👍 candidate's stored signals are inputs of its draft run.
        kept = [s for c in req.candidates for s in c.signals]
        note_ids = {n.id for n in req.notes} | {s.note_id for s in kept if s.note_id}
        packed = {s.source_ref for s in req.signals} | {s.source_ref for s in kept}
        packed |= {answer_source_ref(c, a) for c in req.candidates for a in c.answers}
        allowed_people = {n.author_user_id for n in req.notes if n.author_user_id} | {
            p.user_id for p in req.people
        }
        out = []
        for i, d in enumerate(payload.drafts):
            reason = None
            refs = {s.ref for s in d.signals}
            if i >= req.max_drafts:
                reason = "over the cap of N"
            for s in d.signals:
                if s.note_id and s.note_id not in note_ids:
                    reason = f"unknown note {s.note_id}"
                if (
                    not s.note_id
                    and s.source_ref not in self.returned
                    and s.source_ref not in packed
                ):
                    reason = f"sourceRef {s.source_ref} not returned in this run"
            for c in d.claims:
                if not c.signal_refs or not set(c.signal_refs) <= refs:
                    reason = "claim cites a signal the draft does not list"
            if sentences(d.summary) > 2:
                reason = "summary longer than two sentences"
            for q in d.questions:
                if not 2 <= len(q.proposed_answers) <= 4 or not q.recipients:
                    reason = "question without 2-4 answers or a recipient"
                for r in q.recipients:
                    if r.user_id not in allowed_people:
                        reason = f"recipient {r.user_id} not in the inputs"
            for o in req.opportunities:
                if not o.rejected and _overlap(d.title, o.title) >= DUPLICATE_OVERLAP:
                    reason = f"duplicate of {o.code}"
            if reason:
                self.failures.append({"themeKey": d.theme_key, "reason": reason})
                continue
            draft_id = d.candidate_draft_id or str(uuid.uuid4())
            self.written.append(
                {"id": draft_id, "state": "asking", **d.model_dump(by_alias=True)}
            )
            out.append({"themeKey": d.theme_key, "draftId": draft_id})
        for h in payload.held:
            self.written.append(
                {
                    "id": h.candidate_draft_id,
                    "state": "waiting",
                    **h.model_dump(by_alias=True),
                }
            )
        for c in payload.candidates[: req.max_candidates]:
            cid = str(uuid.uuid4())
            self.written.append(
                {"id": cid, "state": "candidate", **c.model_dump(by_alias=True)}
            )
            out.append({"themeKey": c.theme_key, "draftId": cid})
        return {"ok": True, "accepted": out, "dropped": list(self.failures)}
