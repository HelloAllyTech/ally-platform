"""Agents v2 runtime endpoint — the conversational agent, run as a LangGraph loop.

On unless AGENT_RUNTIME__ENABLED is set false, when every run route here answers 404
and ally-be answers in safe mode. It doesn't need the checkpoint database: without one
(or with one that couldn't be opened) runs are answered and simply not stored. The
builder's /instructions routes are on `builder_router` instead and always answer: they
make no model call and open nothing. Every run adds a run id and a per-step trace (with
Postgres, a stored checkpoint too) to what /knowledge-agent/answer returns. /run and
/run/stream share one runner (agent_runtime/runner.py).
"""

import asyncio

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from langgraph.graph.state import CompiledStateGraph

from app.api.v1.endpoints.knowledge_agent import knowledge_errors
from app.core.agent_runtime.graph import get_agent_graph
from app.core.agent_runtime.instructions import check_owner_text
from app.core.agent_runtime.instructions import describe as describe_instructions
from app.core.agent_runtime.instructions_judge import judge_owner_text
from app.core.agent_runtime.reply_judge import judge_reply
from app.core.agent_runtime.rule_judge import judge_rule
from app.core.agent_runtime.runner import execute, stream
from app.core.config import settings
from app.core.dependencies import get_knowledge_agent_service
from app.core.knowledge_agent.agent import KnowledgeAgentService
from app.core.memory_lines import service as memory_lines
from app.schemas.agent_runtime import (
    AgentRunRequest,
    AgentRunResponse,
    ConversationSummaryRequest,
    ConversationSummaryResponse,
    InstructionsResponse,
    MemoryCheckRequest,
    MemoryCheckResponse,
    OwnerTextCheckRequest,
    OwnerTextCheckResponse,
    OwnerTextJudgeRequest,
    OwnerTextJudgeResponse,
    ReplyJudgeRequest,
    ReplyJudgeResponse,
    RuleJudgeRequest,
    RuleJudgeResponse,
)
from app.utils.logger import get_logger

logger = get_logger(__name__)


def require_agent_runtime() -> None:
    """404, not 403: while the runtime is off the route should not appear to exist."""
    if not settings.AGENT_RUNTIME.ENABLED:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")


async def get_graph(
    service: KnowledgeAgentService = Depends(get_knowledge_agent_service),
) -> CompiledStateGraph:
    return get_agent_graph(service)


router = APIRouter(dependencies=[Depends(require_agent_runtime)])
# The owner's "How it works" and the instructions safety check: plain functions of the
# request, so they don't wait for the runtime to be switched on.
builder_router = APIRouter()


@router.post(
    "/run",
    response_model=AgentRunResponse,
    status_code=status.HTTP_200_OK,
    tags=["agent_runtime"],
)
async def run(
    payload: AgentRunRequest,
    graph: CompiledStateGraph = Depends(get_graph),
):
    """
    Answer one message through the agent graph.

    Same outcomes and status codes as /knowledge-agent/answer — `answer`, `decline`
    and `clarify` are all 200, and a failure maps to the same 502/503/500 — so a
    caller can switch between the two without new error handling. A run past
    AGENT_RUNTIME__RUN_TIMEOUT_SECONDS is cancelled and answers 504.
    """
    timed_out = False
    with knowledge_errors("Unexpected error in an agent run"):
        try:
            return await execute(graph, payload)
        except TimeoutError:
            # Outside knowledge_errors, which would make it a 500.
            timed_out = True
    if timed_out:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="The agent run timed out",
        )


@builder_router.post(
    "/instructions",
    response_model=InstructionsResponse,
    status_code=status.HTTP_200_OK,
    tags=["agent_runtime"],
)
async def instructions(payload: AgentRunRequest):
    """
    The instructions a run for this bot starts from, without running it (chunk 20d-2,
    the owner's "How it works"). Built by the same code `/agent/run` uses, from the
    same request, so what the owner reads is what the assistant follows. No model call.
    """
    return describe_instructions(payload.to_bot())


@builder_router.post(
    "/instructions/check",
    response_model=OwnerTextCheckResponse,
    status_code=status.HTTP_200_OK,
    tags=["agent_runtime"],
)
async def check_instructions(payload: OwnerTextCheckRequest):
    """The builder's safety check on text an owner typed into their instructions."""
    return check_owner_text(payload.text)


