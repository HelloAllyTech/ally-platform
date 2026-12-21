"""The Copilot graph and how a run or a Confirm enters it (AF1-LOOP-DESIGN.md §4c).

    START ─(a Confirm for a card that is not this thread's interrupt)→ confirm
    START ─(a planned step)→ propose → approve [interrupt] ─(accepted)→ act
    approve / confirm ─(declined, superseded, settled)→ present → END
    act ─(stale: re-propose once, or the next step)→ propose
    act ─(no step left)→ present → END

Thread id = the Copilot session id. Checkpoints go to the agent runtime's checkpointer
(its own schema in the checkpoint database). Slice 1 of Part C: the plan arrives as
`steps`; classify, plan and read join in the next slice without changing these nodes.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.types import Command
from langsmith.run_helpers import tracing_context

from app.core.copilot_graph.approval import (
    act_node,
    approve_node,
    confirm_node,
    present_node,
    propose_node,
    route_after_act,
    route_after_decision,
    route_after_propose,
    route_from_start,
)
from app.core.copilot_graph.gateway import CopilotGateway, CopilotRunContext
from app.core.copilot_graph.state import RUN_SCOPED_KEYS, CopilotState, Step
from app.core.copilot_graph.understand import understand_node


def build_copilot_graph(
    checkpointer: Optional[BaseCheckpointSaver],
) -> CompiledStateGraph:
    graph = StateGraph(CopilotState, context_schema=CopilotRunContext)
    graph.add_node("understand", understand_node)
    graph.add_node("propose", propose_node)
    graph.add_node("approve", approve_node)
    graph.add_node("confirm", confirm_node)
    graph.add_node("act", act_node)
    graph.add_node("present", present_node)
    graph.add_conditional_edges(
        START, route_from_start, ["confirm", "understand", "propose", "present"]
    )
    graph.add_conditional_edges("understand", route_after_act, ["propose", "present"])
    graph.add_conditional_edges(
        "propose", route_after_propose, ["approve", "propose", "present"]
    )
    graph.add_conditional_edges("approve", route_after_decision, ["act", "present"])
    graph.add_conditional_edges("confirm", route_after_decision, ["act", "present"])
    graph.add_conditional_edges("act", route_after_act, ["propose", "present"])
    graph.add_edge("present", END)
    return graph.compile(checkpointer=checkpointer)


def _config(thread_id: str, run_id: str) -> Dict[str, Any]:
    return {
        "configurable": {"thread_id": thread_id},
        "run_name": "copilot_run",
        "metadata": {"run_id": run_id},
    }


async def _invoke(graph, payload, config, gateway, planner=None) -> CopilotState:
    # Never traced to LangSmith: builders' messages and bot content stay in Ally.
    with tracing_context(enabled=False):
        await graph.ainvoke(
            payload,
            config,
            context=CopilotRunContext(gateway=gateway, planner=planner),
        )
    return (await graph.aget_state(config)).values


async def start_run(
    graph: CompiledStateGraph,
    *,
    thread_id: str,
    run_id: str,
    steps: List[Step],
    gateway: CopilotGateway,
    language: Optional[str] = None,
    message: Optional[str] = None,
    planner: Any = None,
) -> CopilotState:
    """A builder's message, planned into `steps`. Stops at the first card's interrupt.

    Steps belong to the thread: a card proposed by an earlier message can still be
    confirmed later, so its step stays. A new step whose id is taken gets the run's
    prefix.
    """
    config = _config(thread_id, run_id)
    earlier: List[Step] = list(
        (await graph.aget_state(config)).values.get("steps") or []
    )
    taken = {s["step_id"] for s in earlier}
    added: List[Step] = []
    for s in steps:
        s = dict(s)  # type: ignore[assignment]
        if s["step_id"] in taken:
            s["step_id"] = f"{run_id}:{s['step_id']}"
        taken.add(s["step_id"])
        added.append(s)  # type: ignore[arg-type]
    inputs: Dict[str, Any] = {key: None for key in RUN_SCOPED_KEYS}
    inputs.update(
        thread_id=thread_id,
        run_id=run_id,
        steps=earlier + added,
        **({"language": language} if language else {}),
        message=message or None,
        outward=[],
        hooks_log=[],
    )
    return await _invoke(graph, inputs, config, gateway, planner)


async def waiting_interrupt(
    graph: CompiledStateGraph, thread_id: str
) -> Optional[Dict[str, Any]]:
    """The card this thread is paused on, if any."""
    snapshot = await graph.aget_state({"configurable": {"thread_id": thread_id}})
    for task in snapshot.tasks or ():
        for item in task.interrupts or ():
            return item.value
    return None


async def answer_card(
    graph: CompiledStateGraph,
    *,
    thread_id: str,
    run_id: str,
    confirmation_id: str,
    accept: bool,
    gateway: CopilotGateway,
) -> CopilotState:
    """Confirm or Not now on a card. The thread's own interrupt is resumed; any other
    card
    (one left waiting while other messages ran, or one replaced) enters as a new run.

    `gateway` is built afresh for each call: run tokens live 15 minutes and are never
    checkpointed, so a card answered hours later (or after a restart) still writes.
    """
    decision = {"confirmation_id": confirmation_id, "accept": accept}
    config = _config(thread_id, run_id)
    paused = await waiting_interrupt(graph, thread_id)
    if paused and paused.get("confirmation_id") == confirmation_id:
        return await _invoke(
            graph,
            Command(resume=decision, update={"outward": [], "hooks_log": []}),
            config,
            gateway,
        )
    inputs: Dict[str, Any] = {key: None for key in RUN_SCOPED_KEYS}
    inputs.update(run_id=run_id, confirm=decision, outward=[], hooks_log=[])
    return await _invoke(graph, inputs, config, gateway)
