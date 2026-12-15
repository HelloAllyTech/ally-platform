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


async def test_only_coach_notes_and_pause_resume_reach_a_counselor():
    published, spawner = Published(), Spawner()
    log = _counselor_log(published, spawner)
    # Every kind of entry the worker emits today, staff-only ones included.
    log.emit("session", "voice", "The chosen voice failed", {"name": "Meera"})
    log.emit("actor", "fallback", "Fell back", {"reason": "slow", "line": "..."})
    log.emit("actor", "repeat_limit", "Asked to repeat", {"asked": 3})
    log.emit("director", "curveball", "Bring up the exam", {"curveball": "exam"})
    log.emit("stage", "latency", "Replied in 1.2s", {"seconds": 1.2})
    log.emit("mind", "state", "Start", {"trust": 0.1})
    log.emit("observer", "label", "Reflection", {"behaviour": "MS-02.B1"})
    log.emit("coach", "debug", "Thinking about a note", {"why": "x"})
    log.emit("coach", "note", "Try a reflection", {"turn": 2, "behaviour": "MS-02.B1"})
    log.emit("session", "paused", "The call was paused.", {"t": 4.0, "extra": 1})
    await spawner.drain()

    assert [(m["agent"], m["kind"]) for m in published.messages] == [
        ("coach", "note"),
        ("session", "paused"),
    ]
    note, paused = published.messages
    assert note["data"] == {"turn": 2}
    assert paused["data"] == {"t": 4.0}
    assert "ingredient" not in note


async def test_every_message_a_counselor_log_publishes_is_in_the_allowlist():
    """Whatever the log is asked to send, what leaves it in a counselor room is
    exactly counselor_view of it: a new message type or activity kind stays
    staff-only until it is allowlisted on purpose."""
    published, spawner = Published(), Spawner()
    log = _counselor_log(published, spawner)
    log.hello(
        {"id": "r", "title": "T", "cast": [{"name": "mind"}], "budgets": {}},
        "en",
        brief="B",
        voice={"name": "Meera", "provider": "x", "source": "override"},
        coach={"enabled": True, "maxNotes": 10},
    )
    log.emit("mind", "appraisal", "inner")
    log.emit("coach", "note", "n", {"turn": 1})
    log.report({"learnerTurns": 1, "focus": [], "trust": 0.3})
    log._send({"type": "inner", "secret": True})
    await spawner.drain()
    for message in published.messages:
        assert counselor_view(message) == message
    assert all(m.get("type") != "inner" for m in published.messages)


def test_nothing_publishes_to_the_room_except_the_activity_log():
    """The only data path to a Lab room is LabSession._publish, which only the
    ActivityLog calls (through its counselor filter). A new publish_data call
    anywhere in the Lab, its ingredients or its roleplays fails this test, so it
    cannot bypass the allowlist by accident."""
    import pathlib
    import re

    root = pathlib.Path(__file__).resolve().parents[3] / "app"
    found = []
    for folder in ("core/roleplay_lab", "ingredients", "roleplays"):
        for path in (root / folder).rglob("*.py"):
            text = path.read_text(encoding="utf-8")
            for match in re.finditer(r"publish_data\(|send_text\(|stream_text\(", text):
                found.append(f"{path.relative_to(root)}:{match.group(0)}")
    assert found == ["core/roleplay_lab/session.py:publish_data("]

    session_py = (root / "core/roleplay_lab/session.py").read_text(encoding="utf-8")
    uses = [line.strip() for line in session_py.splitlines() if "self._publish" in line]
    # Defined once, and handed only to the ActivityLog.
    assert uses and all(
        line.startswith("async def _publish") or "ActivityLog(self._publish" in line
        for line in uses
    ), uses
