"""Interruptions and silence on the call loop (ING-026), for the standard
checks (ING-036): a counselor who talks over the character gets an answer to
what they said, each turn reaches the warm lane once and in order, and a quiet
call ends itself with its report."""

import asyncio
import types

from livekit.agents import llm

from app.core.roleplay_lab import registry
from app.ingredients.actor import history
from app.ingredients.silence import SILENCE_END_REASON, SilenceTimes

from ..roleplays.test_every_call import FakeLab


def _item(role, text, interrupted=False):
    return types.SimpleNamespace(
        item=types.SimpleNamespace(
            role=role, text_content=text, interrupted=interrupted
        )
    )


class LiveLab(FakeLab):
    """FakeLab whose background work really runs, and which can finish."""

    def __init__(self):
        super().__init__()
        self.tasks = []
        self.finished_with = None
        self.paused = False
        self.pause_listeners = []

    def spawn(self, coro, name):
        self.tasks.append(asyncio.ensure_future(coro))

    def finish(self, reason):
        self.finished_with = self.finished_with or reason

    async def settle(self):
        while any(not t.done() for t in self.tasks):
            await asyncio.gather(*self.tasks, return_exceptions=True)


async def _started(code="LAB-009"):
    cls = next(
        c
        for c in (registry.load_roleplay(r) for r in registry.ROLEPLAYS)
        if c is not None and c.manifest.code == code
    )
    lab = LiveLab()
    roleplay = cls()
    await roleplay.run(lab)
    return roleplay, lab


async def test_talked_over_each_turn_reaches_the_warm_lane_once_and_in_order():
    roleplay, lab = await _started()
    order = []

    async def slow_then_fast(text, transcript):
        # The first turn is slow: without the lock the second would overtake.
        await asyncio.sleep(0.05 if text.startswith("first") else 0)
        order.append(text)
        return None

    async def observed(text, previous, client_turn):
        return []

    roleplay.mind.on_learner_turn = slow_then_fast
    roleplay.observer.on_learner_turn = observed
    roleplay.on_conversation_item(_item("user", "first, a long question"))
    # The character starts to answer and is talked over: LiveKit commits the
    # words actually said, marked interrupted, then the counselor's new turn.
    roleplay.on_conversation_item(_item("assistant", "Hmm. The shop", True))
    roleplay.on_conversation_item(_item("user", "second, sorry, go on"))
    await lab.settle()
    assert order == ["first, a long question", "second, sorry, go on"]
    assert roleplay.learner_turns == 2
    counselor = [t for who, t in roleplay.transcript if who == "counselor"]
    assert counselor == ["first, a long question", "second, sorry, go on"]
    character = [t for who, t in roleplay.transcript if who != "counselor"]
    assert character.count("Hmm. The shop") == 1  # not lost, not doubled


async def test_after_being_talked_over_the_actor_answers_the_latest_words():
    chat = llm.ChatContext.empty()
    chat.add_message(role="assistant", content="Hello. My wife said to call.")
    chat.add_message(role="user", content="How is the shop?")
    chat.add_message(role="assistant", content="The shop is")  # cut off
    chat.add_message(role="user", content="Sorry, what about your wife?")
    messages = history(chat)
    assert messages[-1].content == "Sorry, what about your wife?"
    assert [m.content for m in messages].count("The shop is") == 1


async def test_a_quiet_call_checks_in_then_ends_with_a_reason():
    roleplay, lab = await _started()
    type(roleplay).SILENCE_TIMES = SilenceTimes(0.01, 0.02, 0.03)
    try:
        roleplay.watch_silence(lab.session)  # with the fast times
        lab.session.handlers["agent_state_changed"](
            types.SimpleNamespace(new_state="listening")
        )
        await asyncio.sleep(0.06)
        await lab.settle()
    finally:
        del type(roleplay).SILENCE_TIMES
    said = [text for text, _ in lab.session.said]
    lines = roleplay.SILENCE_LINES
    assert said[-3:] == [lines.first, lines.second, lines.goodbye]
    assert lab.finished_with == SILENCE_END_REASON


async def test_pausing_tells_the_silence_watch():
    roleplay, lab = await _started()
    assert roleplay._on_pause_change in lab.pause_listeners
    roleplay._on_pause_change(True)
    roleplay._on_pause_change(False)  # resumes counting without error
    roleplay.silence.stop()


async def test_every_call_roleplay_tells_its_actor_whether_it_speaks_hindi():
    roleplay, _ = await _started()
    assert roleplay.actor.speaks_hindi is ("hi" in roleplay.manifest.languages)
