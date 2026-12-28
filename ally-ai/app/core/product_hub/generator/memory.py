"""The Hub agent's memory: LangGraph's Postgres store (the PM agent's store, on the
checkpointer's pool; in memory without that database), under its own namespace.

- `("product_hub_agent", "memories")`: `/memories/AGENTS.md`, the themes being watched.
  Code writes it before each weekly run and the agent reads it. No lessons (12-25):
  those are Settings' list, sent with the request.
- `("product_hub_agent", "themes")`: one item per theme key, written by code at the
  end of a run: watching / drafted, its title and problem, the sources and note ids it
  used, the rejection feedback once the product owner rejects its draft.
- `("product_hub_agent", "feedback")`: one item per owner decision learned from; a
  decision is learned once.
- `("product_hub_agent", "seen")`: the note ids earlier finished runs considered, so a
  week with nothing new stays quiet without a model call; and (key `signals`, 12-21) the
  signal refs earlier runs were given, so a candidate-card run is quiet only when no
  signal is new either; and (key `single_kinds`, 12-25) how notes read on their own (bug
  or not) and the words they were read in, so a note is not read twice; and (key
  `researched`, 12-28) the notes looked into on their own, once each.

Nothing else in ally-ai reads or writes these namespaces. No learner or patient data
is ever written here: only Hub notes' ids, theme text the agent wrote and the owner's
feedback.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional, Set

from deepagents.backends.utils import create_file_data
from langgraph.store.base import BaseStore

ROOT = "product_hub_agent"
MEMORY_NAMESPACE = (ROOT, "memories")
THEMES_NAMESPACE = (ROOT, "themes")
FEEDBACK_NAMESPACE = (ROOT, "feedback")
SEEN_NAMESPACE = (ROOT, "seen")
MEMORY_FILE = "/memories/AGENTS.md"
#: Seen note ids kept (newest last); older ids fall off, so a very old note that
#: comes back counts as new again.
SEEN_CAP = 5000

#: Watched themes the file lists.
WATCHED_MAX = 40


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def write_watched(store: BaseStore, known: Dict[str, Dict[str, Any]]) -> None:
    """The memory file, written new by code before every weekly run: the themes being
    watched, and nothing else. What the agent once wrote there itself (its lessons too,
    before 12-25) goes with the first write; lessons come only from Settings."""
    lines = [
        f"- {k}: {t.get('title') or k}"
        + (f" (missing: {t['missing']})" if t.get("missing") else "")
        for k, t in known.items()
        if t.get("status") == "watching"
    ][:WATCHED_MAX]
    text = "\n".join(["# Themes being watched", "", *(lines or ["None yet."])])
    await store.aput(MEMORY_NAMESPACE, "/AGENTS.md", create_file_data(text + "\n"))


async def themes(store: BaseStore) -> Dict[str, Dict[str, Any]]:
    items = await store.asearch(THEMES_NAMESPACE, limit=1000)
    return {i.key: dict(i.value) for i in items}


async def learned_decisions(store: BaseStore) -> Dict[str, Dict[str, Any]]:
    items = await store.asearch(FEEDBACK_NAMESPACE, limit=5000)
    return {i.key: dict(i.value) for i in items}


def note_keys(notes: Iterable[Any]) -> List[str]:
    """What `seen` holds for these notes. A note someone has since said is not a bug
    (12-25) counts as new once: it was set aside before, and can be used now."""
    ids = [n.id for n in notes]
    return ids + [f"{n.id}:not_bug" for n in notes if n.bug_answer == "not_bug"]


async def seen_notes(store: BaseStore) -> List[str]:
    item = await store.aget(SEEN_NAMESPACE, "notes")
    return list((item.value or {}).get("ids") or []) if item else []


async def mark_seen(store: BaseStore, note_ids: Iterable[str]) -> None:
    ids = await seen_notes(store)
    have = set(ids)
    ids.extend(i for i in note_ids if i not in have)
    await store.aput(SEEN_NAMESPACE, "notes", {"ids": ids[-SEEN_CAP:]})


async def single_kinds(store: BaseStore, words: str) -> Dict[str, float]:
    """note id -> P(bug) read on its own; nothing once Settings' words changed."""
    item = await store.aget(SEEN_NAMESPACE, "single_kinds")
    value = (item.value or {}) if item else {}
    return dict(value.get("kinds") or {}) if value.get("words") == words else {}


