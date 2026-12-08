"""The interview run contract (ally-be `interview-ai.client.ts`).

ally-be claims a run, packs the roles (prompt text, answer schema, models), the cap
and a gateway token, and calls `POST /api/v1/product-hub/interview-runs`. ally-ai runs
the Idea agent's graph and acts only through ally-be's agent gateway. A failure still
answers 200 with a reason.
"""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

from app.core.strategy_agent.schemas import ModelPrice, RoleSpec, StepRecord, ToolDef

InterviewPass = Literal["fast", "deep"]


class InterviewRunRequest(BaseModel):
    run_id: str
    #: deep: research the open checks first (a start); fast: after an answer.
    pass_: InterviewPass = Field(alias="pass")
    gateway_url: str
    token: str
    cap_usd: float
    prices: Dict[str, ModelPrice] = Field(default_factory=dict)
    #: questions, researcher, critic.
    roles: Dict[str, RoleSpec] = Field(default_factory=dict)
    research_tools: List[ToolDef] = Field(default_factory=list)
    settings: Dict[str, Any] = Field(default_factory=dict)

    model_config = {"populate_by_name": True}


class InterviewRunResponse(BaseModel):
    status: Literal["finished", "budget_spent", "failed"]
    steps: List[StepRecord] = Field(default_factory=list)
    estimated_cost_usd: float = 0.0
    outcome: Optional[Dict[str, Any]] = None
    error: Optional[str] = None
    resumed: bool = False
