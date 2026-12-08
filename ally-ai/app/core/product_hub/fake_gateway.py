"""An in-memory stand-in for ally-be's Product Hub gateway tools (chunk 06), for tests
and the offline eval harness. It mirrors the rules ally-be applies in code
(`interview-gateway-tools.service.ts`, `interview.rules.ts`, chunk 05's lock rule):

- grades count only with a quote found word for word in the named source;
- an `answer` check is met by an answer-kind source (the idea's words, an owner's
  answer), a `source` check by a source-kind one (a linked idea, a research finding);
- the piece locks when every required check is met;
- a question must serve an open check, must not repeat an earlier one, and is refused
  when research answered all its checks (unless it is a confirm card with the finding);
- a research finding only when it cites a source a lookup returned, and
  "answered" only when that result says it (else "partly");
- a confirm card only on a check research answered; a check gets at most two cards;
- one card waits at a time.

A fixture's "researchable" facts are what the code tools return; its "owner" answers
are what a scripted owner would say. Nothing here calls a model.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

DUPLICATE_SIMILARITY = 0.7
FINDING_GROUNDED = 0.5
ASKS_PER_CHECK = 2


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "").lower()).strip()


def _words(text: str) -> set:
    return {
        w for w in re.sub(r"[^a-z0-9 ]+", " ", str(text).lower()).split() if len(w) > 3
    }


def similarity(a: str, b: str) -> float:
    wa, wb = _words(a), _words(b)
    if not wa or not wb:
        return 0.0
    shared = len(wa & wb)
    return shared / (len(wa) + len(wb) - shared)


class FakeHubGateway:
    def __init__(
        self, fixture: Dict[str, Any], run_id: str = "run-1", pass_: str = "deep"
    ):
        self.fx = fixture
        self.run_id = run_id
        self.pass_ = pass_
        self.criteria: List[Dict[str, Any]] = fixture["criteria"]
        self.evidence: Dict[str, List[Dict[str, Any]]] = {}
        self.research: List[Dict[str, Any]] = []
        self.questions: List[Dict[str, Any]] = []
        self.locked = False
        self.calls: List[Dict[str, Any]] = []
        self.write_ids: Dict[str, Dict[str, Any]] = {}
        self.refusals: List[Dict[str, Any]] = []
        self.seen: List[str] = []

    # ── state ───────────────────────────────────────────────────────────────

    def verdict(self, key: str) -> str:
        c = next(x for x in self.criteria if x["key"] == key)
        ev = self.evidence.get(key) or []
        met = [e for e in ev if e["grade"] == "met"]
        kinds = {e["kind"] for e in met}
        rule = c.get("evidenceRule", "answer")
        ok = (
            ("answer" in kinds)
            if rule == "answer"
            else (
                ("source" in kinds)
                if rule == "source"
                else ({"answer", "source"} <= kinds)
            )
        )
        if ok:
            return "met"
        return "partly_met" if ev else "missing"

    def gaps(self) -> List[str]:
        return [
            c["key"]
            for c in self.criteria
            if c.get("required", True) and self.verdict(c["key"]) != "met"
        ]

    def researched(self) -> List[str]:
        return sorted(
            {r["criterionKey"] for r in self.research if r["outcome"] == "answered"}
        )

    def sources(self) -> List[Dict[str, Any]]:
        out = [
            {
                "id": "idea:1",
                "kind": "answer",
                "label": f"The idea, in its owner's words: {self.fx['idea']['title']}",
                "text": self.fx["idea"]["words"],
            }
        ]
        for q in self.questions:
            if q["status"] == "answered" and q.get("answer"):
                out.append(
                    {
                        "id": f"answer:{q['id']}",
                        "kind": "answer",
                        "label": f"Owner's answer to \"{q['text']}\"",
                        "text": q["answer"],
                    }
                )
        for r in self.research:
            out.append(
                {
                    "id": f"research:{r['id']}",
                    "kind": "source",
                    "label": r["sourceLabel"],
                    "text": r["text"],
                }
            )
        return out

    def asked_enough(self) -> List[str]:
        return [
            k
            for k in self.gaps()
            if sum(
                1
                for q in self.questions
                if q["status"] != "withdrawn" and k in q["criterionKeys"]
            )
            >= ASKS_PER_CHECK
        ]

    def waiting(self) -> Optional[Dict[str, Any]]:
        return next((q for q in self.questions if q["status"] == "asked"), None)

    # ── the gateway ─────────────────────────────────────────────────────────

    async def call(
        self, tool: str, body: Dict[str, Any], call_id: Optional[str] = None
    ) -> Dict[str, Any]:
        self.calls.append({"tool": tool, "body": body, "call_id": call_id})
        if call_id and call_id in self.write_ids:
            return self.write_ids[call_id]
        handler = getattr(self, f"t_{tool}", None)
        out = handler(body) if handler else {"refused": "unknown_tool"}
        if "refused" in out:
            self.refusals.append({"tool": tool, **out})
        if call_id:
            self.write_ids[call_id] = out
        return out

    async def aclose(self) -> None:
        return None

    def t_hub_interview_context(self, body):
        gaps = self.gaps()
        aside: Dict[str, float] = {}
        for q in self.questions:
            if q["status"] in ("not_sure", "skipped"):
                for k in q["criterionKeys"]:
                    aside[k] = 0.0
        return {
            "ok": True,
            "pass": self.pass_,
            "idea": self.fx["idea"],
            "piece": {
                "name": "Opportunity case",
                "state": "locked" if self.locked else "open",
            },
            "criteria": [
                {**c, "verdict": self.verdict(c["key"]), "shortfall": None}
                for c in self.criteria
            ],
            "gaps": gaps,
            "researched": [k for k in gaps if k in self.researched()],
            "setAside": aside,
            "askedEnough": self.asked_enough(),
            "linkedIdeas": [],
            "questions": [
                {k: q.get(k) for k in ("criterionKeys", "text", "status", "answer")}
                for q in self.questions
            ],
            "research": [
                {k: r[k] for k in ("criterionKey", "text", "sourceLabel", "outcome")}
                for r in self.research
            ],
            "sources": [
                {k: s[k] for k in ("id", "label", "text")} for s in self.sources()
            ],
        }

    def _lookup(self, body):
        q = _words(body.get("query", ""))
        hits = []
        for key, fact in (self.fx.get("researchable") or {}).items():
            if q & _words(fact["text"] + " " + fact.get("keywords", "")):
                hits.append({"path": fact["sourceLabel"], "text": fact["text"]})
        self.seen += hits
        return {"ok": True, "hits": hits}

    t_code_knowledge = _lookup
    t_search_code = _lookup
    t_wiki_search = _lookup

    def _cited_hits(self, f: Dict[str, Any]) -> List[Dict[str, str]]:
        cited = [_norm(f.get("sourceLabel")), _norm(f.get("sourceRef"))]
        cited = [c for c in cited if len(c) >= 3]
        return [
            h
            for h in self.seen
            if any(c in _norm(h["path"]) or _norm(h["path"]) in c for c in cited)
        ]

    @staticmethod
    def _grounded(finding: str, hit: str) -> float:
        f, h = _words(finding), _words(hit)
        return len(f & h) / len(f) if f else 0.0

    def t_hub_record_research(self, body):
        keys = {c["key"] for c in self.criteria}
        recorded = []
        for f in body.get("findings") or []:
            if (
                f.get("criterionKey") not in keys
                or not f.get("text")
                or not f.get("sourceLabel")
            ):
                continue
            hits = self._cited_hits(f)
            if not hits:
                continue
            backed = any(
                self._grounded(f["text"], h["text"]) >= FINDING_GROUNDED for h in hits
            )
            fid = f"{self.run_id}:{len(self.research)}"
            self.research.append(
                {
                    "id": fid,
                    "criterionKey": f["criterionKey"],
                    "text": f["text"],
                    "sourceLabel": f["sourceLabel"],
                    "outcome": (
                        "answered"
                        if f.get("outcome") == "answered" and backed
                        else "partly"
                    ),
                }
            )
            recorded.append(fid)
        return {"ok": True, "recorded": recorded}

    def t_hub_submit_grades(self, body):
        if self.locked:
            return {
                "ok": True,
                "recorded": 0,
                "proposed": 0,
                "ignored": 0,
                "state": "locked",
                "gaps": [],
            }
        by_id = {s["id"]: s for s in self.sources()}
        tally = {"recorded": 0, "proposed": 0, "ignored": 0}
        for v in body.get("verdicts") or []:
            key = v.get("criterion")
            if (
                key not in {c["key"] for c in self.criteria}
                or v.get("verdict") == "missing"
            ):
                tally["ignored"] += 1
                continue
            good = [
                e
                for e in v.get("evidence") or []
                if e.get("source") in by_id
                and e.get("quote")
                and _norm(e["quote"]) in _norm(by_id[e["source"]]["text"])
            ]
            if not good:
                tally["ignored"] += 1
                continue
            for e in good:
                self.evidence.setdefault(key, []).append(
                    {
                        "grade": v["verdict"],
                        "kind": by_id[e["source"]]["kind"],
                        "quote": e["quote"],
                    }
                )
            tally["recorded"] += 1
        if not self.gaps():
            self.locked = True
            for q in self.questions:
                if q["status"] == "asked":
                    q["status"] = "withdrawn"
        return {
            "ok": True,
            **tally,
            "state": "locked" if self.locked else "open",
            "gaps": self.gaps(),
        }

    def t_hub_propose_reopen(self, body):
        return (
            {"refused": "piece_not_locked"}
            if not self.locked
            else {"ok": True, "proposalId": "p1"}
        )

    def t_hub_ask_question(self, body):
        if self.locked:
            return {"refused": "piece_locked"}
        if self.waiting():
            return {"refused": "question_waiting"}
        confirms = body.get("confirms") is True
        if (body.get("researchCheck") or {}).get(
            "outcome"
        ) == "answered" and not confirms:
            return {"refused": "research_answered"}
        gaps = self.gaps()
        open_ = [k for k in body.get("criterionKeys") or [] if k in gaps]
        if not open_:
            return {"refused": "not_a_gap"}
        serving = [k for k in open_ if k not in self.asked_enough()]
        if not serving:
            return {"refused": "asked_enough"}
        if confirms and not all(k in self.researched() for k in serving):
            return {"refused": "confirm_not_researched"}
        if not confirms and all(k in self.researched() for k in serving):
            return {"refused": "research_answered"}
        if confirms and not body.get("researchNote"):
            return {"refused": "confirm_needs_finding"}
        text, why = (
            str(body.get("text") or "").strip(),
            str(body.get("why") or "").strip(),
        )
        if not text or not why:
            return {"refused": "needs_text_and_why"}
        if text.count("?") > 1:
            return {"refused": "two_questions"}
        for q in self.questions:
            if (
                set(q["criterionKeys"]) & set(serving)
                and similarity(q["text"], text) >= DUPLICATE_SIMILARITY
            ):
                return {"refused": "asked_before"}
        qid = f"q{len(self.questions) + 1}"
        self.questions.append(
            {
                "id": qid,
                "criterionKeys": serving,
                "text": text[:500],
                "why": why,
                "researchNote": body.get("researchNote"),
                "confirms": confirms,
                "format": body.get("format") or "open",
                "status": "asked",
                "answer": None,
            }
        )
        return {"ok": True, "questionId": qid}

    # ── the owner, for the harness ──────────────────────────────────────────

    def answer_waiting(self, words: Optional[str]) -> None:
        q = self.waiting()
        if not q:
            return
        if words is None:
            q["status"] = "not_sure"
        else:
            q["status"], q["answer"] = "answered", words
