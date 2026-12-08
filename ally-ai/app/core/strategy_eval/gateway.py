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
from typing import Any, Callable, Dict, Iterable, List, Optional

from app.core.strategy_eval import contract
from app.core.strategy_eval.fixtures import SECTION_KEYS
from app.core.strategy_eval.formats import normalise_draft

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


class FakeGateway:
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
        if i.get("replaceBench"):
            self.bench = []
        accepted, rejected = [], []
        for index, draft in enumerate(i["questions"]):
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
            self.bench.append(card)
            accepted.append({"questionId": qid})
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
