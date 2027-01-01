"""The run's one `submit_drafts` call, built in code from the workbench.

The agent never writes the payload. Code takes the drafts the reviewer passed, in
the order the agent drafted them, keeps at most N (and at most the exploration share
without a strategy goal), drops the rest with a reason, adds every theme it watched
or found under the bar, and sends exactly one gateway call. The call carries
`x-agent-call-id = submit_drafts:<runId>`, so a retry (or a resumed run) is answered
with ally-be's stored answer instead of writing twice.
"""

from __future__ import annotations

import asyncio
from collections import Counter
from typing import Any, Dict, List, Optional, Tuple

from app.core.debrief_graph.gateway import is_transient
from app.core.product_hub.generator.decisions import BUG_HELD
from app.core.product_hub.generator.runtime import HubRun
from app.core.product_hub.generator.schemas import (
    CandidateOut,
    DraftOut,
    DroppedOut,
    HeldOut,
    LessonChangeOut,
    LessonOut,
    NoteTopicOut,
    ReportOut,
    StoppedOut,
    SubmitDrafts,
    WatchingOut,
)
from app.core.product_hub.generator.signals import (
    BELOW_BAR,
    PERSON,
    WAITS,
    bar_needs,
    exploration_slots,
    source_of,
)
from app.core.strategy_agent.gateway import GatewayError

SUBMIT_TOOL = "submit_drafts"
SIGNAL_FIELDS = ("ref", "source", "sourceRef", "noteId", "seenAt", "quote")
SUBMIT_ATTEMPTS = 3
#: ally-be's refusal once the run is finished (G3).
RUN_NOT_RUNNING = "run_not_running"
#: Marks an answer lost after the submit landed (see `submit`).
ALREADY_SUBMITTED = "alreadySubmitted"
WATCHING_CAP = 20


def _draft_out(
    draft: Dict[str, Any],
    reviewer: Dict[str, Any],
    doubts: Optional[List[Dict[str, str]]] = None,
    lesson_ids: Optional[List[str]] = None,
) -> DraftOut:
    cited = {r for c in draft["claims"] for r in c["signalRefs"]}
    # Every signal it used: the ones its claims cite, then the rest of its theme.
    signals = sorted(draft["signals"], key=lambda s: s["ref"] not in cited)
    return DraftOut.model_validate(
        {
            "themeKey": draft["themeKey"],
            "title": draft["title"],
            "summary": draft["summary"],
            "typeKey": draft.get("typeKey"),
            "prd": draft["prd"],
            "miniPrd": draft.get("miniPrd"),
            "onePage": draft.get("onePage"),
            "signals": [
                {k: s.get(k) for k in SIGNAL_FIELDS}
                for s in signals
                if s.get("bears") != "contradicts"
            ],
            "claims": draft["claims"],
            "questions": draft["questions"],
            "reviewer": reviewer,
            "exploration": bool(draft.get("exploration")),
            "candidateDraftId": draft.get("candidateDraftId"),
            "bucket": draft.get("bucket"),
            "laneId": draft.get("laneId"),
            "doubts": doubts or [],
            "lessonIds": lesson_ids or [],
        }
    )


def _held_out(held: Dict[str, Any]) -> HeldOut:
    return HeldOut.model_validate(
        {
            **held,
            "signals": [{k: s.get(k) for k in SIGNAL_FIELDS} for s in held["signals"]],
        }
    )


def _candidate_out(c: Dict[str, Any]) -> CandidateOut:
    return CandidateOut.model_validate(
        {
            **{k: c[k] for k in ("themeKey", "title", "problem", "why", "size")},
            **{k: c[k] for k in ("evidence", "labels", "bucket", "laneId", "score")},
            "signals": [
                {k: s.get(k) for k in SIGNAL_FIELDS}
                for s in c["signals"]
                if s.get("bears") != "contradicts"
            ],
            "opportunity": c.get("opportunity"),
        }
    )


