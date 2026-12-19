"""A Lab session from dispatch to the learner leaving, with no real room."""

import asyncio
import json
import types
from typing import Any, Callable, Dict, List

import pytest
from langchain_core.messages import SystemMessage

from app.core.llm_usage.tasks import LLMTask
from app.core.roleplay_lab import session as session_mod
from app.core.roleplay_lab.activity import ACTIVITY_TOPIC
from app.core.roleplay_lab.contract import (
    Budgets,
    CastMember,
    FocusSkill,
    Roleplay,
    RoleplayManifest,
)
from app.core.roleplay_lab.dispatch import LabDispatch
from app.core.roleplay_lab.session import CodeOwnedLLM, LabSession, run_lab_session
from app.core.roleplay_lab.speech import VoiceSpec


class Emitter:
    """``on(event)`` as a decorator or with a callback, like LiveKit's."""

    def __init__(self) -> None:
        self.handlers: Dict[str, List[Callable[..., Any]]] = {}

    def on(self, event: str, callback: Callable[..., Any] = None):
        def register(fn):
            self.handlers.setdefault(event, []).append(fn)
            return fn

        return register(callback) if callback is not None else register

    def fire(self, event: str, *args: Any) -> None:
        for fn in self.handlers.get(event, []):
            fn(*args)


class FakeParticipant:
    def __init__(self) -> None:
        self.packets: List[Dict[str, Any]] = []

    async def publish_data(self, payload, *, reliable, topic):
        self.packets.append(
            {"data": json.loads(payload), "reliable": reliable, "topic": topic}
        )


class FakeRoom(Emitter):
    def __init__(self, name: str = "lab-test-roleplay-1a2b") -> None:
        super().__init__()
        self.name = name
        self.local_participant = FakeParticipant()


class FakeCtx:
    def __init__(self, *, learner_joins: bool = True) -> None:
        self.room = FakeRoom()
        self.proc = types.SimpleNamespace(userdata={"vad": "vad"})
        self.connected = False
        self.shutdowns: List[str] = []
        self._learner_joins = learner_joins

    async def connect(self) -> None:
        self.connected = True

    async def wait_for_participant(self) -> Any:
        if not self._learner_joins:
            await asyncio.Event().wait()
        return types.SimpleNamespace(identity="lab-user-1")

    def shutdown(self, reason: str = "") -> None:
        self.shutdowns.append(reason)


MANIFEST = RoleplayManifest(
    id="test-roleplay",
    code="LAB-999",
    version="1.0.0",
    title="A test",
    summary="For tests.",
    brief="A caller for tests.",
    focus=[FocusSkill(skill="MS-02")],
    languages=["en", "hi"],
    cast=[CastMember(name="Actor", role="Speaks.", lane="hot")],
    budgets=Budgets(
        first_audio_p95_s=2.0, model_calls_per_learner_turn=1, cost_per_minute_usd=0.05
    ),
)


def _roleplay(on_run: Callable[[LabSession], Any]):
    class _Test(Roleplay):
        manifest = MANIFEST
        runs: List[LabSession] = []

        async def run(self, lab):
            type(self).runs.append(lab)
            result = on_run(lab)
            if asyncio.iscoroutine(result):
                await result

    return _Test


DISPATCH = LabDispatch(kind="roleplay_lab", roleplayId="test-roleplay", language="hi")


async def _run(ctx, roleplay_cls, **kwargs):
    return await run_lab_session(ctx, DISPATCH, load=lambda _id: roleplay_cls, **kwargs)


async def _settle():
    for _ in range(5):
        await asyncio.sleep(0)


async def test_an_unknown_roleplay_ends_the_job_without_joining():
    ctx = FakeCtx()
    await run_lab_session(ctx, DISPATCH, load=lambda _id: None)
    assert ctx.shutdowns == ["roleplay_lab_unknown"]
    assert not ctx.connected


