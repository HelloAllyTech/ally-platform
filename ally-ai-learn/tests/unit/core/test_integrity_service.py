"""Unit tests for IntegrityMonitorService: what is sent, when, and what is not."""

import json

import pytest

from app.core.integrity.service import (
    IntegrityMonitorService,
    is_integrity_monitor_enabled,
)

AGENT_LINE = "I really want to do well but it just feels overwhelming sometimes"
TIDY = (
    "It is completely understandable to miss that familiar rhythm and the people "
    "who knew how you worked, and rebuilding that support takes real time."
)
RELAY = [3.1, 4.0, 3.6, 3.7, 4.4, 3.6, 3.6, 2.6, 4.0, 3.7]


class Sink:
    def __init__(self):
        self.messages = []

    async def __call__(self, payload: str):
        self.messages.append(json.loads(payload))


def make(sink, **kw):
    return IntegrityMonitorService(room_id="room-1", send=sink, **kw)


def turn(svc, t0, latency, reply=TIDY):
    svc.on_agent_state("speaking", t0)
    svc.on_item("assistant", AGENT_LINE)
    svc.on_agent_state("listening", t0 + 5)
    svc.on_user_state("speaking", t0 + 5 + latency)
    svc.on_item("user", reply)
    return t0 + 5 + latency + 8


async def drain(svc):
    import asyncio

    await asyncio.gather(*list(svc._tasks), return_exceptions=True)


@pytest.mark.asyncio
async def test_flag_is_sent_once_mid_session_then_final_at_close():
    sink = Sink()
    svc = make(sink)
    t = 0.0
    for lat in RELAY:
        t = turn(svc, t, lat)
    turn(svc, t, 3.5, reply="You have reached your daily limit for voice today.")
    await drain(svc)
    flagged = [m for m in sink.messages if not m["data"]["integrity_report"]["final"]]
    assert len(flagged) == 1
    assert flagged[0]["message_type"] == "integrity_report"
    assert flagged[0]["data"]["integrity_report"]["level"] == "flagged"

    await svc.aclose()
    finals = [m for m in sink.messages if m["data"]["integrity_report"]["final"]]
    assert len(finals) == 1
    rep = finals[0]["data"]["integrity_report"]
    assert rep["level"] == "flagged" and rep["score"] >= 90
    assert rep["seq"] > flagged[0]["data"]["integrity_report"]["seq"]
    assert any(s["name"] == "reply_latency_regular" for s in rep["signals"])


@pytest.mark.asyncio
async def test_clear_session_sends_only_a_final_report():
    sink = Sink()
    svc = make(sink)
    t = 0.0
    for lat in [0.7, 1.1, 0.5, 3.8, 0.9, 2.2]:
        t = turn(svc, t, lat, reply="So so I think, um, it is... hard")
    await drain(svc)
    assert sink.messages == []
    await svc.aclose()
    assert len(sink.messages) == 1
    rep = sink.messages[0]["data"]["integrity_report"]
    assert rep["final"] is True and rep["level"] == "clear"


@pytest.mark.asyncio
async def test_no_learner_speech_sends_nothing():
    sink = Sink()
    svc = make(sink)
    svc.on_agent_state("speaking", 0.0)
    svc.on_item("assistant", AGENT_LINE)
    await svc.aclose()
    assert sink.messages == []


@pytest.mark.asyncio
async def test_close_is_idempotent():
    sink = Sink()
    svc = make(sink)
    turn(svc, 0.0, 3.0)
    await svc.aclose()
    await svc.aclose()
    assert len([m for m in sink.messages]) == 1


@pytest.mark.asyncio
async def test_excluded_sessions_are_not_assessed():
    sink = Sink()
    svc = make(sink, is_excluded=lambda: True)  # e.g. the automated voice tester
    t = 0.0
    for lat in RELAY:
        t = turn(svc, t, lat)
    await svc.aclose()
    assert sink.messages == []


@pytest.mark.asyncio
async def test_paused_call_has_no_latency_to_read():
    sink = Sink()
    paused = {"v": True}
    svc = make(sink, is_paused=lambda: paused["v"])
    t = 0.0
    for lat in RELAY:
        t = turn(svc, t, lat)
    assert svc._detector._latencies == []
    paused["v"] = False
    turn(svc, t, 3.0)
    assert len(svc._detector._latencies) == 1


@pytest.mark.asyncio
async def test_a_failing_sender_never_raises_into_the_session():
    async def boom(_payload):
        raise RuntimeError("queue down")

    svc = IntegrityMonitorService(room_id="room-1", send=boom)
    t = 0.0
    for lat in RELAY:
        t = turn(svc, t, lat)  # flag send fails in the background
    await drain(svc)
    await svc.aclose()  # and so does the final one — still no exception


def test_bad_inputs_never_raise():
    svc = IntegrityMonitorService(room_id="r", send=Sink())
    svc.on_agent_state(None)
    svc.on_user_state(None)
    svc.on_item(None, None)
    svc.on_item("user", None)


def test_which_sessions_are_monitored():
    assert is_integrity_monitor_enabled("sess-abc")
    assert not is_integrity_monitor_enabled("preview-123")
    assert not is_integrity_monitor_enabled("lab-LAB-001-x")
    assert not is_integrity_monitor_enabled("guide-9")
    assert not is_integrity_monitor_enabled("sess-abc", is_text_chat=True)


@pytest.mark.asyncio
async def test_a_flag_outranks_an_earlier_higher_scoring_watch():
    sink = Sink()
    svc = make(sink)
    t = 0.0
    for lat in [3.5] * 10:
        t = turn(svc, t, lat)
    # The timing evidence fades, then two kinds of cue arrive.
    for lat in [0.5, 9.0, 1.0, 12.0, 0.7, 15.0]:
        t = turn(svc, t, lat, reply="So so I think, um, it is... hard " * 3)
    svc.on_item("user", "Gentle encouragement.")
    svc.on_item("user", "You could say something like, I am here.")
    await drain(svc)
    await svc.aclose()
    levels = [m["data"]["integrity_report"]["level"] for m in sink.messages]
    assert levels == ["flagged", "flagged"]