def assemble(
    run: HubRun,
    state: Dict[str, Any],
    note: Optional[str] = None,
    lessons: Optional[List[LessonOut]] = None,
    lesson_changes: Optional[List[LessonChangeOut]] = None,
    lessons_looked_at: Optional[List[str]] = None,
):
    """The payload, and the drafts it carries (for memory)."""
    req = run.request
    themes: Dict[str, Any] = state.get("themes") or {}
    drafts: Dict[str, Any] = state.get("drafts") or {}
    verdicts: Dict[str, Any] = state.get("verdicts") or {}
    finish: Dict[str, Any] = state.get("finish") or {}
    proposal: Dict[str, Any] = state.get("proposal") or {}
    # Piece 9: the owner chose these candidates, so the exploration share is spent.
    owner_chosen = req.mode == "draft_candidates"
    slots = (
        req.max_drafts
        if owner_chosen
        else exploration_slots(req.max_drafts, req.exploration_share)
    )
    kept: List[DraftOut] = []
    kept_raw: List[Dict[str, Any]] = []
    dropped: List[DroppedOut] = []
    explorations = 0
    # An idea can end before it is drafted, so these are read off the verdicts.
    held = [_held_out(v["held"]) for v in verdicts.values() if v.get("held")]
    stopped = [
        StoppedOut.model_validate(v["stopped"])
        for v in verdicts.values()
        if v.get("stopped")
    ]
    for key, v in verdicts.items():
        if key not in drafts and not v.get("held") and not v.get("stopped"):
            dropped.append(DroppedOut(theme_key=key, reason=str(v.get("reason"))))
    for key, draft in drafts.items():
        v = verdicts.get(key)
        if v and v.get("held"):
            continue
        if v is None:
            dropped.append(DroppedOut(theme_key=key, reason="not reviewed"))
            continue
        if not v.get("passed"):
            dropped.append(DroppedOut(theme_key=key, reason=str(v.get("reason"))))
            continue
        if len(kept) >= max(0, req.max_drafts):
            dropped.append(
                DroppedOut(
                    theme_key=key,
                    reason=f"over the run's limit of {req.max_drafts} drafts",
                )
            )
            continue
        if draft.get("exploration"):
            if explorations >= slots:
                dropped.append(
                    DroppedOut(
                        theme_key=key,
                        reason="no strategy goal, and the exploration share is used",
                    )
                )
                continue
            explorations += 1
        read = run.to_writer.get(key, {}).get("lessonsOnWriting")
        kept.append(
            _draft_out(
                draft,
                v["reviewer"],
                v.get("doubts"),
                [x.id for x in req.lessons] if read else [],
            )
        )
        kept_raw.append(draft)
    candidates = [_candidate_out(c) for c in proposal.get("candidates") or []]
    for x in proposal.get("leftOut") or []:
        dropped.append(DroppedOut(theme_key=x["themeKey"], reason=x["reason"]))
    kept_keys = {d.theme_key for d in kept} | {c.theme_key for c in candidates}
    unfit = unfit_themes(state)
    watching: List[WatchingOut] = []
    seen: set = set()
    for w in finish.get("watching") or []:
        t = themes.get(w["themeKey"])
        if not t or w["themeKey"] in kept_keys or w["themeKey"] in seen:
            continue
        seen.add(w["themeKey"])
        watching.append(
            WatchingOut(
                theme_key=w["themeKey"],
                summary=f"{t['title']}: {t['problem']}"[:400],
                missing=(
                    unfit.get(w["themeKey"])
                    or w.get("missing")
                    or t.get("missing")
                    or ""
                )[:300],
            )
        )
    for key, t in themes.items():
        if key in kept_keys or key in seen:
            continue
        if t.get("meetsBar") and key not in unfit:
            continue
        seen.add(key)
        watching.append(
            WatchingOut(
                theme_key=key,
                summary=f"{t['title']}: {t['problem']}"[:400],
                missing=(unfit.get(key) or t.get("missing") or "")[:300],
            )
        )
    by_source = Counter(source_of(n.source) for n in req.notes)
    retries = state.get("retries") or {}
    report = ReportOut(
        inputs={
            "notes": len(req.notes),
            "notesBySource": dict(by_source),
            "signals": len(req.signals),
            "signalsBySource": dict(Counter(s.source for s in req.signals)),
            "feedback": len(req.feedback),
            "opportunities": len(req.opportunities),
            "people": len(req.people),
            "goals": len(req.strategy.goals),
            "mode": req.mode,
            "lanes": len(req.goal_spec.lanes),
            "nonGoals": len(req.goal_spec.non_goals),
            **(
                {"unclassified": proposal["unchecked"]}
                if proposal.get("unchecked")
                else {}
            ),
            "sources": list(req.sources),
            **({"note": note} if note else {}),
            **({"stoppedForBudget": True} if run.stopped_for_budget else {}),
            **(
                {
                    "retries": {
                        "tried": len(retries),
                        "passedAfter": sum(retries.values()),
                    }
                }
                if retries
                else {}
            ),
            **({"held": len(held)} if held else {}),
            **({"stopped": len(stopped)} if stopped else {}),
        },
        themes=[
            {
                "themeKey": k,
                "title": t["title"],
                "signals": t["counts"]["signals"],
                "personNotes": t["counts"]["personNotes"],
                "meetsBar": t["meetsBar"],
                "drafted": k in drafts,
                "research": len((state.get("findings") or {}).get(k) or []),
                **(proposal.get("buckets") or {}).get(k, {}),
            }
            for k, t in themes.items()
        ],
        below_bar=[
            {"themeKey": k, "missing": t.get("missing")}
            for k, t in themes.items()
            if not t.get("meetsBar")
        ],
        dropped=dropped,
        sessions=run.sessions,
        plan=proposal.get("plan"),
    )
    left = {d.theme_key: d.reason for d in dropped}
    payload = SubmitDrafts(
        run_id=req.run_id,
        spend_usd=round(run.guard.spent_usd, 4),
        drafts=kept,
        candidates=candidates,
        held=held,
        stopped=stopped,
        lessons=lessons or [],
        lesson_changes=lesson_changes or [],
        lessons_looked_at=lessons_looked_at or [],
        watching=watching[:WATCHING_CAP],
        # The owner's picks were grouped by the run that proposed them.
        note_topics=[] if owner_chosen else note_topics(run, themes, kept_keys, left),
        report=report,
    )
    return payload, kept_raw


