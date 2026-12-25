"""The grouping subagent: a fixed LangGraph graph, no tool loop. One node in four
stages, kept in one node so the vectors never enter the graph's state:

- **embed** (code): every signal's text through Gemini embeddings, priced by the run
  guard.
- **cluster** (code, by meaning): average-linkage agglomerative clustering on cosine
  distance (scikit-learn) at a deliberately coarse threshold, so one problem is never
  split across clusters (measured on both planted weeks; a clean cut by threshold
  alone was not stable, see the G1 notes). Code also lists, per cluster, the few
  notes from other clusters close to it.
- **name** (one model call): the model names each cluster's themes. It may split a
  cluster that holds more than one problem and may put a note in two themes, but only
  with notes code gave it for that cluster (its members and listed neighbours): it
  never adds a note from anywhere else. A note it leaves out stays a theme of its own.
  Two themes it gives the same key are one theme (one problem seen from two clusters).
  A theme like one in memory keeps that theme's key.
- **bar** (code): the evidence bar per theme.
"""

from __future__ import annotations

import json
import time
from typing import Any, Dict, List

from langchain_core.messages import AIMessage
from langgraph.graph import END, START, StateGraph

from app.core.product_hub.generator.decisions import BUG_HELD, check_themes, report_step
from app.core.product_hub.generator.memory import match_by_notes, note_ids_of
from app.core.product_hub.generator.runtime import BudgetSpentError, HubRun
from app.core.product_hub.generator.signals import (
    PERSON_ALIASES,
    bar_counts,
    centroid,
    cosine,
    input_signals,
    meets_bar,
    slug,
)
from app.core.product_hub.generator.state import SubagentState

#: Coarse: two notes share a cluster when their average cosine similarity reaches
#: this. Every planted theme stayed whole at 0.75-0.77 (dev) and 0.70-0.81 (hold-out).
CLUSTER_SIM = 0.75
#: A note from another cluster this close to a cluster's centre is offered to the
#: namer as a possible member (many-to-many across clusters).
NEIGHBOUR_SIM = 0.80
NEIGHBOURS = 5
#: A named theme this close (title and problem) to a remembered one takes its key.
REUSE_SIM = 0.90
#: Clusters named per run, largest first; the rest stay one theme each, named by code.
NAMED_CLUSTERS = 30
NOTES_PER_CLUSTER = 40

NAME_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "themes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "cluster": {"type": "integer"},
                    "key": {"type": "string"},
                    "title": {"type": "string"},
                    "problem": {"type": "string"},
                    "members": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["cluster", "key", "title", "problem", "members"],
            },
        }
    },
    "required": ["themes"],
}


def cluster_indices(vectors: List[List[float]], sim: float = CLUSTER_SIM) -> List[int]:
    """A cluster label per vector."""
    if len(vectors) < 2:
        return [0] * len(vectors)
    import numpy as np
    from sklearn.cluster import AgglomerativeClustering

    model = AgglomerativeClustering(
        n_clusters=None,
        metric="cosine",
        linkage="average",
        distance_threshold=1.0 - sim,
    )
    return [int(x) for x in model.fit_predict(np.array(vectors, dtype=float))]


def text_of(sig: Dict[str, Any]) -> str:
    return (sig.get("text") or sig.get("quote") or "")[:2000]


def singles_of(req: Any, signals: Dict[str, Dict[str, Any]]) -> Dict[str, str]:
    """ref -> note id, for the notes read for being a bug when they stand alone (12-25):
    people's and agents' notes. Not a saved plan (thought through already), a Roadmap
    idea (not a note), or a note already reported or in a proposal."""
    own = {
        n.id
        for n in req.notes
        if n.source in {*PERSON_ALIASES, "pm_agent"} and not n.plan and not n.taken_up
    }
    return {r: s["noteId"] for r, s in signals.items() if s.get("noteId") in own}


