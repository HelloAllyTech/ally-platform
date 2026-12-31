"""The Storypot agent: Claude proposes, ally-be decides.

Every job here returns data in a fixed shape (`app.core.storypot.schemas`). Nothing the
model writes is run, saved or shown until ally-be has rebuilt it field by field and
checked it.

Model rules for Storypot:
- Claude only, reached through the shared dispatcher. The model name comes from
  ally-be's Storypot settings on each request; it is never fixed here.
- `never_fallback=True`: a failure is never answered by another company's model.
- One retry, then a clear failure the caller reports to the person.
"""

from __future__ import annotations

from typing import Any, Dict, Optional, Sequence, Tuple, Type, TypeVar

from pydantic import BaseModel

from app.core.config import settings
from app.core.llm.dispatch import generate_structured
from app.core.llm_usage.tasks import LLMTask
from app.core.storypot.prompt import (
    build_chat_change_prompt,
    build_check_prompt,
    build_plan_scenes_prompt,
    build_share_captions_prompt,
    build_write_script_prompt,
)
from app.core.storypot.schemas import (
    ChatChange,
    CheckResult,
    ScenePlans,
    ScriptDraft,
    ShareCaptions,
)
from app.utils.logger import get_logger

logger = get_logger(__name__)

TSchema = TypeVar("TSchema", bound=BaseModel)

CLAUDE_PREFIX = "claude-"
ATTEMPTS = 2
PLAN_MAX_TOKENS = 4096
PLAN_TIMEOUT_SECONDS = 90.0

# Why a job did not produce an answer. ally-be turns each into plain words.
REASON_NO_KEY = "no_key"
REASON_NOT_CLAUDE = "not_claude"
REASON_EMPTY_PROMPT = "empty_prompt"
REASON_MODEL_FAILED = "model_failed"


