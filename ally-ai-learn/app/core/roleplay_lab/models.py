"""Model calls for Lab roleplays, with usage recorded per agent.

A roleplay's agents call models through :class:`LabModel`, which wraps the
platform's LLM factory (``app/llms``) so provider choice, keys and the local
fallback behave exactly as everywhere else in this worker, and records every
call to ``llm_usage`` with the roleplay and the agent that made it.

Two lanes, two labels: the reply the learner waits on is
``roleplay_lab_turn``; every off-path agent call is ``roleplay_lab_agent``.
When Claude Code runs a roleplay's test cases (ING-028), a practice player's
counselor lines (ING-027) are ``roleplay_lab_practice`` and the judge's verdicts
``roleplay_lab_judge``. All four have rows in ally-be's AI task registry.
"""

from __future__ import annotations

from typing import Any, AsyncIterator, Optional, Sequence, Type, TypeVar

from pydantic import BaseModel

from app.core.llm_usage.tasks import LLMTask
from app.core.logger import get_logger

logger = get_logger(__name__)

T = TypeVar("T", bound=BaseModel)


def _default_emit(response: Any, **kwargs: Any) -> None:
    try:
        from app.core.llm_usage.emitter import emit_langchain_usage

        emit_langchain_usage(response, **kwargs)
    except Exception:  # noqa: BLE001 - usage is best-effort
        logger.debug("[ROLEPLAY_LAB] usage emit skipped", exc_info=True)


class LabModel:
    def __init__(
        self,
        *,
        room: str,
        roleplay_id: str,
        agent: str,
        hot: bool,
        temperature: Optional[float] = None,
        model: Optional[str] = None,
        language_code: str = "en-IN",
        client: Any = None,
        emit: Any = _default_emit,
        task: Optional[LLMTask] = None,
    ) -> None:
        if client is None:
            from app.llms import create_llm_client

            client = create_llm_client(
                language_code=language_code, temperature=temperature, model=model
            )
        self.client = client
        self.room = room
        self.roleplay_id = roleplay_id
        self.agent = agent
        self.task = task or (
            LLMTask.ROLEPLAY_LAB_TURN if hot else LLMTask.ROLEPLAY_LAB_AGENT
        )
        self._emit = emit

    def _record(self, response: Any) -> None:
        self._emit(
            response,
            task=self.task.value,
            llm_client=self.client,
            room_id=self.room,
            metadata={"roleplayId": self.roleplay_id, "agent": self.agent},
        )

    async def structured(self, schema: Type[T], messages: Sequence[Any]) -> Optional[T]:
        """One JSON answer in ``schema``'s shape, or None if the call or the
        parse failed. The prompt must ask for JSON (json_mode needs it)."""
        llm = self.client.llm_instance
        try:
            runnable = llm.with_structured_output(
                schema, method="json_mode", include_raw=True
            )
        except TypeError:
            runnable = llm.with_structured_output(schema, method="json_mode")
        try:
            result = await runnable.ainvoke(list(messages))
        except Exception:  # noqa: BLE001 - an agent that fails just misses a turn
            logger.warning("[ROLEPLAY_LAB] %s call failed", self.agent, exc_info=True)
            return None
        if isinstance(result, dict) and "parsed" in result:
            if result.get("raw") is not None:
                self._record(result["raw"])
            parsed = result.get("parsed")
        else:
            parsed = result
        if isinstance(parsed, schema):
            return parsed
        if isinstance(parsed, dict):
            try:
                return schema.model_validate(parsed)
            except Exception:  # noqa: BLE001
                return None
        return None

    async def stream(self, messages: Sequence[Any]) -> AsyncIterator[str]:
        """Text as the model writes it; usage is recorded when it ends."""
        total: Any = None
        try:
            async for chunk in self.client.llm_instance.astream(list(messages)):
                total = chunk if total is None else total + chunk
                text = chunk.content if isinstance(chunk.content, str) else ""
                if text:
                    yield text
        finally:
            if total is not None:
                self._record(total)
