"""The run's shared work, as LangGraph state.

The main Deep Agent's state carries four extra channels (themes, findings, drafts,
verdicts) plus the agent's `finish` call. Its subagents are compiled graphs over the
same channels: deepagents passes them the parent's state (all but messages and todos)
and merges what they return, so a theme, a finding or a verdict reaches every later
step without the model copying it. Each channel merges by theme key.
"""

from __future__ import annotations

from typing import Annotated, Any, Dict, List, Optional

from deepagents.graph import DeepAgentState
from langchain_core.messages import AnyMessage
from langgraph.graph.message import add_messages
from typing_extensions import NotRequired, TypedDict


def merge(left: Optional[Dict[str, Any]], right: Optional[Dict[str, Any]]):
    out = dict(left or {})
    out.update(right or {})
    return out


class Workbench(TypedDict, total=False):
    #: theme key -> {key, title, problem, refs, meetsBar, missing, ...}
    themes: Annotated[Dict[str, Any], merge]
    #: theme key -> [signal] the researcher kept (refs a tool returned)
    findings: Annotated[Dict[str, Any], merge]
    #: theme key -> draft (the contract's draft shape, before review)
    drafts: Annotated[Dict[str, Any], merge]
    #: theme key -> {passed, reviewer, reason}
    verdicts: Annotated[Dict[str, Any], merge]


class HubAgentState(DeepAgentState):
    themes: NotRequired[Annotated[Dict[str, Any], merge]]
    findings: NotRequired[Annotated[Dict[str, Any], merge]]
    drafts: NotRequired[Annotated[Dict[str, Any], merge]]
    verdicts: NotRequired[Annotated[Dict[str, Any], merge]]
    #: The agent's `finish` call: watching.
    finish: NotRequired[Optional[Dict[str, Any]]]


class SubagentState(Workbench, total=False):
    """A subagent graph's state: the workbench plus the `task` message."""

    messages: Annotated[List[AnyMessage], add_messages]
    #: Per-theme fan-out input (Send).
    key: str
    #: 12-25: the check that stopped it before a draft, for `ask` (Send).
    failed: str
