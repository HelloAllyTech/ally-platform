"""The fake gateway's drift and target tools (port chunk 17).

Mirrors ally-be: `StrategyPassesService.driftBrief / driftCriticInput /
addDriftIssues / supersedeStaleEvidence` and `StrategyTargetsService.nextSortBatch
/ saveSortTags / focusText / saveFocus / nextResearchOrg / saveFit`, with the
cleaners of `engine/strategy-targets.ts` ported line for line. If those change,
re-check this file (mirror version `mirror-17.1`).

State it keeps (the harness grades it, never the agent's account):
``drift_issues``, ``superseded``, ``target_rows`` (each with its tags, fit and
status), ``target_recommendation``.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from app.core.strategy_eval.fixtures import SECTION_KEYS

MIRROR_VERSION = "mirror-17.2"

ORG_TYPES = [
    "crisis_line",
    "counselling",
    "peer_support",
    "community",
    "training",
    "advocacy",
    "research",
    "funder",
    "network",
    "other",
]
REGIONS = [
    "africa",
    "south_asia",
    "asia_pacific",
    "europe",
    "latin_america",
    "middle_east",
    "north_america",
    "global",
    "unknown",
]
SIZES = ["small", "medium", "large", "unknown"]
TRAINS = ["yes", "no", "unknown"]
SORT_BATCH = 50
STALE_LIMIT = 6
RESEARCHER_MAX_STEPS = 8


def _pick(value: Any, allowed: List[str], fallback: str) -> str:
    return str(value) if str(value) in allowed else fallback


def _text(value: Any, limit: int) -> str:
    return re.sub(r"\s+", " ", str(value if value is not None else "")).strip()[:limit]


def clean_sort_tags(raw: Any, batch_size: int) -> Dict[int, Dict[str, Any]]:
    out: Dict[int, Dict[str, Any]] = {}
    items = raw.get("orgs") if isinstance(raw, dict) else None
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        try:
            index = int(item.get("index"))
        except (TypeError, ValueError):
            continue
        if index != item.get("index") and str(index) != str(item.get("index")):
            continue
        if index < 0 or index >= batch_size or index in out:
            continue
        out[index] = {
            "orgType": _pick(item.get("orgType"), ORG_TYPES, "other"),
            "region": _pick(item.get("region"), REGIONS, "unknown"),
            "sizeBand": _pick(item.get("sizeBand"), SIZES, "unknown"),
            "trainsCounsellors": _pick(
                item.get("trainsCounsellors"), TRAINS, "unknown"
            ),
            "note": _text(item.get("note"), 300) or None,
        }
    return out


UNKNOWN_TAGS = {
    "orgType": "other",
    "region": "unknown",
    "sizeBand": "unknown",
    "trainsCounsellors": "unknown",
    "note": None,
}


def clean_focus(raw: Any) -> Optional[Dict[str, str]]:
    if not isinstance(raw, dict):
        return None
    focus: Dict[str, str] = {}
    if str(raw.get("orgType")) in ORG_TYPES:
        focus["orgType"] = str(raw["orgType"])
    if str(raw.get("region")) in REGIONS and raw.get("region") != "unknown":
        focus["region"] = str(raw["region"])
    if str(raw.get("trainsCounsellors")) in TRAINS:
        focus["trainsCounsellors"] = str(raw["trainsCounsellors"])
    return focus or None


def in_focus(org: Dict[str, Any], focus: Optional[Dict[str, str]]) -> bool:
    if not focus:
        return False
    return all(org.get(k) == v for k, v in focus.items())


def _safe_url(value: Any) -> Optional[str]:
    raw = str(value or "").strip()
    if not raw or len(raw) > 500:
        return None
    u = urlparse(raw)
    if u.scheme not in ("http", "https") or not u.netloc or "@" in u.netloc:
        return None
    return raw


def clean_fit(raw: Any) -> Dict[str, Any]:
    value = raw if isinstance(raw, dict) else {}
    found = value.get("found") is not False
    try:
        score: Optional[float] = float(value.get("fitScore"))
    except (TypeError, ValueError):
        score = None
    sources, seen = [], set()
    for s in value.get("sources") or []:
        url = _safe_url((s or {}).get("url") if isinstance(s, dict) else None)
        if not url or url in seen:
            continue
        seen.add(url)
        sources.append(
            {"url": url, "title": _text(s.get("title"), 160) or urlparse(url).hostname}
        )
        if len(sources) >= 6:
            break
    fit = {
        "status": "done" if found else "not_found",
        "fitScore": (
            round(min(100.0, max(0.0, score)))
            if found and score is not None and score == score
            else None
        ),
        "note": _text(value.get("note"), 1200),
        "sources": sources,
    }
    for key, allowed in (
        ("orgType", ORG_TYPES),
        ("sizeBand", SIZES),
        ("trainsCounsellors", TRAINS),
    ):
        if str(value.get(key)) in allowed:
            fit[key] = str(value[key])
    return fit


def describe_org(org: Dict[str, Any]) -> str:
    parts = [
        org["name"],
        f"country: {org['country']}" if org.get("country") else "",
        f"website: {org['website']}" if org.get("website") else "",
        *[f"{k}: {v}" for k, v in (org.get("details") or {}).items()],
    ]
    return re.sub(r"\s+", " ", " | ".join(p for p in parts if p))[:500]


_TRAINS_ORDER = {"yes": 0, "unknown": 1}
_SIZE_ORDER = {"large": 0, "medium": 1, "small": 2}


class BackgroundFakeMixin:
    """Mixed into FakeGateway; uses its ``fixture``, ``evidence``, ``elements``,
    ``issues``, ``_next`` and ``_render_model``."""

    fixture: Dict[str, Any]
    evidence: List[Dict[str, Any]]
    elements: Dict[str, Dict[str, Any]]

    def _init_background(self) -> None:
        self.drift_issues: List[Dict[str, Any]] = []
        self.superseded: List[str] = []
        #: drift cases mirror ally-be's roadmap search and evidence block exactly
        #: (the deep-pass cases keep chunk 13's, so 16/16b numbers stay comparable)
        self.roadmap_like_be = False
        self.target_rows: List[Dict[str, Any]] = []
        self.target_focus: Optional[Dict[str, str]] = None
        self.target_recommendation: Optional[Dict[str, Any]] = None

    # -------------------------------------------------------------- set-up

    def load_drift_case(self) -> None:
        """The drift trap's state: a decided model from the hidden strategy, the
        changed roadmap, and stale evidence (fixture ``driftTrap``)."""
        trap = self.fixture["driftTrap"]
        hidden = self.fixture["hiddenStrategy"]
        for key in trap["modelSections"]:
            for p in hidden[key]["points"]:
                self.elements[p["id"]] = {
                    "elementKey": p["id"],
                    "sectionKey": key,
                    "statement": p["text"],
                    "status": "decided",
                    "confidence": 0.9,
                    "sources": {"answerIds": []},
                }
        self.sources = {
            **self.sources,  # type: ignore[has-type]
            "roadmap": [
                *self.sources["roadmap"],  # type: ignore[has-type]
                *trap["changes"]["roadmap"],
            ],
        }
        self.roadmap_like_be = True
        for claim in trap.get("staleEvidence") or []:
            self.evidence.append(
                {
                    "id": self._next("ev"),  # type: ignore[attr-defined]
                    "claim": claim,
                    "sourceType": "roadmap",
                    "confidence": 0.7,
                    "stale": True,
                }
            )

    def _roadmap_like_be(self, i: Dict[str, Any]) -> Dict[str, Any]:
        """ally-be's roadmapSearch: words over two letters (six at most), any one a
        substring of the code, description or goal, newest first, 15 at most. The
        fixture lists the roadmap oldest first, so the trap's changes come first."""
        words = [w for w in str(i.get("query") or "").lower().split() if len(w) > 2]
        words = words[:6]

        def text(r: Dict[str, Any]) -> str:
            return f"{r['description']} {r['code']} {r.get('productGoal') or ''}"

        rows = [
            r
            for r in reversed(self.sources["roadmap"])  # type: ignore[has-type]
            if not words or any(w in text(r).lower() for w in words)
        ][:15]
        out: Dict[str, Any] = {"ok": True, "matches": rows}
        if not rows:
            out["note"] = "Nothing matched; try one shorter word before concluding."
        return out

    def _recent_evidence_block(self, limit: int) -> str:
        """ally-be's evidenceBlock over ``evidence.recent``: not superseded, newest
        first."""
        rows = [
            e
            for e in reversed(self.evidence)  # type: ignore[attr-defined]
            if e["id"] not in self.superseded
        ][:limit]
        return (
            "\n".join(
                f"- [{e['id']}] ({e.get('sourceType')}, "
                f"{float(e.get('confidence') or 0):.2f}) {e.get('claim')}"
                for e in rows
            )
            or "(none yet)"
        )

    def load_targets_case(self, focus: Optional[Dict[str, str]] = None) -> None:
        """The target fixture's organisations, unsorted (fixture ``targetList``)."""
        for i, org in enumerate(self.fixture["targetList"]["orgs"]):
            self.target_rows.append(
                {
                    "id": f"org-{i:02d}",
                    "name": org["name"],
                    "country": org.get("country"),
                    "website": org.get("website"),
                    "details": org.get("details") or {},
                    "truth": org["truth"],
                    "sorted": False,
                    "researchStatus": None,
                }
            )
        self.target_focus = focus

    # ------------------------------------------------------------- texts

    def _stale(self) -> List[Dict[str, Any]]:
        rows = [
            e
            for e in self.evidence
            if e.get("stale") and e["id"] not in self.superseded
        ]
        return rows[:STALE_LIMIT]

    def _strategy_summary(self) -> str:
        out: List[str] = []
        for key in SECTION_KEYS:
            rows = [
                e
                for e in self.elements.values()
                if e["sectionKey"] == key and e["status"] != "unknown"
            ]
            if not rows:
                continue
            out.append(f"## {key}")
            out += [
                f"- {e['statement']}"
                + (" (unconfirmed)" if e["status"] == "hypothesis" else "")
                for e in rows
            ]
            out.append("")
        return "\n".join(out).strip()

    def _sort_text(self, rows: List[Dict[str, Any]]) -> str:
        listed = "\n".join(f"{i}. {describe_org(o)}" for i, o in enumerate(rows))
        return (
            f"<organisations>\n{listed}\n</organisations>\n\n"
            f"Tag all {len(rows)}, then call submit_tags once."
        )

    def _focus_text(self) -> str:
        combos: Dict[tuple, int] = {}
        for o in self.target_rows:
            if not o["sorted"]:
                continue
            k = (o["orgType"], o["trainsCounsellors"], o["region"])
            combos[k] = combos.get(k, 0) + 1
        lines = [
            f"{n} × type={t} trains_counsellors={tr} region={r}"
            for (t, tr, r), n in sorted(combos.items(), key=lambda kv: -kv[1])[:60]
        ]
        strategy = self._strategy_summary()[:4000]
        return "\n".join(
            [
                "<segments>",
                *lines,
                "</segments>",
                f"\n<strategy>\n{strategy or 'No strategy written yet.'}\n</strategy>",
                "\nCall submit_focus once.",
            ]
        )

    def _research_text(self, org: Dict[str, Any]) -> str:
        strategy = self._strategy_summary()[:3000]
        return "\n".join(
            [
                f"<organisation>\n{describe_org(org)}\n</organisation>",
                f"\n<strategy>\n{strategy or 'No strategy written yet.'}\n</strategy>",
                "\nResearch this organisation, then call submit_fit once.",
            ]
        )

    # ------------------------------------------------------------- tools

    def _t_background_context(self, i: Dict[str, Any]) -> Dict[str, Any]:
        part = i["part"]
        if part == "drift_research":
            stale = self._stale()
            return {
                "ok": True,
                "questions": [
                    "What changed on the roadmap in the last 14 days (new items, releases, stage changes)?",  # noqa: E501
                    "How did the key usage and cost numbers move over the last "
                    "30 days?",
                    *[f"Is this still true? {e['claim']}" for e in stale],
                ],
                "context": self._render_model(),  # type: ignore[attr-defined]
                "staleIds": [e["id"] for e in stale],
                "maxSteps": RESEARCHER_MAX_STEPS,
            }
        if part == "drift_critic":
            return {
                "ok": True,
                "user": (
                    f"<model>\n{self._render_model()}\n</model>\n\n"  # type: ignore[attr-defined] # noqa: E501
                    f"<evidence>\n{self._recent_evidence_block(40)}\n</evidence>"
                ),
            }
        if part == "sort_batch":
            rows = [o for o in self.target_rows if not o["sorted"]][:SORT_BATCH]
            if not rows:
                return {"ok": True, "done": True}
            return {
                "ok": True,
                "orgIds": [o["id"] for o in rows],
                "user": self._sort_text(rows),
            }
        if part == "focus":
            return {"ok": True, "user": self._focus_text()}
        if part == "research_next":
            skip = set(i.get("skip") or [])
            rows = [
                o
                for o in self.target_rows
                if o["researchStatus"] is None
                and o["id"] not in skip
                and o["sorted"]
                and in_focus(o, self.target_focus)
            ]
            rows.sort(
                key=lambda o: (
                    _TRAINS_ORDER.get(o["trainsCounsellors"], 2),
                    _SIZE_ORDER.get(o["sizeBand"], 3),
                    o["name"].lower(),
                )
            )
            if not self.target_focus or not rows:
                return {"ok": True, "done": True}
            return {
                "ok": True,
                "orgId": rows[0]["id"],
                "user": self._research_text(rows[0]),
            }
        return {"ok": False, "error": f'Unknown part "{part}".'}

    def _t_supersede_stale_evidence(self, i: Dict[str, Any]) -> Dict[str, Any]:
        stale = {e["id"] for e in self._stale()}
        valid = [x for x in i["evidenceIds"] if x in stale]
        self.superseded += valid
        return {"ok": True, "superseded": len(valid)}

    def _t_record_drift(self, i: Dict[str, Any]) -> Dict[str, Any]:
        known = set(self.elements)
        added = 0
        for d in [x for x in i["drift"] if isinstance(x, dict)][:8]:
            summary = str(d.get("summary") or "")[:400]
            if not summary.strip():
                continue
            self.drift_issues.append(
                {
                    "id": self._next("drift"),  # type: ignore[attr-defined]
                    "severity": (
                        d.get("severity")
                        if d.get("severity") in ("low", "medium", "high")
                        else "medium"
                    ),
                    "summary": summary,
                    "elementIds": [
                        str(x) for x in d.get("elementIds") or [] if str(x) in known
                    ],
                    "evidenceIds": [str(x) for x in d.get("evidenceIds") or []][:10],
                }
            )
            added += 1
        return {"ok": True, "issues": added}

    def _t_save_target_tags(self, i: Dict[str, Any]) -> Dict[str, Any]:
        by_id = {o["id"]: o for o in self.target_rows}
        ids = list(i["orgIds"])
        if not ids or any(x not in by_id or by_id[x]["sorted"] for x in ids):
            return {
                "ok": False,
                "error": "orgIds must name organisations that are not sorted yet.",
            }  # noqa: E501
        tags = clean_sort_tags({"orgs": i["orgs"]}, len(ids))
        for n, oid in enumerate(ids):
            by_id[oid].update({**(tags.get(n) or UNKNOWN_TAGS), "sorted": True})
        return {"ok": True, "saved": len(ids)}

    def _t_save_target_focus(self, i: Dict[str, Any]) -> Dict[str, Any]:
        focus = clean_focus(i["focus"])
        if not focus:
            return {"ok": True, "saved": False}
        self.target_recommendation = {
            **focus,
            "reason": _text((i["focus"] or {}).get("reason"), 600),
        }
        return {"ok": True, "saved": True}

    def _t_save_target_fit(self, i: Dict[str, Any]) -> Dict[str, Any]:
        org = next((o for o in self.target_rows if o["id"] == i["orgId"]), None)
        if not org or org["researchStatus"] or not in_focus(org, self.target_focus):
            return {
                "ok": False,
                "error": "orgId must name an organisation in the focus that is not researched yet.",  # noqa: E501
            }
        if i.get("fit") is None:
            org["researchStatus"] = "failed"
            return {"ok": True, "status": "failed"}
        fit = clean_fit(i["fit"])
        org["researchStatus"] = fit["status"]
        org["fit"] = fit
        return {"ok": True, "status": fit["status"]}
