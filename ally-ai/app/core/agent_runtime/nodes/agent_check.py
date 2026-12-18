"""Check: citations resolved against every passage offered; a fact without
one is refused. See agent_runtime/check.py for the rules.

A refused draft goes back to the agent once, with the reason, so the person gets a
reply in the agent's own words (cited, or an honest "I don't have that") rather
than the bot's fixed decline wording. A second refusal is final.
"""

from __future__ import annotations

from typing import Any, Dict, Literal

from langgraph.graph import END

from app.core.agent_runtime.budget import (
    MAX_REVISIONS,
    SEARCH_AGAIN_RESERVE_SECONDS,
    can_send_back,
    recent,
    search_budget,
    searches,
    time_left,
)
from app.core.agent_runtime.check import (
    check_reply,
    organisation_of,
    rejection_feedback,
)
from app.core.agent_runtime.check.fact_check import (
    BUDGET_SECONDS as FACT_CHECK_BUDGET_SECONDS,
)
from app.core.agent_runtime.check.fact_check import fact_check
from app.core.agent_runtime.memory import personal_context
from app.core.agent_runtime.nodes.agent import seeded_passages
from app.core.agent_runtime.state import AgentState, json_safe
from app.core.agent_runtime.tools import gateway_tools
from app.core.agent_runtime.tools.lists import (
    books_into,
    empty_finds,
    looks_up_records,
    may_book,
    offers_change,
    takes_details,
    unread_finds,
)
from app.core.agent_runtime.tools.send_media import sent_media
from app.core.agent_runtime.trace import Node, traced
from app.core.knowledge_agent.agent import KnowledgeAgentService
from app.core.knowledge_agent.schemas import AnswerIntent, is_general
from app.utils.logger import get_logger

logger = get_logger(__name__)


def _summary(_: AgentState, update: Dict[str, Any]) -> str:
    result = update.get("result")
    if result is None:
        return f"sent back ({update['feedback']})"
    return (
        f"{result['intent']} ({result['turn_type']}), "
        f"{len(result['citations'])} citations"
    )


#: Refusals from a list's rules (ally-be `list-refusals.ts`): the request was
#: understood and checked, and the answer is no, in words the person can act on.
RULE_REFUSALS = frozenset(
    {
        "unique_taken",
        "capacity_full",
        "limit_reached",
        "transition_not_allowed",
        # Chunk H1: the gateway's question before a write, and a detail to ask for.
        "needs_confirmation",
        "missing_detail",
    }
)


def _personal(state: AgentState) -> str:
    """What the person told us: memory, summary and name, and (TF1 round 2, B-2)
    their own messages in this chat, so "Your name is Asha" after "Hi, I'm Asha" is
    theirs even before the name reaches memory."""
    said = [
        str(turn.get("content") or "").strip()
        for turn in recent(state.get("history")) or ()
        if turn.get("role") == "user"
    ]
    return "\n".join(p for p in [personal_context(state["bot"]), *said] if p)


def can_pass_on(bot: Dict[str, Any]) -> bool:
    """Whether the run can pass a request on (chunk 6b): `hand_over` is offered, or
    a create tool on a list that takes the person's details."""
    names = {tool.name for tool in gateway_tools(bot)}
    definitions = bot.get("gateway_definitions")
    # TF1 round 2: a list linking the person (Questions for the team) passes it on.
    return (
        "hand_over" in names
        or takes_details(definitions)
        or any(
            (d or {}).get("kind") == "create" and (d or {}).get("passes_on")
            for d in definitions or []
        )
    )


