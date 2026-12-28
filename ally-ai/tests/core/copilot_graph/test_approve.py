"""AF1 Part C, slice 1: the approve node (`interrupt()`), tested before anything else.

Resume, decline, a superseded card, a stale before-value, a restart between propose and
approve, a card left waiting while other messages ran, and a double Confirm. The
gateway is a fake ally-be that keeps the bot's values, hashes the before-value, refuses
a stale hash
and replays a write by its call id, as the real gateway will.
"""

from __future__ import annotations

import hashlib
import json
import os
import uuid
from typing import Any, Dict, List

import pytest
from langgraph.checkpoint.memory import InMemorySaver

from app.core.copilot_graph.gateway import Refused, StaleCard
from app.core.copilot_graph.graph import (
    answer_card,
    build_copilot_graph,
    start_run,
    waiting_interrupt,
)

pytestmark = pytest.mark.asyncio


def _hash(value: Any) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()[:16]


class FakeBe:
    """ally-be's side: the values, the cards it built, the writes it made."""

    def __init__(self, values: Dict[str, Any]):
        self.values = dict(values)
        self.cards: Dict[str, Dict[str, Any]] = {}
        self.writes: List[Dict[str, Any]] = []
        self.replies: Dict[str, Dict[str, Any]] = {}
        self.live = False
        self.creator_only = {"spending_limits"}
        self.is_creator = True


class FakeGateway:
    """One per run, like the real client (its token lives 15 minutes)."""

    def __init__(self, be: FakeBe):
        self.be = be

    async def propose(self, tool, args, *, step_id):
        field = args["field"]
        # The same permission check as Confirm: a creator-only field, asked by another.
        if field in self.be.creator_only and not self.be.is_creator:
            raise Refused(
                "only the bot's creator can change this",
                code="creator_only",
                who="Asha (who created this bot)",
                action="change the spending limits",
            )
        cid = f"card-{len(self.be.cards) + 1}"
        self.be.cards[cid] = {"field": field, "after": args["value"]}
        return {
            "confirmation_id": cid,
            "before_hash": _hash(self.be.values.get(field)),
            "label": field.capitalize(),
            "before": self.be.values.get(field),
            "after": args["value"],
        }

    async def act(self, tool, args, *, call_id, before_hash, confirmation_id):
        if call_id in self.be.replies:  # idempotency: a replay returns the first answer
            return self.be.replies[call_id]
        field = args["field"]
        if _hash(self.be.values.get(field)) != before_hash:
            raise StaleCard()
        before = self.be.values.get(field)
        self.be.values[field] = args["value"]
        self.be.writes.append(
            {"field": field, "value": args["value"], "call_id": call_id}
        )
        receipt = {
            "receipt_id": f"evt-{len(self.be.writes)}",
            "part": {"kind": "field", "key": field, "label": field.capitalize()},
            "diff": [
                {
                    "field": field,
                    "label": field.capitalize(),
                    "before": before,
                    "after": self.be.values[field],
                }
            ],
            "checks": [],
            "state": "waiting" if self.be.live else "live",
            "step_id": "",
            "call_id": call_id,
        }
        self.be.replies[call_id] = receipt
        return receipt


def step(field: str, value: Any, sid: str = "s1") -> Dict[str, Any]:
    return {
        "step_id": sid,
        "tool": "set_field",
        "args": {"field": field, "value": value},
        "target": f"field:{field}",
        "level": "change_draft",
        "status": "planned",
    }


def text_ids(state) -> List[str]:
    return [line["text_id"] for line in state.get("outward") or []]


def card(state, cid):
    return next(c for c in state["cards"] if c["confirmation_id"] == cid)


@pytest.fixture
def be():
    return FakeBe({"greeting": "Hello", "tone": "plain"})


@pytest.fixture
def graph():
    return build_copilot_graph(InMemorySaver())


def ids():
    return f"thread-{uuid.uuid4().hex[:8]}", f"run-{uuid.uuid4().hex[:8]}"


async def test_propose_pauses_on_the_card_and_writes_nothing(graph, be):
    thread, run = ids()
    state = await start_run(
        graph,
        thread_id=thread,
        run_id=run,
        steps=[step("greeting", "Namaste")],
        gateway=FakeGateway(be),
    )
    assert be.writes == []
    assert (await waiting_interrupt(graph, thread)) == {
        "confirmation_id": "card-1",
        "step_id": "s1",
        "level": "change_draft",
    }
    assert card(state, "card-1")["status"] == "waiting"
    assert text_ids(state) == ["P-4", "P-11"]


