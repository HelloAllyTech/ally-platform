"""Request and response shapes for the Storypot agent endpoints.

Stateless: ally-be sends everything a job needs and stores everything that comes back.
Nothing about an organisation is kept here.
"""

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field

from app.core.storypot.schemas import (
    FoundClaim,
    PlatformCaption,
    SafetyFlag,
    SceneChange,
    ScenePlan,
    WordingSuggestion,
    WrittenSentence,
)


class StorypotImage(BaseModel):
    id: str
    title: str = ""


class StorypotAnswerMeta(BaseModel):
    """Whether the job was answered and by what. `reason` is set when it failed."""

    failed: bool = False
    reason: str = ""
    provider: str = ""
    model: str = ""
    attempts: int = 0
    prompt_chars: int = 0
    answer_chars: int = 0


class StorypotStatusResponse(BaseModel):
    claude_configured: bool


class StorypotPlanScenesRequest(BaseModel):
    sentences: List[str] = Field(
        ..., description="The organisation's script, one sentence each, in order."
    )
    language: str = Field("en", description="en or hi.")
    style: str = Field("paper", description="paper or blocks.")
    tone: str = ""
    rules: List[str] = Field(default_factory=list)
    images: List[StorypotImage] = Field(default_factory=list)
    max_scenes: int = Field(12, ge=1, le=12)
    model: str = Field(..., description="The Claude model from Storypot's settings.")
    prompts: Optional[Dict[str, Any]] = Field(
        None, description="ally-be prompt overrides, keyed by prompt code."
    )


class StorypotPlanScenesResponse(BaseModel):
    meta: StorypotAnswerMeta
    scenes: List[ScenePlan] = Field(default_factory=list)
    suggestions: List[WordingSuggestion] = Field(default_factory=list)


class StorypotJobRequest(BaseModel):
    """What every job needs besides its own content."""

    model: str = Field(..., description="The Claude model from Storypot's settings.")
    prompts: Optional[Dict[str, Any]] = Field(
        None, description="ally-be prompt overrides, keyed by prompt code."
    )


class StorypotCheckRequest(StorypotJobRequest):
    lines: List[str] = Field(..., description="Everything said or shown, in order.")
    facts: List[str] = Field(default_factory=list)
    rules: List[str] = Field(default_factory=list)
    strict_topics: List[str] = Field(default_factory=list)


class StorypotCheckResponse(BaseModel):
    meta: StorypotAnswerMeta
    claims: List[FoundClaim] = Field(default_factory=list)
    safety: List[SafetyFlag] = Field(default_factory=list)
    topics: List[str] = Field(default_factory=list)


class StorypotShareCaptionsRequest(StorypotJobRequest):
    title: str = ""
    lines: List[str] = Field(..., description="The words the video speaks.")
    language: str = "en"
    tone: str = ""
    rules: List[str] = Field(default_factory=list)
    platforms: List[str] = Field(default_factory=list)


class StorypotShareCaptionsResponse(BaseModel):
    meta: StorypotAnswerMeta
    captions: List[PlatformCaption] = Field(default_factory=list)


class StorypotAnswer(BaseModel):
    question: str
    answer: str


class StorypotWriteScriptRequest(StorypotJobRequest):
    kind: str = Field("idea", description="idea, invitation, thank_you or explainer.")
    brief: str = ""
    answers: List[StorypotAnswer] = Field(default_factory=list)
    language: str = "en"
    style: str = "paper"
    tone: str = ""
    facts: List[str] = Field(default_factory=list)
    rules: List[str] = Field(default_factory=list)
    images: List[StorypotImage] = Field(default_factory=list)
    max_scenes: int = Field(12, ge=1, le=12)


class StorypotWriteScriptResponse(BaseModel):
    meta: StorypotAnswerMeta
    questions: List[str] = Field(default_factory=list)
    title: str = ""
    sentences: List[WrittenSentence] = Field(default_factory=list)
    scenes: List[ScenePlan] = Field(default_factory=list)


class StorypotChatChangeRequest(StorypotJobRequest):
    scenes: List[str] = Field(..., description="Each scene described on one line.")
    request: str
    language: str = "en"
    own_script: bool = False
    images: List[StorypotImage] = Field(default_factory=list)
    max_scenes: int = Field(12, ge=1, le=12)


class StorypotChatChangeResponse(BaseModel):
    meta: StorypotAnswerMeta
    reply: str = ""
    changes: List[SceneChange] = Field(default_factory=list)
