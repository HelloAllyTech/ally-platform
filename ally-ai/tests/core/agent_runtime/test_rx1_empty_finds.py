"""RX1 I1 and I3: what an empty find means.

- I1: on the helpline, "book a session" looked only in Booked sessions (what's
  already booked), found nothing, and "nothing is free" went out uncited, because
  any empty find counted as the answer. The check now sends it back to look in
  the list people book from (Free times).
- I3: an empty or non-matching find about anything other than a time ("pottery
  workshop ki fees?" against an empty Events list) was taken as the answer, so the
  bot never searched its information. Only an empty look at a time, or at the
  person's own entries, is an answer now; otherwise it searches first.
"""

from unittest.mock import patch

import pytest

from app.core.agent_runtime.check import check_reply
from app.core.agent_runtime.check.organisation import Organisation
from app.core.agent_runtime.check.rejections import REJECTIONS, Rejection
from app.core.agent_runtime.graph import run_agent
from app.core.agent_runtime.tools.lists import empty_finds
from tests.core.agent_runtime.steps import CONVERSATION, FakeLLM, reply, search
from tests.core.agent_runtime.test_gateway_tools import FakeGateway
from tests.core.agent_runtime.test_list_tools import BOOK_SLOT, FIND_SLOTS, lists_bot

FIND_APPOINTMENTS = {
    "name": "find_appointments",
    "description": "Look up entries in Booked sessions.",
    "kind": "find",
    "playbook": "booking",
    "list_name": "Booked sessions",
    "input_schema": {
        "type": "object",
        "properties": {
            "status": {
                "type": "string",
                "description": "Status is; empty for any",
                "default": "",
                "enum": ["", "booked", "cancelled"],
            },
        },
    },
}
FIND_EVENTS = {
    "name": "find_events",
    "description": "Look up entries in Events.",
    "kind": "find",
    "playbook": "reference",
    "list_name": "Events",
    "input_schema": {
        "type": "object",
        "properties": {
            "name_contains": {
                "type": "string",
                "description": "Name contains this text",
                "default": "",
            },
            "starts_at_from": {
                "type": "string",
                "description": "Starts at from: a date and time",
                "default": "",
            },
        },
    },
}
BOOK_INTO = {**BOOK_SLOT, "playbook": "booking", "list_name": "Booked sessions"}


def call(tool, **extra):
    return {"tool": tool, "list_kind": "find", "ok": True, "added": [], **extra}


class TestWhichEmptyFindsAreAnswers:
    """`empty_finds`: (an empty find is the answer, the source find it missed,
    every find was empty)."""

    def test_nothing_at_a_time_is_the_answer(self):
        calls = [call("find_slots", timed=True)]
        assert empty_finds(calls, [FIND_SLOTS]) == (True, "", True)

    def test_the_nearest_are_the_answer(self):
        assert empty_finds([call("find_slots", nearest=True)], [FIND_SLOTS])[0]

    def test_an_empty_look_by_words_is_not(self):
        assert empty_finds([call("find_events")], [FIND_EVENTS]) == (False, "", True)

    def test_a_list_with_nothing_on_it_is_never_the_answer_even_at_a_time(self):
        calls = [call("find_events", timed=True, list_empty=True)]
        assert empty_finds(calls, [FIND_EVENTS]) == (False, "", True)

    def test_no_entries_of_their_own_is_the_answer(self):
        calls = [call("find_appointments", own=True)]
        assert empty_finds(calls, [FIND_APPOINTMENTS]) == (True, "", True)

    def test_but_not_while_the_list_they_book_from_was_never_looked_at(self):
        definitions = [FIND_SLOTS, FIND_APPOINTMENTS, BOOK_INTO]
        calls = [call("find_appointments", own=True)]
        assert empty_finds(calls, definitions) == (False, "find_slots", True)

    def test_once_it_looked_there_too_nothing_is_missed(self):
        definitions = [FIND_SLOTS, FIND_APPOINTMENTS, BOOK_INTO]
        calls = [
            call("find_appointments", own=True),
            call("find_slots", timed=True),
        ]
        assert empty_finds(calls, definitions) == (True, "", True)

    def test_an_empty_look_at_what_is_free_is_the_answer_without_a_time(self):
        definitions = [FIND_SLOTS, FIND_APPOINTMENTS, BOOK_INTO]
        assert empty_finds([call("find_slots")], definitions)[0]

    def test_finds_that_found_something_change_nothing(self):
        calls = [{**call("find_slots"), "added": [1]}]
        assert empty_finds(calls, [FIND_SLOTS]) == (False, "", False)

    def test_one_empty_beside_one_that_found_something_is_not_only_empty(self):
        calls = [call("find_events"), {**call("find_slots"), "added": [1]}]
        assert empty_finds(calls, [FIND_SLOTS, FIND_EVENTS]) == (False, "", False)


