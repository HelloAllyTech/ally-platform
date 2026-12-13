"""Search before the first model call (chunk H1 Part C).

A plain question used to take two model calls in a row: one only to decide to
search (about 4 s), then one to reply. Searching the question first puts the
passages in the first call, which can reply at once; it can still search again
with other words, within the usual budget.

Skipped when the bot can't search, for an empty message, and for a plain yes
(that turn confirms a booking; the passages would only cost time).

RX1 B4: a message in another script or in Hinglish is translated to English first
(one translate call, the search tool's own `english_of`) and searched in English
and as written. If the translation fails, times out or gives nothing, presearch is
skipped and the agent writes its own English query, as before.
"""

from __future__ import annotations

import asyncio
from typing import Any, Dict, Literal

from app.core.agent_runtime.greeting import is_greeting_or_intro
from app.core.agent_runtime.nodes.agent import first_step_keys
from app.core.agent_runtime.nodes.tools import make_tools_node
from app.core.agent_runtime.session import (
    asks_something,
    asks_the_bot,
    session_running,
    waiting_kind,
)
from app.core.agent_runtime.state import AgentState
from app.core.agent_runtime.tools import search_tools
from app.core.agent_runtime.tools.base import ToolContext
from app.core.agent_runtime.tools.confirmed import is_plain_yes
from app.core.agent_runtime.tools.search_knowledge import NAME as SEARCH
from app.core.agent_runtime.tools.search_knowledge import english_of
from app.core.agent_runtime.trace import Node
from app.core.config import settings
from app.core.knowledge_agent.agent import KnowledgeAgentService

#: The question as the search query, at most this long.
MAX_QUERY_CHARS = 300


#: RX1 B4: how long presearch waits for a non-English message's English (about
#: 300 ms usually); past it, presearch is skipped and the agent searches itself.
TRANSLATE_TIMEOUT_S = 3.0


#: Share of a message's letters outside the Latin script above which it isn't
#: searched as written (Q4).
NON_LATIN_SHARE = 0.3


def mostly_non_latin(text: str) -> bool:
    """Whether most of a message's letters are in another script (Devanagari, Tamil,
    Bengali...). Hinglish, written in Latin letters, is not."""
    letters = [ch for ch in text if ch.isalpha()]
    if not letters:
        return False
    other = sum(1 for ch in letters if ord(ch) > 0x024F)
    return other / len(letters) > NON_LATIN_SHARE


#: Hindi written in Latin letters: common words that aren't English ones.
HINGLISH_WORDS = frozenset(
    "kya hai hain ka ki ke mein nahi nahin aap aapka aapke aapki karna karne kaise "
    "kitna kitne kitni kab kahan koi sakte sakta sakti chahiye hota hoti wale wala "
    "wali paise milega milegi batao bataiye mujhe hamare hamara toh bhi liye kaun "
    "kyun karein karen dena lena".split()
)


def looks_hinglish(text: str) -> bool:
    """At least two common Hinglish words, and a fifth of the words."""
    words = [w.strip("?.,!'\"").lower() for w in text.split()]
    words = [w for w in words if w]
    hits = sum(1 for w in words if w in HINGLISH_WORDS)
    return hits >= 2 and hits / max(len(words), 1) >= 0.2


def presearch_wanted(state: AgentState) -> bool:
    if not settings.AGENT_RUNTIME.PRESEARCH:
        return False
    question = (state.get("question") or "").strip()
    if not question or is_plain_yes(question):
        return False
    # TF1 round 2 (Saathi B-1): "Hi, I'm Asha" found passages, and the check then
    # declined the greeting as an uncited answer. A whole-message greeting or
    # introduction needs no search.
    if is_greeting_or_intro(question):
        return False
    # Q4: a message in Hindi, Tamil or Bengali searched as written found nothing
    # above the decline threshold. RX1 B4: such a message is now searched in English
    # (translated in the node below), not skipped.
    # SS1: while a guided session runs, a message mostly answers its step ("I'd call
    # my sister"); passages found for it would make the check treat the
    # acknowledgement as an uncited answer. A question is still searched first.
    if session_running(state["bot"]) and not asks_something(question):
        return False
    # RX1 D4: a question or plan step asks people to write in their own words, often a
    # message to send that ends in "?". Only a message that opens with a question word
    # is searched first; the agent can still search when it reads a side question.
    if (
        session_running(state["bot"])
        and waiting_kind(state["bot"]) in ("ask", "plan")
        and not asks_the_bot(question)
    ):
        return False
    return any(tool.name == SEARCH for tool in search_tools(state["bot"]))


def route_from_start(state: AgentState) -> Literal["presearch", "agent"]:
    return "presearch" if presearch_wanted(state) else "agent"


def make_presearch_node(service: KnowledgeAgentService) -> Node:
    tools = make_tools_node(service)

    async def presearch(state: AgentState) -> Dict[str, Any]:
        start = first_step_keys(service, state)
        query = (state.get("question") or "")[:MAX_QUERY_CHARS]
        if mostly_non_latin(query) or looks_hinglish(query):
            query = await in_english(service, state, query)
            # The greeting rule above, for what the message says in English.
            if not query or is_greeting_or_intro(query):
                return start
        step = {"action": SEARCH, SEARCH: {"query": query}}
        update = await tools({**state, **start, "agent_step": step})
        return {
            **start,
            **update,
            "trace": [*(start.get("trace") or []), *(update.get("trace") or [])],
        }

    return presearch


async def in_english(
    service: KnowledgeAgentService, state: AgentState, text: str
) -> str:
    """RX1 B4: the message in English, or "" when the translation failed, timed out
    or gave nothing back (presearch is then skipped). One translate call."""
    ctx = ToolContext(
        service=service,
        bot=state["bot"],
        limits={},
        passages=[],
        prompts=state.get("prompts"),
    )
    try:
        english = await asyncio.wait_for(english_of(text, ctx), TRANSLATE_TIMEOUT_S)
    except asyncio.TimeoutError:
        return ""
    return english[:MAX_QUERY_CHARS]