async def test_nobody_joining_ends_the_job():
    ctx = FakeCtx(learner_joins=False)
    roleplay = _roleplay(lambda lab: None)
    await _run(ctx, roleplay, learner_timeout_s=0.01)
    assert ctx.shutdowns == ["roleplay_lab_no_learner"]
    assert roleplay.runs == []


async def test_the_roleplay_runs_until_it_finishes():
    ctx = FakeCtx()
    roleplay = _roleplay(lambda lab: lab.finish("done_by_roleplay"))
    await _run(ctx, roleplay)

    (lab,) = roleplay.runs
    assert lab.language == "hi"  # the dispatch asked for a language it speaks
    assert lab.language_code == "hi-IN"
    assert ctx.shutdowns == ["done_by_roleplay"]
    await _settle()
    (hello,) = ctx.room.local_participant.packets
    assert hello["topic"] == ACTIVITY_TOPIC and hello["reliable"] is True
    assert hello["data"]["type"] == "hello"
    assert hello["data"]["roleplay"]["id"] == "test-roleplay"


async def test_the_room_closing_ends_the_session():
    ctx = FakeCtx()
    roleplay = _roleplay(lambda lab: None)
    task = asyncio.ensure_future(_run(ctx, roleplay))
    await _settle()
    assert not task.done()  # waiting for the learner to leave

    ctx.room.fire("disconnected", "reason")
    await asyncio.wait_for(task, 1)
    assert ctx.shutdowns == ["roleplay_lab_room_disconnected"]


async def test_a_session_ends_at_the_time_limit():
    ctx = FakeCtx()
    await _run(ctx, _roleplay(lambda lab: None), max_session_s=0.01)
    assert ctx.shutdowns == ["roleplay_lab_time_limit"]


async def test_a_roleplay_that_fails_to_start_ends_the_job_and_raises():
    ctx = FakeCtx()

    def boom(lab):
        raise RuntimeError("bad roleplay")

    with pytest.raises(RuntimeError):
        await _run(ctx, _roleplay(boom))
    assert ctx.shutdowns == ["roleplay_lab_failed"]


RUN_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7"
RECORDED = LabDispatch(
    kind="roleplay_lab", roleplayId="test-roleplay", language="en", runId=RUN_ID
)


@pytest.fixture
def sent(monkeypatch):
    """Run logs the session sent, each with the shutdowns seen at that moment."""
    calls: List[Dict[str, Any]] = []

    async def fake_send(run_id, log):
        calls.append({"run_id": run_id, "log": log})
        return True

    monkeypatch.setattr(session_mod, "send_run_log", fake_send)
    return calls


async def test_a_recorded_run_sends_its_log_before_the_job_ends(sent, monkeypatch):
    ctx = FakeCtx()

    def finish(lab):
        lab.log.emit("Mind", "appraisal", "Trust up")
        lab.finish("done_by_roleplay")

    roleplay = _roleplay(finish)
    shutdowns_when_sent: List[List[str]] = []
    real = session_mod.send_run_log

    async def spy(run_id, log):
        shutdowns_when_sent.append(list(ctx.shutdowns))
        return await real(run_id, log)

    monkeypatch.setattr(session_mod, "send_run_log", spy)
    await run_lab_session(ctx, RECORDED, load=lambda _id: roleplay)

    (call,) = sent
    assert call["run_id"] == RUN_ID
    log = call["log"]
    assert log["roleplayCode"] == "LAB-999" and log["roleplayVersion"] == "1.0.0"
    assert log["endReason"] == "done_by_roleplay"
    assert log["roomName"] == ctx.room.name
    assert [entry["text"] for entry in log["activity"]] == ["Trust up"]
    assert shutdowns_when_sent == [[]]  # sent first, then the job ends
    assert ctx.shutdowns == ["done_by_roleplay"]


async def test_an_unrecorded_run_sends_nothing(sent):
    ctx = FakeCtx()
    await _run(ctx, _roleplay(lambda lab: lab.finish("done")))
    assert sent == []


