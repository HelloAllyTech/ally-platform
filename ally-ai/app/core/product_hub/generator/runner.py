"""One weekly generator run: ally-be's packed inputs in, one `submit_drafts` out.

1. Read memory; learn the owner decisions not learned yet (a rejected generated draft
   marks its theme rejected, with the feedback).
2. Quiet week: no note unseen by an earlier finished run and no new decision means
   nothing to propose. The run submits an empty set with the reason and makes no
   model call.
3. Otherwise the Hub Deep Agent runs. Its thread lives in
   a per-run in-memory checkpointer, so whatever it finished before an error or a
   spent budget is still read back.
4. Code assembles the payload and makes exactly one `submit_drafts` call, whatever
   happened in step 3.
5. Only after ally-be accepted it: memory (themes drafted and watched,
   decisions learned, notes seen) is written.
"""

from __future__ import annotations

import asyncio
import json
from functools import partial
from typing import Any, Callable, Dict, List, Optional, Set

from langchain_core.messages import HumanMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.store.base import BaseStore
from langsmith.run_helpers import tracing_context

from app.core.llm import openrouter_key
from app.core.product_hub.generator import memory as mem
from app.core.product_hub.generator.agent import build_hub_agent
from app.core.product_hub.generator.candidates import propose
from app.core.product_hub.generator.decisions import words_key
from app.core.product_hub.generator.drafter import build_drafter_graph
from app.core.product_hub.generator.lesson_care import care
from app.core.product_hub.generator.lessons import learn, lessons_of
from app.core.product_hub.generator.manager import manage, themes_of
from app.core.product_hub.generator.researcher import build_researcher_graph, read_tools
from app.core.product_hub.generator.reviewer import (
    build_reviewer_graph,
    look_at,
    settled_first,
)
from app.core.product_hub.generator.runtime import Embedder, HubRun, build_run
from app.core.product_hub.generator.schemas import GeneratorRunRequest
from app.core.product_hub.generator.signals import (
    RENEW_TOOL,
    bar_counts,
    exploration_slots,
    input_signals,
    rests_on_one_note,
)
from app.core.product_hub.generator.submit import (
    ALREADY_SUBMITTED,
    assemble,
    submit,
    unfit_themes,
)
from app.core.strategy_agent.gateway import HttpStrategyGateway, StrategyGateway
from app.core.strategy_agent.guard import (
    default_models_factory,
    models_in,
    warm_openrouter_key,
)
from app.utils.logger import get_logger

logger = get_logger(__name__)

#: Model passes and tool calls of the main agent (its subagents are fixed graphs).
RECURSION_LIMIT = 80
QUIET = "No new notes or decisions since the last run: nothing to propose."


def render_inputs(
    run: HubRun, unlearned: List[Dict[str, Any]], memory_themes: Dict[str, Any]
) -> str:
    req = run.request
    watched = [
        {
            "key": k,
            "title": t.get("title"),
            "status": t.get("status"),
            **(
                {"rejectedFeedback": t["rejectedFeedback"]}
                if t.get("rejectedFeedback")
                else {}
            ),
        }
        for k, t in memory_themes.items()
    ][:40]
    lessons = lessons_of(req)
    body = {
        "run": {
            "maxDrafts": req.max_drafts,
            "explorationDraftsAllowed": exploration_slots(
                req.max_drafts, req.exploration_share
            ),
            "evidenceBar": req.evidence_bar.model_dump(by_alias=True),
            "signals": len(input_signals(req)),
            "sources": req.sources,
            "budgetUsd": req.budget_usd,
        },
        "strategyGoals": [
            {"id": g.id, "statement": g.statement} for g in req.strategy.goals
        ],
        "themesInMemory": watched,
        **({"lessonsOnWriting": lessons} if lessons else {}),
        "newOwnerDecisions": [
            {
                "decisionId": f.decision_id,
                "origin": f.origin,
                "feedback": f.feedback[:600],
                "theme": f_theme,
            }
            for f, f_theme in ((u["f"], u["theme"]) for u in unlearned)
        ],
    }
    return (
        "This week's run. Follow your steps; the signals themselves are with the "
        "grouping subagent.\n\n" + json.dumps(body, ensure_ascii=False)
    )


