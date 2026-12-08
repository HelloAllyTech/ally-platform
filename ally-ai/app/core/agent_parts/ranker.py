"""The deterministic rank and diversity pass, ported from ally-be
`strategy-agent/engine/strategy-ranker.ts` (same formula, same tests).

A draft is a dict with `text`, `topic`, `format`, `origin.kind` and the
selector's factor scores `impact`, `ownerOnly`, `readiness`, `effort` (0–1).
The model gives the factors; the order is code, so it can be tested and
explained. Nothing the drafter writes besides those fields (an insight, say)
changes the rank.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

SKIP_COOLDOWN_DAYS = 14
DUPLICATE_SIMILARITY = 0.7


def _clamp01(value: Any) -> float:
    try:
        n = float(value)
    except (TypeError, ValueError):
        return 0.0
    if not math.isfinite(n):
        return 0.0
    return min(1.0, max(0.0, n))


def _round(n: float) -> float:
    # JavaScript's Math.round (half up), not Python's banker's rounding.
    return math.floor(n * 10_000 + 0.5) / 10_000


def base_score(draft: Dict[str, Any]) -> Dict[str, float]:
    impact = _clamp01(draft.get("impact"))
    owner_only = _clamp01(draft.get("ownerOnly"))
    readiness = _clamp01(draft.get("readiness"))
    effort = _clamp01(draft.get("effort"))
    total = impact * owner_only * readiness - 0.15 * effort
    return {
        "impact": impact,
        "ownerOnly": owner_only,
        "readiness": readiness,
        "effort": effort,
        "total": _round(total),
    }


def normalise_text(text: str) -> str:
    text = re.sub(r"[^a-z0-9 ]+", " ", str(text or "").lower())
    return re.sub(r"\s+", " ", text).strip()


def _words(text: str) -> set:
    return {w for w in normalise_text(text).split(" ") if len(w) > 3}


def similarity(a: str, b: str) -> float:
    """Jaccard similarity of two texts' content words."""
    wa, wb = _words(a), _words(b)
    if not wa or not wb:
        return 0.0
    shared = len(wa & wb)
    return shared / (len(wa) + len(wb) - shared)


@dataclass
class RankContext:
    #: Topic → days since the person last skipped a question on it.
    skipped_topics: Dict[str, float] = field(default_factory=dict)
    #: `scope:value` → weight from active lessons (0.5–1.5).
    lesson_weights: Dict[str, float] = field(default_factory=dict)
    #: Texts already live, benched or answered: near-duplicates are dropped.
    existing_texts: List[str] = field(default_factory=list)
    skip_cooldown_days: float = SKIP_COOLDOWN_DAYS


def _lesson_multiplier(draft: Dict[str, Any], ctx: RankContext) -> float:
    if not ctx.lesson_weights:
        return 1.0
    m = 1.0
    origin = (draft.get("origin") or {}).get("kind")
    for key in (
        f"format:{draft.get('format')}",
        f"topic:{draft.get('topic')}",
        f"origin:{origin}",
    ):
        w = ctx.lesson_weights.get(key)
        if w:
            m *= w
    return m


def rank_candidates(
    drafts: List[Dict[str, Any]],
    ctx: Optional[RankContext] = None,
    limit: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """`[{draft, breakdown}]`, best first, near-duplicates dropped."""
    ctx = ctx or RankContext()
    limit = len(drafts) if limit is None else limit
    scored = []
    for draft in drafts:
        text = str(draft.get("text") or "")
        if any(similarity(t, text) >= DUPLICATE_SIMILARITY for t in ctx.existing_texts):
            continue
        breakdown = base_score(draft)
        multiplier = _lesson_multiplier(draft, ctx)
        skipped = ctx.skipped_topics.get(str(draft.get("topic") or ""))
        skip_factor = (
            0.5 if skipped is not None and skipped < ctx.skip_cooldown_days else 1.0
        )
        scored.append(
            {
                "draft": draft,
                "breakdown": {
                    **breakdown,
                    "lessonAdjustment": _round(multiplier * skip_factor),
                    "total": _round(breakdown["total"] * multiplier * skip_factor),
                },
            }
        )

    picked: List[Dict[str, Any]] = []
    pool = list(scored)
    while pool and len(picked) < limit:
        best_index, best_value = 0, -math.inf
        for index, candidate in enumerate(pool):
            topic = candidate["draft"].get("topic")
            same_topic = sum(
                1 for p in picked if topic and p["draft"].get("topic") == topic
            )
            max_sim = max(
                (
                    similarity(
                        p["draft"].get("text", ""), candidate["draft"].get("text", "")
                    )
                    for p in picked
                ),
                default=0.0,
            )
            value = candidate["breakdown"]["total"] - (
                0.12 * same_topic + 0.3 * max_sim
            )
            if value > best_value:
                best_value, best_index = value, index
        chosen = pool.pop(best_index)
        if any(
            similarity(p["draft"].get("text", ""), chosen["draft"].get("text", ""))
            >= DUPLICATE_SIMILARITY
            for p in picked
        ):
            continue
        picked.append(
            {
                "draft": chosen["draft"],
                "breakdown": {
                    **chosen["breakdown"],
                    "diversityPenalty": _round(
                        chosen["breakdown"]["total"] - best_value
                    ),
                    "total": _round(best_value),
                },
            }
        )
    return picked
