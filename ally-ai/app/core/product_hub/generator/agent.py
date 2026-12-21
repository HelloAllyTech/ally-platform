"""The Hub Deep Agent (chunk 13g): one `create_deep_agent`, the Debrief PM agent's
pattern (`app/core/pm_agent/agent.py`).

- **Planning:** LangChain's todo list (`write_todos`).
- **Subagents** are fixed LangGraph graphs (`CompiledSubAgent`), not tool loops the
  model steers: `grouping`, `researcher`, `drafter`, `reviewer`. They read and write
  the run's workbench channels (`state.HubAgentState`), so themes, findings, drafts
  and verdicts pass between steps without the model copying them. The default
  `general-purpose` subagent is replaced by a stub that code refuses, so no subagent
  can do anything but those four jobs.
- **Memory:** `/memories/` is the LangGraph store under `("product_hub_agent",
  "memories")`, loaded into every run (`memory=`). Every other path is this run's
  scratch state.
- **Run guard:** `HubAgentGuard` reserves each of the agent's own model calls against
  the run cap before it starts (else the agent is told to finish, no call made), books
  its spend and `llm_usage`, and puts the backup model behind LangChain's fallback.
- **One way out:** the agent calls `finish` (what to watch, lessons). It never calls
  `submit_drafts`: the runner builds that payload from the verdicts, in code.
"""

from __future__ import annotations

import time
from typing import Any, Awaitable, Callable, Dict, List, Optional

from deepagents import CompiledSubAgent, FilesystemPermission, create_deep_agent
from deepagents.backends import CompositeBackend, StateBackend, StoreBackend
from langchain.agents.middleware import (
    AgentMiddleware,
    ModelFallbackMiddleware,
    ModelRequest,
    ModelResponse,
    TodoListMiddleware,
    ToolCallRequest,
)
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.tools import InjectedToolCallId, tool
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.store.base import BaseStore
from langgraph.types import Command
from typing_extensions import Annotated

from app.core.agent_parts.guarded import _chars
from app.core.product_hub.generator.drafter import build_drafter_graph
from app.core.product_hub.generator.grouping import build_grouping_graph
from app.core.product_hub.generator.memory import MEMORY_FILE, MEMORY_NAMESPACE
from app.core.product_hub.generator.researcher import build_researcher_graph
from app.core.product_hub.generator.reviewer import build_reviewer_graph
from app.core.product_hub.generator.runtime import HubRun
from app.core.product_hub.generator.state import HubAgentState

BUDGET_SPENT = (
    "The run's budget is spent. Stop now: call `finish` if you have not, then end."
)
STUB = "general-purpose"
STUB_REFUSAL = (
    "Not available in this run. Use grouping, researcher, drafter or reviewer."
)


class HubAgentGuard(AgentMiddleware):
    """The main agent's model calls under the run guard."""

    def __init__(self, run: HubRun, names: List[str]) -> None:
        super().__init__()
        self.run = run
        self.names = names

    @property
    def name(self) -> str:
        return "HubAgentGuard"

    async def awrap_model_call(
        self,
        request: ModelRequest,
        handler: Callable[[ModelRequest], Awaitable[ModelResponse]],
    ):
        run = self.run
        role_name = "scout" if run.request.mode == "candidates" else "agent"
        role = run.roles[role_name]
        if run.stopped_for_budget or not run.guard.can_start(
            self.names, _chars(request), role.max_tokens
        ):
            run.stopped_for_budget = True
            return ModelResponse(result=[AIMessage(content=BUDGET_SPENT)])
        started = time.monotonic()
        response = await handler(request)
        raw = response.result[-1] if response.result else None
        call = run.guard.book(
            role_name, role, raw, self.names, int((time.monotonic() - started) * 1000)
        )
        calls = [c.get("name") for c in (getattr(raw, "tool_calls", None) or [])]
        run.step(
            "agent",
            "done",
            started,
            cost_usd=call["costUsd"],
            model=call["model"],
            log=[{"tools": calls}],
        )
        return response

    async def awrap_tool_call(
        self,
        request: ToolCallRequest,
        handler: Callable[[ToolCallRequest], Awaitable[Any]],
    ):
        call = request.tool_call
        args = call.get("args") or {}
        if call.get("name") == "task" and args.get("subagent_type") == STUB:
            return ToolMessage(STUB_REFUSAL, tool_call_id=call.get("id") or "")
        return await handler(request)