#: Notes on their own looked into after the agent finished, and how many at a time.
RESEARCH_REST = 24
RESEARCH_AT_ONCE = 8


async def research_the_rest(run: HubRun, state: Dict[str, Any]) -> Dict[str, Any]:
    """12-28 (owner): looks into every theme one person raised, once. The agent picks
    what to research and always passed these by (none of 758 on prod), so code owns it;
    the newest first, and what a run has no room for waits for the next one."""
    themes = state.get("themes") or {}

    def alone(t: Dict[str, Any]) -> bool:
        signals = list(t["signals"].values())
        notes = {s["noteId"] for s in signals if s.get("noteId")}
        return (
            not t.get("heldAsBug")
            and rests_on_one_note(signals, run.request.evidence_bar)
            and not notes <= run.researched_notes
        )

    keys = sorted(
        (k for k, t in themes.items() if k not in run.researched and alone(t)),
        key=lambda k: max(str(s["seenAt"]) for s in themes[k]["signals"].values()),
        reverse=True,
    )[:RESEARCH_REST]
    if not keys or not read_tools(run):
        return state
    graph = build_researcher_graph(run)
    found = dict(state.get("findings") or {})
    themes = dict(themes)
    for i in range(0, len(keys), RESEARCH_AT_ONCE):
        if run.stopped_for_budget:
            break
        some = keys[i : i + RESEARCH_AT_ONCE]
        try:
            out = await graph.ainvoke(
                {
                    "messages": [HumanMessage(content="Research all of these.")],
                    "themes": {k: themes[k] for k in some},
                }
            )
        except Exception as e:  # noqa: BLE001 - these wait for the next run
            logger.error(
                "product hub generator %s research of the rest failed: %s",
                run.request.run_id,
                type(e).__name__,
            )
            break
        themes.update(out.get("themes") or {})
        found.update(out.get("findings") or {})
    return {**state, "themes": themes, "findings": found}


async def review_the_rest(
    run: HubRun, state: Dict[str, Any], memory_themes: Dict[str, Dict[str, Any]]
) -> Dict[str, Any]:
    """Reviews every draft the agent left without a verdict (12-18: on prod it named
    only some drafts to the reviewer, and the rest were dropped "not reviewed"). Code
    owns the bookkeeping; the reviewer still judges each one."""
    drafts = state.get("drafts") or {}
    verdicts = dict(state.get("verdicts") or {})
    missing = [k for k in drafts if k not in verdicts]
    if not missing:
        return state
    graph = build_reviewer_graph(run, memory_themes)
    try:
        out = await graph.ainvoke(
            {
                "messages": [HumanMessage(content="Review " + ", ".join(missing))],
                "drafts": drafts,
                "themes": state.get("themes") or {},
                "verdicts": verdicts,
                "retries": state.get("retries") or {},
                "source_slips": state.get("source_slips") or {},
            }
        )
    except Exception as e:  # noqa: BLE001 - the unreviewed stay "not reviewed"
        logger.error(
            "product hub generator %s review of the rest failed: %s",
            run.request.run_id,
            type(e).__name__,
        )
        return state
    verdicts.update(out.get("verdicts") or {})
    # The reviewer may have rewritten answers that failed the checklist.
    return {
        **state,
        "drafts": {**drafts, **(out.get("drafts") or {})},
        "verdicts": verdicts,
        "retries": out.get("retries") or {},
        "source_slips": out.get("source_slips") or {},
    }


