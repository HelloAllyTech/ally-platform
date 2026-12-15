"""The silence watch (ING-026, a standard check of ING-036): a quiet line gets
two check-ins, then a closing line and the end of the call."""

import asyncio
import types

import pytest

from app.ingredients.silence import (
    SILENCE_END_REASON,
    SilenceLines,
    SilenceTimes,
    SilenceWatch,
    say_and_wait,
)

from ..roleplay_lab.fakes import Published, Spawner, make_log

FAST = SilenceTimes(check_in=0.02, second_check_in=0.05, end=0.08)
LINES = SilenceLines(first="Hello?", second="Hello...?", goodbye="Bye.")


def state(new):
    return types.SimpleNamespace(new_state=new)


class Harness:
    def __init__(self, *, paused=False, echo_states=False):
        self.said = []
        self.finished = 0
        self.tasks = []
        self.paused = paused
        self.echo_states = echo_states
        self.log = make_log(Published(), Spawner())
        self.watch = SilenceWatch(
            say=self.say,
            finish=self.finish,
            spawn=self.spawn,
            paused=lambda: self.paused,
            log=self.log,
            lines=LINES,
            times=FAST,
        )

    async def say(self, text):
        self.said.append(text)
        if self.echo_states:  # LiveKit reports our own line being spoken
            self.watch.on_agent_state(state("speaking"))
            await asyncio.sleep(0)
            self.watch.on_agent_state(state("listening"))

    def finish(self):
        self.finished += 1

    def spawn(self, coro, name):
        self.tasks.append(asyncio.ensure_future(coro))

    def quiet(self):
        """The opening line ends; nobody speaks."""
        self.watch.on_agent_state(state("listening"))

    async def wait(self, seconds):
        await asyncio.sleep(seconds)

    def silence_events(self):
        return [e for e in self.log.entries if e["kind"] == "silence"]


async def test_a_quiet_line_gets_two_check_ins_then_a_goodbye_and_the_end():
    h = Harness()
    h.quiet()
    await h.wait(0.03)
    assert h.said == ["Hello?"]
    await h.wait(0.035)
    assert h.said == ["Hello?", "Hello...?"]
    assert not h.finished
    await h.wait(0.05)
    assert h.said == ["Hello?", "Hello...?", "Bye."]
    assert h.finished == 1 and h.watch.stopped
    events = h.silence_events()
    assert [e["data"]["step"] for e in events] == [1, 2, 3]
    assert events[-1]["data"]["ended"] is True
    assert all(e.get("ingredient") == "ING-026" for e in events)


async def test_its_own_check_ins_do_not_restart_the_count():
    h = Harness(echo_states=True)
    h.quiet()
    await h.wait(0.12)
    assert h.said == ["Hello?", "Hello...?", "Bye."]
    assert h.finished == 1


async def test_the_counselor_speaking_starts_the_count_again():
    h = Harness()
    h.quiet()
    await h.wait(0.03)
    assert h.said == ["Hello?"]
    h.watch.on_user_state(state("speaking"))
    await h.wait(0.05)
    assert h.said == ["Hello?"]  # no second check-in while they talk
    h.watch.on_user_state(state("listening"))
    h.watch.on_agent_state(state("thinking"))  # the character replies
    await h.wait(0.05)
    assert h.said == ["Hello?"]
    h.watch.on_agent_state(state("listening"))  # reply over: quiet again
    await h.wait(0.03)
    assert h.said == ["Hello?", "Hello?"]  # from the first check-in again
    assert not h.finished
    h.watch.stop()


async def test_the_character_replying_holds_the_count():
    h = Harness()
    h.watch.on_agent_state(state("speaking"))
    await h.wait(0.1)
    assert h.said == [] and not h.finished


async def test_a_paused_call_is_not_counted_and_resuming_starts_from_zero():
    h = Harness(paused=True)
    h.quiet()
    await h.wait(0.1)
    assert h.said == []
    h.paused = False
    h.watch.resume()
    await h.wait(0.03)
    assert h.said == ["Hello?"]
    h.paused = True
    h.watch.pause()
    await h.wait(0.1)
    assert h.said == ["Hello?"] and not h.finished


async def test_stopping_cancels_the_watch():
    h = Harness()
    h.quiet()
    h.watch.stop()
    await h.wait(0.1)
    assert h.said == [] and not h.finished


async def test_a_failed_line_does_not_stop_the_watch():
    h = Harness()

    async def broken(text):
        h.said.append(text)
        raise RuntimeError("tts down")

    h.watch._say = broken
    h.quiet()
    await h.wait(0.12)
    assert h.said == ["Hello?", "Hello...?", "Bye."] and h.finished == 1


def test_steps_must_come_in_order():
    with pytest.raises(ValueError):
        SilenceTimes(check_in=10, second_check_in=5, end=60)


def test_the_defaults_are_about_8_then_20_more_then_a_minute():
    times = SilenceTimes()
    assert times.check_in == 8
    assert times.second_check_in - times.check_in == 20
    assert times.end == 60
    assert SILENCE_END_REASON == "roleplay_lab_silence"


async def test_say_and_wait_waits_for_the_line_to_be_played_out():
    played = []

    class Handle:
        async def wait_for_playout(self):
            played.append(True)

    class Session:
        def say(self, text, **kwargs):
            assert kwargs == {"add_to_chat_ctx": True}
            return Handle()

    await say_and_wait(Session())("Hello?")
    assert played == [True]