class TestTheCheck:
    RETRIEVAL = {"total_ms": 0}

    def _check(self, intent, answer, **kw):
        return check_reply(
            reply(intent, answer, citations=[]),
            {},
            [],
            turn_type="question",
            language="en",
            retrieval=self.RETRIEVAL,
            general=False,
            search_gate=None,
            question=kw.pop("question", "pottery workshop ki fees kitni hai?"),
            organisation=Organisation(terms=("Kalakriti",)),
            history=(),
            **kw,
        )

    def test_a_decline_after_only_an_empty_find_searches_first(self):
        _, rejection = self._check(
            "decline",
            "I don't have the fee for that.",
            looked_up=True,
            only_empty_finds=True,
        )
        assert rejection == Rejection.SEARCH_FIRST

    def test_after_a_search_it_stays_a_decline(self):
        _, rejection = self._check(
            "decline",
            "I don't have the fee for that.",
            looked_up=True,
            only_empty_finds=True,
            searched=True,
        )
        assert rejection is None

    def test_nothing_free_at_a_time_is_still_the_answer(self):
        result, rejection = self._check(
            "answer",
            "Nothing's free on Thursday evening.",
            question="anything free on Thursday evening?",
            looked_up=True,
            found_nothing=True,
            can_book=True,
        )
        assert rejection is None and result["intent"] == "answer"

    def test_nothing_free_without_looking_at_what_is_free_goes_back(self):
        result, rejection = self._check(
            "answer",
            "Nothing is free right now.",
            question="I want to book a session",
            looked_up=True,
            missed_source="find_slots",
            can_book=True,
        )
        assert rejection == Rejection.FIND_FREE

    def test_a_decline_without_looking_at_what_is_free_goes_back_too(self):
        _, rejection = self._check(
            "decline",
            "I can't book that from here.",
            question="I want to book a session",
            looked_up=True,
            missed_source="find_slots",
            can_book=True,
        )
        assert rejection == Rejection.FIND_FREE


@pytest.fixture
def run_lists(graph):
    async def _run(question, *, gateway, bot):
        return await run_agent(
            graph,
            run_id="run-rx1",
            conversation_id="conv-rx1",
            chatbot_id="bot-1",
            question=question,
            history=[],
            bot=bot,
            gateway=gateway,
        )

    return _run


class TestThroughTheGraph:
    @pytest.mark.asyncio
    async def test_the_tool_call_records_what_the_empty_find_meant(self, run_lists):
        gateway = FakeGateway(
            {"ok": True, "result": {"passages": [], "total": 0, "list_empty": True}}
        )
        llm = FakeLLM(
            {
                "action": "find_events",
                "turn_type": "question",
                "find_events": {"starts_at_from": "2026-11-22T00:00:00+05:30"},
            },
            reply("decline", "There's no workshop on Sunday."),
            search("sunday workshop"),
            reply("decline", "There's no workshop on Sunday."),
        )
        with patch(f"{CONVERSATION}.generate_structured", llm):
            state = await run_lists(
                question="sunday workshop kahan hota hai?",
                gateway=gateway,
                bot=lists_bot(FIND_EVENTS),
            )
        record = state["tool_calls"][0]
        assert record["timed"] is True and record["list_empty"] is True
        # Sent back to search, rather than "no workshop on Sunday" from an empty list.
        assert REJECTIONS[Rejection.SEARCH_FIRST] in llm.calls[2]["prompt"]

    @pytest.mark.asyncio
    async def test_booking_from_the_wrong_list_is_sent_to_the_free_times(
        self, run_lists
    ):
        gateway = FakeGateway(
            {"ok": True, "result": {"passages": [], "total": 0, "own": True}}
        )
        llm = FakeLLM(
            {
                "action": "find_appointments",
                "turn_type": "question",
                "find_appointments": {},
            },
            reply("answer", "Nothing is free right now."),
            reply("answer", "Nothing is free right now."),
        )
        with patch(f"{CONVERSATION}.generate_structured", llm):
            state = await run_lists(
                question="I want to book a session",
                gateway=gateway,
                bot=lists_bot(FIND_SLOTS, FIND_APPOINTMENTS, BOOK_INTO),
            )
        assert state["tool_calls"][0]["own"] is True
        assert REJECTIONS[Rejection.FIND_FREE] in llm.calls[2]["prompt"]