async def test_a_run_nobody_joined_is_still_recorded_with_why(sent):
    ctx = FakeCtx(learner_joins=False)
    await run_lab_session(
        ctx,
        RECORDED,
        load=lambda _id: _roleplay(lambda lab: None),
        learner_timeout_s=0.01,
    )
    assert [c["log"]["endReason"] for c in sent] == ["roleplay_lab_no_learner"]
    assert ctx.shutdowns == ["roleplay_lab_no_learner"]


async def test_a_run_that_failed_to_start_is_still_recorded_with_why(sent):
    ctx = FakeCtx()

    def boom(lab):
        raise RuntimeError("bad roleplay")

    with pytest.raises(RuntimeError):
        await run_lab_session(ctx, RECORDED, load=lambda _id: _roleplay(boom))
    assert [c["log"]["endReason"] for c in sent] == ["roleplay_lab_failed"]


async def test_saving_a_run_never_raises(monkeypatch):
    async def broken(run_id, log):
        raise RuntimeError("network")

    monkeypatch.setattr(session_mod, "send_run_log", broken)
    lab = LabSession(FakeCtx(), _roleplay(lambda lab: None)(), RECORDED)
    assert await lab.save_run() is False


def test_finish_keeps_the_first_reason():
    lab = LabSession(FakeCtx(), _roleplay(lambda lab: None)(), DISPATCH)
    lab.finish("first")
    lab.finish("second")
    assert lab.finish_reason == "first" and lab.finished.is_set()


def test_an_unspoken_language_falls_back_to_the_default():
    dispatch = LabDispatch(
        kind="roleplay_lab", roleplayId="test-roleplay", language="ta"
    )
    lab = LabSession(FakeCtx(), _roleplay(lambda lab: None)(), dispatch)
    assert lab.language == "en"


def test_models_are_labelled_by_lane(monkeypatch):
    import app.llms

    made = []
    monkeypatch.setattr(
        app.llms,
        "create_llm_client",
        lambda **kw: made.append(kw) or types.SimpleNamespace(llm_instance=None),
    )
    lab = LabSession(FakeCtx(), _roleplay(lambda lab: None)(), DISPATCH)

    hot = lab.model("actor", hot=True, temperature=0.8)
    warm = lab.model("mind", temperature=0.0, model="gpt-4o")

    assert hot.task is LLMTask.ROLEPLAY_LAB_TURN
    assert warm.task is LLMTask.ROLEPLAY_LAB_AGENT
    assert (hot.room, hot.roleplay_id, hot.agent) == (
        "lab-test-roleplay-1a2b",
        "test-roleplay",
        "actor",
    )
    assert made[0]["temperature"] == 0.8 and made[0]["language_code"] == "hi-IN"
    assert made[1]["model"] == "gpt-4o"


def test_the_placeholder_llm_is_never_called():
    with pytest.raises(RuntimeError):
        CodeOwnedLLM().chat(chat_ctx=None)


class FakeAgentSession(Emitter):
    made: List["FakeAgentSession"] = []

    def __init__(self, **kwargs: Any) -> None:
        super().__init__()
        self.kwargs = kwargs
        self.started = None
        FakeAgentSession.made.append(self)

    async def start(self, *, agent, room, room_options):
        self.started = (agent, room, room_options)


