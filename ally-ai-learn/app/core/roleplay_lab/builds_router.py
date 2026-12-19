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
from app.core.roleplay_lab import build_snapshots, builds


def _housekeep_from_the_start() -> None:
    """Housekeeping starts with the service, not with the first request: after
    a restart it must start again the agents the restart cut off, even if
    nobody opens the Build tab."""
    if builds.enabled():
        builds.start_housekeeping()


router = APIRouter(
    prefix="/roleplay-lab/builds",
    tags=["roleplay-lab"],
    on_startup=[_housekeep_from_the_start],
)


def _on() -> None:
    if not builds.enabled():
        raise HTTPException(status_code=404, detail="The Lab's builder is off")
    builds.start_housekeeping()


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


class Message(BaseModel):
    text: str = Field(min_length=1, max_length=8000)
    person: str = Field(default="", max_length=200)


@router.get("")
async def list_builds(_: None = Depends(verify_api_key)) -> Dict[str, List[Any]]:
    _on()
    found = await run_in_threadpool(builds.list_builds)
    return {"builds": [await run_in_threadpool(builds.summary, b) for b in found]}


@router.get("/on")
async def builder_on(_: None = Depends(verify_api_key)) -> Dict[str, bool]:
    """Whether the builder is switched on (404 when it is off), with no work
    per build: ally-be asks this before it shows the Build tab's list, which
    it keeps itself, so the list never waits on reading every build."""
    _on()
    return {"on": True}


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
    _build(build_id)  # 404 for an unknown build, before any snapshot
    # From the build's snapshot, at once; refreshed in the background.
    return await run_in_threadpool(
        build_snapshots.read, build_id, lambda: _read_build(build_id)
    )


def _read_build(build_id: str) -> Dict[str, Any]:
    """The build in full: its chat (asked of its agent), progress and files."""
    build = _build(build_id)
    summary = builds.summary(build)
    convo = builds.conversation(build)
    return {
        **summary,
        **convo,
        "progress": builds.progress(build, convo, summary["roleplay"]),
        "previewSha": builds.preview_sha(build),
        "files": builds.files(build),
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
        await run_in_threadpool(
            builds.send, _build(build_id), body.text, body.person, True
        )
        build_snapshots.stale(build_id, lambda: _read_build(build_id))
    except builds.TooManyBuilds as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return {"sent": True}


@router.post("/{build_id}/abort")
async def abort_turn(
    build_id: str, _: None = Depends(verify_api_key)
) -> Dict[str, bool]:
    _on()
    await run_in_threadpool(builds.abort, _build(build_id))
    build_snapshots.stale(build_id, lambda: _read_build(build_id))
    return {"aborted": True}


@router.post("/{build_id}/verify")
async def verify_build(
    build_id: str, _: None = Depends(verify_api_key)
) -> Dict[str, Any]:
    _on()
    found = await run_in_threadpool(builds.verify, _build(build_id))
    build_snapshots.stale(build_id, lambda: _read_build(build_id))
    return found


@router.post("/{build_id}/package")
async def package_build(
    build_id: str, body: PackageRequest, _: None = Depends(verify_api_key)
) -> Dict[str, Any]:
    """The build's roleplay, packed for ally-be to keep (``draft``) or publish."""
    _on()
    return await run_in_threadpool(builds.package, _build(build_id), body.draft)
