"""Audio tags on a Lab call: a character on an ElevenLabs v3/v4 voice may sigh,
laugh or whisper in the voice itself.

ElevenLabs' generative voices read an inline tag such as ``[sighs]`` or
``[whispers]`` as a sound or a way of speaking, not as words. The live training
simulations already use them (``generate_response``); a Lab character wrote
plain words only, and the stage-direction guard (``stage_directions.py``)
removed every bracket. This module turns them on for the Lab:

* :func:`audio_tag_cap` says whether the call's voice reads tags (the TTS
  client's own ``supports_text_enhancement()``: v3/v4 only, so v2, flash,
  turbo and every other provider are untouched) and how many a reply may keep
  (``AUDIO_TAG_MAX_PER_REPLY``, the same cap as the simulations).
* :func:`enable_audio_tags` gives the character the same tag guidance the
  simulations use (prompt code ``ally_ai_learn_system_audio_tag_guidance``,
  editable from the dashboard) and tells it that tags are the one bracket it
  may write. It wraps the actor's ``messages`` at call start, so no
  roleplay or ingredient file changes.
* ``guard_speech(..., audio_tag_cap=cap)`` then keeps the tags and enforces
  the cap; ``*sighs*`` and ``(laughs)`` are still taken out.

No model call and nothing on the path to the first word: the guidance is part
of the prompt already being sent.
"""

from __future__ import annotations

from typing import Any, Optional

from langchain_core.messages import SystemMessage

from app.core.config import settings
from app.core.logger import get_logger

logger = get_logger(__name__)

#: Added after the guidance: the speaking rules say "no stage directions",
#: and a tag must not read as one.
TAG_NOTE = (
    "These audio tags are the one thing you may put in square brackets: the "
    "voice performs them as a sound, it does not read them out, and they are "
    "not stage directions. Never write actions in asterisks or parentheses, "
    "and never put a tag in quotation marks."
)


def audio_tag_cap(tts_client: Any) -> Optional[int]:
    """How many audio tags a reply may keep, or None when this call's voice
    does not read them (not a v3/v4 ElevenLabs voice, or no way to tell)."""
    try:
        if tts_client is None or not tts_client.supports_text_enhancement():
            return None
    except Exception:  # noqa: BLE001 - a capability probe must not stop a call
        return None
    cap = int(getattr(settings, "AUDIO_TAG_MAX_PER_REPLY", 1))
    return cap if cap >= 0 else None


def audio_tag_guidance() -> str:
    """The guidance text (dashboard override, else the local file), with
    :data:`TAG_NOTE`; "" when none resolves."""
    from app.prompts.resolver import load_template

    try:
        text = (load_template("system/audio_tag_guidance", None) or "").strip()
    except Exception:  # noqa: BLE001 - the call goes on without tags
        logger.warning("[ROLEPLAY_LAB] audio tag guidance did not load", exc_info=True)
        return ""
    return f"{text}\n{TAG_NOTE}" if text else ""


def enable_audio_tags(agent: Any, guidance: str) -> bool:
    """Append ``guidance`` to the system prompt the actor sends the model on
    every turn. False (and nothing changed) when the agent has no
    ``messages`` to wrap, or it is already done. Safe to call twice."""
    original = getattr(agent, "messages", None)
    if not guidance or original is None or getattr(original, "has_audio_tags", False):
        return False

    def messages(chat_ctx: Any) -> list:
        built = list(original(chat_ctx))
        for i, message in enumerate(built):
            if isinstance(message, SystemMessage):
                built[i] = SystemMessage(content=f"{message.content}\n\n{guidance}")
                break
        return built

    messages.has_audio_tags = True  # type: ignore[attr-defined]
    agent.messages = messages
    return True
