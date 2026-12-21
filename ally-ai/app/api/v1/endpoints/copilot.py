"""The Copilot's new core (AF1), run by ally-be's relay while MANAGER_ENABLED is on.

`POST /copilot/runs` plays one builder message; `POST /copilot/resume` answers a
card. ally-be signs a fresh `copilot_run` token for each call (tokens are never
checkpointed); every read and write goes back through ally-be's core gateway.
Auth: the service X-API-Key, like every ally-be → ally-ai call. Synchronous: the
present step is code-assembled, so ally-be streams the result as panel events.
"""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, status
from langgraph.graph.state import CompiledStateGraph
from pydantic import BaseModel, Field

from app.core.agent_runtime import checkpointer as runtime_checkpointer
from app.core.copilot_graph.client import HttpCopilotGateway
from app.core.copilot_graph.graph import answer_card, build_copilot_graph, start_run
from app.core.copilot_graph.planner import ModelPlanner

router = APIRouter()

_graph: Optional[CompiledStateGraph] = None
_graph_saver = None


def _compiled() -> CompiledStateGraph:
    global _graph, _graph_saver
    saver = runtime_checkpointer.get_checkpointer()
    if _graph is None or saver is not _graph_saver:
        _graph = build_copilot_graph(saver)
        _graph_saver = saver
    return _graph


class CopilotRunRequest(BaseModel):
    thread_id: str = Field(max_length=80)
    run_id: str = Field(max_length=80)
    message: str = Field(default="", max_length=4000)
    language: Optional[str] = Field(default=None, max_length=12)
    #: Planned steps (slice 2b plans them; until then, the caller's own).
    steps: List[Dict[str, Any]] = Field(default_factory=list)
    gateway_url: str = Field(max_length=300)
    token: str = Field(max_length=4000)
    #: The Skills Store's live prompt texts and model settings, as ally-be sends them.
    prompts: Optional[Dict[str, Any]] = None


class CopilotResumeRequest(BaseModel):
    thread_id: str = Field(max_length=80)
    run_id: str = Field(max_length=80)
    confirmation_id: str = Field(max_length=80)
    accept: bool
    gateway_url: str = Field(max_length=300)
    token: str = Field(max_length=4000)


def _result(before: Dict[str, Any], after: Dict[str, Any], run_id: str):
    old = len(before.get("receipts") or [])
    return {
        "outward": after.get("outward") or [],
        "cards": [
            {"confirmation_id": c["confirmation_id"], "step_id": c["step_id"]}
            for c in after.get("cards") or []
            if c.get("run_id") == run_id and c.get("status") == "waiting"
        ],
        "receipts": (after.get("receipts") or [])[old:],
        "language": after.get("language"),
    }


async def _before(graph: CompiledStateGraph, thread_id: str) -> Dict[str, Any]:
    state = await graph.aget_state({"configurable": {"thread_id": thread_id}})
    return dict(state.values or {})


def _ready() -> None:
    if not runtime_checkpointer.checkpointer_available():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="agent checkpoints are unavailable",
        )


@router.post("/runs")
async def copilot_run(req: CopilotRunRequest) -> Dict[str, Any]:
    _ready()
    graph = _compiled()
    before = await _before(graph, req.thread_id)
    gateway = HttpCopilotGateway(req.gateway_url, req.token)
    try:
        after = await start_run(
            graph,
            thread_id=req.thread_id,
            run_id=req.run_id,
            steps=req.steps,  # type: ignore[arg-type]
            gateway=gateway,
            language=req.language,
            message=None if req.steps else req.message,
            planner=None if req.steps else ModelPlanner(req.prompts),
        )
    finally:
        await gateway.aclose()
    return _result(before, after, req.run_id)


@router.post("/resume")
async def copilot_resume(req: CopilotResumeRequest) -> Dict[str, Any]:
    _ready()
    graph = _compiled()
    before = await _before(graph, req.thread_id)
    gateway = HttpCopilotGateway(req.gateway_url, req.token)
    try:
        after = await answer_card(
            graph,
            thread_id=req.thread_id,
            run_id=req.run_id,
            confirmation_id=req.confirmation_id,
            accept=req.accept,
            gateway=gateway,
        )
    finally:
        await gateway.aclose()
    return _result(before, after, req.run_id)


#: The language and script names P4 is told, per turn language.
RELANGUAGE_NAMES = {
    "en": ("English", "Latin"),
    "hi": ("Hindi", "Devanagari"),
    "mr": ("Marathi", "Devanagari"),
    "hinglish": ("Hinglish (Hindi in Latin letters)", "Latin"),
}


class CopilotRelanguageRequest(BaseModel):
    text: str = Field(..., max_length=2000)
    language: str
    prompts: Optional[Dict[str, Any]] = None


@router.post("/relanguage")
async def copilot_relanguage(req: CopilotRelanguageRequest) -> Dict[str, Any]:
    """The language hook's one rewrite (P4). ally-be checks the answer again."""
    name, script = RELANGUAGE_NAMES.get(req.language, RELANGUAGE_NAMES["en"])
    text = await ModelPlanner(req.prompts).relanguage(
        {"language_name": name, "script": script, "text": req.text}
    )
    return {"text": text}