def candidate_themes(run: HubRun) -> Dict[str, Any]:
    """Piece 9: the 👍 candidates as the drafter's themes, with the signals ally-be
    stored for them (the drafter reads the note itself, or else the quote)."""
    themes: Dict[str, Any] = {}
    notes = {n.id: n for n in run.request.notes}
    for c in run.request.candidates:
        signals = {}
        for s in c.signals:
            note = notes.get(s.note_id) if s.note_id else None
            # 12-25: the quote is a short cut; the note, when the run has it, is whole.
            text = (note.body if note else s.quote or "").strip()
            signals[s.ref] = {
                "ref": s.ref,
                "source": s.source,
                "sourceRef": s.source_ref,
                "noteId": s.note_id,
                "seenAt": s.seen_at,
                "quote": s.quote,
                "text": text,
                "authorUserId": s.author_user_id,
                **({"packed": True} if s.ref.startswith("sig:") else {}),
                # 12-25: without the mark, a card from one saved plan was drafted and
                # then dropped as below the evidence bar.
                **({"plan": True} if s.plan or (note and note.plan) else {}),
            }
        themes[c.theme_key] = {
            "key": c.theme_key,
            "title": c.title,
            "problem": c.problem or c.title,
            "refs": list(signals),
            "signals": signals,
            "counts": bar_counts(list(signals.values())),
            # The owner chose it: the bar was checked when it became a candidate.
            "meetsBar": True,
            "missing": None,
        }
    return themes


async def draft_candidates(
    run: HubRun, memory_themes: Dict[str, Dict[str, Any]]
) -> Dict[str, Any]:
    """Piece 9: draft and review the 👍 candidates: two fixed graphs, no agent."""
    themes = candidate_themes(run)
    by_key = {c.theme_key: c for c in run.request.candidates}
    if not themes:
        return {"themes": themes}
    graph = build_drafter_graph(
        run,
        partial(settled_first, run, memory_themes),
        partial(look_at, run, memory_themes),
    )
    out = await graph.ainvoke(
        {
            "messages": [HumanMessage(content="Draft " + ", ".join(themes))],
            "themes": themes,
            "findings": {},
        }
    )
    drafts = {}
    for k, d in (out.get("drafts") or {}).items():
        c = by_key.get(k)
        drafts[k] = {
            **d,
            **(
                {
                    "candidateDraftId": c.draft_id,
                    "bucket": c.bucket,
                    "laneId": c.lane_id,
                }
                if c
                else {}
            ),
        }
    state = {
        "themes": out.get("themes") or themes,
        "drafts": drafts,
        # An idea can end before a draft: held to ask someone, or stopped by an answer.
        "verdicts": out.get("verdicts") or {},
    }
    return await review_the_rest(run, state, memory_themes)


async def run_generator(req: GeneratorRunRequest, **kwargs: Any) -> Dict[str, Any]:
    """One run. None of it is traced: every call carries people's notes."""
    with tracing_context(enabled=False):
        return await _run(req, **kwargs)