async def test_resume_with_confirm_writes_once_and_reports_from_the_receipt(graph, be):
    thread, run = ids()
    await start_run(
        graph,
        thread_id=thread,
        run_id=run,
        steps=[step("greeting", "Namaste")],
        gateway=FakeGateway(be),
    )
    state = await answer_card(
        graph,
        thread_id=thread,
        run_id="run-confirm",
        confirmation_id="card-1",
        accept=True,
        gateway=FakeGateway(be),
    )
    assert be.values["greeting"] == "Namaste"
    assert len(be.writes) == 1
    assert be.writes[0]["call_id"] == f"{thread}:{run}:s1"
    assert card(state, "card-1")["status"] == "done"
    assert state["steps"][0]["status"] == "done"
    assert state["outward"] == [
        {
            "text_id": "P-1",
            "values": {"label": "Greeting", "after": "Namaste"},
            "source": "evt-1",
        }
    ]
    assert await waiting_interrupt(graph, thread) is None


async def test_a_live_bot_says_it_waits_for_publish(graph, be):
    be.live = True
    thread, run = ids()
    await start_run(
        graph,
        thread_id=thread,
        run_id=run,
        steps=[step("greeting", "Namaste")],
        gateway=FakeGateway(be),
    )
    state = await answer_card(
        graph,
        thread_id=thread,
        run_id="r2",
        confirmation_id="card-1",
        accept=True,
        gateway=FakeGateway(be),
    )
    assert text_ids(state) == ["P-2"]


async def test_decline_writes_nothing(graph, be):
    thread, run = ids()
    await start_run(
        graph,
        thread_id=thread,
        run_id=run,
        steps=[step("greeting", "Namaste")],
        gateway=FakeGateway(be),
    )
    state = await answer_card(
        graph,
        thread_id=thread,
        run_id="r2",
        confirmation_id="card-1",
        accept=False,
        gateway=FakeGateway(be),
    )
    assert be.writes == []
    assert be.values["greeting"] == "Hello"
    assert card(state, "card-1")["status"] == "declined"
    assert state["steps"][0]["status"] == "declined"
    assert text_ids(state) == ["P-5"]
    # Pressing Confirm on it afterwards changes nothing and claims nothing.
    state = await answer_card(
        graph,
        thread_id=thread,
        run_id="r3",
        confirmation_id="card-1",
        accept=True,
        gateway=FakeGateway(be),
    )
    assert be.writes == []
    assert text_ids(state) == []


async def test_a_superseded_card_never_writes(graph, be):
    thread, _ = ids()
    await start_run(
        graph,
        thread_id=thread,
        run_id="r1",
        steps=[step("greeting", "Namaste")],
        gateway=FakeGateway(be),
    )
    # The builder changes their mind before pressing: a newer card, same target.
    state = await start_run(
        graph,
        thread_id=thread,
        run_id="r2",
        steps=[step("greeting", "Ram Ram", "s2")],
        gateway=FakeGateway(be),
    )
    assert card(state, "card-1")["status"] == "superseded"
    assert card(state, "card-2")["status"] == "waiting"

    state = await answer_card(
        graph,
        thread_id=thread,
        run_id="r3",
        confirmation_id="card-1",
        accept=True,
        gateway=FakeGateway(be),
    )
    assert be.writes == []
    assert text_ids(state) == ["C-10"]

    state = await answer_card(
        graph,
        thread_id=thread,
        run_id="r4",
        confirmation_id="card-2",
        accept=True,
        gateway=FakeGateway(be),
    )
    assert be.values["greeting"] == "Ram Ram"
    assert len(be.writes) == 1


