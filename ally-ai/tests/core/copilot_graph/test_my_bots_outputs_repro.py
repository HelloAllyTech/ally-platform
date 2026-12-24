"""Repro: my_bots_outputs should not count auxiliary date rows as bots."""

from __future__ import annotations

from typing import Any, Dict

import pytest

from app.core.copilot_graph.analysis import my_bots_outputs

pytestmark = pytest.mark.asyncio


async def test_my_bots_outputs_fallback_total_bots_counts_only_bot_dicts():
    result: Dict[str, Any] = {
        "ok": True,
        "bots": [
            {
                "bot": "Sahyog Health Camps",
                "messages": 210,
                "people": 60,
                "last_message_at": "2026-12-20T10:00:00.000Z",
            },
            {
                "bot": "Sahyog Small Steps",
                "messages": 127,
                "people": 30,
                "last_message_at": None,
            },
        ],
    }

    out = my_bots_outputs(result)

    assert out["numbers"]["total_bots"] == 2
