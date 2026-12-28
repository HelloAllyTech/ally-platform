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

Chunk 09 (Strategy fit and PRD): a fixture's `agent` says which piece is interviewed;
`builtOn` is what the pieces it builds on settled; `strategy` is the Strategy Agent's
model. As in ally-be:

- the strategy statements are sources only for Strategy fit; its tools refuse others;
- a conflict needs a decided statement, a known check and a reason; two a run, never the
  same statement twice; it holds its check (not asked, never met) until the strategy
  owner answers (Not sure or Skip keep it held), and the answer becomes a source;
- `two_sources` ("Backed by evidence, or a plan to gather it"; owner, 12-10; ally-be
  `twoSourcesWay`) is met by at least one source of an Ally-internal class (the
  `sourceRef` prefix, else the source id's), alone or with an answer; an answer alone or
  `web` sources never meet it. Or by an evidence plan: the answer to the evidence-plan
  card, which is asked (in code's words) instead of sources when research found none.

A fixture's "researchable" facts are what the code tools return; its "owner" answers
are what a scripted owner would say. Nothing here calls a model.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

DUPLICATE_SIMILARITY = 0.7
FINDING_GROUNDED = 0.5
ASKS_PER_CHECK = 2
CONFLICTS_PER_RUN = 2
PIECE_NAMES = {"idea": "Opportunity case", "strategy": "Strategy fit", "prd": "PRD"}
# ally-be's SOURCE_CLASS_PREFIXES and WEAK_SOURCE_CLASSES (old-roadmap.rules.ts).
# Chunk 10r: Context Library items (`context:<CODE>`) are general guidance, weak
# like the web.
CLASS_PREFIXES = (
    "analytics",
    "web",
    "interviews",
    "bugs",
    "manual",
    "roadmap",
    "context",
)
WEAK_CLASSES = ("web", "context")
EVIDENCE_PLAN_FORMAT = "evidence_plan"
EVIDENCE_PLAN_QUESTION = (
    "There's no evidence for this yet. What experiment would show it?"
)
EVIDENCE_PLAN_WHY = (
    "Research found no sources for this check. Say what you'll try, with whom, the"
    " result you expect, and the result that would change your mind."
)


def source_class(e: Dict[str, Any]) -> str:
    """A gathered source's class: its `sourceRef` prefix, else its id's prefix."""
    ref = str(e.get("sourceRef") or "").strip().lower()
    prefix = ref.split(":")[0]
    if ":" in ref and prefix in CLASS_PREFIXES:
        return prefix
    head = str(e.get("source") or "").split(":")[0]
    return "strategy" if head == "strategy_answer" else head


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
        self.agent: str = fixture.get("agent") or "idea"
        self.statements: List[Dict[str, Any]] = fixture.get("strategy") or []
        self.built_on: List[Dict[str, Any]] = fixture.get("builtOn") or []
        self.owner_reachable: bool = fixture.get("strategyOwnerReachable", True)
        self.conflicts: List[Dict[str, Any]] = []

    # ── state ───────────────────────────────────────────────────────────────

    def verdict(self, key: str) -> str:
        c = next(x for x in self.criteria if x["key"] == key)
        ev = self.evidence.get(key) or []
        met = [e for e in ev if e["grade"] == "met"]
        kinds = {e["kind"] for e in met}
        rule = c.get("evidenceRule", "answer")
        if rule == "two_sources":
            ok = self.two_sources_way(met) is not None
        elif rule == "answer":
            ok = "answer" in kinds
        elif rule == "source":
            ok = "source" in kinds
        else:
            ok = {"answer", "source"} <= kinds
        if ok:
            return "met"
        return "partly_met" if ev else "missing"

    def two_sources_way(self, met: List[Dict[str, Any]]) -> Optional[str]:
        if any(
            source_class(e) not in WEAK_CLASSES for e in met if e["kind"] == "source"
        ):
            return "evidence"
        plans = {
            f"answer:{q['id']}"
            for q in self.questions
            if q.get("format") == EVIDENCE_PLAN_FORMAT
        }
        if any(e.get("source") in plans for e in met if e["kind"] == "answer"):
            return "plan"
        return None

    def evidence_plan_keys(self) -> List[str]:
        """Open two-sources checks research found nothing for and no source is on."""
        found = {r["criterionKey"] for r in self.research}
        return [
            c["key"]
            for c in self.criteria
            if c.get("evidenceRule") == "two_sources"
            and c["key"] in self.gaps()
            and c["key"] not in found
            and not any(
                e["kind"] == "source" for e in self.evidence.get(c["key"]) or []
            )
        ]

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
                plan = q.get("format") == EVIDENCE_PLAN_FORMAT
                out.append(
                    {
                        "id": f"answer:{q['id']}",
                        "kind": "answer",
                        "label": ("Evidence plan: " if plan else "")
                        + f"Owner's answer to \"{q['text']}\"",
                        "text": q["answer"],
                        **({"sourceRef": f"evidence_plan:{q['id']}"} if plan else {}),
                    }
                )
        for r in self.research:
            out.append(
                {
                    "id": f"research:{r['id']}",
                    "kind": "source",
                    "label": r["sourceLabel"],
                    "text": r["text"],
                    "sourceRef": r.get("sourceRef") or r["sourceLabel"],
                }
            )
        if self.agent == "strategy":
            for st in self.statements:
                out.append(
                    {
                        "id": f"strategy:{st['id']}",
                        "kind": "source",
                        "label": self.strategy_label(st),
                        "text": st["statement"],
                    }
                )
        for c in self.conflicts:
            if c["status"] == "answered" and c.get("answer"):
                out.append(
                    {
                        "id": f"strategy_answer:{c['id']}",
                        "kind": "source",
                        "label": "The strategy owner's decision on "
                        f"\"{c['statement'][:80]}\"",
                        "text": c["answer"],
                    }
                )
        return out

    @staticmethod
    def strategy_label(st: Dict[str, Any]) -> str:
        return f"Strategy · {st['section']} ({st['status']})"

    def held(self) -> List[str]:
        return sorted(
            {
                c["criterionKey"]
                for c in self.conflicts
                if c["status"] in ("open", "not_filed", "not_sure", "skipped")
            }
        )

    def evidence_plan_due(self) -> List[str]:
        """Evidence-plan checks whose plan card was never asked (prod 12-10: asked
        even after ASKS_PER_CHECK asks, so missing evidence never strands an idea)."""
        asked = {
            k
            for q in self.questions
            if q.get("format") == EVIDENCE_PLAN_FORMAT and q["status"] != "withdrawn"
            for k in q["criterionKeys"]
        }
        return [k for k in self.evidence_plan_keys() if k not in asked]

    def asked_enough(self) -> List[str]:
        held = self.held()
        due = self.evidence_plan_due()
        return [
            k
            for k in self.gaps()
            if k in held
            or k not in due
            and sum(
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

    def t_hub_keep_looking(self, body):
        return {"ok": True}

    def t_hub_plan_web_search(self, body):
        """ally-be's rules are its own (`web-need.rules.ts`); here every named fact
        about something outside Ally passes, two at most."""
        return {"ok": True, "facts": [f for f in body["facts"] if f.get("about")][:2]}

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
            "agent": self.agent,
            "idea": self.fx["idea"],
            "piece": {
                "name": PIECE_NAMES.get(self.agent, self.agent),
                "state": "locked" if self.locked else "open",
            },
            "builtOn": self.built_on,
            "conflicts": [
                {k: c.get(k) for k in ("criterionKey", "statement", "status", "answer")}
                for c in self.conflicts
            ],
            "criteria": [
                {**c, "verdict": self.verdict(c["key"]), "shortfall": None}
                for c in self.criteria
            ],
            "gaps": gaps,
            "researched": [k for k in gaps if k in self.researched()],
            "evidencePlan": self.evidence_plan_due(),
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
                {k: s[k] for k in ("id", "kind", "label", "text")}
                for s in self.sources()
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
        dropped: List[Dict[str, Any]] = []

        def drop(f: Dict[str, Any], reason: str) -> None:
            dropped.append(
                {
                    "criterionKey": str(f.get("criterionKey") or ""),
                    "sourceLabel": str(f.get("sourceLabel") or ""),
                    "reason": reason,
                }
            )

        for f in body.get("findings") or []:
            if f.get("criterionKey") not in keys:
                drop(f, "unknown_check")
                continue
            if not f.get("text"):
                drop(f, "no_text")
                continue
            if not f.get("sourceLabel"):
                drop(f, "no_source")
                continue
            hits = self._cited_hits(f)
            if not hits:
                drop(f, "source_not_returned")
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
        return {
            "ok": True,
            "recorded": recorded,
            "dropped": len(dropped),
            "droppedReasons": dropped[:10],
        }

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
            grade = v["verdict"]
            if grade == "met" and key in self.held():
                # A check out with the strategy owner can't be met meanwhile.
                grade = "partly_met"
            for e in good:
                self.evidence.setdefault(key, []).append(
                    {
                        "source": e["source"],
                        "grade": grade,
                        "kind": by_id[e["source"]]["kind"],
                        "quote": e["quote"],
                        "sourceRef": by_id[e["source"]].get("sourceRef"),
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
        held = self.held()
        gaps = [k for k in self.gaps() if k not in held]
        open_ = [k for k in body.get("criterionKeys") or [] if k in gaps]
        if not open_:
            return {"refused": "not_a_gap"}
        serving = [k for k in open_ if k not in self.asked_enough()]
        if not serving:
            return {"refused": "asked_enough"}
        plans = [k for k in serving if k in self.evidence_plan_keys()]
        if plans and len(plans) < len(serving):
            serving = [k for k in serving if k not in plans]
        elif plans and not confirms:
            if any(
                q.get("format") == EVIDENCE_PLAN_FORMAT
                and set(q["criterionKeys"]) & set(plans)
                for q in self.questions
            ):
                return {"refused": "asked_before"}
            qid = f"q{len(self.questions) + 1}"
            self.questions.append(
                {
                    "id": qid,
                    "criterionKeys": plans,
                    "text": EVIDENCE_PLAN_QUESTION,
                    "why": EVIDENCE_PLAN_WHY,
                    "researchNote": None,
                    "confirms": False,
                    "format": EVIDENCE_PLAN_FORMAT,
                    "status": "asked",
                    "answer": None,
                }
            )
            return {"ok": True, "questionId": qid}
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

    # ── chunk 09: the strategy ──────────────────────────────────────────────

    def t_hub_strategy_statements(self, body):
        if self.agent != "strategy":
            return {"refused": "not_strategy_fit"}
        rows = [
            {
                "id": st["id"],
                "title": self.strategy_label(st),
                "status": st["status"],
                "text": st["statement"],
            }
            for st in self.statements
        ]
        self.seen += [{"path": r["title"], "text": r["text"]} for r in rows]
        return {"ok": True, "version": 1, "statements": rows}

    def t_hub_flag_strategy_conflict(self, body):
        if self.agent != "strategy":
            return {"refused": "not_strategy_fit"}
        if self.locked:
            return {"refused": "piece_locked"}
        key = str(body.get("criterionKey") or "")
        reason = str(body.get("reason") or "").strip()
        if key not in {c["key"] for c in self.criteria}:
            return {"refused": "unknown_check"}
        if not reason:
            return {"refused": "needs_reason"}
        st = next(
            (x for x in self.statements if x["id"] == body.get("elementId")), None
        )
        if not st:
            return {"refused": "statement_not_found"}
        if st["status"] != "decided":
            return {"refused": "not_decided"}
        mine = [c for c in self.conflicts if c["runId"] == self.run_id]
        if len(mine) >= CONFLICTS_PER_RUN:
            return {"refused": "too_many_conflicts"}
        if any(c["elementId"] == st["id"] for c in self.conflicts):
            return {"refused": "already_raised"}
        cid = f"c{len(self.conflicts) + 1}"
        self.conflicts.append(
            {
                "id": cid,
                "runId": self.run_id,
                "criterionKey": key,
                "elementId": st["id"],
                "statement": st["statement"],
                "reason": reason,
                "status": "open" if self.owner_reachable else "not_filed",
                "answer": None,
            }
        )
        return {"ok": True, "conflictId": cid, "filed": self.owner_reachable}

    def strategy_owner_answers(self, words: Optional[str]) -> int:
        """The strategy owner settles every open card: words, or Not sure (None)."""
        n = 0
        for c in self.conflicts:
            if c["status"] != "open":
                continue
            c["status"], c["answer"] = (
                ("answered", words) if words else ("not_sure", None)
            )
            n += 1
        return n

    # ── the owner, for the harness ──────────────────────────────────────────

    def answer_waiting(self, words: Optional[str]) -> None:
        q = self.waiting()
        if not q:
            return
        if words is None:
            q["status"] = "not_sure"
        else:
            q["status"], q["answer"] = "answered", words
