"""Practice runs (ING-027): a roleplay played by text with a practice player,
as test cases play whole calls (ING-028), and Claude Code's command."""

import asyncio

import pytest

from app.core.llm_usage.tasks import LLMTask
from app.core.roleplay_lab import practice, registry
from app.core.roleplay_lab.contract import Roleplay
from app.ingredients.practice import BY_KEY
from app.roleplays.vikram_few_words import VikramFewWords
from app.roleplays.vikram_few_words.roleplay import FALLBACK_LINE

from .fakes import FakeStructuredModel

ROLEPLAYS = [registry.load_roleplay(r) for r in registry.ROLEPLAYS]


class _Stream:
    """A streaming model: one line per call, numbered when it runs out."""

    def __init__(self, prefix, *lines):
        self.prefix = prefix
        self.lines = list(lines)
        self.calls = []

    async def stream(self, messages):
        self.calls.append(list(messages))
        line = self.lines.pop(0) if self.lines else f"{self.prefix} {len(self.calls)}"
        if isinstance(line, BaseException):
            raise line
        yield line


class FakeModels:
    """``make_model`` for a TextLab: fakes per agent, and what each was given."""

    def __init__(self, *, mind=(), observer=(), lines=(), actor=()):
        self.answers = {"mind": list(mind), "observer": list(observer)}
        self.player = _Stream("Counselor line", *lines)
        self.actor = _Stream("Reply", *actor)
        self.kwargs = {}

    def __call__(self, **kwargs):
        agent = kwargs["agent"]
        self.kwargs[agent] = kwargs
        if agent == "player":
            return self.player
        if kwargs["hot"]:
            return self.actor
        return FakeStructuredModel(*self.answers.get(agent, []))


async def _play(cls=VikramFewWords, player="listener", turns=4, **models):
    fakes = FakeModels(**models)
    run = await practice.play_practice_run(
        cls, BY_KEY[player], turns=turns, make_model=fakes
    )
    return run, fakes


# -- a run ---------------------------------------------------------------------


async def test_a_practice_run_plays_the_whole_roleplay_by_text():
    run, fakes = await _play(
        mind=[
            {"landed": "curious_open"},
            {"landed": "neutral"},  # meant validating
            {"landed": "validating"},
            {"landed": "neutral"},
        ],
        observer=[{"behaviours": [{"behaviour": "MS-02.B1"}]}],
        lines=["What's been going on?"],
    )
    log = run.log
    assert log["endReason"] == practice.DONE
    assert log["roomName"].startswith("practice-vikram-few-words-")
    assert log["player"] == {
        "kind": "practice",
        "key": "listener",
        "name": "The listener",
    }

    speakers = [ln["speaker"] for ln in log["transcript"]]
    assert speakers == ["character"] + ["player", "character"] * 4
    assert log["transcript"][0]["text"] == VikramFewWords.OPENING_LINE
    assert log["transcript"][1]["text"] == "What's been going on?"
    assert log["transcript"][2]["text"] == "Reply 1"

    assert [(t.intended, t.landed) for t in run.turns] == [
        ("curious_open", "curious_open"),
        ("validating", "neutral"),
        ("validating", "validating"),
        ("neutral", "neutral"),
    ]
    signals = log["signals"]
    assert signals["practice"]["agreement"] == 0.75
    assert signals["practice"]["matched"] == 3
    assert signals["replies"]["count"] == 0  # no reply times from a text run
    assert signals["progress"]["stage"] == "few words"
    assert log["report"]["learnerTurns"] == 4
    assert log["report"]["focus"][0]["shown"] == ["Asks open questions"]
    assert signals["focus"] == {"MS-02": 2}
    assert sum(1 for e in log["activity"] if e["agent"] == "player") == 4


async def test_each_agent_gets_its_own_model_and_the_player_its_own_task():
    _, fakes = await _play(turns=1)
    assert fakes.kwargs["player"]["task"] == LLMTask.ROLEPLAY_LAB_PRACTICE
    assert fakes.kwargs["player"]["temperature"] == practice.PLAYER_TEMPERATURE
    assert (
        fakes.kwargs["actor"]["hot"] is True and fakes.kwargs["actor"]["task"] is None
    )
    assert fakes.kwargs["mind"]["task"] is None
    assert {k["room"] for k in fakes.kwargs.values()} == {
        fakes.kwargs["player"]["room"]
    }


