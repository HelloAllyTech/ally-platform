"""SV3-5 (E-14): "check the waiting changes, then publish" ran check_changes and
then refused the publishing; the check's own lines were dropped, so a check could
start (Ally's money) with nothing said. They now come before the refusal."""

from __future__ import annotations

import uuid
from typing import Any, Dict

import pytest
from langgraph.checkpoint.memory import InMemorySaver

from app.core.copilot_graph.graph import build_copilot_graph, start_run
from tests.core.copilot_graph.test_approve import FakeBe
from tests.core.copilot_graph.test_understand import LookingGateway, Script, ids

pytestmark = pytest.mark.asyncio


class LiveGateway(LookingGateway):
    async def context(self) -> Dict[str, Any]:
        return {
            "bot": {"live": True},
            "actor": {"role": "owner"},
            "tools": ["read_bot", "check_changes", "roll_back", "my_releases"],
        }

    async def look(self, tool, args):
        if tool == "check_changes":
            return {
                "ok": True,
                "started": True,
                "items": [
                    {"text_id": "BD-12", "values": {"bot": "Sakhi"}},
                    {"text_id": "BD-17", "values": {"left": 2}},
                ],
            }
        return await super().look(tool, args)


async def test_the_check_is_said_before_the_publish_refusal():
    graph = build_copilot_graph(InMemorySaver())
    state = await start_run(
        graph,
        thread_id=f"t-{uuid.uuid4().hex[:6]}",
        run_id="r1",
        steps=[],
        gateway=LiveGateway(FakeBe({})),
        language="hinglish",
        message="Unhe check karo, phir publish karna hai.",
        planner=Script(
            [
                {"action": "call", "tool": "check_changes", "args": {}},
                {"action": "done_planning"},
                {"action": "refuse", "reason_key": "publish"},
            ]
        ),
    )
    assert ids(state) == ["BD-12", "BD-17", "R-6"]
