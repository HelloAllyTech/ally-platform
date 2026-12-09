"""The Product Hub's agent runs on LangGraph (chunk 06: the Opportunity case interview).

ally-be claims a run, packs its roles and cap, signs the gateway token and keeps every
piece of interview state; ally-ai runs the Idea agent's graph and writes only through
ally-be's agent gateway. Auth: the service X-API-Key, like every ally-be → ally-ai call.
"""

from fastapi import APIRouter, HTTPException, status
from langgraph.graph.state import CompiledStateGraph

from app.core.agent_runtime import checkpointer as runtime_checkpointer
from app.core.product_hub.hub_agent import build_hub_agent_graph
from app.core.product_hub.hub_agent_runner import run_hub_agent
from app.core.product_hub.interview import build_interview_graph
from app.core.product_hub.runner import run_interview
from app.core.product_hub.schemas import (
    HubAgentRunRequest,
    HubAgentRunResponse,
    InterviewRunRequest,
    InterviewRunResponse,
)

router = APIRouter()

_graph: dict = {}
_hub_agent: dict = {}


def _interview_graph() -> CompiledStateGraph:
    saver = runtime_checkpointer.get_checkpointer()
    if _graph.get("saver") is not saver or "graph" not in _graph:
        _graph["saver"] = saver
        _graph["graph"] = build_interview_graph(saver)
    return _graph["graph"]


@router.post("/interview-runs", response_model=InterviewRunResponse)
async def interview_run(req: InterviewRunRequest) -> InterviewRunResponse:
    if not runtime_checkpointer.checkpointer_available():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="agent checkpoints are unavailable",
        )
    result = await run_interview(_interview_graph(), req)
    return InterviewRunResponse(**result)


@router.post("/agent-runs", response_model=HubAgentRunResponse)
async def hub_agent_run(req: HubAgentRunRequest) -> HubAgentRunResponse:
    """Chunk 10c: one Hub agent run (answer or request) for one asker. No checkpoints:
    nothing outlives the run."""
    if "graph" not in _hub_agent:
        _hub_agent["graph"] = build_hub_agent_graph()
    result = await run_hub_agent(_hub_agent["graph"], req)
    return HubAgentRunResponse(**result)