def build_grouping_graph(run: HubRun, memory_themes: Dict[str, Dict[str, Any]]):
    req = run.request

    async def group(state: SubagentState) -> Dict[str, Any]:
        started = time.monotonic()
        signals = input_signals(req)
        refs = list(signals)
        if not refs:
            run.step("grouping", "done", started, themes=0)
            return {
                "themes": {},
                "messages": [AIMessage(content="No signals this week: no themes.")],
            }
        try:
            vectors = await run.embed([text_of(signals[r]) for r in refs])
        except BudgetSpentError as e:
            run.step("grouping", "budget", started, error=str(e))
            return {
                "messages": [
                    AIMessage(content="The run's budget is spent: no themes. Finish.")
                ]
            }
        by_ref = dict(zip(refs, vectors))
        clusters: Dict[int, List[str]] = {}
        for ref, label in zip(refs, cluster_indices(vectors)):
            clusters.setdefault(label, []).append(ref)
        ordered = sorted(clusters.values(), key=lambda c: -len(c))
        centres = [centroid([by_ref[r] for r in c]) for c in ordered]
        neighbours: List[List[str]] = []
        for i, c in enumerate(ordered):
            close = sorted(
                ((cosine(by_ref[r], centres[i]), r) for r in refs if r not in c),
                reverse=True,
            )
            neighbours.append([r for s, r in close[:NEIGHBOURS] if s >= NEIGHBOUR_SIM])
        named_ids = list(range(min(len(ordered), NAMED_CLUSTERS)))
        role = run.roles["namer"].model_copy(
            update={"answer_schema": NAME_SCHEMA, "schema_name": "submit_names"}
        )
        prompt = {
            "clusters": [
                {
                    "cluster": i,
                    "notes": [
                        {"ref": r, "text": text_of(signals[r])[:500]}
                        for r in ordered[i][:NOTES_PER_CLUSTER]
                    ],
                    "nearbyNotesFromOtherClusters": [
                        {"ref": r, "text": text_of(signals[r])[:500]}
                        for r in neighbours[i]
                    ],
                }
                for i in named_ids
            ],
            "rememberedThemes": [
                {"key": k, "title": t.get("title"), "status": t.get("status")}
                for k, t in memory_themes.items()
            ][:40],
        }
        out = await run.guard.structured(
            "namer",
            role,
            "Name the themes in each cluster.\n\n"
            + json.dumps(prompt, ensure_ascii=False),
        )
        if out.status == "budget":
            run.stopped_for_budget = True
        # Code keeps only memberships it allowed: a cluster's notes and its neighbours.
        raw_themes: List[Dict[str, Any]] = []
        placed: set = set()
        for t in (out.value or {}).get("themes") or []:
            if not isinstance(t, dict) or not isinstance(t.get("cluster"), int):
                continue
            ci = t["cluster"]
            if ci not in named_ids:
                continue
            allowed = set(ordered[ci]) | set(neighbours[ci])
            members = [r for r in dict.fromkeys(t.get("members") or []) if r in allowed]
            if not members:
                continue
            placed.update(m for m in members if m in ordered[ci])
            key = slug(str(t.get("key") or t.get("title") or ""))
            same = next((x for x in raw_themes if x["key"] == key), None)
            if same is not None:
                # One key named twice (two clusters, one problem): one theme.
                same["members"] = list(dict.fromkeys(same["members"] + members))
                continue
            raw_themes.append(
                {
                    "key": key,
                    "title": str(t.get("title") or "").strip(),
                    "problem": str(t.get("problem") or "").strip(),
                    "members": members,
                    "rememberedKey": (
                        t.get("key") if t.get("key") in memory_themes else None
                    ),
                }
            )
        # Whatever the namer left out (or every cluster past the named ones) stays a
        # theme of its own, named by code: never silently dropped.
        for ci, c in enumerate(ordered):
            rest = [r for r in c if r not in placed]
            if not rest:
                continue
            if ci in named_ids and out.status == "ok":
                groups = [[r] for r in rest]
            else:
                groups = [rest]
            for g in groups:
                first = text_of(signals[g[0]])
                raw_themes.append(
                    {
                        "key": slug(first[:60]),
                        "title": first[:80],
                        "problem": first[:200],
                        "members": g,
                        "rememberedKey": None,
                    }
                )
        # 12-17: decision-model checks (System One): members that are not evidence of
        # their theme come out; a theme that reads as bugs is held for Bug Hunter.
        if req.decision_checks:
            checks_started = time.monotonic()
            said = {n.id: n.bug_answer for n in req.notes if n.bug_answer}
            raw_themes, _, checks = await check_themes(
                run,
                raw_themes,
                {r: text_of(signals[r]) for r in refs},
                {
                    r: said[signals[r]["noteId"]]
                    for r in refs
                    if signals[r].get("noteId") in said
                },
                singles_of(req, signals),
            )
            report_step(run, checks, checks_started)
        # Remembered keys: the namer's choice, else a close match by text.
        remembered = [
            (k, f"{t.get('title', '')}. {t.get('problem', '')}")
            for k, t in memory_themes.items()
            if t.get("title")
        ]
        try:
            texts = [f"{t['title']}. {t['problem']}" for t in raw_themes]
            theme_vecs = await run.embed(texts) if texts else []
            memory_vecs = (
                await run.embed([x for _, x in remembered]) if remembered else []
            )
        except BudgetSpentError:
            theme_vecs, memory_vecs = [], []
        themes: Dict[str, Dict[str, Any]] = {}
        for i, t in enumerate(raw_themes):
            key = t["rememberedKey"] or ""
            if not key:
                key = match_by_notes(memory_themes, note_ids_of(t["members"])) or ""
            if not key and theme_vecs and memory_vecs:
                best = max(
                    (
                        (cosine(theme_vecs[i], v), remembered[j][0])
                        for j, v in enumerate(memory_vecs)
                    ),
                    default=(0.0, None),
                )
                if best[1] and best[0] >= REUSE_SIM:
                    key = best[1]
            key = key or t["key"] or "theme"
            base, k = key, 2
            while key in themes:
                key, k = f"{base}-{k}", k + 1
            sigs = [signals[r] for r in t["members"]]
            missing = meets_bar(sigs, req.evidence_bar)
            if t.get("readsAsBug"):
                missing = BUG_HELD
            themes[key] = {
                "key": key,
                "title": t["title"] or text_of(sigs[0])[:80],
                "problem": t["problem"] or text_of(sigs[0])[:200],
                "refs": t["members"],
                "signals": {r: signals[r] for r in t["members"]},
                "counts": bar_counts(sigs),
                "meetsBar": missing is None,
                "missing": missing,
                "memoryStatus": (memory_themes.get(key) or {}).get("status"),
                "heldAsBug": bool(t.get("readsAsBug")),
            }
        over = [t for t in themes.values() if t["meetsBar"]]
        run.step(
            "grouping",
            "done" if out.status == "ok" else out.status,
            started,
            cost_usd=round(out.cost_usd, 4),
            model=out.model,
            clusters=len(ordered),
            themes=len(themes),
            overBar=len(over),
        )
        lines = [
            f"- {t['key']}: {t['title']} ({t['counts']['signals']} signals, "
            f"{t['counts']['personNotes']} people; "
            + ("meets the bar" if t["meetsBar"] else f"below the bar: {t['missing']}")
            + (f"; in memory as {t['memoryStatus']}" if t["memoryStatus"] else "")
            + ")"
            for t in sorted(
                themes.values(), key=lambda t: (not t["meetsBar"], t["key"])
            )
        ]
        summary = (
            f"{len(refs)} signals, {len(themes)} themes, {len(over)} over the bar.\n"
            + "\n".join(lines[:60])
        )
        return {"themes": themes, "messages": [AIMessage(content=summary)]}

    g = StateGraph(SubagentState)
    g.add_node("group", group)
    g.add_edge(START, "group")
    g.add_edge("group", END)
    return g.compile(name="product_hub_grouping")