class StorypotAgentFailure(Exception):
    """A Storypot job could not be answered. `reason` is one of the REASON_ codes."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


def claude_is_configured() -> bool:
    return bool((settings.ANTHROPIC.API_KEY or "").strip())


class StorypotAgentService:
    """Stateless: it only builds a prompt and calls the shared dispatcher."""

    async def _ask(
        self,
        *,
        schema: Type[TSchema],
        prompt: str,
        task: LLMTask,
        model: str,
        max_tokens: int,
        timeout: float,
    ) -> Tuple[TSchema, Dict[str, Any]]:
        if not (model or "").startswith(CLAUDE_PREFIX):
            raise StorypotAgentFailure(REASON_NOT_CLAUDE)
        if not claude_is_configured():
            raise StorypotAgentFailure(REASON_NO_KEY)
        if not prompt:
            raise StorypotAgentFailure(REASON_EMPTY_PROMPT)

        for attempt in range(1, ATTEMPTS + 1):
            try:
                parsed, meta = await generate_structured(
                    schema=schema,
                    prompt=prompt,
                    task=task.value,
                    provider="anthropic",
                    model=model,
                    max_tokens=max_tokens,
                    never_fallback=True,
                    timeout=timeout,
                )
                return parsed, {
                    "provider": str((meta or {}).get("provider") or "anthropic"),
                    "model": str((meta or {}).get("model") or model),
                    "attempts": attempt,
                    # Sizes, not tokens: the dispatcher reports tokens to ally-be's
                    # usage log on its own. ally-be uses these for the estimate it
                    # records against the organisation's Storypot credits.
                    "prompt_chars": len(prompt),
                    "answer_chars": len(parsed.model_dump_json()),
                }
            # noqa: BLE001 below — any failure of the call is retried once, then
            # reported as one plain reason. The exception's text can quote the
            # organisation's script, so only its class is logged.
            except Exception as e:  # noqa: BLE001
                logger.warning(
                    "Storypot %s failed (attempt %d of %d): %s",
                    task.value,
                    attempt,
                    ATTEMPTS,
                    type(e).__name__,
                )
        raise StorypotAgentFailure(REASON_MODEL_FAILED)

    async def plan_scenes(
        self,
        *,
        sentences: Sequence[str],
        language: str,
        style: str,
        tone: str,
        rules: Sequence[str],
        images: Sequence[Dict[str, str]],
        max_scenes: int,
        model: str,
        prompts: Optional[Dict[str, Any]] = None,
    ) -> Tuple[ScenePlans, Dict[str, Any]]:
        """Scene plans for an organisation's own script, plus optional rewordings."""
        prompt = build_plan_scenes_prompt(
            sentences=sentences,
            language=language,
            style=style,
            tone=tone,
            rules=rules,
            images=images,
            max_scenes=max_scenes,
            prompts=prompts,
        )
        return await self._ask(
            schema=ScenePlans,
            prompt=prompt,
            task=LLMTask.STORYPOT_PLAN_SCENES,
            model=model,
            max_tokens=PLAN_MAX_TOKENS,
            timeout=PLAN_TIMEOUT_SECONDS,
        )

    async def check(
        self,
        *,
        lines: Sequence[str],
        facts: Sequence[str],
        rules: Sequence[str],
        strict_topics: Sequence[str],
        model: str,
        prompts: Optional[Dict[str, Any]] = None,
    ) -> Tuple[CheckResult, Dict[str, Any]]:
        """Claims that need confirming and safety problems, before approval."""
        prompt = build_check_prompt(
            lines=lines,
            facts=facts,
            rules=rules,
            strict_topics=strict_topics,
            prompts=prompts,
        )
        return await self._ask(
            schema=CheckResult,
            prompt=prompt,
            task=LLMTask.STORYPOT_CHECK,
            model=model,
            max_tokens=2048,
            timeout=60.0,
        )

    async def share_captions(
        self,
        *,
        title: str,
        lines: Sequence[str],
        language: str,
        tone: str,
        rules: Sequence[str],
        platforms: Sequence[str],
        model: str,
        prompts: Optional[Dict[str, Any]] = None,
    ) -> Tuple[ShareCaptions, Dict[str, Any]]:
        """A suggested caption for each platform the video will be shared on."""
        prompt = build_share_captions_prompt(
            title=title,
            lines=lines,
            language=language,
            tone=tone,
            rules=rules,
            platforms=platforms,
            prompts=prompts,
        )
        return await self._ask(
            schema=ShareCaptions,
            prompt=prompt,
            task=LLMTask.STORYPOT_SHARE_CAPTIONS,
            model=model,
            max_tokens=1024,
            timeout=40.0,
        )

    async def write_script(
        self,
        *,
        kind: str,
        brief: str,
        answers: Sequence[Dict[str, str]],
        language: str,
        style: str,
        tone: str,
        facts: Sequence[str],
        rules: Sequence[str],
        images: Sequence[Dict[str, str]],
        max_scenes: int,
        model: str,
        prompts: Optional[Dict[str, Any]] = None,
    ) -> Tuple[ScriptDraft, Dict[str, Any]]:
        """A script and its scenes from an idea or a template, or questions first."""
        prompt = build_write_script_prompt(
            kind=kind,
            brief=brief,
            answers=answers,
            language=language,
            style=style,
            tone=tone,
            facts=facts,
            rules=rules,
            images=images,
            max_scenes=max_scenes,
            prompts=prompts,
        )
        return await self._ask(
            schema=ScriptDraft,
            prompt=prompt,
            task=LLMTask.STORYPOT_WRITE_SCRIPT,
            model=model,
            max_tokens=PLAN_MAX_TOKENS,
            timeout=PLAN_TIMEOUT_SECONDS,
        )

    async def chat_change(
        self,
        *,
        scenes: Sequence[str],
        request: str,
        language: str,
        own_script: bool,
        images: Sequence[Dict[str, str]],
        max_scenes: int,
        model: str,
        prompts: Optional[Dict[str, Any]] = None,
    ) -> Tuple[ChatChange, Dict[str, Any]]:
        """Changes to a storyboard that a person asked for in the chat."""
        prompt = build_chat_change_prompt(
            scenes=scenes,
            request=request,
            language=language,
            own_script=own_script,
            images=images,
            max_scenes=max_scenes,
            prompts=prompts,
        )
        return await self._ask(
            schema=ChatChange,
            prompt=prompt,
            task=LLMTask.STORYPOT_CHAT_CHANGE,
            model=model,
            max_tokens=PLAN_MAX_TOKENS,
            timeout=PLAN_TIMEOUT_SECONDS,
        )
