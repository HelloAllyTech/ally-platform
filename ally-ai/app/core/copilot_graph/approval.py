"""Propose → approve → act → present: the Copilot's only way to change a bot (§3b, §4c).

- `propose` asks ally-be for a card (nothing is written) and supersedes any card still
  waiting on the same target.
- `approve` pauses on `interrupt()` until the builder presses Confirm or Not now.
- `confirm` is the same decision arriving as a new run: the card waited while the
  builder sent other messages, so it is no longer this thread's interrupt.
- `act` is the only writer. It writes only an accepted card for this very step
  (hook 2), with the card's before-hash (hook 3) and a stable idempotency key (hook 7).
- Every outward line is a fixed text id (TEXTS-AF1.md) backed by a card or a receipt.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from langgraph.runtime import get_runtime
from langgraph.types import interrupt

from app.core.copilot_graph.gateway import CopilotRunContext, Refused, StaleCard
from app.core.copilot_graph.state import (
    CARD_LEVELS,
    Card,
    CopilotState,
    OutwardLine,
    Step,
)

#: A step whose target changed is re-proposed once with the fresh value, then reported.
MAX_STALE_ROUNDS = 1


def _gateway():
    return get_runtime(CopilotRunContext).context.gateway


def _line(text_id: str, source: str, **values: Any) -> OutwardLine:
    return {"text_id": text_id, "values": values, "source": source}


def _copy(items: Optional[List[Dict[str, Any]]]) -> List[Dict[str, Any]]:
    return [dict(i) for i in items or []]


def next_planned(state: CopilotState) -> Optional[Step]:
    return next(
        (s for s in state.get("steps") or [] if s.get("status") == "planned"), None
    )


def call_id_of(state: CopilotState, card: Card) -> str:
    """`thread:run:step`, the run being the one that proposed the card: a double
    Confirm,
    or a resume after a restart, replays the first write instead of making a second."""
    return f"{state['thread_id']}:{card['run_id']}:{card['step_id']}"


#: Refusals about who is asking, by the permission check's code: the fixed text to show.
ROLE_REFUSAL_TEXTS = {"role": "R-1", "creator_only": "R-1", "locked": "R-10"}


def _refusal_line(refused: Refused, step: Step) -> OutwardLine:
    source = f"refusal:{step['step_id']}"
    text_id = ROLE_REFUSAL_TEXTS.get(refused.code)
    if text_id == "R-1":
        return _line(text_id, source, who=refused.who, action=refused.action)
    if text_id == "R-10":
        return _line(text_id, source, name=refused.who)
    # The code, not the gateway's English words: the relay says it in their language.
    return _line("P-8", source, label=step.get("target", ""), reason=refused.code)


# ---------------------------------------------------------------- routing


def route_from_start(state: CopilotState) -> str:
    if state.get("confirm"):
        return "confirm"
    if state.get("message"):
        return "understand"
    return "propose" if next_planned(state) else "present"


def route_after_propose(state: CopilotState) -> str:
    """A card waits for its answer; a step refused at propose moves on without one."""
    if state.get("deciding"):
        return "approve"
    return "propose" if next_planned(state) else "present"


def route_after_decision(state: CopilotState) -> str:
    card = _card(state, state.get("deciding"))
    return "act" if card and card.get("status") == "accepted" else "present"


def route_after_act(state: CopilotState) -> str:
    return "propose" if next_planned(state) else "present"


# ---------------------------------------------------------------- nodes


async def propose_node(state: CopilotState) -> Dict[str, Any]:
    step = next_planned(state)
    if step is None:
        return {}
    steps = _copy(state.get("steps"))
    cards = _copy(state.get("cards"))
    outward = list(state.get("outward") or [])
    hooks = list(state.get("hooks_log") or [])

    try:
        built = await _gateway().propose(
            step["tool"], step.get("args") or {}, step_id=step["step_id"]
        )
    except Refused as refused:
        # Never a card that Confirm would refuse: say who can instead, and end the step.
        for s in steps:
            if s["step_id"] == step["step_id"]:
                s["status"] = "refused"
        outward.append(_refusal_line(refused, step))
        hooks.append(
            {
                "hook": "refused_at_propose",
                "step": step["step_id"],
                "code": refused.code,
            }
        )
        return {
            "steps": steps,
            "outward": outward,
            "hooks_log": hooks,
            "deciding": None,
        }
    # One open card per target: the newer replaces any still waiting (C-10 if pressed).
    for other in cards:
        if (
            other.get("target") == step.get("target")
            and other.get("status") == "waiting"
        ):
            other["status"] = "superseded"
            for s in steps:
                if s["step_id"] == other["step_id"]:
                    s["status"] = "superseded"
            hooks.append(
                {
                    "hook": "supersede",
                    "card": other["confirmation_id"],
                    "by": built["confirmation_id"],
                }
            )
    card: Card = {
        "confirmation_id": built["confirmation_id"],
        "step_id": step["step_id"],
        "tool": step["tool"],
        "args": step.get("args") or {},
        "target": step.get("target", ""),
        "level": step.get("level", "change_draft"),
        "before_hash": built["before_hash"],
        "status": "waiting",
        "run_id": state["run_id"],
    }
    cards.append(card)
    for s in steps:
        if s["step_id"] == step["step_id"]:
            s["status"] = "proposed"
    outward.append(_line("P-4", card["confirmation_id"]))
    outward.append(_line("P-11", card["confirmation_id"], label=built.get("label", "")))
    return {
        "steps": steps,
        "cards": cards,
        "outward": outward,
        "hooks_log": hooks,
        "deciding": card["confirmation_id"],
    }


def approve_node(state: CopilotState) -> Dict[str, Any]:
    """Pause until the builder answers this card. Code before `interrupt` re-runs on
    resume,
    so it reads state only."""
    card = _card(state, state.get("deciding"))
    if card is None:
        return {}
    answer = interrupt(
        {
            "confirmation_id": card["confirmation_id"],
            "step_id": card["step_id"],
            "level": card["level"],
        }
    )
    return _decide(state, _as_decision(answer))


def confirm_node(state: CopilotState) -> Dict[str, Any]:
    return _decide(state, _as_decision(state.get("confirm")))


async def act_node(state: CopilotState) -> Dict[str, Any]:
    card = _card(state, state.get("deciding"))
    cards = _copy(state.get("cards"))
    steps = _copy(state.get("steps"))
    outward = list(state.get("outward") or [])
    hooks = list(state.get("hooks_log") or [])
    receipts = list(state.get("receipts") or [])
    mine = next(
        (c for c in cards if card and c["confirmation_id"] == card["confirmation_id"]),
        None,
    )
    step = next((s for s in steps if mine and s["step_id"] == mine["step_id"]), None)

    # Hook 2 (level): a card-level write needs an accepted card for this very step.
    if (
        mine is None
        or step is None
        or (mine.get("level") in CARD_LEVELS and mine.get("status") != "accepted")
    ):
        hooks.append(
            {
                "hook": "level",
                "decision": "refuse",
                "card": card and card.get("confirmation_id"),
            }
        )
        return {"hooks_log": hooks}

    try:
        receipt = await _gateway().act(
            mine["tool"],
            mine.get("args") or {},
            call_id=call_id_of(state, mine),
            before_hash=mine["before_hash"],
            confirmation_id=mine["confirmation_id"],
        )
    except StaleCard:
        # Hook 3 (target): the value moved since the card. Not written; proposed again.
        mine["status"] = "stale"
        rounds = int(step.get("stale_rounds") or 0)
        if rounds < MAX_STALE_ROUNDS:
            step["status"] = "planned"
            step["stale_rounds"] = rounds + 1
            outward.append(_line("C-9", mine["confirmation_id"]))
        else:
            step["status"] = "failed"
            outward.append(_line("P-8", mine["confirmation_id"], reason="stale"))
        hooks.append(
            {"hook": "target", "decision": "stale", "card": mine["confirmation_id"]}
        )
        return {"cards": cards, "steps": steps, "outward": outward, "hooks_log": hooks}
    except Refused as refused:
        mine["status"] = "declined"
        step["status"] = "failed"
        outward.append(_line("P-8", mine["confirmation_id"], reason=refused.code))
        hooks.append(
            {"hook": "gateway", "decision": "refuse", "card": mine["confirmation_id"]}
        )
        return {"cards": cards, "steps": steps, "outward": outward, "hooks_log": hooks}

    # Done is set by code: a receipt with a non-empty diff from the read-back, and every
    # check on it ok (§4e).
    changed = bool(receipt.get("diff"))
    checks_ok = all(c.get("ok") for c in receipt.get("checks") or [])
    mine["status"] = "done"
    step["status"] = "done" if changed and checks_ok else "failed"
    receipts.append(receipt)
    rid = str(receipt.get("receipt_id", ""))
    label = (receipt.get("part") or {}).get("label", "")
    if not changed:
        outward.append(_line("P-6", rid, label=label))
    elif not checks_ok:
        hooks.append({"hook": "read_back", "decision": "mismatch", "receipt": rid})
        outward.append(_line("P-8", rid, label=label, reason="refused"))
    elif receipt.get("screen"):
        # AF2 step 4: a change on another screen (a list, …), in the card's own words.
        if receipt.get("undoes"):
            done = receipt.get("undoes_label") or receipt.get("label") or label
            outward.append(_line("TL-19", rid, label=done))
        else:
            outward.append(_line("TL-18", rid, label=receipt.get("label") or label))
    elif receipt.get("undoes"):
        # U-3: the value it is again, from the read-back.
        outward.append(
            _line(
                "U-3",
                rid,
                label=label,
                before=_quote(receipt["diff"][0].get("after")),
            )
        )
    elif receipt.get("restores"):
        # TL-13: History's Restore, with the day that value was set.
        outward.append(
            _line(
                "TL-13",
                rid,
                label=label,
                date=receipt.get("restored_at") or "",
                after=receipt["diff"][0].get("after"),
            )
        )
    elif (receipt.get("part") or {}).get("kind") == "knowledge":
        outward.append(_passage_line(mine["tool"], receipt, rid, label))
    else:
        after = receipt["diff"][0].get("after")
        outward.append(
            _line(
                "P-2" if receipt.get("state") == "waiting" else "P-1",
                rid,
                label=label,
                after=after,
            )
        )
    return {
        "cards": cards,
        "steps": steps,
        "receipts": receipts,
        "outward": outward,
        "hooks_log": hooks,
    }


#: How much of a passage a receipt line quotes.
PASSAGE_QUOTE = 200


def _quote(value: Any) -> Any:
    """A long text cut for a receipt line (a passage can be 4,000 characters)."""
    if isinstance(value, str) and len(value) > PASSAGE_QUOTE:
        return value[:PASSAGE_QUOTE].rstrip() + "…"
    return value


def _passage_line(tool: str, receipt: Dict[str, Any], rid: str, label: str):
    """A passage change's receipt (TEXTS-AF2 TL-14 to TL-17), from the read-back."""
    diff = receipt["diff"][0]
    if tool == "add_passage":
        text_id = "TL-16" if receipt.get("state") == "waiting" else "TL-15"
        return _line(text_id, rid, after=_quote(diff.get("after")))
    # `source` is a value of these lines (the passage's source), not the line's own.
    if tool == "remove_passage":
        values = {"source": label, "before": _quote(diff.get("before"))}
        return {"text_id": "TL-17", "values": values, "source": rid}
    values = {"source": label, "after": _quote(diff.get("after"))}
    return {"text_id": "TL-14", "values": values, "source": rid}


