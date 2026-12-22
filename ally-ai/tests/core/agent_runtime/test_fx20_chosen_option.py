"""FX20 K (TR-1): a chosen time is not lost between turns.

The bot offered times; the person tapped "Tue 22 Dec 15:00" (or said "haan, kar
do" to a question naming one time). The model then called the create with only
`{"status": "booked"}`: the slot was missing and the booking failed. The option
the person chose names exactly one carried entry, and that entry is sent.
"""

import pytest

from app.core.agent_runtime.tools.base import ToolContext
from app.core.agent_runtime.tools.confirmed import chosen_records, confirmed_texts
from app.core.agent_runtime.tools.lists import list_tool
from tests.core.agent_runtime.test_gateway_tools import FakeGateway

TODAY = "Monday 21 Dec 2026, 18:00 (Asia/Kolkata, UTC+05:30)"

CREATE = {
    "name": "create_appointments",
    "kind": "create",
    "playbook": "booking",
    "input_schema": {
        "properties": {
            "slot": {
                "type": "string",
                "relation": "free_times",
                "dated": "datetime",
                "description": "The free time's id",
            },
            "status": {"type": "string", "enum": ["booked", "cancelled"]},
        }
    },
}


def slot(record_id, when):
    return {
        "record_id": record_id,
        "chunk_id": record_id,
        "document_title": "Free times",
        "section_path": when,
        "text": f"Starts at: {when}",
    }


OFFERED = [
    slot("s-14", "Tue 22 Dec 2026, 14:00"),
    slot("s-15", "Tue 22 Dec 2026, 15:00"),
    slot("s-16", "Tue 22 Dec 2026, 16:00"),
]
PROPS = CREATE["input_schema"]["properties"]


def test_a_tapped_option_names_its_entry():
    chosen = chosen_records(
        PROPS,
        {"status": "booked"},
        OFFERED,
        ["book a visit", "Tue 22 Dec 15:00"],
        TODAY,
    )
    assert chosen == {"slot": "s-15"}


def test_a_yes_to_one_named_time_names_its_entry():
    history = [
        {"role": "user", "content": "book kar do"},
        {"role": "assistant", "content": "Shall I book Tue 22 Dec at 3:00 pm?"},
    ]
    messages = confirmed_texts(history, "haan, kar do")
    chosen = chosen_records(PROPS, {"status": "booked"}, OFFERED, messages, TODAY)
    assert chosen == {"slot": "s-15"}


def test_more_than_one_match_fills_nothing():
    twice = [*OFFERED, slot("s-15b", "Wed 23 Dec 2026, 15:00")]
    assert chosen_records(PROPS, {}, twice, ["3 pm please"], TODAY) == {}


def test_no_time_named_fills_nothing():
    assert chosen_records(PROPS, {}, OFFERED, ["the middle one"], TODAY) == {}


def test_a_link_the_model_set_is_kept():
    assert (
        chosen_records(PROPS, {"slot": "s-14"}, OFFERED, ["Tue 22 Dec 15:00"], TODAY)
        == {}
    )


@pytest.mark.asyncio
async def test_guard_the_create_sends_the_chosen_slot():
    """The decision that lost the slot: the create's body now carries it."""
    gateway = FakeGateway({"ok": False, "error": "needs_confirmation"})
    tool = list_tool(CREATE)
    args = tool.input_model.model_validate({"status": "booked"})
    await tool.handler(
        args,
        ToolContext(
            service=None,
            bot={},
            limits={},
            passages=OFFERED,
            gateway=gateway,
            run_id="run-1",
            step=0,
            messages=("Tue 22 Dec 15:00",),
            today=TODAY,
            latest="Tue 22 Dec 15:00",
        ),
    )
    assert gateway.calls[0]["input"] == {"slot": "s-15", "status": "booked"}
