"""Model calls and speech usage are recorded per roleplay and agent."""

import types

import pytest
from langchain_core.messages import AIMessageChunk
from pydantic import BaseModel

from app.core.llm_usage.tasks import LLMTask
from app.core.roleplay_lab.models import LabModel
from app.core.roleplay_lab.usage import LabVoiceMetrics

from .fakes import Published, Spawner, make_log


class Answer(BaseModel):
    landed: str


class _Runnable:
    def __init__(self, result):
        self.result = result
        self.received = None

    async def ainvoke(self, messages):
        self.received = messages
        if isinstance(self.result, BaseException):
            raise self.result
        return self.result


class _Instance:
    def __init__(self, *, structured=None, chunks=(), stream_error=None):
        self.structured_result = structured
        self.chunks = list(chunks)
        self.stream_error = stream_error
        self.structured_kwargs = None

    def with_structured_output(self, schema, **kwargs):
        self.structured_kwargs = kwargs
        return _Runnable(self.structured_result)

    async def astream(self, messages):
        for chunk in self.chunks:
            yield chunk
        if self.stream_error:
            raise self.stream_error


def _model(instance, *, hot=False):
    emitted = []
    model = LabModel(
        room="lab-test-1",
        roleplay_id="test-roleplay",
        agent="mind",
        hot=hot,
        client=types.SimpleNamespace(llm_instance=instance),
        emit=lambda response, **kw: emitted.append((response, kw)),
    )
    return model, emitted


class TestStructured:
    async def test_the_parsed_answer_is_returned_and_its_usage_recorded(self):
        raw = AIMessageChunk(content='{"landed": "neutral"}')
        instance = _Instance(
            structured={"raw": raw, "parsed": Answer(landed="neutral")}
        )
        model, emitted = _model(instance)

        answer = await model.structured(Answer, ["prompt"])

        assert answer == Answer(landed="neutral")
        assert instance.structured_kwargs == {
            "method": "json_mode",
            "include_raw": True,
        }
        ((response, kwargs),) = emitted
        assert response is raw
        assert kwargs["task"] == LLMTask.ROLEPLAY_LAB_AGENT.value
        assert kwargs["room_id"] == "lab-test-1"
        assert kwargs["metadata"] == {"roleplayId": "test-roleplay", "agent": "mind"}

    async def test_a_dict_answer_is_validated(self):
        model, _ = _model(
            _Instance(structured={"raw": None, "parsed": {"landed": "x"}})
        )
        assert await model.structured(Answer, []) == Answer(landed="x")

    @pytest.mark.parametrize(
        "result",
        [
            RuntimeError("provider down"),
            {"raw": AIMessageChunk(content="?"), "parsed": None},
            {"raw": None, "parsed": {"wrong": 1}},
            "plain text",
        ],
    )
    async def test_a_failed_call_or_parse_gives_none(self, result):
        model, _ = _model(_Instance(structured=result))
        assert await model.structured(Answer, []) is None


class TestStream:
    async def test_text_is_streamed_and_usage_recorded_once_at_the_end(self):
        chunks = [AIMessageChunk(content="Hello"), AIMessageChunk(content=" there")]
        model, emitted = _model(_Instance(chunks=chunks), hot=True)

        pieces = [p async for p in model.stream(["prompt"])]

        assert pieces == ["Hello", " there"]
        ((response, kwargs),) = emitted
        assert response.content == "Hello there"
        assert kwargs["task"] == LLMTask.ROLEPLAY_LAB_TURN.value

    async def test_a_practice_player_is_recorded_under_its_own_task(self):
        emitted = []
        model = LabModel(
            room="practice-test-1",
            roleplay_id="test-roleplay",
            agent="player",
            hot=False,
            task=LLMTask.ROLEPLAY_LAB_PRACTICE,
            client=types.SimpleNamespace(
                llm_instance=_Instance(chunks=[AIMessageChunk(content="Hi")])
            ),
            emit=lambda response, **kw: emitted.append((response, kw)),
        )

        assert [p async for p in model.stream(["prompt"])] == ["Hi"]
        ((_, kwargs),) = emitted
        assert kwargs["task"] == LLMTask.ROLEPLAY_LAB_PRACTICE.value
        assert kwargs["room_id"] == "practice-test-1"

    async def test_usage_is_recorded_even_when_the_stream_breaks(self):
        model, emitted = _model(
            _Instance(
                chunks=[AIMessageChunk(content="Hel")], stream_error=RuntimeError("cut")
            ),
            hot=True,
        )
        with pytest.raises(RuntimeError):
            async for _ in model.stream([]):
                pass
        assert len(emitted) == 1

    async def test_an_empty_stream_records_nothing(self):
        model, emitted = _model(_Instance(chunks=[]), hot=True)
        assert [p async for p in model.stream([])] == []
        assert emitted == []


