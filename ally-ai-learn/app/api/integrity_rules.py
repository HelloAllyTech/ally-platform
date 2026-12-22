"""The integrity monitor's text rules, over a finished session's learner turns.

ally-be's after-session integrity review calls this so the phrase lists live in one
place (app/core/integrity/detector.py) for the live monitor and finished sessions alike.
No model call and nothing stored.
"""

from typing import List

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.api.dependencies import verify_api_key
from app.core.integrity.detector import IntegrityDetector

router = APIRouter(
    prefix="/scenario-session",
    tags=["integrity"],
    dependencies=[Depends(verify_api_key)],
)


class IntegrityRulesRequest(BaseModel):
    """The learner's side of one session, one entry per message, in order."""

    learner_turns: List[str] = Field(max_length=2000)


class IntegrityRulesResponse(BaseModel):
    """What the words alone show. Timing is not available after the call."""

    level: str
    details: List[str]


@router.post("/integrity-rules", response_model=IntegrityRulesResponse)
async def integrity_rules(request: IntegrityRulesRequest) -> IntegrityRulesResponse:
    detector = IntegrityDetector()
    for text in request.learner_turns:
        detector.on_learner_item(text)
    assessment = detector.assess()
    return IntegrityRulesResponse(
        level=assessment.level,
        details=[signal.detail for signal in assessment.signals],
    )
