"""Ally Storypot agent endpoints: script and storyboard jobs for ally-be.

Stateless and service-to-service: the middleware enforces X-API-Key on all of
/api/v1.

Every job answers 200. A job that could not be answered says so in `meta.failed` with a
`meta.reason` code: ally-be turns that into plain words for the person and keeps their
work. A 5xx here would lose the reason.
"""

from fastapi import APIRouter, Depends, status

from app.core.dependencies import get_storypot_agent_service
from app.core.storypot.service import (
    REASON_MODEL_FAILED,
    StorypotAgentFailure,
    StorypotAgentService,
    claude_is_configured,
)
from app.schemas.storypot import (
    StorypotAnswerMeta,
    StorypotChatChangeRequest,
    StorypotChatChangeResponse,
    StorypotCheckRequest,
    StorypotCheckResponse,
    StorypotPlanScenesRequest,
    StorypotPlanScenesResponse,
    StorypotShareCaptionsRequest,
    StorypotShareCaptionsResponse,
    StorypotStatusResponse,
    StorypotWriteScriptRequest,
    StorypotWriteScriptResponse,
)
from app.utils.logger import get_logger

logger = get_logger(__name__)
router = APIRouter()


@router.get(
    "/status",
    response_model=StorypotStatusResponse,
    status_code=status.HTTP_200_OK,
    tags=["storypot"],
)
async def storypot_status():
    """Whether Claude can be reached from here. Says nothing about the key itself."""
    return StorypotStatusResponse(claude_configured=claude_is_configured())


@router.post(
    "/plan-scenes",
    response_model=StorypotPlanScenesResponse,
    status_code=status.HTTP_200_OK,
    tags=["storypot"],
)
async def plan_scenes(
    payload: StorypotPlanScenesRequest,
    service: StorypotAgentService = Depends(get_storypot_agent_service),
):
    """
    Propose how each scene of an organisation's own script looks, and at most three
    optional rewordings.

    The script's words are never changed here: scenes only name which sentences they
    speak. ally-be rebuilds the storyboard itself, keeps the words exactly, refuses
    on-screen text that is not in the script, and checks the result before saving.
    """
    try:
        plans, meta = await service.plan_scenes(
            sentences=payload.sentences,
            language=payload.language,
            style=payload.style,
            tone=payload.tone,
            rules=payload.rules,
            images=[image.model_dump() for image in payload.images],
            max_scenes=payload.max_scenes,
            model=payload.model,
            prompts=payload.prompts,
        )
        return StorypotPlanScenesResponse(
            meta=StorypotAnswerMeta(**meta),
            scenes=plans.scenes,
            suggestions=plans.suggestions[:3],
        )
    except StorypotAgentFailure as failure:
        return StorypotPlanScenesResponse(
            meta=StorypotAnswerMeta(failed=True, reason=failure.reason)
        )
    except Exception as e:  # noqa: BLE001
        # The class only: an error's text can quote the organisation's script.
        logger.error("Storypot plan-scenes failed unexpectedly: %s", type(e).__name__)
        return StorypotPlanScenesResponse(
            meta=StorypotAnswerMeta(failed=True, reason=REASON_MODEL_FAILED)
        )


def _failed(job: str, error: Exception) -> StorypotAnswerMeta:
    """The reason a job gave no answer, as `meta`. Never the error's own text."""
    if isinstance(error, StorypotAgentFailure):
        return StorypotAnswerMeta(failed=True, reason=error.reason)
    # The class only: an error's text can quote the organisation's content.
    logger.error("Storypot %s failed unexpectedly: %s", job, type(error).__name__)
    return StorypotAnswerMeta(failed=True, reason=REASON_MODEL_FAILED)


