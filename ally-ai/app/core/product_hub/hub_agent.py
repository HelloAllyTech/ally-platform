"""The Hub agent (Product Hub chunk 10c): the Hub's own agent, front-door job.

One person typed a question or a request into Hub Home. ally-be read it (the Hub
classifier), opened a run for that asker and signed a gateway token whose tools are
the run's allowlist: read tools for every run, plus the allowlisted actions for a
request. This graph runs the shared researcher (`agent_parts.researcher`, a LangChain
`create_agent` loop under the run guard) over those tools and ends with one
`submit_answer`. Everything the agent may see or do is decided by ally-be: every tool
call acts as the run's asker, and ally-be keeps only citations a tool returned.

The graph is deliberately small so chunk 13 (the proactive job) adds its nodes here
rather than a second agent: `answer` does the work and `report` settles the run.

No state outlives a run (plan.md HP4), so it compiles without a checkpointer.
"""

from __future__ import annotations

import operator
import time
from dataclasses import dataclass
from typing import Annotated, Any, Dict, List, Optional, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.runtime import Runtime

from app.core.agent_parts.researcher import (
    ResearchBrief,
    SubmitSpec,
    ToolSpec,
    research,
)
from app.core.product_hub.schemas import HubAgentRunRequest
from app.core.strategy_agent.gateway import StrategyGateway
from app.core.strategy_agent.guard import RunGuard

#: The submit tool every run ends with: the reply and the refs it used.
SUBMIT = SubmitSpec(
    name="submit_answer",
    description=(
        "Submit your reply once: the answer (or what you did) in plain words, and the "
        "refs of the sources you used, exactly as the tools returned them."
    ),
    input_schema={
        "type": "object",
        "properties": {
            "text": {"type": "string", "description": "Two to five short sentences."},
            "refs": {
                "type": "array",
                "items": {"type": "string"},
                "description": "Refs a tool returned, e.g. opportunity:OPP-0142.",
            },
        },
        "required": ["text", "refs"],
    },
)

#: What frames the person's words for each mode (their words stay data).
FRAMES = {
    "answer": "Answer this question about the Product Hub, from the Hub's tools only.",
    "request": "Carry out this Product Hub request, if an action tool allows it.",
}

#: Run node timeout: a run is synchronous for the person waiting on Home.
ANSWER_TIMEOUT_S = 100.0


@dataclass
class HubAgentContext:
    request: HubAgentRunRequest
    guard: RunGuard
    gateway: StrategyGateway


class HubAgentState(TypedDict, total=False):
    steps: Annotated[List[Dict[str, Any]], operator.add]
    status: str
    answer: Optional[Dict[str, Any]]
    error: Optional[str]


def _step(name: str, status: str, started: float, **extra: Any) -> Dict[str, Any]:
    return {
        "name": name,
        "status": status,
        "ms": int((time.monotonic() - started) * 1000),
        **extra,
    }


def clean_answer(submission: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Only the shape ally-be reads: text (capped) and refs (strings)."""
    if not isinstance(submission, dict):
        return None
    text = str(submission.get("text") or "").strip()[:2000]
    refs = [r for r in (submission.get("refs") or []) if isinstance(r, str)][:12]
    return {"text": text, "refs": refs} if text else None


async def answer_node(state: HubAgentState, runtime: Runtime[HubAgentContext]):
    ctx = runtime.context
    req = ctx.request
    started = time.monotonic()
    tools = [
        ToolSpec(
            t.name,
            t.description,
            {"type": "object", "properties": {}, **(t.input_schema or {})},
        )
        for t in req.tools
    ]

    async def call(name: str, args: Dict[str, Any]) -> Dict[str, Any]:
        return await ctx.gateway.call(name, args)

    out = await research(
        guard=ctx.guard,
        role_name="hub_agent",
        role=req.role,
        brief=ResearchBrief(questions=[req.words], context=FRAMES[req.mode]),
        tools=tools,
        call_tool=call,
        submit=SUBMIT,
        max_steps=int((req.settings or {}).get("max_steps", 6)),
        # A text reply would end the loop unanswered: every step is a tool call.
        require_tool=True,
    )
    status = {"ok": "done", "budget": "budget"}.get(out.status, out.status)
    return {
        "steps": [
            _step(
                "answer",
                status,
                started,
                cost_usd=round(out.cost_usd, 4),
                model=(out.calls[-1].get("model") if out.calls else None),
                log=[{"status": out.status, "activity": out.activity[:12]}],
                error=out.error,
            )
        ],
        "answer": clean_answer(out.submission),
        **({"status": "budget_spent"} if out.status == "budget" else {}),
        **({"error": out.error} if out.status == "failed" else {}),
    }


def report(state: HubAgentState) -> Dict[str, Any]:
    if state.get("status") == "budget_spent":
        return {}
    if state.get("answer"):
        return {"status": "finished"}
    return {"status": "failed", "error": state.get("error") or "no answer"}


def build_hub_agent_graph() -> CompiledStateGraph:
    g = StateGraph(HubAgentState, context_schema=HubAgentContext)
    g.add_node("answer", answer_node, timeout=ANSWER_TIMEOUT_S)
    g.add_node("report", report)
    g.add_edge(START, "answer")
    g.add_edge("answer", "report")
    g.add_edge("report", END)
    return g.compile(name="product_hub_agent")