@builder_router.post(
    "/instructions/judge",
    response_model=OwnerTextJudgeResponse,
    status_code=status.HTTP_200_OK,
    tags=["agent_runtime"],
)
async def judge_instructions(payload: OwnerTextJudgeRequest) -> OwnerTextJudgeResponse:
    """The model judge on owner text at Apply. Always 200: on any failure or timeout
    `failed` and `conflict` are both true, so ally-be fails closed."""
    try:
        verdict = await asyncio.wait_for(
            judge_owner_text(payload.text, payload.rules, prompts=payload.prompts),
            timeout=settings.AGENT_RUNTIME.MEMORY_CALL_TIMEOUT_SECONDS * 2 + 2,
        )
        return OwnerTextJudgeResponse(**verdict)
    except Exception:
        logger.exception("Instructions judge failed; refusing the text")
        return OwnerTextJudgeResponse(conflict=True, failed=True)


@builder_router.post(
    "/rules/judge",
    response_model=RuleJudgeResponse,
    status_code=status.HTTP_200_OK,
    tags=["agent_runtime"],
)
async def judge_rule_endpoint(payload: RuleJudgeRequest) -> RuleJudgeResponse:
    """GR1: whether a reply followed one safety rule. Always 200: on any failure or
    timeout `failed` is true and `followed` false, so a rule is never passed unchecked.
    """
    try:
        verdict = await asyncio.wait_for(
            judge_rule(
                payload.rule, payload.message, payload.reply, prompts=payload.prompts
            ),
            timeout=settings.AGENT_RUNTIME.MEMORY_CALL_TIMEOUT_SECONDS * 2 + 2,
        )
        return RuleJudgeResponse(**verdict)
    except Exception:
        logger.exception("Rule judge failed; counting the rule as not followed")
        return RuleJudgeResponse(applies=False, followed=False, failed=True)


@builder_router.post(
    "/replies/judge",
    response_model=ReplyJudgeResponse,
    status_code=status.HTTP_200_OK,
    tags=["agent_runtime"],
)
async def judge_reply_endpoint(payload: ReplyJudgeRequest) -> ReplyJudgeResponse:
    """MESH1 nightly model check: grades one sampled reply. Always 200: on any
    failure `failed` is true and nothing is scored."""
    try:
        verdict = await asyncio.wait_for(
            judge_reply(
                question=payload.question,
                reply=payload.reply,
                sources=payload.sources,
                language=payload.language,
                judged_model=payload.judged_model,
                prompts=payload.prompts,
            ),
            timeout=settings.AGENT_RUNTIME.MEMORY_CALL_TIMEOUT_SECONDS * 2 + 2,
        )
        return ReplyJudgeResponse(**verdict)
    except Exception:
        logger.warning("Reply judge failed; the call stays unscored", exc_info=False)
        return ReplyJudgeResponse(failed=True)


@router.post("/run/stream", tags=["agent_runtime"])
async def run_stream(
    payload: AgentRunRequest,
    graph: CompiledStateGraph = Depends(get_graph),
):
    """
    The same run as /run, as Server-Sent Events: `run_started`, then `status` and
    `step` as they happen, the checked reply as `token` events, and `final` —
    exactly /run's response — or `error {code}` (timeout, upstream, internal).
    A comment line every 10 s keeps the connection alive; disconnecting cancels
    the run.
    """
    return StreamingResponse(
        stream(graph, payload),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@builder_router.post(
    "/memory-check",
    response_model=MemoryCheckResponse,
    status_code=status.HTTP_200_OK,
    tags=["agent_runtime"],
)
async def memory_check(payload: MemoryCheckRequest) -> MemoryCheckResponse:
    """Which memory lines a health assistant may keep (chunk 8a). Always 200: on any
    failure `failed` is true and nothing is kept, so ally-be fails closed."""
    try:
        keep = await memory_lines.check_lines(
            payload.lines, payload.never_store, prompts=payload.prompts
        )
        return MemoryCheckResponse(keep=keep)
    except Exception:
        logger.exception("Memory check failed; keeping none of %d", len(payload.lines))
        return MemoryCheckResponse(keep=[False] * len(payload.lines), failed=True)


@builder_router.post(
    "/conversation-summary",
    response_model=ConversationSummaryResponse,
    status_code=status.HTTP_200_OK,
    tags=["agent_runtime"],
)
async def conversation_summary(
    payload: ConversationSummaryRequest,
) -> ConversationSummaryResponse:
    """A chat's new rolling summary (chunk 8a). Always 200: on failure `failed` is
    true and ally-be keeps the old summary."""
    try:
        text = await memory_lines.summarize(
            payload.summary,
            [m.model_dump() for m in payload.messages],
            health=payload.health,
            prompts=payload.prompts,
        )
        return ConversationSummaryResponse(summary=text)
    except Exception:
        logger.exception("Conversation summary failed; the old one stays")
        return ConversationSummaryResponse(failed=True)
