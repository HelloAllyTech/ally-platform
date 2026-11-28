"""UX2 (P5): an owner's answer turned into list entries, shown before saving."""

import asyncio
from unittest.mock import patch

from app.core.builder import tasks
from app.schemas.builder import RowsRequest
from tests.core.builder.fakes import TASKS, FakeLLM

MEERA = (
    "Tue Thu Sat mornings at the desk, kitchen every day 10:30 to 2:30, "
    "pickups on weekends"
)

REQUEST = RowsRequest(
    list_name="Volunteer shifts",
    fields=[
        {"key": "name", "label": "Name", "type": "text"},
        {"key": "starts_at", "label": "Time", "type": "datetime"},
        {"key": "place", "label": "Place", "type": "text"},
        {
            "key": "kind",
            "label": "Kind",
            "type": "choice",
            "options": ["Desk", "Kitchen"],
        },
    ],
    text=MEERA,
    today="2026-11-29 (Sunday)",
)


def _run(output):
    fake = FakeLLM(RowsOut=[output])
    with patch(f"{TASKS}.generate_structured", fake):
        return asyncio.run(tasks.rows(REQUEST)), fake


def _row(**values):
    return {"values": [{"key": k, "value": v} for k, v in values.items()]}


def test_keeps_the_lists_own_details_and_valid_choices():
    result, fake = _run(
        {
            "rows": [
                {
                    **_row(
                        name="Front desk", starts_at="2026-12-01 09:00", kind="desk"
                    ),
                    "time_guessed": True,
                },
                _row(name="Kitchen", starts_at="2026-11-30 10:30", colour="red"),
                _row(name="Pickups", kind="Driver"),
                _row(),
            ],
            "leftover": "",
        }
    )
    assert [r.values for r in result.rows] == [
        {"name": "Front desk", "starts_at": "2026-12-01 09:00", "kind": "Desk"},
        {"name": "Kitchen", "starts_at": "2026-11-30 10:30"},
        {"name": "Pickups"},
    ]
    assert result.rows[0].time_guessed is True
    assert "Tue Thu Sat mornings" in fake.prompts()[0]
    assert "Volunteer shifts" in fake.prompts()[0]


def test_at_most_thirty_entries_and_leftover_kept():
    result, _ = _run(
        {
            "rows": [_row(name=f"Shift {i}") for i in range(40)],
            "leftover": "  pickups   on weekends ",
        }
    )
    assert len(result.rows) == 30
    assert result.leftover == "pickups on weekends"