async def put_single_kinds(
    store: BaseStore, words: str, read: Dict[str, float]
) -> None:
    if not read:
        return
    kept = {**await single_kinds(store, words), **read}
    await store.aput(
        SEEN_NAMESPACE,
        "single_kinds",
        {"words": words, "kinds": dict(list(kept.items())[-SEEN_CAP:])},
    )


async def researched_notes(store: BaseStore) -> List[str]:
    """12-28: the notes a run has looked into on their own."""
    item = await store.aget(SEEN_NAMESPACE, "researched")
    return list((item.value or {}).get("ids") or []) if item else []


async def mark_researched(store: BaseStore, note_ids: Iterable[str]) -> None:
    ids = list(dict.fromkeys([*await researched_notes(store), *note_ids]))
    await store.aput(SEEN_NAMESPACE, "researched", {"ids": ids[-SEEN_CAP:]})


async def seen_signals(store: BaseStore) -> List[str]:
    item = await store.aget(SEEN_NAMESPACE, "signals")
    return list((item.value or {}).get("refs") or []) if item else []


async def mark_signals_seen(store: BaseStore, refs: Iterable[str]) -> None:
    have_list = await seen_signals(store)
    have = set(have_list)
    have_list.extend(r for r in dict.fromkeys(refs) if r not in have)
    await store.aput(SEEN_NAMESPACE, "signals", {"refs": have_list[-SEEN_CAP:]})


async def put_theme(store: BaseStore, key: str, value: Dict[str, Any]) -> None:
    old = await store.aget(THEMES_NAMESPACE, key)
    merged = {**(dict(old.value) if old else {}), **value, "updatedAt": now_iso()}
    await store.aput(THEMES_NAMESPACE, key, merged)


async def learn_decision(
    store: BaseStore, decision_id: str, value: Dict[str, Any]
) -> None:
    await store.aput(FEEDBACK_NAMESPACE, decision_id, {**value, "learnedAt": now_iso()})


def theme_for_draft(
    memory_themes: Dict[str, Dict[str, Any]], generated_draft_id: Optional[str]
) -> Optional[str]:
    if not generated_draft_id:
        return None
    for key, t in memory_themes.items():
        if t.get("generatedDraftId") == generated_draft_id:
            return key
    return None


def note_ids_of(refs: Iterable[str]) -> Set[str]:
    """Notes' ids and packed signals' refs (piece 7): what makes a theme the same
    theme next week, whatever the namer calls it."""
    out: Set[str] = set()
    for r in refs:
        r = str(r)
        if r.startswith("note:"):
            out.add(r.split(":", 1)[1])
        elif r.startswith("sig:"):
            out.add(r)
    return out


def own_key(
    base: str,
    known: Optional[str],
    note_ids: Set[str],
    taken: Iterable[str],
    memory_themes: Dict[str, Dict[str, Any]],
) -> str:
    """The theme's key: ``known`` when it was recognised as a remembered theme, else
    ``base``, numbered until it is this theme's own.

    12-28: a key made from a note's first words says little ("courses-as-a-learner-i"),
    so a remembered theme that has the key but none of these notes is another theme.
    Taking its key replaced its card, and the idea behind that card was lost."""
    notes = {n for n in note_ids if not n.startswith("sig:")}

    def anothers(key: str) -> bool:
        old = memory_themes.get(key)
        return bool(notes and old and not notes & set(old.get("noteIds") or []))

    start = known or base or "theme"
    key, k = start, 2
    while key in taken or (key != known and anothers(key)):
        key, k = f"{start}-{k}", k + 1
    return key


def match_by_notes(
    memory_themes: Dict[str, Dict[str, Any]],
    note_ids: Set[str],
    statuses: Iterable[str] = ("rejected", "drafted"),
) -> Optional[str]:
    """The remembered theme that cites the same notes, whatever the namer called it.

    A theme renamed between weeks is still the same theme when it shares at least
    two notes, or at least half of the smaller set, with what memory recorded.
    Rejected beats drafted beats anything else; more shared notes break ties.
    """
    if not note_ids:
        return None
    order = {s: i for i, s in enumerate(statuses)}
    best: Optional[tuple] = None
    for key, t in memory_themes.items():
        if t.get("status") not in order:
            continue
        theirs = set(t.get("noteIds") or [])
        shared = len(theirs & note_ids)
        if not shared:
            continue
        if shared < 2 and shared * 2 < min(len(theirs), len(note_ids)):
            continue
        rank = (-order[t["status"]], shared)
        if best is None or rank > best[0]:
            best = (rank, key)
    return best[1] if best else None
