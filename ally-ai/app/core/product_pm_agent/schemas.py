"""The shadow-run contract (ally-be `pm-agent-shadow-packer.service.ts` packs it).

ally-be renders every text the TypeScript pipeline would have rendered (prompts from the
Skills Store, the shared block, memory, lessons, exemplars, lane briefs, the submit
tools' schemas) so both engines read the same inputs; this side only runs the graph.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class ModelPrice(BaseModel):
    input_per_m: float
    output_per_m: float
    cache_read_per_m: Optional[float] = None


class ModelChoice(BaseModel):
    model: str
    backup_model: Optional[str] = None


class ToolDef(BaseModel):
    name: str
    description: str = ""
    input_schema: Dict[str, Any] = Field(default_factory=dict)


class LaneSpec(BaseModel):
    lane: str
    #: The shadow's AI task registry row (`pm-agent-shadow-lane`).
    task_id: str
    #: The TS row this lane mirrors (`pm-agent-lane-<lane>`), for the comparison.
    ts_task_id: Optional[str] = None
    prompt_code: str
    prompt_version: Optional[int] = None
    system: str
    user_message: str
    tools: List[ToolDef] = Field(default_factory=list)
    submit_tool: ToolDef
    max_candidates: int = 2
    #: Revisions: the original card's category and id.
    forced: Optional[Dict[str, Any]] = None


class CriticSpec(BaseModel):
    task_id: str
    ts_task_id: Optional[str] = None
    prompt_code: str
    prompt_version: Optional[int] = None
    system: str
    submit_tool_name: str = "submit_verdicts"
    readiness_ids: List[str] = Field(default_factory=list)
    rubric: List[str] = Field(default_factory=list)
    categories: List[str] = Field(default_factory=list)
    kinds: List[str] = Field(default_factory=list)


class RankSpec(BaseModel):
    slots: int
    max_questions: int
    category_weights: Dict[str, float] = Field(default_factory=dict)


class Limits(BaseModel):
    """ally-be's PM_PIPELINE caps, sent so the two engines share one set of numbers."""

    max_passes: int = 10
    max_tool_calls_per_pass: int = 6
    lane_max_tokens: int = 12000
    submit_max_tokens: int = 16000
    critic_max_tokens: int = 12000
    lane_timeout_s: float = 480
    run_timeout_s: float = 1200
    call_timeout_s: float = 90
    critic_share: float = 0.2
    lane_max_share: float = 0.5
    critic_max_candidates: int = 12
    critic_evidence_max_chars: int = 4000


class ShadowRunRequest(BaseModel):
    run_id: str
    ts_run_id: str
    gateway_url: str
    token: str
    cap_usd: float
    prices: Dict[str, ModelPrice] = Field(default_factory=dict)
    models: Dict[str, ModelChoice]
    limits: Limits = Field(default_factory=Limits)
    lanes: List[LaneSpec] = Field(default_factory=list)
    critic: CriticSpec
    rank: RankSpec


class ShadowRunAccepted(BaseModel):
    accepted: bool
    run_id: str
    reason: Optional[str] = None
