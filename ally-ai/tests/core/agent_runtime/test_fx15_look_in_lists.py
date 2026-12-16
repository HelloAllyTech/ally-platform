"""FX15 B-C1: "what workshops are coming up?" on a Workshops and events bot.

The agent searched the information, found nothing, and said it had no list of
workshops, with Events (two workshops on it) never read. A decline after an
empty search, on a bot whose own lists were never looked in, now goes back to
look there first; a decline after looking stays a decline.
"""

from unittest.mock import patch

import pytest

from app.core.agent_runtime.check import check_reply
from app.core.agent_runtime.check.organisation import Organisation
from app.core.agent_runtime.check.rejections import Rejection
from app.core.agent_runtime.graph import run_agent
from app.core.agent_runtime.tools.lists import unread_finds
from tests.core.agent_runtime.steps import CONVERSATION, FakeLLM, reply, search
from tests.core.agent_runtime.test_gateway_tools import FakeGateway
from tests.core.agent_runtime.test_list_tools import FIND_SLOTS, lists_bot
from tests.core.agent_runtime.test_rx1_empty_finds import (
    BOOK_INTO,
    FIND_APPOINTMENTS,
    FIND_EVENTS,
)

FIND_ORDERS = {**FIND_APPOINTMENTS, "name": "find_orders", "playbook": "orders"}


def call(tool, **extra):
    return {"tool": tool, "list_kind": "find", "ok": True, "added": [], **extra}


class TestUnreadFinds:
    def test_the_lists_it_never_looked_in(self):
        assert unread_finds([], [FIND_EVENTS, FIND_SLOTS]) == [
            "find_events",
            "find_slots",
        ]

    def test_not_one_it_looked_in(self):
        assert unread_finds([call("find_events")], [FIND_EVENTS]) == []

    def test_never_the_persons_own_records(self):
        assert unread_finds([], [FIND_ORDERS]) == []

    def test_never_the_list_bookings_go_into(self):
        assert unread_finds([], [FIND_SLOTS, FIND_APPOINTMENTS, BOOK_INTO]) == [
            "find_slots"
        ]

    def test_a_search_is_not_a_look_in_a_list(self):
        searched = {"tool": "search_knowledge", "kind": "search", "ok": True}
        assert unread_finds([searched], [FIND_EVENTS]) == ["find_events"]


class TestTheCheck:
    RETRIEVAL = {"total_ms": 0}

    def _check(self, intent, answer, **kw):
        return check_reply(
            reply(intent, answer, citations=[]),
            {},
            [],
            turn_type=kw.pop("turn_type", "question"),
            language="en",
            retrieval=self.RETRIEVAL,
            general=False,
            search_gate=None,
            question=kw.pop("question", "what workshops are coming up?"),
            organisation=Organisation(terms=("Rang Manch",)),
            history=(),
            **kw,
        )

    def test_a_decline_after_an_empty_search_looks_in_the_lists(self):
        _, rejection = self._check(
            "decline",
            "I don't have the upcoming workshop list right now.",
            searched=True,
            unread_finds=("find_events",),
        )
        assert rejection == Rejection.LOOK_IN_LISTS

    def test_after_looking_in_a_list_it_stays_a_decline(self):
        _, rejection = self._check(
            "decline",
            "There are no workshops coming up.",
            searched=True,
            looked_up=True,
            only_empty_finds=True,
            unread_finds=(),
        )
        assert rejection is None

    def test_without_lists_it_stays_a_decline(self):
        _, rejection = self._check(
            "decline",
            "I don't have that.",
            searched=True,
        )
        assert rejection is None

    def test_small_talk_is_left_alone(self):
        _, rejection = self._check(
            "decline",
            "I can't help with that.",
            searched=True,
            unread_finds=("find_events",),
            turn_type="smalltalk",
        )
        assert rejection is None


@pytest.fixture
def run_lists(graph):
    async def _run(question, *, gateway, bot):
        return await run_agent(
            graph,
            run_id="run-fx15",
            conversation_id="conv-fx15",
            chatbot_id="bot-1",
            question=question,
            history=[],
            bot=bot,
            gateway=gateway,
        )

    return _run


class TestThroughTheGraph:
    @pytest.mark.asyncio
    async def test_an_empty_search_then_a_decline_is_sent_to_the_list(self, run_lists):
        gateway = FakeGateway(
            {
                "ok": True,
                "result": {
                    "total": 1,
                    "passages": [
                        {
                            "list": "Events",
                            "title": "Events: Pottery for beginners",
                            "text": "Name: Pottery for beginners\n"
                            "Time: Sun 10 Jan 2027, 11:00",
                            "record_id": "e1",
                            "record_title": "Pottery for beginners",
                        }
                    ],
                },
            }
        )
        llm = FakeLLM(
            search("upcoming workshops"),
            reply("decline", "I don't have the upcoming workshop list right now."),
            reply(
                "answer",
                "Pottery for beginners is on Sunday 10 January, 11:00.",
                citations=[1],
            ),
        )
        with patch(f"{CONVERSATION}.generate_structured", llm):
            state = await run_lists(
                question="what workshops are coming up?",
                gateway=gateway,
                bot=lists_bot(FIND_EVENTS, BOOK_INTO),
            )
        # Asked, then forced, the model declined again on the stack: the run looks in
        # Events itself, unfiltered, and the rewrite answers from what it shows.
        assert gateway.calls[0]["name"] == "find_events"
        assert len(llm.calls) == 3
        assert "Pottery for beginners" in llm.calls[2]["prompt"]
        assert state["result"]["intent"] == "answer"