async def test_start_voice_wires_speech_metrics_and_closing(monkeypatch):
    FakeAgentSession.made.clear()
    monkeypatch.setattr(session_mod, "AgentSession", FakeAgentSession)
    monkeypatch.setattr(
        session_mod,
        "build_stt_client",
        lambda voice: types.SimpleNamespace(stt_instance=("stt", voice.language_code)),
    )
    monkeypatch.setattr(
        session_mod,
        "build_tts_client",
        lambda voice: types.SimpleNamespace(tts_instance=("tts", voice.tts_config)),
    )
    monkeypatch.setattr(
        session_mod,
        "resolve_turn_detection",
        lambda language, vad: ("eou", {"min_endpointing_delay": 0.5}),
    )
    ctx = FakeCtx()
    lab = LabSession(ctx, _roleplay(lambda lab: None)(), DISPATCH)

    session = await lab.start_voice(
        "agent", VoiceSpec(gender="female", google_speaker="Kore")
    )

    assert session is lab.session and lab.voice_metrics is not None
    assert session.kwargs["stt"] == ("stt", "hi-IN")
    tts_config = session.kwargs["tts"][1]
    assert tts_config["config"]["voice_name"] == "hi-IN-Chirp3-HD-Kore"
    assert session.kwargs["vad"] == "vad"
    assert isinstance(session.kwargs["llm"], CodeOwnedLLM)
    assert session.kwargs["turn_detection"] == "eou"
    assert session.kwargs["min_endpointing_delay"] == 0.5
    agent, room, options = session.started
    assert agent == "agent" and room is ctx.room
    assert options.close_on_disconnect is True
    assert {"metrics_collected", "user_state_changed", "agent_state_changed"} <= set(
        session.handlers
    )

    session.fire(
        "conversation_item_added",
        types.SimpleNamespace(
            item=types.SimpleNamespace(
                role="user", text_content="Hello?", interrupted=False
            )
        ),
    )
    assert [line["text"] for line in lab.transcript.lines] == ["Hello?"]

    session.fire("close", types.SimpleNamespace(reason="user_initiated", error=None))
    assert lab.finish_reason == "roleplay_lab_closed_user_initiated"


def _patch_voice(monkeypatch, tts=None):
    FakeAgentSession.made.clear()
    monkeypatch.setattr(session_mod, "AgentSession", FakeAgentSession)
    monkeypatch.setattr(
        session_mod,
        "build_stt_client",
        lambda voice: types.SimpleNamespace(stt_instance="stt"),
    )
    monkeypatch.setattr(
        session_mod,
        "build_tts_client",
        tts
        or (
            lambda voice: types.SimpleNamespace(tts_instance=("tts", voice.tts_config))
        ),
    )
    monkeypatch.setattr(
        session_mod, "resolve_turn_detection", lambda language, vad: ("eou", {})
    )


async def test_a_word_or_two_does_not_interrupt_the_character(monkeypatch):
    _patch_voice(monkeypatch)
    monkeypatch.setattr(session_mod.settings, "AGENT_MIN_INTERRUPTION_WORDS", 2)
    lab = LabSession(FakeCtx(), _roleplay(lambda lab: None)(), DISPATCH)
    session = await lab.start_voice("agent", VoiceSpec(gender="male"))
    assert session.kwargs["min_interruption_words"] == 2


CHOSEN = {
    "id": "voice-1",
    "name": "Puck (en-IN)",
    "provider": "GOOGLE",
    "config": {"voice_name": "en-IN-Chirp3-HD-Puck", "languageCode": "en-IN"},
}


async def test_a_voice_staff_chose_replaces_the_roleplays_own(monkeypatch):
    _patch_voice(monkeypatch)
    dispatch = LabDispatch(
        kind="roleplay_lab", roleplayId="test-roleplay", language="en", voice=CHOSEN
    )
    lab = LabSession(FakeCtx(), _roleplay(lambda lab: None)(), dispatch)
    session = await lab.start_voice(
        "agent", VoiceSpec(gender="female", google_speaker="Kore")
    )
    assert session.kwargs["tts"][1] == {
        "provider": "google",
        "config": {"voice_name": "en-IN-Chirp3-HD-Puck", "languageCode": "en-IN"},
    }
    assert lab.describe_voice(VoiceSpec(gender="female")) == {
        "name": "Puck (en-IN)",
        "provider": "google",
        "source": "override",
    }


