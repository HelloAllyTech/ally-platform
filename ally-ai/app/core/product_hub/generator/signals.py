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
    SignalIn,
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
    "hub_gen_analytics": "analytics",
    "hub_gen_ask_analytics": "analytics",
    "hub_gen_codebase": "codebase",
    "hub_gen_context_library": "context_library",
    "opportunities_search": "opportunities",
}
#: Tools whose results are context, never evidence of a user's problem: an
#: Opportunity found by search is similar work, not a signal (so it can't count as a
#: "new source" for a rejected theme either).
CONTEXT_TOOLS = {"opportunities_search"}
#: Figures that size a problem, not proof that someone has it. However many a theme
#: cites they count once toward the bar, and they never reopen a rejected theme
#: (ally-be's gate holds the same rule).
SIZING_SOURCES = {"analytics"}
#: What Ally already has (`lookup.py`): a draft may cite it, but it counts for nothing
#: toward the bar and never reopens a rejected theme (ally-be's gate: the same).
#: `watch_list`: what someone outside Ally did, which shows no need of Ally's users.
#: `context_library`: how to do something well, by Ally's own guidance.
CONTEXT_SOURCES = {"codebase", "context_library", "watch_list"}
#: Read by `lookup.py` just before a draft, never by the theme researcher.
LOOKUP_TOOL = "hub_gen_codebase"
#: Read by a PRD session's desk only (`desks.py`): it holds no problems to find.
LIBRARY_TOOL = "hub_gen_context_library"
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
        # 12-23: a person's saved plan (never sent: ally-be knows its own notes).
        **({"plan": True} if n.plan and source == PERSON else {}),
    }


#: A packed signal's ref: `sig:<sourceRef>`. Like a note, it is an input of the run,
#: so it can start a theme, count for the bar and reopen a rejected one (piece 7).
PACKED_PREFIX = "sig:"


def packed_ref(source_ref: str) -> str:
    return f"{PACKED_PREFIX}{source_ref}"


def is_packed(ref: str) -> bool:
    return str(ref).startswith(PACKED_PREFIX)


def _num(x: float) -> str:
    return f"{x:g}"


def packed_signal(s: SignalIn) -> Dict[str, Any]:
    observed = s.observed.strip()
    numbers = []
    if s.count is not None:
        numbers.append(f"count {_num(s.count)}")
    if s.rate is not None:
        numbers.append(f"rate {_num(s.rate)}")
    head = f"[{s.source}{' · ' + s.area if s.area else ''}]"
    text = " ".join(p for p in (head, observed, "; ".join(numbers)) if p)
    return {
        "ref": packed_ref(s.source_ref),
        "source": s.source,
        "sourceRef": s.source_ref,
        "seenAt": s.seen_at,
        "quote": (s.quote or observed).strip()[:QUOTE_CHARS] or None,
        "text": text,
        "area": s.area,
        "packed": True,
        # One staff member asking twice counts once, as a person's notes do.
        "authorUserId": s.author_user_id,
    }


def input_signals(req: GeneratorRunRequest) -> Dict[str, Dict[str, Any]]:
    """Every note and packed signal of an enabled source (ally-be filters too)."""
    enabled = {source_of(s) for s in req.sources}
    out: Dict[str, Dict[str, Any]] = {}
    for n in req.notes:
        if enabled and source_of(n.source) not in enabled:
            continue
        if not n.body.strip():
            continue
        out[note_ref(n.id)] = note_signal(n)
    for s in req.signals:
        if enabled and s.source not in enabled:
            continue
        if not s.observed.strip() or not s.source_ref:
            continue
        out[packed_ref(s.source_ref)] = packed_signal(s)
    return out


def is_person_note(sig: Dict[str, Any]) -> bool:
    return sig.get("source") in PERSON_SOURCES and bool(sig.get("noteId"))


def is_plan(sig: Dict[str, Any]) -> bool:
    """A plan a person saved from Claude Code (12-23): one of their notes, marked."""
    return is_person_note(sig) and bool(sig.get("plan"))


#: How much of a signal the drafter and the reviewer both read (12-25: they read
#: different lengths, so the reviewer could miss what a claim rests on).
SHOWN_CHARS = 800
SHOWN_PLAN_CHARS = 4000


