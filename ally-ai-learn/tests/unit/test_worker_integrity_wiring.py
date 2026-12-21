"""The worker's integrity-monitor wiring: attached to the right sessions, fed the
right events, and never able to stop a session from starting."""

import asyncio
from types import SimpleNamespace

import pytest

import app.worker as worker


class FakeSession:
    """Records handlers the way AgentSession.on(...) does (usable as a decorator)."""

    def __init__(self):
        self.handlers = {}

    def on(self, name):
        def register(fn):
            self.handlers.setdefault(name, []).append(fn)
            return fn

        return register


def stub(room_name="sess-1", text_chat=False, remote_identities=()):
    w = worker.AgentWorker.__new__(worker.AgentWorker)
    remotes = {i: SimpleNamespace(identity=i) for i in remote_identities}
    w.ctx = SimpleNamespace(
        room=SimpleNamespace(name=room_name, remote_participants=remotes)
    )
    w.scenario = SimpleNamespace(
        id=7,
        is_text_chat=text_chat,
        language_config=SimpleNamespace(language_code="hi-IN"),
    )
    w.session = FakeSession()
    w.session_clock = SimpleNamespace(is_paused=False)
    return w


def test_attached_to_a_voice_session():
    w = stub()
    w._setup_integrity_monitor()
    assert w._integrity_monitor is not None
    assert set(w.session.handlers) == {
        "agent_state_changed",
        "user_state_changed",
        "conversation_item_added",
    }


@pytest.mark.parametrize("room", ["preview-1", "lab-LAB-001-x", "guide-3"])
def test_not_attached_to_non_learner_rooms(room):
    w = stub(room_name=room)
    w._setup_integrity_monitor()
    assert w._integrity_monitor is None
    assert w.session.handlers == {}


def test_not_attached_to_text_chat():
    w = stub(text_chat=True)
    w._setup_integrity_monitor()
    assert w._integrity_monitor is None


def test_kill_switch_turns_it_off(monkeypatch):
    monkeypatch.setattr(worker.settings, "INTEGRITY_MONITOR_ENABLED", False)
    w = stub()
    w._setup_integrity_monitor()
    assert w._integrity_monitor is None


def test_setup_failure_never_stops_the_session():
    w = stub()
    w.session = None  # .on(...) will raise inside setup
    w._setup_integrity_monitor()  # must not raise
    assert w._integrity_monitor is None


def _item(role, text):
    return SimpleNamespace(
        item=SimpleNamespace(role=role, content=[text], text_content=text)
    )


@pytest.mark.asyncio
async def test_events_reach_the_monitor():
    w = stub()
    w._setup_integrity_monitor()
    seen = []
    mon = w._integrity_monitor
    mon.on_agent_state = lambda s, t=None: seen.append(("agent", s))
    mon.on_user_state = lambda s, t=None: seen.append(("user", s))
    mon.on_item = lambda r, t: seen.append(("item", r))
    h = w.session.handlers
    h["agent_state_changed"][0](SimpleNamespace(new_state="speaking", created_at=1.0))
    h["user_state_changed"][0](SimpleNamespace(new_state="speaking", created_at=2.0))
    h["conversation_item_added"][0](_item("user", "hello there"))
    assert seen == [("agent", "speaking"), ("user", "speaking"), ("item", "user")]


@pytest.mark.asyncio
async def test_v2v_tester_session_is_excluded():
    w = stub(remote_identities=("v2v-tester",))
    w._setup_integrity_monitor()
    assert w._integrity_monitor._excluded() is True
    w2 = stub(remote_identities=("learner-751",))
    w2._setup_integrity_monitor()
    assert w2._integrity_monitor._excluded() is False
    await asyncio.sleep(0)
