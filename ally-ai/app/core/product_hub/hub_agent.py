"""The Hub agent's answer graph (Product Hub chunk 10c, shared since 13g piece G5).

One graph answers every research question the Hub asks of its tools:

- **Home** (`hub_agent_runner.run_hub_agent`): one person typed a question or a
  request into Hub Home. ally-be read it (the Hub classifier), opened a run for that
  asker and signed a gateway token whose tools are the run's allowlist: read tools for
  every run, plus the allowlisted actions for a request. Home calls this graph
  directly, so a reply waits on one research loop and nothing else.
- **The generator** (`generator.researcher`): the weekly Deep Agent's `researcher`
  subagent runs this same graph once per theme, with the run token's read tools and
  its own submit tool, and keeps only what code can check.

What differs between callers is the runtime context (`AnswerJob`): the tools and how
to call them, the role, the submit tool, the step cap and how a submission is
cleaned. The graph runs the shared researcher (`agent_parts.researcher`, a LangChain
`create_agent` loop under the run guard) and ends with one submission. Everything the
agent may see or do is decided by ally-be: every tool call acts as the run's token,
and ally-be keeps only citations a tool returned.

No state outlives a run (plan.md HP4): it compiles with no checkpointer and never
inherits one when a parent graph runs it.
"""

from __future__ import annotations

import operator
import time
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Annotated, Any, Callable, Dict, List, Optional, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.runtime import Runtime

from app.core.agent_parts.researcher import (
    ResearchBrief,
    SubmitSpec,
    ToolCaller,
    ToolSpec,
    research,
)
from app.core.product_hub.schemas import HubAgentRunRequest
from app.core.strategy_agent.gateway import StrategyGateway
from app.core.strategy_agent.guard import RunGuard
from app.core.strategy_agent.schemas import RoleSpec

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


def clean_answer(submission: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Only the shape ally-be reads: text (capped) and refs (strings)."""
    if not isinstance(submission, dict):
        return None
    text = str(submission.get("text") or "").strip()[:2000]
    refs = [r for r in (submission.get("refs") or []) if isinstance(r, str)][:12]
    return {"text": text, "refs": refs} if text else None


@dataclass
class AnswerJob:
    """One answer run's caller-specific parts (the graph's runtime context)."""

    guard: RunGuard
    #: The guard's role name (booked on every model call).
    role_name: str
    role: RoleSpec
    tools: List[ToolSpec]
    call_tool: ToolCaller
    submit: SubmitSpec = field(default_factory=lambda: SUBMIT)
    max_steps: int = 6
    #: A text reply would end the loop unanswered: every step is a tool call.
    require_tool: bool = True
    #: A submission -> what the run answers (None when there is no answer).
    clean: Callable[[Optional[Dict[str, Any]]], Optional[Dict[str, Any]]] = clean_answer


def tool_specs(tools: List[Any]) -> List[ToolSpec]:
    """Gateway tool definitions as the researcher's tool specs."""
    return [
        ToolSpec(
            t.name,
            t.description,
            {"type": "object", "properties": {}, **(t.input_schema or {})},
        )
        for t in tools
    ]


def home_job(
    req: HubAgentRunRequest, guard: RunGuard, gateway: StrategyGateway
) -> AnswerJob:
    """Home's answer run: the token's tools, the Hub agent role, `submit_answer`."""
    return AnswerJob(
        guard=guard,
        role_name="hub_agent",
        role=req.role,
        tools=tool_specs(req.tools),
        call_tool=gateway.call,
        max_steps=int((req.settings or {}).get("max_steps", 6)),
    )


def home_input(req: HubAgentRunRequest) -> Dict[str, Any]:
    """Home's question: the person's words, framed by the mode (they stay data)."""
    return {"steps": [], "questions": [req.words], "frame": FRAMES[req.mode]}


class HubAgentState(TypedDict, total=False):
    #: Input: the questions to answer, most important first, and what frames them.
    questions: List[str]
    frame: str
    steps: Annotated[List[Dict[str, Any]], operator.add]
    status: str
    #: The submission as the caller's `clean` left it.
    answer: Optional[Dict[str, Any]]
    #: The research loop's own status: ok | no_submission | budget | failed |
    #: unavailable.
    outcome: str
    error: Optional[str]


def _step(name: str, status: str, started: float, **extra: Any) -> Dict[str, Any]:
    return {
        "name": name,
        "status": status,
        "ms": int((time.monotonic() - started) * 1000),
        **extra,
    }


async def answer_node(state: HubAgentState, runtime: Runtime[AnswerJob]):
    job = runtime.context
    started = time.monotonic()
    out = await research(
        guard=job.guard,
        role_name=job.role_name,
        role=job.role,
        brief=ResearchBrief(
            questions=list(state.get("questions") or []),
            context=state.get("frame") or "",
        ),
        tools=job.tools,
        call_tool=job.call_tool,
        submit=job.submit,
        max_steps=job.max_steps,
        require_tool=job.require_tool,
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
        "answer": job.clean(out.submission),
        "outcome": out.status,
        **({"status": "budget_spent"} if out.status == "budget" else {}),
        **({"error": out.error} if out.status == "failed" else {}),
    }


def report(state: HubAgentState) -> Dict[str, Any]:
    if state.get("status") == "budget_spent":
        return {}
    if state.get("answer"):
        return {"status": "finished"}
    return {"status": "failed", "error": state.get("error") or "no answer"}


def build_hub_agent_graph(timeout_s: float = ANSWER_TIMEOUT_S) -> CompiledStateGraph:
    g = StateGraph(HubAgentState, context_schema=AnswerJob)
    g.add_node("answer", answer_node, timeout=timeout_s)
    g.add_node("report", report)
    g.add_edge(START, "answer")
    g.add_edge("answer", "report")
    g.add_edge("report", END)
    # checkpointer=False: run inside a parent graph (the generator's researcher), it
    # still keeps no state (HP4) rather than inheriting the parent's checkpointer.
    return g.compile(name="product_hub_agent", checkpointer=False)


@lru_cache(maxsize=1)
def answer_graph() -> CompiledStateGraph:
    """The one compiled answer graph Home and the generator's researcher share."""
    return build_hub_agent_graph()