async def test_a_stale_before_value_is_never_written_and_is_proposed_again(graph, be):
    thread, run = ids()
    await start_run(
        graph,
        thread_id=thread,
        run_id=run,
        steps=[step("greeting", "Namaste")],
        gateway=FakeGateway(be),
    )
    be.values["greeting"] = (
        "Hi from the screen"  # someone edits it on the screen meanwhile
    )

    state = await answer_card(
        graph,
        thread_id=thread,
        run_id="r2",
        confirmation_id="card-1",
        accept=True,
        gateway=FakeGateway(be),
    )
    assert be.writes == []
    assert be.values["greeting"] == "Hi from the screen"
    assert card(state, "card-1")["status"] == "stale"
    assert text_ids(state)[0] == "C-9"
    # Re-proposed with what it says now, and paused on the new card.
    assert (await waiting_interrupt(graph, thread))["confirmation_id"] == "card-2"
    assert be.cards["card-2"]["after"] == "Namaste"

    state = await answer_card(
        graph,
        thread_id=thread,
        run_id="r3",
        confirmation_id="card-2",
        accept=True,
        gateway=FakeGateway(be),
    )
    assert be.values["greeting"] == "Namaste"
    assert len(be.writes) == 1
    assert text_ids(state) == ["P-1"]


async def test_stale_twice_reports_instead_of_looping(graph, be):
    thread, run = ids()
    await start_run(
        graph,
        thread_id=thread,
        run_id=run,
        steps=[step("greeting", "Namaste")],
        gateway=FakeGateway(be),
    )
    be.values["greeting"] = "edit 1"
    await answer_card(
        graph,
        thread_id=thread,
        run_id="r2",
        confirmation_id="card-1",
        accept=True,
        gateway=FakeGateway(be),
    )
    be.values["greeting"] = "edit 2"
    state = await answer_card(
        graph,
        thread_id=thread,
        run_id="r3",
        confirmation_id="card-2",
        accept=True,
        gateway=FakeGateway(be),
    )
    assert be.writes == []
    assert state["steps"][0]["status"] == "failed"
    assert text_ids(state) == ["P-8"]
    assert await waiting_interrupt(graph, thread) is None


async def test_a_restart_between_propose_and_approve_loses_nothing(be):
    saver = InMemorySaver()  # the durable store; the graph and the client are rebuilt
    thread, run = ids()
    await start_run(
        build_copilot_graph(saver),
        thread_id=thread,
        run_id=run,
        steps=[step("greeting", "Namaste")],
        gateway=FakeGateway(be),
    )

    restarted = build_copilot_graph(saver)
    assert (await waiting_interrupt(restarted, thread))["confirmation_id"] == "card-1"
    state = await answer_card(
        restarted,
        thread_id=thread,
        run_id="after-restart",
        confirmation_id="card-1",
        accept=True,
        gateway=FakeGateway(be),
    )
    assert be.values["greeting"] == "Namaste"
    assert len(be.writes) == 1
    assert text_ids(state) == ["P-1"]


async def test_a_double_confirm_writes_once(graph, be):
    thread, run = ids()
    await start_run(
        graph,
        thread_id=thread,
        run_id=run,
        steps=[step("greeting", "Namaste")],
        gateway=FakeGateway(be),
    )
    await answer_card(
        graph,
        thread_id=thread,
        run_id="r2",
        confirmation_id="card-1",
        accept=True,
        gateway=FakeGateway(be),
    )
    state = await answer_card(
        graph,
        thread_id=thread,
        run_id="r3",
        confirmation_id="card-1",
        accept=True,
        gateway=FakeGateway(be),
    )
    assert len(be.writes) == 1
    assert text_ids(state) == []


async def test_a_card_left_waiting_can_still_be_confirmed_after_other_messages(
    graph, be
):
    thread, _ = ids()
    await start_run(
        graph,
        thread_id=thread,
        run_id="r1",
        steps=[step("greeting", "Namaste")],
        gateway=FakeGateway(be),
    )
    # A new message on something else: its own card; the greeting card stays open.
    state = await start_run(
        graph,
        thread_id=thread,
        run_id="r2",
        steps=[step("tone", "warm", "s9")],
        gateway=FakeGateway(be),
    )
    assert card(state, "card-1")["status"] == "waiting"
    assert (await waiting_interrupt(graph, thread))["confirmation_id"] == "card-2"

    await answer_card(
        graph,
        thread_id=thread,
        run_id="r3",
        confirmation_id="card-1",
        accept=True,
        gateway=FakeGateway(be),
    )
    assert be.values == {"greeting": "Namaste", "tone": "plain"}
    assert be.writes[0]["call_id"] == f"{thread}:r1:s1"

    await answer_card(
        graph,
        thread_id=thread,
        run_id="r4",
        confirmation_id="card-2",
        accept=True,
        gateway=FakeGateway(be),
    )
    assert be.values == {"greeting": "Namaste", "tone": "warm"}
    assert len(be.writes) == 2


