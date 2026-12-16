"""The ranker: ally-be `pm-agent/gate/pm-ranker.ts`, line for line (deterministic, no
model).

impact × evidence strength ÷ effort, then a greedy pick with category diversity (each
card already chosen in a category halves the next one's score; no category takes more
than 60% of the slots) and a cap on questions. Ties break on input order.
"""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

DAY_S = 24 * 60 * 60
EFFORT = {"S": 1.0, "M": 1.6}
RISK = {"low": 1.0, "medium": 0.9, "high": 0.75}
MAX_CATEGORY_SHARE = 0.6
DIVERSITY_DECAY = 0.5


def _when(value: Any) -> datetime:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    except ValueError:
        return datetime.now(timezone.utc)


def evidence_strength(
    candidate: Dict[str, Any], evidence: Dict[str, Dict[str, Any]], now: datetime
) -> Tuple[float, Optional[datetime]]:
    payload = candidate.get("payload") or {}
    ids = (
        payload.get("evidenceIds")
        if isinstance(payload.get("evidenceIds"), list)
        else []
    )
    refs = [evidence[str(i)] for i in ids if str(i) in evidence]
    if not refs:
        return 0.2, None
    sources = len({r.get("source") for r in refs})
    oldest = min(_when(r.get("fetchedAt")) for r in refs)
    breadth = min(1.0, sources / 3) * 0.6 + min(1.0, len(refs) / 4) * 0.4
    age_days = max(0.0, (now - oldest).total_seconds() / DAY_S)
    return max(0.2, breadth * (0.8 if age_days > 7 else 1.0)), oldest


def base_score(
    candidate: Dict[str, Any],
    evidence: Dict[str, Dict[str, Any]],
    weights: Dict[str, float],
    now: datetime,
) -> Tuple[float, Optional[datetime]]:
    weight = weights.get(candidate.get("category"), 1.0)
    if candidate.get("kind") == "question":
        return weight * (0.9 if candidate.get("unblocks") else 0.6), None
    p = candidate.get("payload") or {}
    impact = (
        weight
        * RISK.get(p.get("risk"), 0.8)
        * (1.0 if (p.get("impactMetric") or {}).get("name") else 0.7)
    )
    strength, freshness = evidence_strength(candidate, evidence, now)
    return impact * strength / EFFORT.get(p.get("size"), 2.0), freshness


def rank_candidates(
    candidates: List[Dict[str, Any]],
    evidence: Dict[str, Dict[str, Any]],
    weights: Dict[str, float],
    slots: int,
    max_questions: float,
    now: datetime,
) -> List[Dict[str, Any]]:
    scored = []
    for order, candidate in enumerate(candidates):
        score, freshness = base_score(candidate, evidence, weights, now)
        scored.append(
            {"c": candidate, "order": order, "score": score, "fresh": freshness}
        )
    per_category_cap = max(1, math.ceil(slots * MAX_CATEGORY_SHARE))
    chosen: List[Dict[str, Any]] = []
    per_category: Dict[str, int] = {}
    questions = 0
    pool = list(scored)
    while len(chosen) < slots and pool:
        best = -1
        best_score = -math.inf
        for index, item in enumerate(pool):
            category = item["c"].get("category")
            used = per_category.get(category, 0)
            if used >= per_category_cap:
                continue
            if item["c"].get("kind") == "question" and questions >= max_questions:
                continue
            score = item["score"] * (DIVERSITY_DECAY**used)
            if score > best_score or (
                score == best_score
                and best >= 0
                and item["order"] < pool[best]["order"]
            ):
                best, best_score = index, score
        if best < 0:
            break
        item = pool.pop(best)
        category = item["c"].get("category")
        per_category[category] = per_category.get(category, 0) + 1
        if item["c"].get("kind") == "question":
            questions += 1
        chosen.append(
            {
                **item["c"],
                "rank": round(best_score, 6),
                "evidenceFreshness": (
                    item["fresh"].isoformat() if item["fresh"] else None
                ),
            }
        )
    return chosen