async def test_a_chosen_voice_that_fails_falls_back_to_the_default(monkeypatch):
    def tts(voice):
        if voice.tts_config["config"].get("voice_name") == "broken":
            raise RuntimeError("unknown voice")
        return types.SimpleNamespace(tts_instance=("tts", voice.tts_config))

    _patch_voice(monkeypatch, tts)
    choice = {"provider": "google", "config": {"voice_name": "broken"}}
    dispatch = LabDispatch(
        kind="roleplay_lab", roleplayId="test-roleplay", language="en", voice=choice
    )
    lab = LabSession(FakeCtx(), _roleplay(lambda lab: None)(), dispatch)
    session = await lab.start_voice(
        "agent", VoiceSpec(gender="female", google_speaker="Kore")
    )
    assert session.kwargs["tts"][1]["config"]["voice_name"] == "en-IN-Chirp3-HD-Kore"
    assert lab.voice_source == "default"
    assert [(e["agent"], e["kind"]) for e in lab.log.entries] == [("session", "voice")]


async def test_the_hello_gives_the_brief_the_voice_and_the_coach():
    ctx = FakeCtx()
    roleplay = _roleplay(lambda lab: lab.finish("done"))
    roleplay.VOICE = VoiceSpec(gender="female", google_speaker="Kore")
    await _run(ctx, roleplay)
    await _settle()
    (hello,) = ctx.room.local_participant.packets
    data = hello["data"]
    assert data["brief"] == "A caller for tests." == data["roleplay"]["brief"]
    assert data["voice"] == {
        "name": "hi-IN-Chirp3-HD-Kore",
        "provider": "google",
        "source": "default",
    }
    assert data["coach"] == {"enabled": True, "maxNotes": 10}


async def test_a_roleplay_with_no_voice_says_so():
    ctx = FakeCtx()
    await _run(ctx, _roleplay(lambda lab: lab.finish("done")))
    await _settle()
    (hello,) = ctx.room.local_participant.packets
    assert hello["data"]["voice"] is None


# -- the Lab tab's controls ------------------------------------------------------


class FakeInput:
    def __init__(self) -> None:
        self.audio: List[bool] = []

    def set_audio_enabled(self, enabled: bool) -> None:
        self.audio.append(enabled)


class FakeLiveSession:
    def __init__(self) -> None:
        self.input = FakeInput()
        self.interrupted: List[bool] = []
        self.cleared = 0

    def interrupt(self, *, force: bool = False):
        self.interrupted.append(force)
        future = asyncio.get_running_loop().create_future()
        future.set_exception(RuntimeError("nothing to interrupt"))
        return future

    def clear_user_turn(self) -> None:
        self.cleared += 1


def _packet(message: Any, topic: str = ACTIVITY_TOPIC):
    data = message if isinstance(message, bytes) else json.dumps(message).encode()
    return types.SimpleNamespace(data=data, topic=topic)


def _controlled_lab():
    lab = LabSession(FakeCtx(), _roleplay(lambda lab: None)(), DISPATCH)
    lab.session = FakeLiveSession()
    return lab


def _kinds(lab):
    return [(e["agent"], e["kind"]) for e in lab.log.entries]


async def test_pause_freezes_the_call_and_resume_carries_on():
    lab = _controlled_lab()
    lab.on_data_received(_packet({"type": "control", "action": "pause"}))
    await _settle()
    assert lab.paused is True
    assert lab.session.interrupted == [True] and lab.session.cleared == 1
    assert lab.session.input.audio == [False]
    lab.on_data_received(_packet({"type": "control", "action": "pause"}))  # again
    assert lab.session.interrupted == [True]

    lab.on_data_received(_packet({"type": "control", "action": "resume"}))
    assert lab.paused is False and lab.session.input.audio == [False, True]
    assert _kinds(lab) == [("session", "paused"), ("session", "resumed")]
    paused, resumed = lab.log.entries
    assert set(paused["data"]) == {"t"} and resumed["data"]["t"] >= paused["data"]["t"]


async def test_pause_works_before_the_voice_has_started():
    lab = LabSession(FakeCtx(), _roleplay(lambda lab: None)(), DISPATCH)
    lab.pause()
    assert lab.paused and _kinds(lab) == [("session", "paused")]


