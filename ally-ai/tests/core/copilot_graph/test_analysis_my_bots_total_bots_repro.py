"""Repro: my_bots total_bots fallback counts derived date rows as bots."""

from __future__ import annotations

from typing import Any, Dict

import pytest

from app.core.copilot_graph.analysis import my_bots_outputs

pytestmark = pytest.mark.asyncio


MY_BOTS_WITHOUT_TOTAL: Dict[str, Any] = {
    "ok": True,
    "days": 30,
    "totals": {"messages": 337, "people": 90},
    "bots": [
        {
            "bot": "Sahyog Health Camps",
            "messages": 210,
            "people": 60,
            "waiting_for_person": 1,
            "left_to_do": 0,
            "last_message_at": "2026-12-20T10:00:00.000Z",
        },
        {
            "bot": "Sahyog Small Steps",
            "messages": 127,
            "people": 30,
            "waiting_for_person": 0,
            "left_to_do": 2,
            "last_message_at": None,
        },
    ],
}


async def test_my_bots_outputs_fallback_counts_bots_not_date_rows():
    out = my_bots_outputs(MY_BOTS_WITHOUT_TOTAL)

    assert out["numbers"]["total_bots"] == 2