def present_node(state: CopilotState) -> Dict[str, Any]:
    """The outward lines are already assembled from cards and receipts. Slice 1 adds
    nothing;
    the lead line, the claims hook and the language hook come with the full graph."""
    return {}


# ---------------------------------------------------------------- the decision


def _card(state: CopilotState, confirmation_id: Optional[str]) -> Optional[Card]:
    return next(
        (
            c
            for c in state.get("cards") or []
            if c.get("confirmation_id") == confirmation_id
        ),
        None,
    )


def _as_decision(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        return {}
    return {
        "confirmation_id": str(raw.get("confirmation_id") or ""),
        "accept": raw.get("accept") is True,
    }


def _decide(state: CopilotState, decision: Dict[str, Any]) -> Dict[str, Any]:
    """Settle one card. Only a waiting card can be accepted; nothing else writes."""
    cards = _copy(state.get("cards"))
    steps = _copy(state.get("steps"))
    outward = list(state.get("outward") or [])
    hooks = list(state.get("hooks_log") or [])
    cid = decision.get("confirmation_id")
    card = next((c for c in cards if c["confirmation_id"] == cid), None)
    update: Dict[str, Any] = {"deciding": cid, "decision": decision, "confirm": None}

    if card is None:
        hooks.append({"hook": "approve", "decision": "unknown_card", "card": cid})
        return {**update, "hooks_log": hooks}
    status = card.get("status")
    if status == "superseded":
        outward.append(_line("C-10", cid))
        hooks.append({"hook": "approve", "decision": "superseded", "card": cid})
    elif status in ("done", "declined", "stale"):
        # Pressed again, or a card already settled: nothing to do, and nothing claimed.
        hooks.append({"hook": "approve", "decision": f"already_{status}", "card": cid})
    elif not decision.get("accept"):
        card["status"] = "declined"
        for s in steps:
            if s["step_id"] == card["step_id"]:
                s["status"] = "declined"
        outward.append(_line("P-5", cid))
    else:
        card["status"] = "accepted"
    return {
        **update,
        "cards": cards,
        "steps": steps,
        "outward": outward,
        "hooks_log": hooks,
    }
