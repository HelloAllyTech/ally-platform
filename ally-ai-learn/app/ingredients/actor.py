"""ING-006 Character actor: the character's voice, on the hot lane.

The actor is the only agent the learner waits on. It writes each reply from a
system prompt the roleplay builds (persona, current inner state, speaking
rules) and the conversation so far, and streams it to speech. It never waits
for the warm lane: a reply reflects how the call felt up to the previous turn.

What every character gets here: the conversation as chat messages, trimmed;
streaming; and a fallback line, so a failed or empty model call is never
silence on the line. Given the activity log, it records each fallback under
this ingredient's code, so a roleplay whose replies keep failing shows up in
its runs' signals.
"""

from __future__ import annotations

from typing import Any, AsyncIterator, List, Optional

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from livekit.agents import Agent, llm
from livekit.agents.voice import ModelSettings

from app.core.logger import get_logger
from app.core.roleplay_lab.activity import ActivityLog

logger = get_logger(__name__)

CODE = "ING-006"

#: Messages of conversation the actor sees, newest last.
HISTORY_LIMIT = 24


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
    """Subclass once per character and write :meth:`system_prompt`."""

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

    def system_prompt(self) -> str:
        raise NotImplementedError

    def messages(self, chat_ctx: llm.ChatContext) -> List[BaseMessage]:
        return [
            SystemMessage(content=self.system_prompt()),
            *history(chat_ctx, self._history_limit),
        ]

    async def llm_node(
        self,
        chat_ctx: llm.ChatContext,
        tools: list,
        model_settings: ModelSettings,
    ) -> AsyncIterator[str]:
        spoke = False
        try:
            async for piece in self._model.stream(self.messages(chat_ctx)):
                spoke = True
                yield piece
        except Exception:  # noqa: BLE001 - say something rather than nothing
            logger.warning(
                "[ROLEPLAY_LAB] %s's reply failed", self._name, exc_info=True
            )
        if not spoke:
            if self._log is not None:
                self._log.emit(
                    "actor",
                    "fallback",
                    "The reply failed; said the fallback line.",
                    ingredient=CODE,
                )
            yield self._fallback_line
