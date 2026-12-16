"""FastAPI router: the Roleplay Lab's Build tab, relayed by ally-be.

ally-be checks who may build (the Lab's own access) and passes who it is;
this service holds the builds (``builds.py``). Every route answers 404 unless
``ROLEPLAY_LAB_BUILDER_ENABLED``.

* ``GET  /api/v1/roleplay-lab/builds`` — the builds, newest first;
* ``POST /api/v1/roleplay-lab/builds`` — start one (``title``, ``createdBy``);
* ``GET  /api/v1/roleplay-lab/builds/{id}`` — the build, its conversation and
  the files it changed;
* ``POST /api/v1/roleplay-lab/builds/{id}/messages`` — say something
  (``text``, ``person``);
* ``POST /api/v1/roleplay-lab/builds/{id}/abort`` — stop the agent's turn;
* ``POST /api/v1/roleplay-lab/builds/{id}/verify`` — run the builder's check.
* ``POST /api/v1/roleplay-lab/builds/{id}/package`` — its roleplay packed, for
  ally-be to keep as a draft or publish (``bundles.py``).
"""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from app.api.dependencies import verify_api_key
from app.core.roleplay_lab import builds

router = APIRouter(prefix="/roleplay-lab/builds", tags=["roleplay-lab"])


def _on() -> None:
    if not builds.enabled():
        raise HTTPException(status_code=404, detail="The Lab's builder is off")


def _build(build_id: str) -> builds.Build:
    found = builds.get(build_id)
    if found is None:
        raise HTTPException(status_code=404, detail="No such build")
    return found


class NewBuild(BaseModel):
    title: str = Field(default="New roleplay", max_length=120)
    createdBy: str = Field(default="", max_length=200)
    #: Given by ally-be, which keeps every build's code unique.
    id: Optional[str] = Field(default=None, pattern=r"^[a-f0-9]{8}$")
    code: Optional[str] = Field(default=None, pattern=r"^LAB-\d{3,}$")


class PackageRequest(BaseModel):
    draft: bool = False


class MoreBudget(BaseModel):
    addUsd: float = Field(gt=0, le=50)


class Message(BaseModel):
    text: str = Field(min_length=1, max_length=8000)
    person: str = Field(default="", max_length=200)


@router.get("")
async def list_builds(_: None = Depends(verify_api_key)) -> Dict[str, List[Any]]:
    _on()
    found = await run_in_threadpool(builds.list_builds)
    return {"builds": [await run_in_threadpool(builds.summary, b) for b in found]}


@router.post("")
async def create_build(
    body: NewBuild, _: None = Depends(verify_api_key)
) -> Dict[str, Any]:
    _on()
    try:
        build = await run_in_threadpool(
            builds.create, body.title, body.createdBy, body.id, body.code
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return await run_in_threadpool(builds.summary, build)


@router.get("/{build_id}")
async def read_build(
    build_id: str, _: None = Depends(verify_api_key)
) -> Dict[str, Any]:
    _on()
    build = _build(build_id)
    summary = await run_in_threadpool(builds.summary, build)
    convo = await run_in_threadpool(builds.conversation, build)
    progress = await run_in_threadpool(
        builds.progress, build, convo, summary["roleplay"]
    )
    return {
        **summary,
        **convo,
        "progress": progress,
        "previewSha": await run_in_threadpool(builds.preview_sha, build),
        "files": await run_in_threadpool(builds.files, build),
    }


@router.get("/{build_id}/preview")
async def preview_build(
    build_id: str, _: None = Depends(verify_api_key)
) -> Dict[str, Any]:
    """The roleplay as written so far: who the character is, what they keep
    back, the twists, the agents and the test situations."""
    _on()
    return await run_in_threadpool(builds.preview, _build(build_id))


@router.post("/{build_id}/messages")
async def send_message(
    build_id: str, body: Message, _: None = Depends(verify_api_key)
) -> Dict[str, bool]:
    _on()
    try:
        await run_in_threadpool(builds.send, _build(build_id), body.text, body.person)
    except builds.OverBudget as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return {"sent": True}


@router.post("/{build_id}/abort")
async def abort_turn(
    build_id: str, _: None = Depends(verify_api_key)
) -> Dict[str, bool]:
    _on()
    await run_in_threadpool(builds.abort, _build(build_id))
    return {"aborted": True}


@router.post("/{build_id}/verify")
async def verify_build(
    build_id: str, _: None = Depends(verify_api_key)
) -> Dict[str, Any]:
    _on()
    return await run_in_threadpool(builds.verify, _build(build_id))


@router.post("/{build_id}/package")
async def package_build(
    build_id: str, body: PackageRequest, _: None = Depends(verify_api_key)
) -> Dict[str, Any]:
    """The build's roleplay, packed for ally-be to keep (``draft``) or publish."""
    _on()
    return await run_in_threadpool(builds.package, _build(build_id), body.draft)


@router.post("/{build_id}/budget")
async def allow_more(
    build_id: str, body: MoreBudget, _: None = Depends(verify_api_key)
) -> Dict[str, Any]:
    """Let the build spend ``addUsd`` more than it has so far."""
    _on()
    build = await run_in_threadpool(builds.allow_more, _build(build_id), body.addUsd)
    return {"budgetUsd": builds.budget(build)}