@router.post(
    "/check",
    response_model=StorypotCheckResponse,
    status_code=status.HTTP_200_OK,
    tags=["storypot"],
)
async def check(
    payload: StorypotCheckRequest,
    service: StorypotAgentService = Depends(get_storypot_agent_service),
):
    """
    Find the claims in a video that someone must confirm, and anything unsafe.

    It only reports. ally-be decides what blocks approval, and a person confirms each
    claim; nothing here approves or changes a video.
    """
    try:
        result, meta = await service.check(
            lines=payload.lines,
            facts=payload.facts,
            rules=payload.rules,
            strict_topics=payload.strict_topics,
            model=payload.model,
            prompts=payload.prompts,
        )
        return StorypotCheckResponse(
            meta=StorypotAnswerMeta(**meta),
            claims=result.claims,
            safety=result.safety,
            topics=list(result.topics),
        )
    except Exception as e:  # noqa: BLE001
        return StorypotCheckResponse(meta=_failed("check", e))


@router.post(
    "/share-captions",
    response_model=StorypotShareCaptionsResponse,
    status_code=status.HTTP_200_OK,
    tags=["storypot"],
)
async def share_captions(
    payload: StorypotShareCaptionsRequest,
    service: StorypotAgentService = Depends(get_storypot_agent_service),
):
    """Suggest a caption for each platform. A person edits and confirms every one."""
    try:
        result, meta = await service.share_captions(
            title=payload.title,
            lines=payload.lines,
            language=payload.language,
            tone=payload.tone,
            rules=payload.rules,
            platforms=payload.platforms,
            model=payload.model,
            prompts=payload.prompts,
        )
        return StorypotShareCaptionsResponse(
            meta=StorypotAnswerMeta(**meta), captions=result.captions
        )
    except Exception as e:  # noqa: BLE001
        return StorypotShareCaptionsResponse(meta=_failed("share-captions", e))


@router.post(
    "/write-script",
    response_model=StorypotWriteScriptResponse,
    status_code=status.HTTP_200_OK,
    tags=["storypot"],
)
async def write_script(
    payload: StorypotWriteScriptRequest,
    service: StorypotAgentService = Depends(get_storypot_agent_service),
):
    """
    Write a short script and its scenes from an idea or a template, or ask up to three
    questions first when something only the organisation knows is missing.

    Every fact must point at one of the organisation's own facts; ally-be checks each
    one and treats anything unsupported as a claim a person must confirm.
    """
    try:
        draft, meta = await service.write_script(
            kind=payload.kind,
            brief=payload.brief,
            answers=[a.model_dump() for a in payload.answers],
            language=payload.language,
            style=payload.style,
            tone=payload.tone,
            facts=payload.facts,
            rules=payload.rules,
            images=[image.model_dump() for image in payload.images],
            max_scenes=payload.max_scenes,
            model=payload.model,
            prompts=payload.prompts,
        )
        return StorypotWriteScriptResponse(
            meta=StorypotAnswerMeta(**meta),
            questions=draft.questions[:3],
            title=draft.title,
            sentences=draft.sentences,
            scenes=draft.scenes,
        )
    except Exception as e:  # noqa: BLE001
        return StorypotWriteScriptResponse(meta=_failed("write-script", e))


@router.post(
    "/chat-change",
    response_model=StorypotChatChangeResponse,
    status_code=status.HTTP_200_OK,
    tags=["storypot"],
)
async def chat_change(
    payload: StorypotChatChangeRequest,
    service: StorypotAgentService = Depends(get_storypot_agent_service),
):
    """
    Propose the changes a person asked for in the chat.

    A proposal only: ally-be applies it field by field to a copy, validates it, shows
    the person what would change and saves it only when they say so.
    """
    try:
        change, meta = await service.chat_change(
            scenes=payload.scenes,
            request=payload.request,
            language=payload.language,
            own_script=payload.own_script,
            images=[image.model_dump() for image in payload.images],
            max_scenes=payload.max_scenes,
            model=payload.model,
            prompts=payload.prompts,
        )
        return StorypotChatChangeResponse(
            meta=StorypotAnswerMeta(**meta),
            reply=change.reply,
            changes=change.changes[:12],
        )
    except Exception as e:  # noqa: BLE001
        return StorypotChatChangeResponse(meta=_failed("chat-change", e))