def make_agent_check_node(service: KnowledgeAgentService) -> Node:
    @traced("check", _summary, lambda _: "checking")
    async def agent_check(state: AgentState) -> Dict[str, Any]:
        retrieval = state.get("retrieval") or service.retrieval_meta(
            state["limits"],
            [],
            language=state["language"],
            translated=None,
            translation_degraded=False,
        )
        # Searches only: a gateway tool (chunk 3b) is not a search. A find that
        # answered did look, though (chunk 6b).
        searched = bool(searches(state))
        finds = [
            call
            for call in state.get("tool_calls") or []
            if call.get("list_kind") == "find" and call.get("ok")
        ]
        # What the list's rules refused this run, in their own plain words (Q3-fast
        # Part 0b): a reply relaying it is an answer, not a decline.
        refused = tuple(
            str(call["message"])
            for call in state.get("tool_calls") or []
            if call.get("list_kind") in ("create", "update")
            and not call.get("ok")
            and call.get("error") in RULE_REFUSALS
            and call.get("message")
        )
        # RX1 I1, I3: an empty find is the answer only at a time, or for the person's
        # own entries, and not while the list they book from went unread.
        found_nothing, missed_source, only_empty = empty_finds(
            state.get("tool_calls") or [], state["bot"].get("gateway_definitions")
        )
        result, rejection = check_reply(
            state.get("agent_step") or {},
            state.get("agent_meta") or {},
            state.get("passages") or [],
            turn_type=state["turn_type"],
            language=state["language"],
            retrieval=retrieval,
            general=is_general(state["bot"].get("answer_mode")),
            search_gate=state.get("search_gate"),
            question=state["question"],
            searched=searched,
            organisation=organisation_of(state["bot"]),
            history=recent(state.get("history")) or (),
            safety_pack=(state["bot"].get("persona") or {}).get("safety_pack"),
            safety_checks=(state["bot"].get("persona") or {}).get("safety_checks"),
            decline_text=state["bot"].get("decline_text"),
            avoid_topics=(state["bot"].get("persona") or {}).get("avoid_topics") or (),
            purpose=(state["bot"].get("persona") or {}).get("purpose"),
            template=(state["bot"].get("persona") or {}).get("template"),
            # FX1 N12: a list that only takes details doesn't book.
            can_book=may_book(state["bot"].get("gateway_definitions")),
            personal=_personal(state),
            looked_up=bool(finds),
            can_pass_on=can_pass_on(state["bot"]),
            # Carried entries, key facts (Q4 G3) and always-read passages (SS1):
            # citable, not found by this run.
            carried=len(seeded_passages(state)),
            refused=refused,
            business_contact=state["bot"].get("business_contact") or "",
            memory_on="memory" in state["bot"],
            channel=state["bot"].get("channel") or "",
            crisis_line=state["bot"].get("support_helplines") or "",
            upset=bool(state["bot"].get("mood")),
            books=books_into(state["bot"].get("gateway_definitions")),
            can_change=offers_change(state["bot"].get("gateway_definitions")),
            looks_up=looks_up_records(state["bot"].get("gateway_definitions")),
            # MM1: a file goes with it only if ally-be accepted a send this run.
            sent_file=sent_media(state.get("tool_calls") or []),
            found_nothing=found_nothing,
            missed_source=missed_source,
            only_empty_finds=only_empty,
            unread_finds=unread_finds(
                state.get("tool_calls") or [], state["bot"].get("gateway_definitions")
            ),
            can_search_again=len(searches(state)) == 1
            and search_budget(state) > 0
            and (state.get("revisions") or 0) < MAX_REVISIONS
            and time_left(state) >= SEARCH_AGAIN_RESERVE_SECONDS,
        )
        revisions = state.get("revisions") or 0
        # Without time for a rewrite the reply is final: a rewrite cut off by the
        # hard cap fails the run, and v1 would answer instead.
        if rejection and can_send_back(state, rejection):
            return {
                # What would go out if this draft were final (wording fixed, details
                # trimmed). Kept so a rewrite that is refused outright falls back to
                # it rather than to the bot's fixed decline wording.
                "fallback_result": json_safe(result) if result["answer"] else None,
                "feedback": rejection.value,
                "feedback_text": rejection_feedback(
                    rejection, state["agent_step"], searched=searched
                ),
                "revisions": revisions + 1,
            }
        fallback = state.get("fallback_result")
        if fallback and not result["answer"]:
            result = fallback
        result = await _with_fact_check(state, result)
        return {"result": json_safe(result), "feedback": None, "feedback_text": None}

    return agent_check


async def _with_fact_check(state: AgentState, result: Dict[str, Any]) -> Dict[str, Any]:
    """MESH5: the fact-checker helper, on a final answer only, when the bot has it and
    there is time left for it. Anything else sends the checked reply as it was."""
    helpers = state["bot"].get("helpers") or ()
    if "fact_check" not in helpers:
        return result
    if result.get("intent") != AnswerIntent.ANSWER or not result.get("answer"):
        return result
    budget = min(FACT_CHECK_BUDGET_SECONDS, time_left(state) - 1.0)
    if budget < 1.0:
        return result
    passages = [*(state.get("pinned_passages") or []), *(state.get("passages") or [])]
    answer, outcome = await fact_check(
        str(result["answer"]),
        passages,
        prompts=state["bot"].get("prompts"),
        budget_s=budget,
    )
    logger.info("Fact-checker: %s", outcome)
    if outcome != "corrected":
        return result
    return {**result, "answer": answer}


def route_after_check(state: AgentState) -> Literal["agent", "__end__"]:
    return "agent" if state.get("feedback") else END
