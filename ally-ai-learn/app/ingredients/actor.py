"""ING-006 Character actor: the character's voice, on the hot lane.

The actor is the only agent the learner waits on. It writes each reply from a
system prompt the roleplay builds (persona, current inner state, speaking
rules) and the conversation so far, and streams it to speech. It never waits
for the warm lane: a reply reflects how the call felt up to the previous turn.

What every character gets here: the conversation as chat messages, trimmed;
streaming, cleaned of quotation marks and a leading "um" (ING-009); a time
limit, so a reply that has not started :data:`REPLY_TIMEOUT_S` after it was
asked for is dropped and the character says a short line instead ("Sorry, one
moment."), never the same one twice in a row; and a fallback line, so a failed
or empty model call is never silence on the line. Given the activity log, it
records each fallback under this ingredient's code, so a roleplay whose
replies keep failing or running late shows up in its runs' signals.
"""

from __future__ import annotations

import asyncio
from typing import Any, AsyncIterator, List, Optional, Tuple

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from livekit.agents import Agent, llm
from livekit.agents.voice import ModelSettings

from app.core.logger import get_logger
from app.core.roleplay_lab.activity import ActivityLog
from app.ingredients.guardrails import (
    LANGUAGE_NOTE,
    LANGUAGE_NOTE_HINDI,
    RepeatAsks,
    ReplyCleaner,
    sounds_hindi,
    speaking_rules,
)

logger = get_logger(__name__)

CODE = "ING-006"

#: Messages of conversation the actor sees, newest last.
HISTORY_LIMIT = 24
#: Seconds from asking for a reply to its first words. Past it the reply is
#: dropped and the character says one of its slow-reply lines instead.
REPLY_TIMEOUT_S = 4.0


class _ReplyTooSlow(Exception):
    """No words arrived within the time limit."""


def history(chat_ctx: llm.ChatContext, limit: int = HISTORY_LIMIT) -> List[BaseMessage]:
    """The spoken turns in ``chat_ctx``, as chat messages, newest last."""
    messages: List[BaseMessage] = []
    for item in chat_ctx.items:
        if getattr(item, "type", None) != "message":
            continue
        text = (item.text_content or "").strip()
        if not text:
            continue
        if item.role == "user":
            messages.append(HumanMessage(content=text))
        elif item.role == "assistant":
            messages.append(AIMessage(content=text))
    return messages[-limit:]


class CharacterActor(Agent):
    """Subclass once per character and write :meth:`system_prompt`.

    The call loop (ING-026) sets two things after making it: ``slow_lines``,
    what the character says when a reply runs late (its ``FALLBACK_LINES``),
    and ``repeats``, the call's count of requests to repeat, which
    :meth:`speaking_rules` reads. ``reply_timeout_s`` is None where nobody is
    waiting on a voice (the text Lab of test cases)."""

    def __init__(
        self,
        *,
        model: Any,
        name: str,
        fallback_line: str,
        history_limit: int = HISTORY_LIMIT,
        log: Optional[ActivityLog] = None,
    ) -> None:
        super().__init__(
            instructions=f"{name} (Roleplay Lab). Replies are written in llm_node."
        )
        self._model = model
        self._name = name
        self._fallback_line = fallback_line
        self._history_limit = history_limit
        self._log = log
        self.reply_timeout_s: Optional[float] = REPLY_TIMEOUT_S
        self.slow_lines: Tuple[str, ...] = (fallback_line,)
        self.repeats: Optional[RepeatAsks] = None
        self._last_slow_line: Optional[str] = None
        #: The roleplay lists ``hi`` in its languages, so the character may
        #: answer in pure Hindi (ING-009); set by the call loop.
        self.speaks_hindi = False

    def system_prompt(self) -> str:
        raise NotImplementedError

    def speaking_rules(self) -> str:
        """The shared speaking rules (ING-009), with the note to stop asking
        the counselor to repeat when this call has asked too often."""
        return speaking_rules(
            self.repeats.note if self.repeats is not None else "",
            hindi=self.speaks_hindi,
        )

    def messages(self, chat_ctx: llm.ChatContext) -> List[BaseMessage]:
        said = history(chat_ctx, self._history_limit)
        system = self.system_prompt()
        latest = said[-1] if said else None
        if isinstance(latest, HumanMessage) and sounds_hindi(str(latest.content)):
            note = LANGUAGE_NOTE_HINDI if self.speaks_hindi else LANGUAGE_NOTE
            system = f"{system}\n\n{note}"
        return [SystemMessage(content=system), *said]

    def next_slow_line(self) -> str:
        """The next slow-reply line, in turn, so never the one said last."""
        lines = list(dict.fromkeys(line for line in self.slow_lines if line.strip()))
        lines = lines or [self._fallback_line]
        last = self._last_slow_line
        index = (lines.index(last) + 1) % len(lines) if last in lines else 0
        self._last_slow_line = lines[index]
        return lines[index]

    async def _in_time(self, stream: AsyncIterator[str]) -> AsyncIterator[str]:
        """``stream``, or :class:`_ReplyTooSlow` when no words came within
        ``reply_timeout_s``; then the stream is closed, so the late reply is
        never spoken."""
        iterator = stream.__aiter__()
        limit = self.reply_timeout_s
        if limit is not None:
            deadline = asyncio.get_running_loop().time() + limit
            while True:
                remaining = deadline - asyncio.get_running_loop().time()
                try:
                    if remaining <= 0:
                        raise TimeoutError
                    async with asyncio.timeout(remaining):
                        piece = await iterator.__anext__()
                except StopAsyncIteration:
                    return
                except TimeoutError:
                    await _close(iterator)
                    raise _ReplyTooSlow from None
                yield piece
                if piece:
                    break
        async for piece in iterator:
            yield piece

    def _note_fallback(self, reason: str, line: str, text: str) -> None:
        if self._log is not None:
            self._log.emit(
                "actor",
                "fallback",
                text,
                {"reason": reason, "line": line},
                ingredient=CODE,
            )

    async def llm_node(
        self,
        chat_ctx: llm.ChatContext,
        tools: list,
        model_settings: ModelSettings,
    ) -> AsyncIterator[str]:
        spoke = False
        cleaner = ReplyCleaner()
        try:
            async for piece in self._in_time(
                self._model.stream(self.messages(chat_ctx))
            ):
                text = cleaner.feed(piece)
                if text:
                    spoke = True
                    yield text
            rest = cleaner.flush()
            if rest:
                spoke = True
                yield rest
        except _ReplyTooSlow:
            line = self.next_slow_line()
            logger.warning(
                "[ROLEPLAY_LAB] %s's reply had not started after %.1fs",
                self._name,
                self.reply_timeout_s or 0.0,
            )
            self._note_fallback(
                "slow",
                line,
                f"The reply had not started after {self.reply_timeout_s or 0:.0f}s; "
                "said a holding line and dropped it.",
            )
            yield line
            return
        except Exception:  # noqa: BLE001 - say something rather than nothing
            logger.warning(
                "[ROLEPLAY_LAB] %s's reply failed", self._name, exc_info=True
            )
        if not spoke:
            self._note_fallback(
                "failed",
                self._fallback_line,
                "The reply failed; said the fallback line.",
            )
            yield self._fallback_line


async def _close(iterator: Any) -> None:
    """Close a model stream that was given up on. Never raises."""
    closer = getattr(iterator, "aclose", None)
    if closer is None:
        return
    try:
        await closer()
    except Exception:  # noqa: BLE001 - it was already finished, or broken
        logger.debug("[ROLEPLAY_LAB] closing a late reply failed", exc_info=True)