async def test_the_player_hears_the_character_and_the_character_the_player():
    _, fakes = await _play(turns=2, lines=["First.", "Second."])
    second_prompt = fakes.player.calls[1][0].content
    assert f"Vikram: {VikramFewWords.OPENING_LINE}" in second_prompt
    assert "Counselor: First.\nVikram: Reply 1" in second_prompt
    # The actor answers from the whole call so far.
    actor_messages = fakes.actor.calls[1]
    assert [m.content for m in actor_messages[-3:]] == ["First.", "Reply 1", "Second."]


async def test_a_turn_the_mind_could_not_read_is_not_judged():
    run, _ = await _play(turns=2, mind=[None, {"landed": "validating"}])
    assert [t.landed for t in run.turns] == [None, "validating"]
    assert run.log["signals"]["practice"]["agreement"] == 1.0


async def test_the_character_falls_back_rather_than_stop():
    run, _ = await _play(turns=1, actor=[RuntimeError("down")])
    assert run.turns[0].character == FALLBACK_LINE
    assert run.log["endReason"] == practice.DONE
    assert any(e["kind"] == "fallback" for e in run.log["activity"])


class _SlowStream(_Stream):
    async def stream(self, messages):
        await asyncio.sleep(0.05)
        async for piece in super().stream(messages):
            yield piece


async def test_a_text_run_has_no_reply_time_limit_and_no_coach(monkeypatch):
    from app.ingredients import actor

    monkeypatch.setattr(actor, "REPLY_TIMEOUT_S", 0.01)
    fakes = FakeModels()
    fakes.actor = _SlowStream("Reply")
    made = {}

    def make_model(**kwargs):
        made[kwargs["agent"]] = fakes(**kwargs)
        return made[kwargs["agent"]]

    run = await practice.play_practice_run(
        VikramFewWords, BY_KEY["listener"], turns=3, make_model=make_model
    )
    assert [t.character for t in run.turns] == ["Reply 1", "Reply 2", "Reply 3"]
    assert made["coach"].calls == []
    assert not any(e["agent"] == "coach" for e in run.log["activity"])


@pytest.mark.parametrize("cls", ROLEPLAYS, ids=lambda c: c.manifest.code)
async def test_every_roleplay_can_be_played_by_text(cls):
    run, _ = await _play(cls, player="fixer", turns=2)
    assert run.log["endReason"] == practice.DONE, cls.manifest.code
    assert len(run.log["transcript"]) == 5
    assert run.log["roleplayCode"] == cls.manifest.code


class _Broken(Roleplay):
    manifest = VikramFewWords.manifest

    async def run(self, lab):
        raise RuntimeError("broken roleplay")


async def test_a_broken_roleplay_still_sends_a_failed_log():
    run, _ = await _play(_Broken, turns=3)
    assert run.log["endReason"] == practice.FAILED
    assert run.turns == [] and run.log["transcript"] == []
    assert run.log["signals"]["practice"]["turns"] == 0


async def test_a_run_stops_at_its_time_limit():
    run = await practice.play_practice_run(
        VikramFewWords,
        BY_KEY["listener"],
        turns=5,
        make_model=FakeModels(),
        max_run_s=0,
    )
    assert run.log["endReason"] == practice.FAILED and run.turns == []


# -- Claude Code's command -----------------------------------------------------


def test_a_roleplay_is_found_by_code_or_id():
    assert practice.find_roleplay("LAB-009") is VikramFewWords
    assert practice.find_roleplay("lab-009") is VikramFewWords
    assert practice.find_roleplay("vikram-few-words") is VikramFewWords
    assert practice.find_roleplay("LAB-999") is None


async def test_the_command_prints_each_turn_with_what_it_meant():
    run, _ = await _play(turns=2, mind=[{"landed": "curious_open"}, None])
    text = practice.describe(run)
    assert text.startswith("LAB-009 ") and "The listener" in text
    assert f"Vikram: {VikramFewWords.OPENING_LINE}" in text
    assert "[1] Counselor (meant curious_open = landed curious_open)" in text
    assert "[2] Counselor (meant validating ? landed not judged)" in text
    assert "agreement with the mind: 1.0" in text


def test_the_command_refuses_bad_numbers():
    with pytest.raises(SystemExit):
        practice.main(["LAB-009", "--turns", "0"])