def shown(sig: Dict[str, Any]) -> str:
    text = sig.get("text") or sig.get("quote") or ""
    return text[: SHOWN_PLAN_CHARS if is_plan(sig) else SHOWN_CHARS]


def bar_counts(signals: Sequence[Dict[str, Any]]) -> Dict[str, int]:
    """Signals for the bar: one person repeating themselves counts once, so two notes
    by the same author are one signal; every other source counts each distinct ref."""
    persons: Set[str] = set()
    others: Set[str] = set()
    # `uncounted` (12-25): an answer about the writer's own note is no second source.
    signals = [
        s
        for s in signals
        if s.get("source") not in CONTEXT_SOURCES and not s.get("uncounted")
    ]
    for s in signals:
        if is_person_note(s):
            persons.add(s.get("authorUserId") or s["ref"])
        elif s.get("packed") and s.get("authorUserId"):
            # A staff member's own words (a question, an answer): once per person.
            others.add(f"{s.get('source')}:person:{s['authorUserId']}")
        elif s.get("source") in SIZING_SOURCES:
            others.add(str(s["source"]))
        else:
            others.add(s.get("sourceRef") or s["ref"])
    return {
        "signals": len(persons) + len(others),
        "personNotes": len(persons),
        "sources": len({s.get("source") for s in signals}),
    }


def _counted_needs(
    signals: Sequence[Dict[str, Any]], bar: EvidenceBar
) -> Dict[str, int]:
    """How far the counts alone fall short of the bar's two numbers."""
    c = bar_counts(signals)
    return {
        "notes": max(0, bar.min_person_notes - c["personNotes"]),
        "signals": max(0, bar.min_signals - c["signals"]),
    }


def bar_needs(signals: Sequence[Dict[str, Any]], bar: EvidenceBar) -> Dict[str, int]:
    """How many more notes and signals the bar still asks for (0 = met). A person's note
    meets it by itself (12-28, owner; ally-be's gate holds the same rule): that nobody
    else noticed doesn't make it less useful, and a product owner still decides. The two
    numbers hold for what no person wrote."""
    if any(is_person_note(s) for s in signals):
        return {"notes": 0, "signals": 0}
    return _counted_needs(signals, bar)


def rests_on_one_note(signals: Sequence[Dict[str, Any]], bar: EvidenceBar) -> bool:
    """Whether the theme meets the bar only because a person wrote it down: researched
    once, and said on its card, so the product owner knows how much is behind it."""
    return any(is_person_note(s) for s in signals) and any(
        _counted_needs(signals, bar).values()
    )


def rests_on_a_plan(signals: Sequence[Dict[str, Any]], bar: EvidenceBar) -> bool:
    """The same, when that note is a saved plan."""
    return any(is_plan(s) for s in signals) and rests_on_one_note(signals, bar)


#: How the reason starts for a theme that is only waiting its turn: never a drop, so
#: its notes are not told anything was decided (12-28).
WAITS = "waits its turn"


#: How a drop reason for too little evidence starts.
BELOW_BAR = "below the evidence bar"


def meets_bar(signals: Sequence[Dict[str, Any]], bar: EvidenceBar) -> Optional[str]:
    """None when the theme meets the bar, else what is missing."""
    needs = bar_needs(signals, bar)
    missing = []
    if needs["notes"]:
        need = needs["notes"]
        missing.append(f"{need} more note{'s' if need > 1 else ''} from a person")
    if needs["signals"]:
        need = needs["signals"]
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


#: How much of what a model "quoted" has to be in the source's own words near it.
NEAR_QUOTE = 0.5


def own_words(quote: str, text: str, chars: int) -> str:
    """The passage of `text` a model meant when it did not copy it word for word, or ""
    when there is none. Live, a desk read the right screen, told it in its own words,
    and its whole answer was thrown away (01-01)."""
    meant = {w for w in re.findall(r"\w{3,}", (quote or "").lower())}
    if not meant or not text:
        return ""
    starts = [0, *(m.end() for m in re.finditer(r"\n|(?<=[.;]) ", text))]
    passages = [text[i : i + chars] for i in starts]
    score = [len(meant & set(re.findall(r"\w{3,}", p.lower()))) for p in passages]
    best = max(range(len(passages)), key=lambda i: score[i])
    if score[best] < NEAR_QUOTE * len(meant):
        return ""
    return passages[best].strip()