@tool
def finish(
    watching: List[Dict[str, str]],
    lessons: List[Dict[str, str]],
    tool_call_id: Annotated[str, InjectedToolCallId],
) -> Command:
    """Call once, last. `watching`: themes to keep an eye on, each
    {"themeKey", "missing"} (what evidence would make it a draft). `lessons`: one or
    two things learned this week, each {"decisionId" (or ""), "lesson"} in your own
    words; a lesson about a product owner decision names its decisionId."""
    clean_watch = [
        {
            "themeKey": str(w.get("themeKey") or ""),
            "missing": str(w.get("missing") or ""),
        }
        for w in watching or []
        if isinstance(w, dict) and w.get("themeKey")
    ][:20]
    clean_lessons = [
        {
            "decisionId": str(lesson.get("decisionId") or ""),
            "lesson": str(lesson.get("lesson") or "")[:500],
        }
        for lesson in lessons or []
        if isinstance(lesson, dict) and lesson.get("lesson")
    ][:10]
    return Command(
        update={
            "finish": {"watching": clean_watch, "lessons": clean_lessons},
            "messages": [ToolMessage("Recorded. Stop now.", tool_call_id=tool_call_id)],
        }
    )


#: The agent writes its memory file and scratch, nothing else outside the run.
MAIN_FILES = [
    FilesystemPermission(operations=["write"], paths=["/skills/**"], mode="deny")
]


def build_backend(store: BaseStore) -> CompositeBackend:
    return CompositeBackend(
        default=StateBackend(),
        routes={
            "/memories/": StoreBackend(
                namespace=lambda _rt: MEMORY_NAMESPACE, store=store
            ),
        },
    )


def build_subagents(run: HubRun, memory_themes: Dict[str, Dict[str, Any]]) -> List[Any]:
    # Piece 9: the weekly candidates run only groups and researches; code picks the
    # candidates, and the owner's 👍 ones are drafted in a run of their own.
    scouting = run.request.mode == "candidates"
    subs: List[Any] = [
        CompiledSubAgent(
            name="grouping",
            description=(
                "Groups every signal of the run into themes by meaning and checks each "
                "against the evidence bar. Call once, first; no input needed."
            ),
            runnable=build_grouping_graph(run, memory_themes),
        ),
        CompiledSubAgent(
            name="researcher",
            description=(
                "Researches themes side by side with the read tools and adds the "
                "signals they return; a theme below the bar can reach it this way. "
                "Name the theme keys to research."
            ),
            runnable=build_researcher_graph(run),
        ),
    ]
    if not scouting:
        subs += [
            CompiledSubAgent(
                name="drafter",
                description=(
                    "Writes a draft Opportunity (PRD, summary, claims, questions) per "
                    "theme. Name the theme keys to draft, best first."
                ),
                runnable=build_drafter_graph(run),
            ),
            CompiledSubAgent(
                name="reviewer",
                description=(
                    "Checks each draft against the goal spec; code drops a failing "
                    "draft with its reason. Name the drafted theme keys."
                ),
                runnable=build_reviewer_graph(run, memory_themes),
            ),
        ]
    subs.append(
        {
            "name": STUB,
            "description": "Not available in this run: never call it.",
            "system_prompt": STUB_REFUSAL,
            "tools": [],
        }
    )
    return subs


def build_hub_agent(
    *,
    run: HubRun,
    store: BaseStore,
    memory_themes: Dict[str, Dict[str, Any]],
    checkpointer: Optional[BaseCheckpointSaver] = None,
):
    """The weekly run's Deep Agent. Raises when no priced Google model can run here."""
    role = run.roles["scout" if run.request.mode == "candidates" else "agent"]
    built = run.guard.models_for(role)
    if not built:
        raise RuntimeError("no priced model of the agent role can run here")
    names = [n for n, _ in built]
    middleware: List[Any] = [TodoListMiddleware(), HubAgentGuard(run, names)]
    if len(built) > 1:
        middleware.append(ModelFallbackMiddleware(*[m for _, m in built[1:]]))
    return create_deep_agent(
        model=built[0][1],
        tools=[finish],
        system_prompt=role.system,
        middleware=middleware,
        subagents=build_subagents(run, memory_themes),
        memory=[MEMORY_FILE],
        permissions=MAIN_FILES,
        backend=build_backend(store),
        store=store,
        checkpointer=checkpointer,
        state_schema=HubAgentState,
        name="product_hub_generator",
    )
