"""Scripted chat models for the shared parts' tests: no real model, no network."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from langchain_core.runnables import RunnableLambda

USAGE = {"input_tokens": 1000, "output_tokens": 200, "total_tokens": 1200}


def tool_call(name: str, args: Dict[str, Any], i: int = 0) -> AIMessage:
    return AIMessage(
        content="",
        tool_calls=[{"name": name, "args": args, "id": f"call_{name}_{i}"}],
        usage_metadata=USAGE,
    )


class ScriptedChat(BaseChatModel):
    """`bind_tools` loops get the next scripted AIMessage (or raise an Exception);
    `with_structured_output` calls get the next scripted dict."""

    model_name: str = "gpt-4.1-mini"
    script: List[Any] = []
    structured: List[Any] = []
    seen: List[List[BaseMessage]] = []
    tool_choices: List[Any] = []
    #: The answer shapes `with_structured_output` was given, in order.
    schemas: List[Any] = []

    @property
    def _llm_type(self) -> str:
        return "scripted"

    def bind_tools(self, tools: Any, tool_choice: Any = None, **kwargs: Any):
        self.tool_choices.append(tool_choice)
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs) -> ChatResult:
        self.seen.append(list(messages))
        item = self.script.pop(0) if self.script else AIMessage(content="done")
        if isinstance(item, Exception):
            raise item
        msg = item.model_copy(
            update={
                "usage_metadata": item.usage_metadata or USAGE,
                "response_metadata": {"model_name": self.model_name},
            }
        )
        return ChatResult(generations=[ChatGeneration(message=msg)])

    def with_structured_output(
        self, schema: Dict[str, Any], include_raw: bool = False, **kw
    ):
        self.schemas.append(schema)

        async def answer(messages: Any) -> Dict[str, Any]:
            self.seen.append(messages)
            item: Optional[Any] = self.structured.pop(0) if self.structured else None
            if isinstance(item, Exception):
                raise item
            raw = AIMessage(
                content="",
                usage_metadata=USAGE,
                response_metadata={"model_name": self.model_name},
            )
            return {"raw": raw, "parsed": item, "parsing_error": None}

        return RunnableLambda(answer)


def chat(name: str, script=None, structured=None) -> ScriptedChat:
    return ScriptedChat(
        model_name=name,
        script=list(script or []),
        structured=list(structured or []),
        seen=[],
        tool_choices=[],
        schemas=[],
    )
