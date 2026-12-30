"""The Product Hub's agent runs on LangGraph (chunk 06: the Opportunity case interview).

ally-be claims a run, packs its roles and cap, signs the gateway token and keeps every
piece of interview state; ally-ai runs the Idea agent's graph and writes only through
ally-be's agent gateway. Auth: the service X-API-Key, like every ally-be → ally-ai call.
"""

from fastapi import APIRouter, HTTPException, status
from langgraph.graph.state import CompiledStateGraph

from app.core.agent_runtime import checkpointer as runtime_checkpointer
from app.core.pm_agent.store import get_pm_agent_store
from app.core.product_hub.generator.runner import start_generator_run
from app.core.product_hub.generator.schemas import GeneratorRunRequest
from app.core.product_hub.hub_agent import answer_graph
from app.core.product_hub.hub_agent_runner import run_hub_agent
from app.core.product_hub.interview import build_interview_graph
from app.core.product_hub.page_check import (
    PageCheckRequest,
    PageCheckResponse,
    check_page,
)
from app.core.product_hub.ranking import RankRequest, RankResponse, rank
from app.core.product_hub.runner import run_interview
from app.core.product_hub.schemas import (
    HubAgentRunRequest,
    HubAgentRunResponse,
    InterviewRunRequest,
    InterviewRunResponse,
)

router = APIRouter()

_graph: dict = {}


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
    nothing outlives the run. The answer graph is the one the generator's researcher
    runs (13g G5)."""
    result = await run_hub_agent(answer_graph(), req)
    return HubAgentRunResponse(**result)


@router.post("/generation-runs", status_code=status.HTTP_202_ACCEPTED)
async def generation_run(req: GeneratorRunRequest) -> dict:
    """Chunk 13g: one weekly generator run. ally-be packed the inputs, reserved the
    cap and signed a token with read tools plus `submit_drafts`. Answered 202 at once;
    the run goes on in the background and ends in exactly one `submit_drafts` call.
    Memory lives in the LangGraph store under `product_hub_agent` (the PM agent's
    store, its own namespace)."""
    if not req.gateway_url:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="gatewayUrl is required: the run cannot reach the gateway",
        )
    start_generator_run(req, store=get_pm_agent_store())
    return {"accepted": True}


@router.post("/ranking", response_model=RankResponse)
async def ranking(req: RankRequest) -> RankResponse:
    """12-28: strategy fit, impact and what the product owners would say of each
    proposal, judged by what they decided before. ally-be weighs them and sorts."""
    return await rank(req)


@router.post("/page-checks", response_model=PageCheckResponse)
async def page_check(req: PageCheckRequest) -> PageCheckResponse:
    """12-29: the one page of a person's PRD, written or as they changed it, and what
    the checks say of it. ally-be keeps the answer and decides whether it may be sent.
    """
    return await check_page(req)
