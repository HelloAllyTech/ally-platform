"""The strategy runs contract (docs/strategy-agent/api.md, "ally-ai strategy runs").

ally-be claims a run, packs what it needs and calls `POST /api/v1/strategy-agent/runs`.
ally-ai runs the graph, acts only through ally-be's agent gateway with the run's token,
and answers with a result. A failure still answers 200 with a reason.
"""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

RunKind = Literal["fast"]
RunStatus = Literal["finished", "budget_spent", "failed"]


class ModelPrice(BaseModel):
    input_per_m: float
    output_per_m: float
    #: Cache reads, when the provider bills them apart (ally-be's pricing table).
    cache_read_per_m: Optional[float] = None


class RoleSpec(BaseModel):
    """One model role of the run: its prompt text (resolved from the Skills Store by
    ally-be), its answer schema and its models."""

    #: The `llm_usage` metadata ally-be's in-process engine writes for the role.
    task_id: str
    prompt_code: str
    system: str
    #: The submit tool's JSON schema: the answer's shape.
    schema_name: str
    answer_schema: Dict[str, Any]
    model: str
    backup_model: Optional[str] = None
    max_tokens: int = 6000


class FastPassInputs(BaseModel):
    """What the fast pass reads, rendered by ally-be exactly as its in-process engine
    renders it, so both engines see the same text."""

    #: The interpreter's user message (model, answers, questions, taught, card rules).
    user: str
    #: The decisive answers of this batch (the ones the interpreter reads).
    answer_ids: List[str] = Field(default_factory=list)
    #: The cards the interpreter was shown (live and bench).
    question_ids: List[str] = Field(default_factory=list)


class StrategyRunRequest(BaseModel):
    run_id: str
    kind: RunKind
    gateway_url: str
    token: str
    #: What is left of the run's cap, USD. No call starts past it.
    cap_usd: float
    prices: Dict[str, ModelPrice] = Field(default_factory=dict)
    roles: Dict[str, RoleSpec] = Field(default_factory=dict)
    settings: Dict[str, Any] = Field(default_factory=dict)
    fast: Optional[FastPassInputs] = None


class StepRecord(BaseModel):
    name: str
    status: str
    ms: int = 0
    cost_usd: float = 0.0
    model: Optional[str] = None
    log: List[Dict[str, Any]] = Field(default_factory=list)
    error: Optional[str] = None


class StrategyRunResponse(BaseModel):
    status: RunStatus
    steps: List[StepRecord] = Field(default_factory=list)
    estimated_cost_usd: float = 0.0
    refusals: List[Dict[str, Any]] = Field(default_factory=list)
    error: Optional[str] = None
    #: True when the thread had already started (a resumed run).
    resumed: bool = False
