"""Signals, themes and the rules on them, in code (CONTEXT.md rule 3).

A signal is one piece of evidence with a stable `ref`: a note from the run's inputs
(`note:<id>`) or something a gateway tool returned in this run (its own ref). The
evidence bar, duplicates, the exploration share and every acceptance check on a
draft are decided here, never by a model.
"""

from __future__ import annotations

import math
import re
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set

from app.core.product_hub.generator.schemas import (
    EvidenceBar,
    GeneratorRunRequest,
    NoteIn,
)

#: A person's note (G3's source key). Older inputs said "person": read as the same.
PERSON = "notes"
PERSON_ALIASES = {"notes", "person"}
#: A Roadmap idea nobody has started, read in place: its owner's words, so a person's.
IDEA = "roadmap_ideas"
PERSON_SOURCES = {PERSON, IDEA}
#: The quote stored with a note signal: the note's own words, cut.
QUOTE_CHARS = 280

#: Gateway read tool -> the `source` key its results carry (G3's names). A result's
#: own top-level `source` wins; an unknown tool's results keep the tool's name.
TOOL_SOURCES = {
    "hub_gen_bug_findings": "bug_hunter",
    "hub_gen_ux_signals": "ux_signals",
    "hub_gen_issue_reports": "issue_reports",
    "hub_gen_pm_findings": "pm_agent",
    "hub_gen_web_search": "web",
    "opportunities_search": "opportunities",
}
#: Tools whose results are context, never evidence of a user's problem: an
#: Opportunity found by search is similar work, not a signal (so it can't count as a
#: "new source" for a rejected theme either).
CONTEXT_TOOLS = {"opportunities_search"}
#: Never offered to a model, whatever the token allows.
NEVER_MODEL_TOOLS = {"submit_drafts", "renew_token", "hub_gen_renew_token"}
#: The token-renewal tool G3 offers (tokens last 15 minutes).
RENEW_TOOL = "hub_gen_renew_token"


def source_of(note_source: Optional[str]) -> str:
    s = note_source or PERSON
    return PERSON if s in PERSON_ALIASES else s


def note_ref(note_id: str) -> str:
    return f"note:{note_id}"


def note_signal(n: NoteIn) -> Dict[str, Any]:
    source = source_of(n.source)
    return {
        "ref": note_ref(n.id),
        "source": source,
        # An idea's link back is `idea:<id>` (ally-be checks it); a note's is its note.
        "sourceRef": f"idea:{n.id}" if source == IDEA else note_ref(n.id),
        "noteId": n.id,
        "seenAt": n.created_at,
        "quote": n.body.strip()[:QUOTE_CHARS] or None,
        # Not sent: what grouping, the bar and the drafter read.
        "text": n.body.strip(),
        "authorUserId": n.author_user_id,
        "authorName": n.author_name,
    }


def input_signals(req: GeneratorRunRequest) -> Dict[str, Dict[str, Any]]:
    """Every note of an enabled source (ally-be filters too; this holds anyway)."""
    enabled = {source_of(s) for s in req.sources}
    out: Dict[str, Dict[str, Any]] = {}
    for n in req.notes:
        if enabled and source_of(n.source) not in enabled:
            continue
        if not n.body.strip():
            continue
        out[note_ref(n.id)] = note_signal(n)
    return out


def is_person_note(sig: Dict[str, Any]) -> bool:
    return sig.get("source") in PERSON_SOURCES and bool(sig.get("noteId"))


def bar_counts(signals: Sequence[Dict[str, Any]]) -> Dict[str, int]:
    """Signals for the bar: one person repeating themselves counts once, so two notes
    by the same author are one signal; every other source counts each distinct ref."""
    persons: Set[str] = set()
    others: Set[str] = set()
    for s in signals:
        if is_person_note(s):
            persons.add(s.get("authorUserId") or s["ref"])
        else:
            others.add(s.get("sourceRef") or s["ref"])
    return {
        "signals": len(persons) + len(others),
        "personNotes": len(persons),
        "sources": len({s.get("source") for s in signals}),
    }


def meets_bar(signals: Sequence[Dict[str, Any]], bar: EvidenceBar) -> Optional[str]:
    """None when the theme meets the bar, else what is missing."""
    c = bar_counts(signals)
    missing = []
    if c["personNotes"] < bar.min_person_notes:
        need = bar.min_person_notes - c["personNotes"]
        missing.append(f"{need} more note{'s' if need > 1 else ''} from a person")
    if c["signals"] < bar.min_signals:
        need = bar.min_signals - c["signals"]
        missing.append(
            f"{need} more signal{'s' if need > 1 else ''} from another person or source"
        )
    return "; ".join(missing) or None


def cosine(a: Sequence[float], b: Sequence[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na and nb else 0.0


def centroid(vectors: Sequence[Sequence[float]]) -> List[float]:
    n = len(vectors)
    return [sum(col) / n for col in zip(*vectors)] if n else []


def sentences(text: str) -> int:
    parts = [p for p in re.split(r"(?<=[.!?])\s+", text.strip()) if p.strip()]
    return len(parts)


def exploration_slots(max_drafts: int, share: float) -> int:
    """At most this many drafts may have no strategy goal (1 in 5 of N=5 is 1)."""
    if max_drafts <= 0 or share <= 0:
        return 0
    return max(1, int(math.floor(max_drafts * share + 1e-9)))


def keys_named(text: str, keys: Iterable[str]) -> List[str]:
    """Theme keys a `task` description names, in the order given; none = all."""
    found = [(text.find(k), k) for k in keys if k and k in text]
    return [k for _, k in sorted(found)]


def slug(text: str, words: int = 5) -> str:
    out = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return "-".join(out.split("-")[:words]) or "theme"


def normalise(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").lower()).strip()


def quote_in(quote: Optional[str], texts: Iterable[str]) -> bool:
    q = normalise(quote or "")
    return bool(q) and any(q in normalise(t) for t in texts)