def _metrics(log, emitted, budget=2.0):
    return LabVoiceMetrics(
        "lab-test-1",
        roleplay_id="test-roleplay",
        log=log,
        budget_s=budget,
        stt_meta=("deepgram", "nova-3"),
        tts_meta=("google", "en-IN-Chirp3-HD-Aoede"),
        emit=lambda room, **kw: emitted.append((room, kw)),
    )


def _metric(name, **fields):
    return types.SimpleNamespace(metrics=type(name, (), fields)())


class TestVoiceMetrics:
    def test_stt_and_tts_usage_carry_the_lab_labels(self):
        emitted = []
        metrics = _metrics(make_log(), emitted)
        metrics.on_metrics_collected(_metric("STTMetrics", audio_duration=1.25))
        metrics.on_metrics_collected(_metric("TTSMetrics", characters_count=42))
        metrics.on_metrics_collected(_metric("STTMetrics", audio_duration=0))
        metrics.on_metrics_collected(_metric("LLMMetrics"))

        (room, stt), (_, tts) = emitted
        assert room == "lab-test-1"
        assert stt["task"] == LLMTask.ROLEPLAY_LAB_STT.value
        assert stt["audio_ms"] == 1250 and stt["provider"] == "deepgram"
        assert tts["task"] == LLMTask.ROLEPLAY_LAB_TTS.value
        assert tts["characters"] == 42
        assert tts["metadata"] == {"roleplayId": "test-roleplay"}

    def test_a_failing_emitter_never_breaks_the_session(self):
        log = make_log()
        metrics = LabVoiceMetrics(
            "lab-test-1",
            roleplay_id="test-roleplay",
            log=log,
            budget_s=2.0,
            stt_meta=("deepgram", "nova-3"),
            tts_meta=("google", "voice"),
            emit=lambda *a, **k: (_ for _ in ()).throw(RuntimeError("boom")),
        )
        metrics.on_metrics_collected(_metric("TTSMetrics", characters_count=3))

    async def test_latency_is_logged_against_the_budget(self):
        published, spawner = Published(), Spawner()
        metrics = _metrics(make_log(published, spawner), [], budget=2.0)

        def state(old, new, at):
            return types.SimpleNamespace(old_state=old, new_state=new, created_at=at)

        metrics.on_user_state_changed(state("speaking", "listening", 10.0))
        metrics.on_agent_state_changed(state("thinking", "speaking", 11.5))
        # A second agent turn with no learner turn before it is not measured.
        metrics.on_agent_state_changed(state("listening", "speaking", 20.0))
        metrics.on_user_state_changed(state("speaking", "listening", 30.0))
        metrics.on_agent_state_changed(state("thinking", "thinking", 30.5))
        metrics.on_agent_state_changed(state("thinking", "speaking", 33.0))
        await spawner.drain()

        assert metrics.latencies_s == [1.5, 3.0]
        lines = [m["text"] for m in published.of_type("activity")]
        assert lines == [
            "Replied in 1.5s (within the 2.0s budget)",
            "Replied in 3.0s (over the 2.0s budget)",
        ]
