"""The product PM Agent's LangGraph port, in shadow (Product Hub chunk 13g G2).

ally-be (`pm-agent/shadow/`) posts the packed inputs of one finished TypeScript PM Agent
run; this answers 202 and runs the graph in the background. The graph reads through
ally-be's agent gateway with the run's token and reports once (`submit_shadow_result`).
It files nothing. Auth: the service X-API-Key, like every ally-be → ally-ai call.
"""

from fastapi import APIRouter, status

from app.core.product_pm_agent.runner import start_in_background
from app.core.product_pm_agent.schemas import ShadowRunAccepted, ShadowRunRequest

router = APIRouter()


@router.post(
    "/shadow-runs",
    response_model=ShadowRunAccepted,
    status_code=status.HTTP_202_ACCEPTED,
)
async def shadow_run(req: ShadowRunRequest) -> ShadowRunAccepted:
    started = start_in_background(req)
    return ShadowRunAccepted(
        accepted=started,
        run_id=req.run_id,
        reason=None if started else "already_running",
    )
