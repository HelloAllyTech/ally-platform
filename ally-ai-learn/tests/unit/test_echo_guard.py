"""The client's own voice, echoed by the learner's device, must not become a turn.

Lines are invented; the shapes are from prod session d78d4047.
"""

from unittest.mock import patch

import pytest
from livekit.agents import Agent, stt

from app.core.agent.factory import GlossarySwapAgent
from app.core.livekit.echo_guard import EchoGuard

REPLY = "I keep dropping the ball at work and my manager has noticed it too."


class _Clock:
    def __init__(self):
        self.now = 100.0

    def __call__(self):
        return self.now


@pytest.fixture
def clock():
    return _Clock()


@pytest.fixture
def guard(clock):
    guard = EchoGuard(clock)
    guard.note_clip(REPLY)
    guard.on_agent_state("speaking")
    return guard


def _final(guard, text):
    return guard.filter(text, is_final=True).text


# ---- echo is removed ----


def test_echo_while_the_client_speaks_is_removed(guard):
    guard.on_user_state("speaking")
    result = guard.filter(
        "I keep dropping the ball at work, and my manager", is_final=True
    )
    assert result.text == ""
    assert result.is_echo


def test_echo_whose_transcript_lands_after_the_client_stops_is_removed(guard, clock):
    guard.on_user_state("speaking")
    guard.on_agent_state("listening")
    clock.now += 0.5
    guard.on_user_state("listening")
    clock.now += 1.0
    assert _final(guard, "my manager has noticed it too") == ""


def test_echo_too_quiet_for_the_vad_is_removed(guard, clock):
    guard.on_agent_state("listening")
    clock.now += 1.0
    assert _final(guard, "my manager has noticed it too") == ""


def test_the_learners_own_words_around_an_echo_are_kept(guard):
    guard.on_user_state("speaking")
    heard = "Can you tell me more? I keep dropping the ball at work and my manager"
    assert _final(guard, heard) == "Can you tell me more?"


def test_hindi_echo_survives_stt_spelling_differences(guard):
    guard.note_clip("मैं हमेशा सोचता हूँ कि ज़रूर कुछ गड़बड़ होगी।")
    assert _final(guard, "हमेशा सोचता हूं कि जरूर कुछ गडबड होगी") == ""


def test_audio_tags_in_the_reply_do_not_break_the_match(guard):
    guard.note_clip("Nobody asks me [sighs] how the night shift went.")
    assert _final(guard, "nobody asks me how the night shift went") == ""


def test_words_split_across_stream_chunks_match(guard):
    utterance = guard.start_utterance()
    for chunk in ("The bus was la", "te and every", "one stared at me"):
        guard.add_text(utterance, chunk)
    assert _final(guard, "the bus was late and everyone stared at me") == ""


def test_short_fragments_are_echo_only_once_the_session_has_echoed(guard):
    assert _final(guard, "my manager") == "my manager"
    assert _final(guard, "I keep dropping the ball at work") == ""
    assert _final(guard, "my manager") == ""


def test_an_interim_of_only_the_clients_words_is_held_back(guard):
    # Two words are enough for LiveKit to cut the client off.
    assert guard.filter("I keep", is_final=False).text == ""


# ---- the learner is not ----


def test_mirroring_after_the_client_finishes_is_untouched(guard, clock):
    guard.on_agent_state("listening")
    clock.now += 1.2
    guard.on_user_state("speaking")
    clock.now += 2.0
    guard.on_user_state("listening")
    heard = "You keep dropping the ball at work and my manager has noticed it too"
    assert _final(guard, heard) == heard


@pytest.mark.parametrize(
    "heard",
    [
        "Hold on, let me stop you there.",
        "It sounds like work has been really hard.",
        "What did your manager say about the ball you dropped?",
        "Okay.",
        "",
    ],
)
def test_a_real_interruption_is_untouched(guard, heard):
    guard.on_user_state("speaking")
    assert _final(guard, heard) == heard


# ---- wired into the agent's nodes ----


def _event(kind, text):
    return stt.SpeechEvent(
        type=kind, alternatives=[stt.SpeechData(language="en-IN", text=text)]
    )


INTERIM = stt.SpeechEventType.INTERIM_TRANSCRIPT
FINAL = stt.SpeechEventType.FINAL_TRANSCRIPT


async def _transcribe(guard, *events):
    async def fake_default(self, audio, model_settings):
        for event in events:
            yield event

    agent = GlossarySwapAgent(
        instructions="", swap_table={}, room_name="room-1", echo_guard=guard
    )
    with patch.object(Agent.default, "stt_node", fake_default):
        return [
            (e.type, e.alternatives[0].text if e.alternatives else None)
            async for e in agent.stt_node(None, None)
        ]


async def test_stt_node_drops_echo_and_passes_the_learner_and_other_events(guard):
    usage = stt.SpeechEvent(type=stt.SpeechEventType.RECOGNITION_USAGE)
    out = await _transcribe(
        guard,
        _event(INTERIM, "I keep"),
        _event(FINAL, "I keep dropping the ball at work"),
        usage,
        _event(FINAL, "What happened next?"),
    )
    assert out == [(usage.type, None), (FINAL, "What happened next?")]


async def test_stt_node_clears_an_interim_it_had_already_passed_on(guard):
    out = await _transcribe(
        guard,
        _event(INTERIM, "eye keep"),
        _event(FINAL, "I keep dropping the ball at work"),
    )
    assert out == [(INTERIM, "eye keep"), (INTERIM, "")]


async def test_stt_node_passes_everything_on_when_the_guard_is_off_or_fails(guard):
    echo = _event(FINAL, REPLY)
    assert await _transcribe(None, echo) == [(FINAL, REPLY)]
    with patch.object(guard, "filter", side_effect=RuntimeError):
        assert await _transcribe(guard, echo) == [(FINAL, REPLY)]


async def test_tts_node_notes_every_spoken_line(clock):
    guard = EchoGuard(clock)
    agent = GlossarySwapAgent(
        instructions="", swap_table={}, room_name="room-1", echo_guard=guard
    )

    async def fake_default(self, text, model_settings):
        async for chunk in text:
            yield chunk

    async def reply():
        yield "I keep dropping the "
        yield "ball at work."

    with patch.object(Agent.default, "tts_node", fake_default):
        spoken = [frame async for frame in agent.tts_node(reply(), None)]
    assert spoken == ["I keep dropping the ", "ball at work."]
    guard.on_agent_state("speaking")
    assert _final(guard, "keep dropping the ball at work") == ""
