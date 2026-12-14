"""A counselor's room (a Lab roleplay released to counselors): the character's
inner state never reaches the counselor's device."""

import asyncio
import json

from app.core.roleplay_lab.activity import ActivityLog, counselor_view
from app.core.roleplay_lab.dispatch import parse_lab_dispatch
from app.core.roleplay_lab.session import LabSession, run_lab_session

from .fakes import Published, Spawner
from .test_session import ACTIVITY_TOPIC, MANIFEST, FakeCtx, _roleplay, _settle


def _counselor_log(published, spawner):
    ticks = iter(float(i) for i in range(10_000))
    return ActivityLog(published, spawner, clock=lambda: next(ticks), counselor=True)


def test_the_dispatch_names_its_audience():
    base = {"kind": "roleplay_lab", "roleplayId": "r"}
    assert parse_lab_dispatch(json.dumps(base)).audience == "staff"
    assert not parse_lab_dispatch(json.dumps(base)).counselor
    counselor = parse_lab_dispatch(json.dumps({**base, "audience": "counselor"}))
    assert counselor.counselor
    # Anything unexpected shows less, not more.
    odd = parse_lab_dispatch(json.dumps({**base, "audience": "admin"}))
    assert odd is not None and odd.counselor


async def test_a_counselor_gets_coach_notes_and_pauses_but_no_inner_state():
    published, spawner = Published(), Spawner()
    log = _counselor_log(published, spawner)
    log.emit("mind", "appraisal", "She feels unheard", {"trust": 0.2})
    log.emit("observer", "skill", "Reflection", {"behaviour": "MS-02.B1"})
    log.emit("director", "curveball", "Bring up the exam")
    log.emit("coach", "note", "Try reflecting her feeling", {"turn": 3})
    log.emit("session", "paused", "Paused")
    log.emit("session", "resumed", "Resumed")
    await spawner.drain()

    agents = [m["agent"] for m in published.messages]
    assert agents == ["coach", "session", "session"]
    assert "She feels unheard" not in json.dumps(published.messages)
    # The run log ally-be keeps for staff still has everything.
    assert [e["agent"] for e in log.entries][:3] == ["mind", "observer", "director"]


async def test_a_counselor_report_keeps_levels_evidence_and_safety_only():
    published, spawner = Published(), Spawner()
    log = _counselor_log(published, spawner)
    report = {
        "learnerTurns": 9,
        "focus": [{"skill": "MS-02", "level": 3}],
        "trust": 0.4,
        "stage": "guarded",
        "secretsOpened": ["debt"],
        "safety": "You asked Priya directly about their safety.",
        "safetyAsked": True,
    }
    log.report(report)
    await spawner.drain()
    (sent,) = published.messages
    assert sent == {
        "type": "report",
        "data": {
            "learnerTurns": 9,
            "focus": [{"skill": "MS-02", "level": 3}],
            "safety": "You asked Priya directly about their safety.",
            "safetyAsked": True,
        },
    }
    assert log.latest_report == report


def test_a_counselor_hello_has_no_cast_or_budgets():
    view = counselor_view(
        {
            "type": "hello",
            "roleplay": {
                "id": "r",
                "title": "T",
                "brief": "B",
                "cast": [{"name": "mind", "role": "persona"}],
                "budgets": {"first_audio_p95_s": 2},
                "ingredients": ["ING-005@1.0.0"],
            },
            "language": "en",
            "coach": {"enabled": True, "maxNotes": 10},
            "secret": "x",
        }
    )
    assert view == {
        "type": "hello",
        "language": "en",
        "coach": {"enabled": True, "maxNotes": 10},
        "roleplay": {"id": "r", "title": "T", "brief": "B"},
    }


def test_an_unknown_message_type_stays_staff_only():
    assert counselor_view({"type": "inner", "data": {}}) is None


async def test_a_staff_room_still_gets_everything():
    published, spawner = Published(), Spawner()
    ticks = iter(float(i) for i in range(10_000))
    log = ActivityLog(published, spawner, clock=lambda: next(ticks))
    log.emit("mind", "appraisal", "Felt heard")
    await spawner.drain()
    assert published.messages[0]["agent"] == "mind"


async def test_a_counselor_session_publishes_a_trimmed_hello_and_hides_the_mind():
    ctx = FakeCtx()

    def on_run(lab: LabSession):
        lab.log.emit("mind", "appraisal", "Inner thought")
        lab.log.emit("coach", "note", "A note", {"turn": 1})
        lab.finish("done")

    roleplay = _roleplay(on_run)
    dispatch = parse_lab_dispatch(
        json.dumps(
            {
                "kind": "roleplay_lab",
                "roleplayId": MANIFEST.id,
                "language": "en",
                "audience": "counselor",
            }
        )
    )
    await run_lab_session(ctx, dispatch, load=lambda _id: roleplay)
    await _settle()
    await asyncio.sleep(0)
    packets = [p["data"] for p in ctx.room.local_participant.packets]
    assert all(
        p_topic == ACTIVITY_TOPIC
        for p_topic in [p["topic"] for p in ctx.room.local_participant.packets]
    )
    hello = packets[0]
    assert hello["type"] == "hello"
    assert "cast" not in hello["roleplay"] and "budgets" not in hello["roleplay"]
    assert [p.get("agent") for p in packets[1:]] == ["coach"]