async def _run(
    req: GeneratorRunRequest,
    *,
    store: BaseStore,
    gateway: Optional[StrategyGateway] = None,
    models_factory: Callable[..., Any] = default_models_factory,
    embedder: Optional[Embedder] = None,
    gateway_url: Optional[str] = None,
) -> Dict[str, Any]:
    # 12-17: an OpenRouter model's key is fetched before the run (its model builder
    # cannot wait). The decision checks (decisions.py) go through OpenRouter too.
    await warm_openrouter_key(models_in(req.model_dump()))
    if req.decision_checks and openrouter_key.is_stale():
        await openrouter_key.refresh()
    own_gateway = gateway is None
    url = req.gateway_url or gateway_url
    if gateway is None and not url:
        # Nothing can be read or submitted without ally-be's gateway.
        return {
            "status": "failed",
            "submitted": False,
            "drafts": 0,
            "estimated_cost_usd": 0.0,
            "steps": [],
            "refusals": [],
            "error": "gatewayUrl missing: the run cannot reach ally-be's gateway",
        }
    gw = gateway or HttpStrategyGateway(str(url), req.run_token, renew_tool=RENEW_TOOL)
    run = build_run(req, gw, models_factory=models_factory, embedder=embedder)
    status, error, note = "finished", None, None
    state: Dict[str, Any] = {}
    try:
        memory_themes = await mem.themes(store)
        learned = await mem.learned_decisions(store)
        seen = set(await mem.seen_notes(store))
        unlearned: List[Dict[str, Any]] = []
        for f in req.feedback:
            if f.decision_id in learned:
                continue
            theme = mem.theme_for_draft(memory_themes, f.generated_draft_id)
            if theme:
                memory_themes[theme] = {
                    **memory_themes[theme],
                    "status": "rejected",
                    "rejectedFeedback": f.feedback[:600],
                    "rejectedAt": f.decided_at,
                }
            unlearned.append({"f": f, "theme": theme})
        run.researched_notes = set(await mem.researched_notes(store))
        run.single_kinds = await mem.single_kinds(store, words_key(req))
        new_notes = [k for k in mem.note_keys(req.notes) if k not in seen]
        drafting = req.mode == "draft_candidates"
        # Cards come from every source, not notes alone (12-21: the first weekly card
        # run was skipped as quiet because no note was new): a candidate run is quiet
        # only when no signal is new either. Draft runs keep the notes-only rule.
        new_signals: List[str] = []
        if req.mode == "candidates":
            seen_sigs = set(await mem.seen_signals(store))
            new_signals = [
                s.source_ref for s in req.signals if s.source_ref not in seen_sigs
            ]
        if (
            not drafting
            and not new_notes
            and not new_signals
            and not unlearned
            and not req.fresh_look
            and not req.manage
        ):
            status, note = "quiet", QUIET
        elif run.guard.remaining_usd <= 0:
            status, note = "budget_spent", "The run's cap is zero."
        elif drafting:
            try:
                state = await draft_candidates(run, memory_themes)
            except Exception as e:  # noqa: BLE001 - submit what finished
                logger.error(
                    "product hub generator %s failed: %s", req.run_id, type(e).__name__
                )
                error = f"{type(e).__name__}: {e}"[:500]
                status = "failed"
            if run.stopped_for_budget and status == "finished":
                status = "budget_spent"
        elif req.mode == "candidates" and req.manage:
            try:
                proposal = await manage(run)
                state = {"proposal": proposal, "themes": themes_of(proposal)}
            except Exception as e:  # noqa: BLE001 - the run still reports why
                logger.error(
                    "product hub generator %s failed: %s", req.run_id, type(e).__name__
                )
                error = f"{type(e).__name__}: {e}"[:500]
                status = "failed"
            if run.stopped_for_budget and status == "finished":
                status = "budget_spent"
        else:
            config = {
                "configurable": {"thread_id": f"hub-generator:{req.run_id}"},
                "recursion_limit": RECURSION_LIMIT,
                "run_name": "product_hub_generator",
                "metadata": {"run_id": req.run_id},
            }
            await mem.write_watched(store, memory_themes)
            agent = build_hub_agent(
                run=run,
                store=store,
                memory_themes=memory_themes,
                checkpointer=InMemorySaver(),
            )
            try:
                state = await agent.ainvoke(
                    {
                        "messages": [
                            HumanMessage(
                                content=render_inputs(run, unlearned, memory_themes)
                            )
                        ]
                    },
                    config,
                )
            except Exception as e:  # noqa: BLE001 - submit what finished
                logger.error(
                    "product hub generator %s failed: %s", req.run_id, type(e).__name__
                )
                error = f"{type(e).__name__}: {e}"[:500]
                state = dict((await agent.aget_state(config)).values or {})
                status = "failed"
            if req.mode == "candidates":
                state = await research_the_rest(run, state)
                state = {**state, "proposal": await propose(run, state, memory_themes)}
            elif not run.stopped_for_budget:
                state = await review_the_rest(run, state, memory_themes)
            if run.stopped_for_budget and status == "finished":
                status = "budget_spent"
        lessons, learned_from = [], []
        changes, looked = [], []
        if status == "finished":
            try:
                lessons, learned_from = await learn(
                    run,
                    [u["f"] for u in unlearned],
                    state.get("verdicts") or {},
                    learned,
                    state.get("source_slips") or {},
                )
            except Exception as e:  # noqa: BLE001 - never costs the run its drafts
                logger.warning(
                    "product hub generator %s learned nothing: %s",
                    req.run_id,
                    type(e).__name__,
                )
            try:
                changes, looked = await care(
                    run, [i for x in lessons for i in x.replaces]
                )
            except Exception as e:  # noqa: BLE001 - never costs the run its drafts
                logger.warning(
                    "product hub generator %s left the lessons as they were: %s",
                    req.run_id,
                    type(e).__name__,
                )
        payload, kept = assemble(
            run,
            state,
            note=note or error,
            lessons=lessons,
            lesson_changes=changes,
            lessons_looked_at=looked,
        )
        ok, answer = await submit(run, payload)
        if ok:
            await _remember(store, run, state, kept, unlearned, answer, memory_themes)
            for k in learned_from:
                await mem.learn_decision(store, k, {"runId": req.run_id})
        else:
            error = error or f"submit_drafts not accepted: {json.dumps(answer)[:300]}"
            status = "failed"
        return _result(
            run, status, ok, len(payload.drafts) + len(payload.candidates), error
        )
    except Exception as e:  # noqa: BLE001 - a failed run answers 200 with a reason
        logger.error(
            "product hub generator %s failed: %s", req.run_id, type(e).__name__
        )
        return _result(run, "failed", False, 0, f"{type(e).__name__}: {e}"[:500])
    finally:
        if own_gateway:
            try:
                await gw.aclose()
            except Exception:  # noqa: BLE001
                pass