async def test_an_unknown_card_writes_nothing(graph, be):
    thread, run = ids()
    await start_run(
        graph,
        thread_id=thread,
        run_id=run,
        steps=[step("greeting", "Namaste")],
        gateway=FakeGateway(be),
    )
    state = await answer_card(
        graph,
        thread_id=thread,
        run_id="r2",
        confirmation_id="card-999",
        accept=True,
        gateway=FakeGateway(be),
    )
    assert be.writes == []
    assert state["hooks_log"][-1]["decision"] == "unknown_card"


async def test_two_steps_each_need_their_own_card(graph, be):
    thread, run = ids()
    await start_run(
        graph,
        thread_id=thread,
        run_id=run,
        steps=[step("greeting", "Namaste", "s1"), step("tone", "warm", "s2")],
        gateway=FakeGateway(be),
    )
    await answer_card(
        graph,
        thread_id=thread,
        run_id="r2",
        confirmation_id="card-1",
        accept=True,
        gateway=FakeGateway(be),
    )
    # The first write does not carry the second: it waits on its own card.
    assert be.values == {"greeting": "Namaste", "tone": "plain"}
    assert (await waiting_interrupt(graph, thread))["confirmation_id"] == "card-2"
    await answer_card(
        graph,
        thread_id=thread,
        run_id="r3",
        confirmation_id="card-2",
        accept=True,
        gateway=FakeGateway(be),
    )
    assert be.values == {"greeting": "Namaste", "tone": "warm"}


async def test_refused_at_propose_shows_no_card(graph, be):
    """J45: an editor who didn't create the bot is never shown a limit card that
    Confirm would then refuse. The permission check answers at propose."""
    be.is_creator = False
    be.values["spending_limits"] = {"monthly": 10}
    thread, run = ids()
    state = await start_run(
        graph,
        thread_id=thread,
        run_id=run,
        steps=[step("spending_limits", {"monthly": 20})],
        gateway=FakeGateway(be),
    )
    assert be.writes == []
    assert state.get("cards") in (None, [])
    assert await waiting_interrupt(graph, thread) is None
    assert text_ids(state) == ["R-1"]
    line = state["outward"][0]
    assert line["values"]["who"].startswith("Asha")
    assert state["steps"][0]["status"] == "refused"
    assert state["hooks_log"][-1]["code"] == "creator_only"


async def test_a_refused_step_does_not_stop_the_next_one(graph, be):
    be.is_creator = False
    thread, run = ids()
    state = await start_run(
        graph,
        thread_id=thread,
        run_id=run,
        steps=[
            step("spending_limits", {"monthly": 20}, "s1"),
            step("greeting", "Namaste", "s2"),
        ],
        gateway=FakeGateway(be),
    )
    assert [c["step_id"] for c in state["cards"]] == ["s2"]
    assert (await waiting_interrupt(graph, thread))["confirmation_id"] == "card-1"
    assert text_ids(state) == ["R-1", "P-4", "P-11"]


@pytest.mark.skipif(
    not os.getenv("AGENT_RUNTIME_TEST_DB_URL"),
    reason="set AGENT_RUNTIME_TEST_DB_URL to run against a real Postgres",
)
async def test_a_restart_on_postgres_loses_nothing(be):
    """The same restart, with the checkpoints in Postgres and two connections."""
    from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

    url = os.environ["AGENT_RUNTIME_TEST_DB_URL"]
    thread, run = ids()
    async with AsyncPostgresSaver.from_conn_string(url) as saver:
        await saver.setup()
        await start_run(
            build_copilot_graph(saver),
            thread_id=thread,
            run_id=run,
            steps=[step("greeting", "Namaste")],
            gateway=FakeGateway(be),
        )
    async with AsyncPostgresSaver.from_conn_string(url) as saver:
        restarted = build_copilot_graph(saver)
        assert (await waiting_interrupt(restarted, thread))[
            "confirmation_id"
        ] == "card-1"
        await answer_card(
            restarted,
            thread_id=thread,
            run_id="after",
            confirmation_id="card-1",
            accept=True,
            gateway=FakeGateway(be),
        )
    assert be.values["greeting"] == "Namaste"
    assert len(be.writes) == 1
