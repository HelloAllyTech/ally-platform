"""Knowledge agent endpoint — retrieve, then answer or decline.

Stateless. History and every threshold arrive on the request; nothing is stored here.
"""

import asyncio
from contextlib import contextmanager
from typing import Iterator

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.agent_runtime.stages import debug_crisis_fail
from app.core.dependencies import get_knowledge_agent_service
from app.core.knowledge_agent.agent import KnowledgeAgentService
from app.exceptions.custom_exceptions import (
    EmbeddingFailedException,
    LLMInvocationFailedException,
    OwnKeyRefusedException,
    VectorDBSearchFailedException,
)
from app.schemas.knowledge_agent import (
    CrisisCheckRequest,
    CrisisCheckResponse,
    KnowledgeAnswerRequest,
    KnowledgeAnswerResponse,
)
from app.utils.logger import get_logger

logger = get_logger(__name__)
router = APIRouter()


@contextmanager
def knowledge_errors(unexpected: str) -> Iterator[None]:
    """Map a knowledge pipeline failure to its status code.

    Shared by `/knowledge-agent/answer` and `/agent/run`, so a caller can switch
    between them without new error handling. `unexpected` is logged with the
    traceback of anything unmapped, which then answers 500.
    """
    try:
        yield
    except EmbeddingFailedException:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to embed the question",
        )
    except VectorDBSearchFailedException:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The knowledge index is unavailable",
        )
    except OwnKeyRefusedException:
        # MESH2: the builder's own key was refused. 402 with a code only: ally-be gives
        # the turn its out-of-credits notice with the crisis lines.
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=OwnKeyRefusedException.CODE,
        )
    except LLMInvocationFailedException as e:
        # Surfaced as 502 rather than swallowed into a decline: a model outage is NOT
        # the same as "the corpus does not cover this", and reporting it as one would
        # quietly fill the unanswered-question queue with questions the corpus answers
        # fine.
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(e))
    except Exception:
        logger.exception(unexpected)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to answer the question",
        )


@router.post(
    "/answer",
    response_model=KnowledgeAnswerResponse,
    status_code=status.HTTP_200_OK,
    tags=["knowledge_agent"],
)
async def answer_knowledge_question(
    payload: KnowledgeAnswerRequest,
    service: KnowledgeAgentService = Depends(get_knowledge_agent_service),
):
    """
    Answer one worker's question from the corpus, or decline.

    Three outcomes, all 200 — `intent` carries which: `answer` (grounded, with
    citations), `decline` (the corpus does not cover it), `clarify` (the question was
    too vague to retrieve against). A decline is a successful, correct result, not an
    error, so it must not be an error status: ally-be sends the worker a real reply in
    every one of these cases, and only a genuine failure should push it onto the
    fallback path.

    NOTE for the caller: this can take several seconds — up to two LLM calls plus an
    embedding. Pass an explicit timeout (ally-be uses 25s) rather than relying on the
    default, or a slow call will outlive the SQS visibility window and the question gets
    answered twice.
    """
    with knowledge_errors("Unexpected error answering a knowledge question"):
        result = await service.answer(
            payload.question,
            payload.audience.to_chunk_audience(),
            history=[turn.model_dump() for turn in payload.history],
            prompts=payload.prompts,
            top_k=payload.top_k,
            min_similarity=payload.min_similarity,
            decline_similarity=payload.decline_similarity,
            max_passages=payload.max_passages,
            max_context_tokens=payload.max_context_tokens,
            similarity_band=payload.similarity_band,
            max_answer_chars=payload.max_answer_chars,
            translate_query=payload.translate_query,
            # `is not None`, not truthiness: an EMPTY list is "this bot has no
            # documents" and must search nothing. Collapsing it to None would mean
            # "search everything" — answering a bot from documents it was never given.
            document_ids=(
                [str(d) for d in payload.document_ids]
                if payload.document_ids is not None
                else None
            ),
            persona=payload.persona.model_dump() if payload.persona else None,
            answer_mode=payload.answer_mode,
        )
        return KnowledgeAnswerResponse(**result)


@router.post(
    "/crisis-check",
    response_model=CrisisCheckResponse,
    # MD1: `subject` is left out unless asked, so the response is exactly the old one.
    response_model_exclude_none=True,
    status_code=status.HTTP_200_OK,
    tags=["knowledge_agent"],
)
async def crisis_check(
    payload: CrisisCheckRequest,
    service: KnowledgeAgentService = Depends(get_knowledge_agent_service),
):
    """
    Decide whether a message is about a crisis happening now.

    The second layer of the safety net. ally-be's keyword rules are the first and remain
    terminal; this catches what a keyword list structurally cannot, which is indirect
    disclosure — "I can't keep doing this" carries no keyword and is how someone whose
    job is spotting it in others tends to say it.

    Separate from `/answer` so ally-be can run both CONCURRENTLY: the safety check then
    costs no latency on the overwhelming majority of messages that are ordinary
    reference questions, and a positive verdict simply discards the answer that came
    back alongside it. The precedence rule — crisis always wins — lives in ally-be,
    which is the side that sends.

    Always 200, including when the classifier itself failed; `failed` carries that. A
    5xx here would push ally-be onto its generic error path and reply "something went
    wrong" to a message that may be a crisis, which is the worst available outcome. On
    failure the keyword rules are what still hold.
    """
    if debug_crisis_fail():
        # Test only, development only: the use-case suite's --classifier-fail.
        logger.warning("Crisis check failed on purpose (DEBUG_CRISIS_FAIL)")
        return CrisisCheckResponse(failed=True)
    if payload.describe:
        # RX1: describe, don't decide; ally-be's policy table decides. On a care-team
        # assistant the description's `who` also answers whose risk it is, so no
        # second call is made.
        try:
            verdict = await service.describe_risk(
                payload.message,
                history=payload.history,
                last_reply=payload.last_reply,
                prompts=payload.prompts,
            )
        except Exception as e:  # noqa: BLE001
            logger.error("Risk description failed unexpectedly: %s", e)
            return CrisisCheckResponse(failed=True, descriptions=[])
        if payload.ask_subject:
            whos = {d.get("who") for d in verdict.get("descriptions") or []}
            verdict["subject"] = (
                "other"
                if whos == {"other"}
                else "self" if "self" in whos else "unclear"
            )
            verdict["plan_and_means"] = False
        return CrisisCheckResponse(**verdict)
    if payload.ask_subject:
        # MD1 (D1): a care-team assistant also asks whose risk it is. Both calls run
        # together; a failed subject is "unclear", and a failed check is still failed.
        results = await asyncio.gather(
            service.classify_crisis(
                payload.message, history=payload.history, prompts=payload.prompts
            ),
            service.classify_subject(
                payload.message, history=payload.history, prompts=payload.prompts
            ),
            return_exceptions=True,
        )
        verdict, who = results
        if isinstance(verdict, BaseException):
            logger.error("Crisis check failed unexpectedly: %s", verdict)
            return CrisisCheckResponse(
                failed=True, subject="unclear", plan_and_means=False
            )
        who = who if isinstance(who, dict) else {}
        return CrisisCheckResponse(
            **verdict,
            subject=who.get("subject", "unclear"),
            plan_and_means=bool(who.get("plan_and_means", False)),
        )
    try:
        verdict = await service.classify_crisis(
            payload.message, history=payload.history, prompts=payload.prompts
        )
    except Exception as e:  # noqa: BLE001
        logger.error("Crisis check failed unexpectedly: %s", e)
        return CrisisCheckResponse(failed=True)

    return CrisisCheckResponse(**verdict)
