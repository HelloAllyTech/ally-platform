"""MESH5: the fact-checker helper, the last step of the reply check."""

from __future__ import annotations

import asyncio
from typing import Any, Dict

import pytest

from app.core.agent_runtime.check import fact_check as fc

SOURCES = [{"text": "Membership fee: Rs 1,500 a month. Phone 98765 11111."}]
DRAFT = "The fee is Rs 1,200 a month. Call 98765 43210."


def _model(answer: Dict[str, Any], delay: float = 0.0):
    async def fake(**kwargs):
        if delay:
            await asyncio.sleep(delay)
        return fc.FactCheckOut(**answer), {}

    return fake


@pytest.fixture(autouse=True)
def _prompt(monkeypatch):
    monkeypatch.setattr(fc, "load_and_format", lambda *a, **k: "prompt")
    monkeypatch.setattr(
        fc, "get_backend_llm_overrides", lambda *a, **k: (None, None, None)
    )


def test_reads_indian_digits_as_their_value():
    assert fc.tokens_of("फ़ीस ₹१२०० है") == fc.tokens_of("fee 1,200")


@pytest.mark.asyncio
async def test_corrects_a_wrong_phone_and_fee_from_the_sources(monkeypatch):
    fixed = "The fee is Rs 1,500 a month. Call 98765 11111."
    monkeypatch.setattr(
        fc, "generate_structured", _model({"ok": False, "corrected_reply": fixed})
    )
    answer, outcome = await fc.fact_check(DRAFT, SOURCES)
    assert (answer, outcome) == (fixed, "corrected")


@pytest.mark.asyncio
async def test_refuses_a_correction_that_adds_a_value(monkeypatch):
    invented = "The fee is Rs 1,800 a month. Call 98765 11111."
    monkeypatch.setattr(
        fc, "generate_structured", _model({"ok": False, "corrected_reply": invented})
    )
    answer, outcome = await fc.fact_check(DRAFT, SOURCES)
    assert (answer, outcome) == (DRAFT, "refused")


@pytest.mark.asyncio
async def test_past_its_budget_the_checked_reply_goes(monkeypatch):
    monkeypatch.setattr(fc, "generate_structured", _model({"ok": True}, delay=1.0))
    answer, outcome = await fc.fact_check(DRAFT, SOURCES, budget_s=0.05)
    assert (answer, outcome) == (DRAFT, "timeout")


@pytest.mark.asyncio
async def test_skips_a_reply_with_nothing_to_check(monkeypatch):
    called = []
    monkeypatch.setattr(fc, "generate_structured", lambda **k: called.append(1))
    answer, outcome = await fc.fact_check("We'd be glad to help you.", SOURCES)
    assert (answer, outcome, called) == ("We'd be glad to help you.", "skipped", [])
    answer, outcome = await fc.fact_check(DRAFT, [])
    assert outcome == "skipped"