def note_topics(
    run: HubRun, themes: Dict[str, Any], kept_keys: set, left: Dict[str, str]
) -> List[NoteTopicOut]:
    """12-24: every theme that holds a person's note, and what came of it. One left out
    for another reason (`left`, the run report's) is never "needs more evidence" (12-25:
    a note was told that when its theme matched a non-goal)."""
    out: List[NoteTopicOut] = []
    for key, t in themes.items():
        signals = list((t.get("signals") or {}).values())
        # 12-25: a bug's agent notes count too, so someone is asked about them.
        sources = (PERSON, "pm_agent") if t.get("missing") == BUG_HELD else (PERSON,)
        note_ids = [
            s["noteId"]
            for s in signals
            if s.get("noteId") and s.get("source") in sources
        ]
        if not note_ids or left.get(key, "").startswith(WAITS):
            continue
        needs = bar_needs(signals, run.request.evidence_bar)
        if key in kept_keys:
            outcome = "proposed"
        elif t.get("missing") == BUG_HELD:
            outcome = "bug"
        elif key in left and not left[key].startswith(BELOW_BAR):
            outcome = "other"
        elif any(needs.values()):
            outcome = "evidence"
        else:
            outcome = "other"
        short = outcome == "evidence"
        out.append(
            NoteTopicOut(
                theme_key=key,
                title=t["title"],
                outcome=outcome,
                need_notes=needs["notes"] if short else 0,
                need_signals=needs["signals"] if short else 0,
                note_ids=list(dict.fromkeys(note_ids)),
            )
        )
    return out


def unfit_themes(state: Dict[str, Any]) -> Dict[str, str]:
    """Theme key -> why it isn't a good opportunity yet (12-23). Not proposed, but still
    watched: more notes can change what it is."""
    verdicts = state.get("verdicts") or {}
    return {
        **{k: v["unfit"] for k, v in verdicts.items() if v.get("unfit")},
        **((state.get("proposal") or {}).get("unfit") or {}),
    }


async def submit(run: HubRun, payload: SubmitDrafts) -> Tuple[bool, Any]:
    """Exactly one logical call; transient failures retried under the same call id."""
    call_id = f"{SUBMIT_TOOL}:{run.request.run_id}"
    last: Any = None
    for attempt in range(SUBMIT_ATTEMPTS):
        try:
            res = await run.gateway.call(SUBMIT_TOOL, payload.wire(), call_id=call_id)
        except GatewayError as e:
            last = {"error": str(e)[:300]}
            if not is_transient(e) or attempt + 1 == SUBMIT_ATTEMPTS:
                return False, last
            await asyncio.sleep(0.5 * (2**attempt))
            continue
        if (
            attempt
            and isinstance(res, dict)
            and str(res.get("refused") or "").startswith(RUN_NOT_RUNNING)
        ):
            # The gateway checks the run is open before it replays a call id, and a
            # successful submit closes the run: an earlier attempt landed but its
            # answer was lost. Submitted, with an unknown answer.
            return True, {ALREADY_SUBMITTED: True, "refused": res["refused"]}
        if isinstance(res, dict) and (res.get("refused") or res.get("ok") is False):
            return False, res
        return True, res
    return False, last
