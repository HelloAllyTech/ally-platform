"""One call for every behavior instruction (BATCH_BEHAVIOR_DETECTION)."""

import types
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.core.config import settings
from app.core.events.base import ChatMessage
from app.core.graph import nodes
from app.core.scenario.simulation_instructions import (
    BatchBehaviorItem,
    BatchBehaviorResultStrOp,
    ClassificationResultStrOp,
    SimulationBehaviorInstruction,
)

SAID = [ChatMessage(role="counselor", content="What was that like for you?")]


def _instructions(n=3):
    # No ids: `behavior_instruction_id` is optional, so nothing may rely on it.
    return [
        SimulationBehaviorInstruction(
            category="SHOULD_DO", behaviors=[f"behavior {i}"], score=i + 1
        )
        for i in range(n)
    ]


def _batch(*pairs):
    return BatchBehaviorResultStrOp(
        results=[BatchBehaviorItem(group_id=i, is_class=v) for i, v in pairs]
    )


def _client(*answers):
    """A client that gives `answers` in order (an exception is raised)."""

    def completion(parsed):
        choice = MagicMock()
        choice.message.parsed = parsed
        return types.SimpleNamespace(choices=[choice], model="m", usage=None)

    client = MagicMock()
    client.beta.chat.completions.parse = AsyncMock(
        side_effect=[a if isinstance(a, Exception) else completion(a) for a in answers]
    )
    return client


async def _detect(client, instructions, messages=SAID):
    with patch.object(
        SimulationBehaviorInstruction, "_get_client", return_value=client
    ):
        found = await nodes._detect_behavior_instructions(instructions, messages)
    return sorted(f.score for f in found), client.beta.chat.completions.parse


@pytest.fixture
def batching(monkeypatch):
    monkeypatch.setattr(settings, "BATCH_BEHAVIOR_DETECTION", True)


def test_off_by_default():
    assert type(settings).model_fields["BATCH_BEHAVIOR_DETECTION"].default is False


@pytest.mark.unit
async def test_off_makes_one_call_per_instruction():
    yes = ClassificationResultStrOp(is_class=True)
    scores, parse = await _detect(_client(yes, yes, yes), _instructions())
    assert scores == [1, 2, 3]
    assert parse.await_count == 3


@pytest.mark.unit
async def test_one_call_checks_them_all(batching):
    client = _client(_batch((0, True), (1, False), (2, True)))
    scores, parse = await _detect(client, _instructions())
    assert scores == [1, 3]
    assert parse.await_count == 1
    system = parse.await_args.kwargs["messages"][0]["content"]
    assert all(f'id={i}: "behavior {i}"' in system for i in range(3))


@pytest.mark.unit
async def test_a_failed_batch_falls_back_to_one_call_each(batching):
    yes, no = (ClassificationResultStrOp(is_class=v) for v in (True, False))
    client = _client(RuntimeError("boom"), yes, no, no)
    scores, parse = await _detect(client, _instructions())
    assert len(scores) == 1
    assert parse.await_count == 4


@pytest.mark.unit
async def test_an_instruction_left_out_is_checked_on_its_own(batching):
    client = _client(
        _batch((0, True), (1, False), (99, True)),
        ClassificationResultStrOp(is_class=True),
    )
    scores, parse = await _detect(client, _instructions())
    assert scores == [1, 3]
    assert parse.await_count == 2


@pytest.mark.unit
async def test_a_client_line_costs_no_call(batching):
    client = _client()
    scores, parse = await _detect(
        client, _instructions(), [ChatMessage(role="client", content="Hi")]
    )
    assert scores == []
    parse.assert_not_awaited()