async def _remember(
    store: BaseStore,
    run: HubRun,
    state: Dict[str, Any],
    kept: List[Dict[str, Any]],
    unlearned: List[Dict[str, Any]],
    answer: Any,
    memory_themes: Dict[str, Dict[str, Any]],
) -> None:
    req = run.request
    if isinstance(answer, dict) and answer.get(ALREADY_SUBMITTED):
        # The submit landed but its answer was lost: what ally-be wrote is unknown,
        # so remember only the owner's decisions, never a guess at drafted themes.
        for f_theme in {u["theme"] for u in unlearned if u["theme"]}:
            await mem.put_theme(store, f_theme, memory_themes[f_theme])
        await _learn(store, run, unlearned)
        return
    ids = _draft_ids(answer)
    themes = state.get("themes") or {}
    if _written_list(answer) is not None:
        # ally-be listed what it wrote: a draft its gate refused is not "drafted".
        kept = [d for d in kept if d["themeKey"] in ids]
    for f_theme in {u["theme"] for u in unlearned if u["theme"]}:
        await mem.put_theme(store, f_theme, memory_themes[f_theme])
    for d in kept:
        t = themes.get(d["themeKey"]) or {}
        await mem.put_theme(
            store,
            d["themeKey"],
            {
                "status": "drafted",
                "title": d["title"],
                "problem": t.get("problem") or d["summary"],
                "sources": sorted({s.get("source") for s in d["signals"]}),
                "noteIds": sorted(mem.note_ids_of(s["ref"] for s in d["signals"]))[:50],
                "runId": req.run_id,
                **(
                    {"generatedDraftId": ids[d["themeKey"]]}
                    if d["themeKey"] in ids
                    else {}
                ),
            },
        )
    for c in (state.get("proposal") or {}).get("candidates") or []:
        if _written_list(answer) is not None and c["themeKey"] not in ids:
            continue
        old = memory_themes.get(c["themeKey"]) or {}
        await mem.put_theme(
            store,
            c["themeKey"],
            {
                # A rejected theme proposed again on new-source evidence stays
                # rejected until the owner's next reaction says otherwise.
                "status": (
                    "candidate" if old.get("status") != "rejected" else "rejected"
                ),
                "title": c["title"],
                "problem": c["problem"],
                # A rejected theme keeps the sources it was rejected on, so the
                # new-source rule still holds when it is drafted.
                "sources": (
                    old.get("sources")
                    if old.get("status") == "rejected" and old.get("sources")
                    else sorted({s.get("source") for s in c["signals"]})
                ),
                "noteIds": sorted(mem.note_ids_of(s["ref"] for s in c["signals"]))[:50],
                "bucket": c["bucket"],
                "runId": req.run_id,
                **(
                    {"generatedDraftId": ids[c["themeKey"]]}
                    if c["themeKey"] in ids
                    else {}
                ),
            },
        )
    drafted = {d["themeKey"] for d in kept} | {
        c["themeKey"] for c in (state.get("proposal") or {}).get("candidates") or []
    }
    unfit = unfit_themes(state)
    for key, t in themes.items():
        if key in drafted:
            continue
        old = memory_themes.get(key) or {}
        await mem.put_theme(
            store,
            key,
            {
                # A rejected or drafted theme keeps its status: never reopened.
                "status": old.get("status") or "watching",
                "title": t["title"],
                "problem": t["problem"],
                "missing": unfit.get(key) or t.get("missing"),
                "lastRunId": req.run_id,
                "noteIds": sorted(mem.note_ids_of(t.get("refs") or []))[:50],
                **(
                    {
                        "sources": sorted(
                            {s.get("source") for s in t["signals"].values()}
                        )
                    }
                    if not old.get("sources")
                    else {}
                ),
            },
        )
    await _learn(store, run, unlearned)
    await mem.mark_seen(store, mem.note_keys(req.notes))
    await mem.put_single_kinds(store, words_key(req), run.single_kinds_read)
    await mem.mark_researched(
        store,
        (
            s["noteId"]
            for k in run.researched
            for s in (themes.get(k) or {}).get("signals", {}).values()
            if s.get("noteId")
        ),
    )
    await mem.mark_signals_seen(store, [s.source_ref for s in req.signals])


