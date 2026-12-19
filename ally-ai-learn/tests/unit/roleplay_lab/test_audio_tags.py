"""A Lab character on an ElevenLabs v3/v4 voice may use audio tags; on any
other voice nothing changes and every bracket is still taken out."""

import types

from langchain_core.messages import HumanMessage, SystemMessage

from app.core.roleplay_lab import audio_tags
from app.core.roleplay_lab.stage_directions import guard_speech


def _tts(supports):
    return types.SimpleNamespace(supports_text_enhancement=lambda: supports)


def test_only_a_tag_capable_voice_gets_a_cap(monkeypatch):
    monkeypatch.setattr(audio_tags.settings, "AUDIO_TAG_MAX_PER_REPLY", 2)
    assert audio_tags.audio_tag_cap(_tts(True)) == 2
    assert audio_tags.audio_tag_cap(_tts(False)) is None
    assert audio_tags.audio_tag_cap(None) is None
    assert audio_tags.audio_tag_cap(types.SimpleNamespace()) is None  # no probe


def test_a_negative_setting_turns_the_cap_off(monkeypatch):
    monkeypatch.setattr(audio_tags.settings, "AUDIO_TAG_MAX_PER_REPLY", -1)
    assert audio_tags.audio_tag_cap(_tts(True)) is None


def test_the_guidance_is_the_simulations_text_plus_the_note():
    text = audio_tags.audio_tag_guidance()
    assert "[sighs]" in text and text.endswith(audio_tags.TAG_NOTE)


class FakeActor:
    def __init__(self, pieces):
        self.pieces = pieces

    def messages(self, chat_ctx):
        return [SystemMessage(content="You are Meera."), HumanMessage(content="hi")]

    async def llm_node(self, chat_ctx, tools, model_settings):
        for piece in self.pieces:
            yield piece


async def _spoken(agent):
    text = "".join([p async for p in agent.llm_node(None, [], None)])
    return " ".join(text.split())  # a dropped tag can leave a double space


def test_the_guidance_goes_on_the_system_prompt_once():
    actor = FakeActor([])
    assert audio_tags.enable_audio_tags(actor, "TAGS")
    assert not audio_tags.enable_audio_tags(actor, "TAGS")  # twice is once
    system, human = actor.messages(None)
    assert system.content == "You are Meera.\n\nTAGS" and human.content == "hi"


def test_nothing_changes_without_guidance_or_messages():
    actor = FakeActor([])
    assert not audio_tags.enable_audio_tags(actor, "")
    assert not audio_tags.enable_audio_tags("agent", "TAGS")
    assert actor.messages(None)[0].content == "You are Meera."


async def test_tags_are_kept_up_to_the_cap_and_actions_still_go():
    actor = FakeActor(
        ["[sigh", "s] I don't ", "know. *breathes in* ", "[pause] Okay ", "(laughs)."]
    )
    guard_speech(actor, None, 1)
    assert await _spoken(actor) == "[sighs] I don't know. Okay."


async def test_a_voice_without_tags_still_loses_every_bracket():
    actor = FakeActor(["[sighs] I don't know. ", "[pause] Okay."])
    guard_speech(actor, None, None)
    assert await _spoken(actor) == "I don't know. Okay."


async def test_a_whole_reply_string_is_capped_too():
    class Whole:
        def llm_node(self, chat_ctx, tools, model_settings):
            return "[whispers] Please. [sighs] Okay."

    agent = Whole()
    guard_speech(agent, None, 1)
    spoken = agent.llm_node(None, [], None)
    assert " ".join(spoken.split()) == "[whispers] Please. Okay."
