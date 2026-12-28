"""set_exact_answer is built in code over a fresh read (AF1 slice 6)."""

import pytest

from app.core.copilot_graph.understand import ToolArgs, _exact_answer_step


class FakeGateway:
    def __init__(self, value):
        self.value = value

    async def look(self, tool, args):
        return {"ok": True, "field": "exactAnswers", "value": self.value}


OLD = {
    "id": "a1",
    "question": "Is it free?",
    "wordings": [],
    "answers": {"en": "Yes."},
    "on": True,
}


@pytest.mark.asyncio
async def test_adds_one_entry_and_keeps_the_rest():
    reads = []
    items = await _exact_answer_step(
        FakeGateway([OLD]),
        ToolArgs(question="Is it confidential?", answer_en="Yes, it stays private."),
        "en",
        reads,
    )
    assert items[0] == OLD
    assert items[1]["question"] == "Is it confidential?"
    assert items[1]["answers"] == {"en": "Yes, it stays private."}
    assert items[1]["on"] is True and items[1]["id"]
    assert len(reads) == 1


@pytest.mark.asyncio
async def test_replaces_by_question_and_keeps_hindi_beside_english():
    items = await _exact_answer_step(
        FakeGateway([OLD]),
        ToolArgs(question="is it free", answer_en="No, ₹200.", answer="नहीं, ₹200।"),
        "hi",
        [],
    )
    assert len(items) == 1
    assert items[0]["answers"] == {"en": "No, ₹200.", "hi": "नहीं, ₹200।"}


@pytest.mark.asyncio
async def test_needs_a_question_and_an_answer():
    assert (
        await _exact_answer_step(FakeGateway([]), ToolArgs(question="Q"), "en", [])
        is None
    )