async def _learn(
    store: BaseStore,
    run: HubRun,
    unlearned: List[Dict[str, Any]],
) -> None:
    for u in unlearned:
        f = u["f"]
        await mem.learn_decision(
            store,
            f.decision_id,
            {
                "origin": f.origin,
                "theme": u["theme"],
                "runId": run.request.run_id,
            },
        )


def _written_list(answer: Any) -> Optional[List[Any]]:
    """The drafts ally-be wrote: `accepted` (G3), or the older `drafts` shape."""
    if not isinstance(answer, dict):
        return None
    for k in ("accepted", "drafts"):
        if isinstance(answer.get(k), list):
            return answer[k]
    return None


def _draft_ids(answer: Any) -> Dict[str, str]:
    """themeKey -> the id ally-be gave the written draft."""
    out: Dict[str, str] = {}
    for d in _written_list(answer) or []:
        if not isinstance(d, dict) or not d.get("themeKey"):
            continue
        did = d.get("draftId") or d.get("generatedDraftId")
        if did:
            out[str(d["themeKey"])] = str(did)
    return out


def _result(run: HubRun, status: str, submitted: bool, drafts: int, error=None):
    return {
        "status": status,
        "submitted": submitted,
        "drafts": drafts,
        "estimated_cost_usd": round(run.guard.spent_usd, 4),
        "steps": run.steps,
        "refusals": run.refusals,
        "error": error,
    }


#: Background runs in this process: held so the event loop doesn't drop them.
_RUNNING: Set["asyncio.Task[Any]"] = set()


def start_generator_run(req: GeneratorRunRequest, *, store: BaseStore) -> None:
    """Run in the background (ally-be is answered 202 at once). The run's outcome
    reaches ally-be only through its one `submit_drafts` call; ally-be marks a run
    that never submits as failed when its token runs out."""

    async def _go() -> None:
        try:
            result = await run_generator(req, store=store)
            logger.info(
                "product hub generator run %s: %s, %s drafts, $%s",
                req.run_id,
                result.get("status"),
                result.get("drafts"),
                result.get("estimated_cost_usd"),
            )
        except Exception:  # noqa: BLE001 - a background task must log, not vanish
            logger.exception("product hub generator run %s crashed", req.run_id)

    task = asyncio.get_running_loop().create_task(_go())
    _RUNNING.add(task)
    task.add_done_callback(_RUNNING.discard)
