"""The actor: Priya's voice, and the only agent the learner waits on.

Built on the character-actor ingredient (ING-006). Each reply is written from
her persona (ING-004), the mind's CURRENT state, the shared speaking rules
(ING-009) and the conversation. The mind updates in the background after every
counselor turn, so a reply reflects how the conversation felt up to the
previous turn: the reply never waits for the mind.
"""

from __future__ import annotations

from typing import Any, List

from langchain_core.messages import BaseMessage
from livekit.agents import llm

from app.core.roleplay_lab.text import load_text, render
from app.ingredients import actor as actor_kit
from app.ingredients.actor import CharacterActor
from app.ingredients.guardrails import SPEAKING_RULES
from app.ingredients.persona import load_persona
from app.roleplays.priya_exam_anxiety.mind import MindState

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
#: Messages of conversation the actor sees, newest last.
HISTORY_LIMIT = 24
#: Said when the model gives nothing, so the learner is never left in silence.
FALLBACK_LINE = "Sorry... I lost my train of thought. Can you say that again?"


def system_prompt(state: MindState, speaking_rules: str = SPEAKING_RULES) -> str:
    return render(
        ACTOR_PROMPT,
        persona=PERSONA.strip(),
        feelings=state.describe_feelings(),
        thought=state.thought,
        open_topics=state.open_topics(),
        guarded_topics=state.guarded_topics(),
        speaking_rules=speaking_rules,
    )


def history(chat_ctx: llm.ChatContext) -> List[BaseMessage]:
    return actor_kit.history(chat_ctx, HISTORY_LIMIT)


class PriyaActor(CharacterActor):
    def __init__(self, *, state: MindState, model: Any, log: Any = None) -> None:
        super().__init__(
            model=model,
            name="Priya",
            fallback_line=FALLBACK_LINE,
            history_limit=HISTORY_LIMIT,
            log=log,
        )
        self._state = state

    def system_prompt(self) -> str:
        return system_prompt(self._state, self.speaking_rules())