def test_the_coach_can_be_hidden_and_shown():
    lab = _controlled_lab()
    lab.on_data_received(
        _packet({"type": "control", "action": "coach", "enabled": False})
    )
    assert lab.coach_enabled is False
    lab.on_data_received(
        _packet({"type": "control", "action": "coach", "enabled": True})
    )
    assert lab.coach_enabled is True


@pytest.mark.parametrize(
    "packet",
    [
        _packet({"type": "control", "action": "pause"}, topic="lk.chat"),
        _packet(b"not json"),
        _packet(b"\xff\xfe"),
        _packet(["control", "pause"]),
        _packet({"type": "hello", "action": "pause"}),
        _packet({"type": "control", "action": "stop"}),
        _packet({"type": "control", "action": "coach", "enabled": "false"}),
        _packet({"type": "control", "action": "pause", "pad": "x" * 2000}),
        types.SimpleNamespace(data=None, topic=ACTIVITY_TOPIC),
        object(),
    ],
)
def test_a_packet_that_is_not_a_control_is_ignored(packet):
    lab = _controlled_lab()
    lab.on_data_received(packet)
    assert lab.paused is False and lab.coach_enabled is True
    assert lab.log.entries == []


async def test_the_clock_stops_while_the_call_is_paused():
    lab = _controlled_lab()
    clock = asyncio.ensure_future(lab.run_clock(0.2))
    await asyncio.sleep(0.05)
    lab.pause()
    await asyncio.sleep(0.4)  # longer than the whole limit
    assert not clock.done()
    lab.resume()
    await asyncio.wait_for(clock, 1.0)  # what was left, about 0.15 s
    assert lab.finish_reason == "roleplay_lab_time_limit"


async def test_the_clock_ends_with_the_session_even_while_paused():
    lab = _controlled_lab()
    clock = asyncio.ensure_future(lab.run_clock(10))
    lab.pause()
    await _settle()
    lab.finish("roleplay_lab_room_disconnected")
    await asyncio.wait_for(clock, 1.0)
    assert lab.finish_reason == "roleplay_lab_room_disconnected"


async def test_the_session_listens_for_controls_from_the_tab():
    ctx = FakeCtx()
    labs: List[LabSession] = []
    task = asyncio.ensure_future(_run(ctx, _roleplay(labs.append)))
    await _settle()
    ctx.room.fire("data_received", _packet({"type": "control", "action": "pause"}))
    assert labs[0].paused is True
    labs[0].finish("done")
    await asyncio.wait_for(task, 1)


class TagActor:
    """What start_voice needs of an agent for audio tags."""

    def messages(self, chat_ctx):
        return [SystemMessage(content="You are Meera.")]

    async def llm_node(self, chat_ctx, tools, model_settings):
        yield "[sighs] Okay."


async def test_a_tag_capable_voice_gets_the_guidance_and_keeps_its_tags(monkeypatch):
    _patch_voice(
        monkeypatch,
        lambda voice: types.SimpleNamespace(
            tts_instance="tts", supports_text_enhancement=lambda: True
        ),
    )
    lab = LabSession(FakeCtx(), _roleplay(lambda lab: None)(), DISPATCH)
    agent = TagActor()
    await lab.start_voice(agent, VoiceSpec(gender="male"))
    assert "[sighs]" in agent.messages(None)[0].content
    assert [p async for p in agent.llm_node(None, [], None)] == ["[sighs] Okay."]


async def test_any_other_voice_gets_no_guidance_and_loses_brackets(monkeypatch):
    _patch_voice(monkeypatch)
    lab = LabSession(FakeCtx(), _roleplay(lambda lab: None)(), DISPATCH)
    agent = TagActor()
    await lab.start_voice(agent, VoiceSpec(gender="male"))
    assert agent.messages(None)[0].content == "You are Meera."
    assert "".join([p async for p in agent.llm_node(None, [], None)]).strip() == (
        "Okay."
    )
