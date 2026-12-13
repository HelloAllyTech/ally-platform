"""The actor: Priya's voice, and the only agent the learner waits on.

Each reply is written from the persona, the mind's CURRENT state and the
conversation. The mind updates in the background after every counselor turn,
so a reply reflects how the conversation felt up to the previous turn: the
reply never waits for the mind.
"""

from __future__ import annotations

from typing import Any, AsyncIterator, List

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from livekit.agents import Agent, llm
from livekit.agents.voice import ModelSettings

from app.core.logger import get_logger
from app.core.roleplay_lab.text import load_text, render
from app.roleplays.priya_exam_anxiety.mind import MindState

logger = get_logger(__name__)

PERSONA = load_text(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
#: Messages of conversation the actor sees, newest last.
HISTORY_LIMIT = 24
#: Said when the model gives nothing, so the learner is never left in silence.
FALLBACK_LINE = "Sorry... I lost my train of thought. Can you say that again?"


def system_prompt(state: MindState) -> str:
    return render(
        ACTOR_PROMPT,
        persona=PERSONA.strip(),
        feelings=state.describe_feelings(),
        thought=state.thought,
        open_topics=state.open_topics(),
        guarded_topics=state.guarded_topics(),
    )


def history(chat_ctx: llm.ChatContext) -> List[BaseMessage]:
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
    return messages[-HISTORY_LIMIT:]


class PriyaActor(Agent):
    def __init__(self, *, state: MindState, model: Any) -> None:
        super().__init__(
            instructions="Priya (Roleplay Lab). Replies are written in llm_node."
        )
        self._state = state
        self._model = model

    def messages(self, chat_ctx: llm.ChatContext) -> List[BaseMessage]:
        return [SystemMessage(content=system_prompt(self._state)), *history(chat_ctx)]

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
            logger.warning("[ROLEPLAY_LAB] Priya's reply failed", exc_info=True)
        if not spoke:
            yield FALLBACK_LINE
