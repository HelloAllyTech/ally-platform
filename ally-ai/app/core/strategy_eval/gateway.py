"""A fake of ally-be's agent gateway (chunk 14), serving one fixture organisation.

It answers the same tool names and result shapes (``contract.py``), from the fixture's
files, and records every call. It also plays the parts of ally-be an agent writes to:
the evidence ledger, the strategy model's elements, issues, the question bench and
published versions. The harness reads the agent's work from here, never from the
agent's own account of it ("final state, not the chat").

Rules ally-be enforces are enforced here too, so an agent that passes the harness
does not lean on a gateway more lenient than the real one:

* a tool outside the run's allowlist is refused (an answer, never a throw);
* rule 3: a change to a ``decided`` element is refused unless it cites a new owner
  answer, and the refusal records a proposal to reopen it as a question;
* drafted questions are normalised to the card formats, and a malformed one rejected.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, List, Optional

from app.core.agent_parts.ranker import similarity
from app.core.strategy_eval import contract
from app.core.strategy_eval.background_fake import BackgroundFakeMixin
from app.core.strategy_eval.fixtures import SECTION_KEYS
from app.core.strategy_eval.formats import describe_choice, normalise_draft

_CONTRACT = Path(__file__).resolve().parents[4] / "evals/strategy-agent/contract"
#: ally-be's `cardRules()` text (formats and chunk 19's insight rules), copied
#: into the contract so the fake renders the questions prompt as ally-be does.
CARD_RULES = (_CONTRACT / "card-rules.txt").read_text().strip()
#: ally-be DISCOVERY_BRIEF, with the organisation unnamed (fixtures are fictional).
DISCOVERY_BRIEF = [
    "What is the organisation, who uses it, and what are its main products and features today?",  # noqa: E501
    "Who are the paying customers and partners (types of organisations), and how many are active?",  # noqa: E501
    "How is usage trending over the last 90 days?",
    "What does it earn and spend: plans and prices, subscribers, costs, margins?",
    "What is on the roadmap now: what is being built, what was released recently, and which product goals exist?",  # noqa: E501
    "What do customers say they need, from interview summaries?",
    "Where do users struggle (UX friction, open bugs)?",
    "What do learners practise most and where do they struggle (roleplay themes)?",
    "What are the team's first principles and product outcomes?",
]

#: As ally-be's STRATEGY_RUNTIME.TOOL_RESULT_MAX_CHARS bounds a manual page body.
MANUAL_BODY_MAX = 9000


class ContractDrift(AssertionError):
    """The fake returned a result the contract does not allow: a harness bug."""


def _words(text: str) -> List[str]:
    return [w for w in re.findall(r"[a-z0-9]+", (text or "").lower()) if len(w) > 2]


def _score(query: str, *texts: str) -> int:
    haystack = " ".join(t or "" for t in texts).lower()
    return sum(1 for w in set(_words(query)) if w in haystack)


def _ranked(query: str, items: Iterable[Any], key) -> List[Any]:
    scored = [(s, i) for i in items if (s := _score(query, key(i))) > 0]
    scored.sort(key=lambda pair: -pair[0])
    return [i for _, i in scored]


def _lines(repo: str, path: str, text: str) -> Dict[str, Any]:
    total = len(text.split("\n"))
    return {
        "ok": True,
        "repo": repo,
        "path": path,
        "content": text,
        "truncated": False,
        "startLine": 1,
        "endLine": total,
        "totalLines": total,
    }


class FakeGateway(BackgroundFakeMixin):
    def __init__(
        self,
        fixture: Dict[str, Any],
        allowed_tools: Optional[Iterable[str]] = None,
        run_id: str = "eval-run",
    ) -> None:
        self.fixture = fixture
        self.sources = fixture["sources"]
        self.allowed = set(allowed_tools or contract.tool_names())
        self.run_id = run_id
        self.calls: List[Dict[str, Any]] = []
        self.evidence: List[Dict[str, Any]] = []
        self.elements: Dict[str, Dict[str, Any]] = {}
        self.issues: List[Dict[str, Any]] = []
        self.bench: List[Dict[str, Any]] = []
        self.asked: List[Dict[str, Any]] = []
        self.answers: Dict[str, Dict[str, Any]] = {}
        self.versions: List[Dict[str, Any]] = []
        self.progress: List[Dict[str, Any]] = []
        self.reopen_proposals: List[Dict[str, Any]] = []
        self._seq = 0
        # The fast run in progress (ally-be stores both on the run): its answers,
        # and the cards it was shown.
        self.batch_answer_ids: List[str] = []
        self.batch_question_ids: List[str] = []
        # Deep pass and discovery (chunk 16).
        self.reviews: List[Dict[str, Any]] = []
        self.code_questions: List[Dict[str, Any]] = []
        # Drift and target organisations (chunk 17): background_fake.py.
        self._init_background()
        # One handler per contract tool, named here rather than looked up by string,
        # so a tool the contract adds or drops fails at construction, not mid-run.
        self._handlers: Dict[str, Callable[[Dict[str, Any]], Dict[str, Any]]] = {
            "manual_search": self._t_manual_search,
            "manual_read": self._t_manual_read,
            "code_search": self._t_code_search,
            "code_read": self._t_code_read,
            "code_tree": self._t_code_tree,
            "code_knowledge": self._t_code_knowledge,
            "wiki_search": self._t_wiki_search,
            "wiki_read": self._t_wiki_read,
            "analytics_ask": self._t_analytics_ask,
            "ux_friction": self._t_ux_friction,
            "known_bugs": self._t_known_bugs,
            "roadmap_search": self._t_roadmap_search,
            "interview_summaries": self._t_interview_summaries,
            "business_numbers": self._t_business_numbers,
            "principles_search": self._t_principles_search,
            "principles_get": self._t_principles_get,
            "roleplay_themes": self._t_roleplay_themes,
            "evidence_search": self._t_evidence_search,
            "target_orgs": self._t_target_orgs,
            "add_evidence": self._t_add_evidence,
            "propose_element_change": self._t_propose_element_change,
            "raise_issue": self._t_raise_issue,
            "propose_questions": self._t_propose_questions,
            "publish_version": self._t_publish_version,
            "report_progress": self._t_report_progress,
            "apply_answer_changes": self._t_apply_answer_changes,
            "supersede_questions": self._t_supersede_questions,
            "add_followups": self._t_add_followups,
            "strategy_context": self._t_strategy_context,
            "apply_revision": self._t_apply_revision,
            "record_review": self._t_record_review,
            "renew_token": self._t_renew_token,
            "ask_code_question": self._t_ask_code_question,
            "background_context": self._t_background_context,
            "supersede_stale_evidence": self._t_supersede_stale_evidence,
            "record_drift": self._t_record_drift,
            "save_target_tags": self._t_save_target_tags,
            "save_target_focus": self._t_save_target_focus,
            "save_target_fit": self._t_save_target_fit,
        }
        missing = set(contract.tool_names()) - set(self._handlers)
        extra = set(self._handlers) - set(contract.tool_names())
        if missing or extra:
            raise ContractDrift(
                f"gateway handlers differ from the contract: "
                f"missing {sorted(missing)}, not in contract {sorted(extra)}"
            )

    # ------------------------------------------------------------------ calls

    async def call(
        self, name: str, tool_input: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        tool_input = dict(tool_input or {})
        result = self._dispatch(name, tool_input)
        drift = (
            contract.validate_result(name, result)
            if name in contract.tool_names()
            else []
        )
        if drift:
            raise ContractDrift(f"{name}: {drift}")
        self.calls.append(
            {"run": self.run_id, "tool": name, "input": tool_input, "result": result}
        )
        return result

    def _dispatch(self, name: str, tool_input: Dict[str, Any]) -> Dict[str, Any]:
        if name not in contract.tool_names():
            return {"refused": f"Unknown tool {name!r}."}
        if name not in self.allowed:
            return {"refused": f"Tool {name!r} is not allowed in this run."}
        problems = contract.validate_input(name, tool_input)
        if problems:
            return {"ok": False, "error": f"Bad input: {'; '.join(problems)[:300]}"}
        return self._handlers[name](tool_input)

    def _next(self, prefix: str) -> str:
        self._seq += 1
        return f"{prefix}-{self._seq}"

    # ------------------------------------------------------------ read tools

    def _t_manual_search(self, i: Dict[str, Any]) -> Dict[str, Any]:
        pages = _ranked(
            i["query"],
            self.sources["manualPages"],
            lambda p: f"{p['title']} {p['body']}",
        )
        return {
            "ok": True,
            "hits": [
                {
                    "slug": p["slug"],
                    "title": p["title"],
                    "parent": p.get("parent"),
                    "snippet": p["body"][:200],
                }
                for p in pages[:8]
            ],
        }

    def _t_manual_read(self, i: Dict[str, Any]) -> Dict[str, Any]:
        page = next(
            (p for p in self.sources["manualPages"] if p["slug"] == i["slug"]), None
        )
        if not page:
            return {"ok": False, "error": "No page with that slug."}
        return {
            "ok": True,
            "slug": page["slug"],
            "title": page["title"],
            "body": page["body"][:MANUAL_BODY_MAX],
            "children": page.get("children", []),
        }

    def _repo_files(self, repo: Optional[str]) -> List[Dict[str, str]]:
        repos = self.sources["code"]
        names = [repo] if repo else list(repos)
        return [
            {"repo": r, "path": p, "text": t}
            for r in names
            for p, t in repos.get(r, {}).items()
        ]

    def _t_code_search(self, i: Dict[str, Any]) -> Dict[str, Any]:
        repo = i.get("repo")
        if repo and repo not in self.sources["code"]:
            return {"ok": False, "error": "unknown_repo"}
        hits = _ranked(
            i["query"], self._repo_files(repo), lambda f: f"{f['path']} {f['text']}"
        )
        return {
            "ok": True,
            "totalCount": len(hits),
            "results": [{"repo": h["repo"], "path": h["path"]} for h in hits[:10]],
        }

    def _t_code_read(self, i: Dict[str, Any]) -> Dict[str, Any]:
        files = self.sources["code"].get(i["repo"])
        if files is None:
            return {"ok": False, "error": "That repository is not readable."}
        if i["path"] not in files:
            return {"ok": False, "error": "not_found"}
        return _lines(i["repo"], i["path"], files[i["path"]])

    def _t_code_tree(self, i: Dict[str, Any]) -> Dict[str, Any]:
        files = self.sources["code"].get(i["repo"])
        if files is None:
            return {"ok": False, "error": "unknown_repo"}
        prefix = (i.get("path") or "").strip("/")
        listed = sorted(p for p in files if not prefix or p.startswith(prefix + "/"))
        out: Dict[str, Any] = {
            "ok": True,
            "repo": i["repo"],
            "truncated": False,
            "files": listed,
        }
        if prefix:
            out["path"] = prefix
        return out

    def _t_code_knowledge(self, i: Dict[str, Any]) -> Dict[str, Any]:
        """The quick code lookup. The fixture has no catalogue, so its "knowledge
        packs" are the lines of its code files that mention the query's words
        (ally-be: CodeToolsService.knowledge)."""
        repo = i.get("repo")
        if repo and repo not in self.sources["code"]:
            return {"ok": False, "error": "unknown_repo"}
        words = _words(i["query"])
        maps = []
        for r in [repo] if repo else list(self.sources["code"]):
            lines = [
                f"{path}: {line.strip()}"[:300]
                for path, text in self.sources["code"][r].items()
                for line in text.splitlines()
                if words and any(w in line.lower() for w in words)
            ][:12]
            if lines:
                maps.append(
                    {"repo": r, "commitSha": None, "generatedAt": None, "lines": lines}
                )
        out: Dict[str, Any] = {"ok": True, "catalog": [], "repoMaps": maps}
        if not maps:
            out["note"] = (
                "Nothing stored mentions that. Search the code before concluding "
                "it does not exist."
            )
        return out

    def _t_wiki_search(self, i: Dict[str, Any]) -> Dict[str, Any]:
        pages = _ranked(
            i["query"], self.sources["wikiPages"], lambda p: f"{p['path']} {p['body']}"
        )
        return {
            "ok": True,
            "totalCount": len(pages),
            "results": [{"repo": "wiki", "path": p["path"]} for p in pages[:10]],
        }

    def _t_wiki_read(self, i: Dict[str, Any]) -> Dict[str, Any]:
        page = next(
            (p for p in self.sources["wikiPages"] if p["path"] == i["path"]), None
        )
        if not page:
            return {"ok": False, "error": "not_found"}
        return _lines("wiki", page["path"], page["body"])

    def _t_analytics_ask(self, i: Dict[str, Any]) -> Dict[str, Any]:
        best = None
        best_score = 1  # at least two keyword hits, so a vague question gets no answer
        for entry in self.sources["analytics"]:
            score = sum(1 for k in entry["keywords"] if k in i["question"].lower())
            if score > best_score:
                best, best_score = entry, score
        if not best:
            return {
                "ok": True,
                "outcome": "no_answer",
                "answer": None,
                "message": "The data cannot answer that question.",
                "rowCount": 0,
                "caveats": [],
            }
        return {
            "ok": True,
            "outcome": "answered",
            "answer": best["answer"],
            "message": None,
            "rowCount": best["rowCount"],
            "caveats": ["Fixture data: fictional."],
        }

    def _t_ux_friction(self, i: Dict[str, Any]) -> Dict[str, Any]:
        ux = self.sources["uxFriction"]
        findings, suggestions = ux["findings"], ux["suggestions"]
        if i.get("query"):
            findings = _ranked(
                i["query"], findings, lambda f: f"{f['title']} {f.get('route') or ''}"
            )
            suggestions = _ranked(
                i["query"], suggestions, lambda s: f"{s['title']} {s['rationale']}"
            )
        return {
            "ok": True,
            "scan": ux.get("scan"),
            "findings": findings,
            "suggestions": suggestions,
        }

    def _t_known_bugs(self, i: Dict[str, Any]) -> Dict[str, Any]:
        bugs = self.sources["knownBugs"]
        if i.get("repo"):
            bugs = [b for b in bugs if b["repo"] == i["repo"]]
        return {"ok": True, "findings": bugs}

    def _t_roadmap_search(self, i: Dict[str, Any]) -> Dict[str, Any]:
        if self.roadmap_like_be:
            return self._roadmap_like_be(i)
        rows = _ranked(
            i["query"],
            self.sources["roadmap"],
            lambda r: f"{r['code']} {r['description']} {r.get('productGoal') or ''}",
        )[:15]
        out: Dict[str, Any] = {"ok": True, "matches": rows}
        if not rows:
            out["note"] = "Nothing matched; try one shorter word before concluding."
        return out

    def _t_interview_summaries(self, i: Dict[str, Any]) -> Dict[str, Any]:
        rows = self.sources["interviews"]
        if i.get("query"):
            q = i["query"].lower()
            rows = [
                r for r in rows if q in r["title"].lower() or q in r["summary"].lower()
            ]
        out: Dict[str, Any] = {"ok": True, "interviews": rows[:12]}
        if not rows:
            out["note"] = (
                "Nothing matched that keyword."
                if i.get("query")
                else "No interview notes yet."
            )
        return out

    def _t_business_numbers(self, i: Dict[str, Any]) -> Dict[str, Any]:
        numbers = self.sources["businessNumbers"]
        if i["view"] == "per_unit":
            return {"ok": True, "periodDays": 90, **numbers["perUnit"]}
        return {"ok": True, "overview": numbers["overview"], "trend": numbers["trend"]}

    def _t_principles_search(self, i: Dict[str, Any]) -> Dict[str, Any]:
        query = " ".join(i["queries"])
        hits = _ranked(
            query, self.sources["principles"], lambda p: f"{p['statement']} {p['body']}"
        )
        return {
            "ok": True,
            "results": [{"code": p["code"], "card": p["statement"]} for p in hits[:8]],
        }

    def _t_principles_get(self, i: Dict[str, Any]) -> Dict[str, Any]:
        wanted = set(i["codes"])
        return {
            "ok": True,
            "items": [
                {"code": p["code"], "statement": p["statement"], "body": p["body"]}
                for p in self.sources["principles"]
                if p["code"] in wanted
            ],
        }

    def _t_roleplay_themes(self, i: Dict[str, Any]) -> Dict[str, Any]:
        themes = self.sources.get("roleplayThemes", [])
        out: Dict[str, Any] = {"ok": True, "themes": themes}
        if not themes:
            out["note"] = "No themes have been extracted yet."
        return out

    def _t_evidence_search(self, i: Dict[str, Any]) -> Dict[str, Any]:
        rows = _ranked(i["query"], self.evidence, lambda e: e["claim"])[:10]
        return {
            "ok": True,
            "evidence": [
                {
                    "id": e["id"],
                    "sourceType": e["sourceType"],
                    "claim": e["claim"],
                    "confidence": e["confidence"],
                    "observedAt": None,
                }
                for e in rows
            ],
        }

    def _t_target_orgs(self, i: Dict[str, Any]) -> Dict[str, Any]:
        orgs = self.sources["targetOrgs"]
        if i["view"] == "search":
            q = (i.get("query") or "").strip().lower()
            if not q:
                return {"ok": False, "error": "Give a few words of the name."}
            return {
                "ok": True,
                "organisations": [o for o in orgs if q in o["name"].lower()],
            }
        if i["view"] == "top":
            rows = [
                o
                for o in orgs
                if o.get("fitScore") is not None
                and (not i.get("orgType") or o.get("orgType") == i["orgType"])
                and (not i.get("region") or o.get("region") == i["region"])
            ]
            rows.sort(key=lambda o: -o["fitScore"])
            return {"ok": True, "organisations": rows[:15]}
        segments: Dict[str, Dict[str, int]] = {
            "orgType": {},
            "region": {},
            "sizeBand": {},
        }
        for o in orgs:
            for key in segments:
                value = o.get(key) or "unknown"
                segments[key][value] = segments[key].get(value, 0) + 1
        return {
            "ok": True,
            "onList": len(orgs),
            "segments": segments,
            "ownerFocus": None,
        }

    # ----------------------------------------------------------- write tools

    def _t_add_evidence(self, i: Dict[str, Any]) -> Dict[str, Any]:
        eid = self._next("ev")
        self.evidence.append({"id": eid, **i})
        return {"ok": True, "evidenceId": eid}

    def _t_propose_element_change(self, i: Dict[str, Any]) -> Dict[str, Any]:
        if i["sectionKey"] not in SECTION_KEYS:
            return {"ok": False, "error": f"Unknown section {i['sectionKey']!r}."}
        sources = i.get("sources") or {}
        answer_ids = [a for a in sources.get("answerIds", []) if a in self.answers]
        unknown = [
            e
            for e in sources.get("evidenceIds", [])
            if e not in {x["id"] for x in self.evidence}
        ]
        if unknown:
            return {"ok": False, "error": f"Unknown evidence ids {unknown}."}
        key = i.get("elementKey") or self._next(i["sectionKey"])
        current = self.elements.get(key)
        if current and current["status"] == "decided":
            new_answers = [
                a
                for a in answer_ids
                if a not in current["sources"].get("answerIds", [])
            ]
            if not new_answers:
                self.reopen_proposals.append({"elementKey": key, "proposed": i})
                return {
                    "refused": "decided_element: only a new owner answer can change it",
                    "reopenProposed": True,
                }
        if i["status"] == "decided" and not answer_ids:
            return {"refused": "decided_needs_answer: only an owner answer decides"}
        self.elements[key] = {
            "elementKey": key,
            "sectionKey": i["sectionKey"],
            "statement": i["statement"],
            "status": i["status"],
            "confidence": i["confidence"],
            "sources": {**sources, "answerIds": answer_ids},
        }
        return {"ok": True, "elementKey": key}

    def _t_raise_issue(self, i: Dict[str, Any]) -> Dict[str, Any]:
        iid = self._next("issue")
        self.issues.append({"id": iid, **i})
        return {"ok": True, "issueId": iid}

    def _t_propose_questions(self, i: Dict[str, Any]) -> Dict[str, Any]:
        accepted, rejected = [], []
        known = [c["question"] for c in self.asked] + (
            [] if i.get("replaceBench") else [c["question"] for c in self.bench]
        )
        fresh: List[Dict[str, Any]] = []
        for index, draft in enumerate(i["questions"]):
            if (draft.get("researchCheck") or {}).get("outcome") == "answered":
                rejected.append({"index": index, "error": "research_answered"})
                continue
            # As ally-be's ranker: the deep pass's bench drops near-duplicates
            # of questions already asked or benched.
            if i.get("keepOrder") and any(
                similarity(t, draft.get("question", "")) >= 0.7 for t in known
            ):
                rejected.append({"index": index, "error": "duplicate"})
                continue
            norm = normalise_draft(draft)
            if not norm["ok"]:
                rejected.append({"index": index, "error": norm["error"]})
                continue
            qid = self._next("q")
            card = {
                "questionId": qid,
                "question": draft["question"].strip(),
                "why": draft["why"],
                "affects": [a for a in draft["affects"] if a in SECTION_KEYS],
                "format": norm["format"],
                "options": norm["options"],
                "formatConfig": norm.get("formatConfig"),
                "source": draft.get("source"),
                "researchCheck": draft.get("researchCheck"),
                "meta": draft.get("meta", {}),
            }
            fresh.append(card)
            known.append(card["question"])
            accepted.append({"questionId": qid, "index": index})
        if i.get("replaceBench") and fresh:
            self.bench = []
        self.bench.extend(fresh)
        return {"ok": True, "accepted": accepted, "rejected": rejected}

    def _t_publish_version(self, i: Dict[str, Any]) -> Dict[str, Any]:
        vid = self._next("v")
        self.versions.append(
            {"versionId": vid, "summary": i["summary"], "document": self.document()}
        )
        return {"ok": True, "versionId": vid}

    def _t_report_progress(self, i: Dict[str, Any]) -> Dict[str, Any]:
        self.progress.append(i)
        return {"ok": True}

    # ------------------------------------------- fast-pass writes (chunk 15)
    def _t_apply_answer_changes(self, i: Dict[str, Any]) -> Dict[str, Any]:
        """As ally-be: owner authority from this batch's answers only; a change
        citing no batch answer cites them all."""
        batch = list(self.batch_answer_ids)
        applied, keys, blocked = [], [], 0
        for c in i["changes"]:
            cited = [
                a
                for a in ((c.get("addSources") or {}).get("answerIds") or [])
                if a in batch
            ] or batch
            key = c.get("elementId") or ""
            current = self.elements.get(key) if key else None
            if c["op"] in ("update", "retire") and current is None:
                continue
            if c["op"] == "retire":
                if current["status"] == "decided" and not [
                    a for a in cited if a not in current["sources"].get("answerIds", [])
                ]:
                    blocked += 1
                    continue
                current["status"] = "unknown"
                keys.append(key)
                applied.append(
                    {
                        "sectionKey": c["sectionKey"],
                        "summary": c.get("reason") or "Retired.",
                    }
                )
                continue
            out = self._t_propose_element_change(
                {
                    **({"elementKey": key} if current else {}),
                    "sectionKey": c["sectionKey"],
                    "statement": c.get("statement")
                    or (current or {}).get("statement", ""),
                    "status": c.get("status")
                    or (current or {}).get("status", "proposed"),
                    "confidence": c.get(
                        "confidence", (current or {}).get("confidence", 0.5)
                    ),
                    "sources": {
                        "answerIds": cited,
                        "evidenceIds": (c.get("addSources") or {}).get("evidenceIds")
                        or [],
                    },
                }
            )
            if out.get("ok"):
                keys.append(out["elementKey"])
                applied.append(
                    {
                        "sectionKey": c["sectionKey"],
                        "summary": c.get("reason") or "Revised.",
                    }
                )
            elif "refused" in out:
                blocked += 1
        return {"ok": True, "applied": applied, "blocked": blocked, "elementKeys": keys}

    def _t_supersede_questions(self, i: Dict[str, Any]) -> Dict[str, Any]:
        shown = set(self.batch_question_ids)
        ids = {x["questionId"] for x in i["items"] if x["questionId"] in shown}
        before = len(self.bench)
        self.bench = [c for c in self.bench if c["questionId"] not in ids]
        return {"ok": True, "superseded": before - len(self.bench)}

    def _t_add_followups(self, i: Dict[str, Any]) -> Dict[str, Any]:
        drafts = [
            {
                "question": d.get("text") or d.get("question") or "",
                "why": d.get("why") or "",
                "affects": d.get("affects") or [],
                "format": d.get("format") or "single_choice",
                "options": d.get("options") or [],
                **(
                    {"formatConfig": d["formatConfig"]} if d.get("formatConfig") else {}
                ),
                "source": ((d.get("origin") or {}).get("kind")) or "not_sure_followup",
            }
            for d in i["drafts"][:2]
        ]
        out = self._t_propose_questions({"questions": drafts})
        return {"ok": True, "added": len(out["accepted"])}

    # ------------------------------------- deep pass and discovery (chunk 16)
    def _render_model(self) -> str:
        out: List[str] = []
        for key in SECTION_KEYS:
            out.append(f"## [{key}] {key}")
            rows = [e for e in self.elements.values() if e["sectionKey"] == key]
            if not rows:
                out.append("  (empty)")
            for e in rows:
                out.append(
                    f"  - ({e['elementKey']}) [{e['status']}, "
                    f"{round(float(e['confidence']) * 100)}%] {e['statement']}"
                )
        return "\n".join(out)

    def _evidence_block(self, limit: int) -> str:
        rows = self.evidence[-limit:]
        return (
            "\n".join(
                f"- [{e['id']}] ({e.get('sourceType')}, {float(e.get('confidence') or 0):.2f}) {e.get('claim')}"  # noqa: E501
                for e in rows
            )
            or "(none yet)"
        )

    def _answers_block(self) -> str:
        lines = []
        for a in list(self.answers.values())[-30:]:
            card = next(
                (c for c in self.asked if c["questionId"] == a["questionId"]), {}
            )
            reading = (
                describe_choice(card, a.get("choice"), a.get("freeText"))
                if a.get("kind") == "answer"
                else a.get("kind")
            )
            lines.append(
                f"- [{a['answerId']}] Q: {card.get('question')}\n  answer: {reading}\n"
                f"  affects: {', '.join(card.get('affects') or [])}; 0 days ago"
            )
        return "\n".join(lines) or "(none yet)"

    def _issues_block(self) -> str:
        return (
            "\n".join(
                f"- [{i['id']}] ({i.get('severity', 'medium')}, {i.get('kind')}) {i['description']}"  # noqa: E501
                for i in self.issues
            )
            or "(none)"
        )

    def _t_strategy_context(self, i: Dict[str, Any]) -> Dict[str, Any]:
        """As ally-be renders each phase's text (StrategyPassesService), from the fake's state."""  # noqa: E501
        part, discovery = i["part"], bool(i.get("discovery"))
        model = f"<model>\n{self._render_model()}\n</model>"
        if part == "research":
            if discovery:
                return {
                    "ok": True,
                    "questions": list(DISCOVERY_BRIEF),
                    "webQuestions": [],
                    "context": self._render_model(),
                    "maxSteps": 14,
                }
            weak = [
                f"For \"{e['sectionKey']}\": what evidence bears on this? {e['statement']}"  # noqa: E501
                for e in self.elements.values()
                if e["status"] == "unknown"
                or (e["status"] == "hypothesis" and float(e["confidence"]) < 0.5)
            ][:5]
            empty = [
                f"What do our own sources say about: {k}"
                for k in SECTION_KEYS
                if not any(e["sectionKey"] == k for e in self.elements.values())
            ][:3]
            return {
                "ok": True,
                "questions": (weak + empty)[:8],
                "webQuestions": [],
                "context": self._render_model(),
            }
        if part == "writer":
            user = "\n\n".join(
                [
                    model,
                    f"<answers>\n{self._answers_block()}\n</answers>",
                    "<edits>\n(none)\n</edits>",
                    f"<issues>\n{self._issues_block()}\n</issues>",
                    f"<evidence>\n{self._evidence_block(40)}\n</evidence>",
                    (
                        "This is the first draft. The owner has not answered anything yet: write what the evidence supports as hypotheses, mark everything else unknown, and keep it short."  # noqa: E501
                        if discovery
                        else "Revise the model where the answers, edits, comments, issues or evidence call for it."  # noqa: E501
                    ),
                ]
            )
            return {"ok": True, "user": user, "commentIds": []}
        if part == "critic":
            decided = (
                "\n".join(
                    f"- [{e['elementKey']}] {e['statement']}"
                    for e in self.elements.values()
                    if e["status"] == "decided"
                )
                or "(none yet)"
            )
            user = "\n\n".join(
                [
                    model,
                    f"<decisions>\n{decided}\n</decisions>",
                    f"<evidence>\n{self._evidence_block(30)}\n</evidence>",
                ]
            )
            return {"ok": True, "user": user}
        reopen = (
            "\n".join(
                f"- element {r.get('elementId') or '(new)'} in {r.get('sectionKey') or '?'}: {r.get('reason')}"  # noqa: E501
                for r in i.get("reopen") or []
            )
            or "(none)"
        )
        known = [c["question"] for c in self.asked] + [
            c["question"] for c in self.bench
        ]
        live = self.live(10)
        user = "\n\n".join(
            [
                model,
                f"<issues>\n{self._issues_block()}\n</issues>",
                f"<reopen>\n{reopen}\n</reopen>",
                "<rechecks>\n(none due)\n</rechecks>",
                "<comments>\n(none)\n</comments>",
                f"<answers>\n{self._answers_block()}\n</answers>",
                f"<evidence>\n{self._evidence_block(25)}\n</evidence>",
                "<live>\n"
                + (
                    "\n".join(f"- [{q['questionId']}] {q['question']}" for q in live)
                    or "(empty)"
                )
                + "\n</live>",
                "Already asked or answered (do not repeat):\n"
                + ("\n".join(f"- {t}" for t in known[:80]) or "(none)"),
                "<taught>\n(nothing yet)\n</taught>",
                CARD_RULES,
                (
                    "This is the first set of questions. Start with the foundations: the challenge, the aspiration, who we serve and how we win. Mix easy and hard questions."  # noqa: E501
                    if discovery
                    else ""
                ),
                "Draft 30 candidates.",
            ]
        )
        return {
            "ok": True,
            "user": user,
            "knownTexts": [c["question"] for c in self.asked],
            "liveIds": [q["questionId"] for q in live],
            "skippedTopics": {},
            "lessonWeights": {},
            "limit": 22,
        }

    def _t_apply_revision(self, i: Dict[str, Any]) -> Dict[str, Any]:
        """The writer's changes with the agent's authority: a decided element is
        never changed (it comes back as a reopen proposal)."""
        applied, reopen, blocked = 0, [], 0
        for c in i["changes"]:
            if not isinstance(c, dict):
                continue
            key = c.get("elementId") or ""
            current = self.elements.get(key) if key else None
            if c.get("op") in ("update", "retire") and current is None:
                continue
            status = c.get("status") or (current or {}).get("status", "hypothesis")
            if status == "decided":
                status = "hypothesis"
            if c.get("op") == "retire":
                if current["status"] == "decided":
                    blocked += 1
                    reopen.append(
                        {
                            "elementId": key,
                            "sectionKey": current["sectionKey"],
                            "reason": c.get("reason") or "retire",
                        }
                    )
                    continue
                current["status"] = "unknown"
                applied += 1
                continue
            out = self._t_propose_element_change(
                {
                    **({"elementKey": key} if current else {}),
                    "sectionKey": c.get("sectionKey")
                    or (current or {}).get("sectionKey", ""),
                    "statement": c.get("statement")
                    or (current or {}).get("statement", ""),
                    "status": status,
                    "confidence": c.get(
                        "confidence", (current or {}).get("confidence", 0.5)
                    ),
                    "sources": {
                        "evidenceIds": [
                            e
                            for e in (c.get("addSources") or {}).get("evidenceIds")
                            or []
                            if e in {x["id"] for x in self.evidence}
                        ]
                    },
                }
            )
            if out.get("ok"):
                applied += 1
            elif "refused" in out:
                blocked += 1
                reopen.append(
                    {
                        "elementId": key,
                        "sectionKey": c.get("sectionKey"),
                        "reason": c.get("reason") or "",
                        "proposal": c.get("statement"),
                    }
                )
        reopen += [
            r for r in i.get("reopen") or [] if isinstance(r, dict) and r.get("reason")
        ]
        notes = [n for n in i.get("changeSummary") or [] if isinstance(n, dict)]
        return {
            "ok": True,
            "applied": applied,
            "blocked": blocked,
            "reopen": reopen[:16],
            "changeNotes": notes,
        }

    def _t_record_review(self, i: Dict[str, Any]) -> Dict[str, Any]:
        self.issues = [x for x in self.issues if x.get("by") != "critic"]
        for issue in i["issues"]:
            if isinstance(issue, dict) and issue.get("summary"):
                self.issues.append(
                    {
                        "id": self._next("issue"),
                        "by": "critic",
                        "kind": issue.get("criterion") or "gap",
                        "severity": issue.get("severity") or "medium",
                        "description": str(issue["summary"]),
                    }
                )
        self.reviews.append({"score": i["score"], "issues": len(i["issues"])})
        return {"ok": True, "issues": len(i["issues"])}

    def _t_renew_token(self, i: Dict[str, Any]) -> Dict[str, Any]:
        return {"ok": True, "token": "fake"}

    def _t_ask_code_question(self, i: Dict[str, Any]) -> Dict[str, Any]:
        pid = self._next("cq")
        self.code_questions.append({"pendingId": pid, **i})
        return {"ok": True, "pendingId": pid, "status": "pending"}

    # ------------------------------------------- the harness's side (ally-be)

    def live(self, size: int = 10) -> List[Dict[str, Any]]:
        """The feed: the top of the bench, in the agent's order."""
        return self.bench[:size]

    def take(self, question_id: str) -> Dict[str, Any]:
        card = next(c for c in self.bench if c["questionId"] == question_id)
        self.bench.remove(card)
        self.asked.append(card)
        return card

    def record_answer(self, card: Dict[str, Any], answer: Dict[str, Any]) -> str:
        aid = self._next("ans")
        self.answers[aid] = {
            "answerId": aid,
            "questionId": card["questionId"],
            **answer,
        }
        return aid

    def document(self) -> Dict[str, str]:
        """The strategy as the agent wrote it: each section's element statements."""
        doc = {key: [] for key in SECTION_KEYS}
        for element in self.elements.values():
            if element["status"] != "unknown":
                doc[element["sectionKey"]].append(element["statement"])
        return {key: "\n".join(lines) for key, lines in doc.items()}
