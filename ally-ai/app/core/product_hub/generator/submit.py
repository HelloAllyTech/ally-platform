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
from app.core.product_hub.generator.runtime import HubRun
from app.core.product_hub.generator.schemas import (
    DraftOut,
    DroppedOut,
    ReportOut,
    SubmitDrafts,
    WatchingOut,
)
from app.core.product_hub.generator.signals import exploration_slots, source_of
from app.core.strategy_agent.gateway import GatewayError

SUBMIT_TOOL = "submit_drafts"
SIGNAL_FIELDS = ("ref", "source", "sourceRef", "noteId", "seenAt", "quote")
SUBMIT_ATTEMPTS = 3
#: ally-be's refusal once the run is finished (G3).
RUN_NOT_RUNNING = "run_not_running"
#: Marks an answer lost after the submit landed (see `submit`).
ALREADY_SUBMITTED = "alreadySubmitted"
WATCHING_CAP = 20


def _draft_out(draft: Dict[str, Any], reviewer: Dict[str, Any]) -> DraftOut:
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
            "signals": [
                {k: s.get(k) for k in SIGNAL_FIELDS}
                for s in signals
                if s.get("bears") != "contradicts"
            ],
            "claims": draft["claims"],
            "questions": draft["questions"],
            "reviewer": reviewer,
            "exploration": bool(draft.get("exploration")),
        }
    )


def assemble(run: HubRun, state: Dict[str, Any], note: Optional[str] = None):
    """The payload, and the drafts it carries (for memory)."""
    req = run.request
    themes: Dict[str, Any] = state.get("themes") or {}
    drafts: Dict[str, Any] = state.get("drafts") or {}
    verdicts: Dict[str, Any] = state.get("verdicts") or {}
    finish: Dict[str, Any] = state.get("finish") or {}
    slots = exploration_slots(req.max_drafts, req.exploration_share)
    kept: List[DraftOut] = []
    kept_raw: List[Dict[str, Any]] = []
    dropped: List[DroppedOut] = []
    explorations = 0
    for key, draft in drafts.items():
        v = verdicts.get(key)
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
        kept.append(_draft_out(draft, v["reviewer"]))
        kept_raw.append(draft)
    kept_keys = {d.theme_key for d in kept}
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
                missing=(w.get("missing") or t.get("missing") or "")[:300],
            )
        )
    for key, t in themes.items():
        if key in kept_keys or key in seen or t.get("meetsBar"):
            continue
        seen.add(key)
        watching.append(
            WatchingOut(
                theme_key=key,
                summary=f"{t['title']}: {t['problem']}"[:400],
                missing=(t.get("missing") or "")[:300],
            )
        )
    by_source = Counter(source_of(n.source) for n in req.notes)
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
            "sources": list(req.sources),
            **({"note": note} if note else {}),
            **({"stoppedForBudget": True} if run.stopped_for_budget else {}),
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
            }
            for k, t in themes.items()
        ],
        below_bar=[
            {"themeKey": k, "missing": t.get("missing")}
            for k, t in themes.items()
            if not t.get("meetsBar")
        ],
        dropped=dropped,
    )
    payload = SubmitDrafts(
        run_id=req.run_id,
        spend_usd=round(run.guard.spent_usd, 4),
        drafts=kept,
        watching=watching[:WATCHING_CAP],
        report=report,
    )
    return payload, kept_raw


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
