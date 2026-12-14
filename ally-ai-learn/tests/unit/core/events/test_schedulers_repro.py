import asyncio
from unittest.mock import AsyncMock, MagicMock

import pytest
from livekit import rtc
from pydantic import BaseModel

from app.core.constants import ConditionOperator, DetectionType
from app.core.events.base import BaseEvent
from app.core.events.schedulers import TimeEventScheduler


class EventData(BaseModel):
    time: float
    condition: ConditionOperator


class MockEvent(BaseEvent):
    async def detect_event(self, conversations):
        return True


@pytest.fixture
def scheduler():
    return TimeEventScheduler()


@pytest.mark.asyncio
async def test_time_trigger_updates_graph_without_invalid_as_node_boolean(
    scheduler: TimeEventScheduler,
):
    event_id = "test_event_gt"
    mock_event_notifier = AsyncMock(return_value=(set(), 5, {"some_data"}))
    mock_get_live_score = MagicMock(return_value=100)
    mock_room = MagicMock(spec=rtc.Room)
    mock_agent_graph = MagicMock()

    event = MockEvent(
        event_id=event_id,
        detection_type=DetectionType.TIME,
        data=EventData(time=0.01, condition=ConditionOperator.GT),
    )

    event_registry = {}

    await scheduler.start_time_event_schedulers(
        events=[event],
        event_registry=event_registry,
        event_notifier=mock_event_notifier,
        get_live_score=mock_get_live_score,
        room=mock_room,
        agent_graph=mock_agent_graph,
        thread_id="test_thread",
    )

    await asyncio.sleep(0.1)

    mock_agent_graph.update_state.assert_called_once_with(
        {"configurable": {"thread_id": "test_thread"}},
        values={
            "branching_and_feedback_data": {"some_data"},
            "additional_score": 5,
        },
    )

    await scheduler.cancel_all()
