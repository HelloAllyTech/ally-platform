"""FastAPI router: the Roleplay Lab's catalogs, read by ally-be.

* ``GET /api/v1/roleplay-lab/roleplays`` — the roleplays the Lab can play, so
  the code that defines a roleplay is the only place its title, summary, cast
  and languages live;
* ``GET /api/v1/roleplay-lab/ingredients`` — the shared ingredients roleplays
  are built from (``app/ingredients/``), with their docs and who uses them;
* ``POST /api/v1/roleplay-lab/practice-runs`` — play runs ally-be has recorded
  with practice players (ING-027), by text, in the background; each run's log
  goes back to ally-be when it ends (``practice.py``).
"""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.dependencies import verify_api_key
from app.core.roleplay_lab import practice
from app.core.roleplay_lab.registry import catalog, load_roleplay
from app.ingredients import catalog as ingredients
from app.ingredients import practice as players

router = APIRouter(prefix="/roleplay-lab", tags=["roleplay-lab"])


class RoleplayCatalog(BaseModel):
    roleplays: List[Dict[str, Any]]
    #: Who can play them by text (ING-027).
    practicePlayers: List[Dict[str, str]] = []


class IngredientCatalog(BaseModel):
    groups: List[Dict[str, Any]]
    ingredients: List[Dict[str, Any]]


@router.get("/roleplays", response_model=RoleplayCatalog)
async def list_roleplays(_: None = Depends(verify_api_key)) -> RoleplayCatalog:
    return RoleplayCatalog(roleplays=catalog(), practicePlayers=players.catalog())


@router.get("/ingredients", response_model=IngredientCatalog)
async def list_ingredients(_: None = Depends(verify_api_key)) -> IngredientCatalog:
    return IngredientCatalog(**ingredients.catalog())


class PracticeRun(BaseModel):
    runId: str = Field(min_length=1, max_length=64)
    roomName: str = Field(pattern=r"^practice-[a-z0-9-]{1,120}$")
    roleplayId: str = Field(min_length=1, max_length=80)
    player: str = Field(min_length=1, max_length=32)
    turns: int = Field(default=practice.DEFAULT_TURNS, ge=4, le=20)
    language: Optional[str] = Field(default=None, max_length=16)


class PracticeRuns(BaseModel):
    runs: List[PracticeRun] = Field(min_length=1, max_length=15)


@router.post("/practice-runs", status_code=202)
async def start_practice_runs(
    body: PracticeRuns, _: None = Depends(verify_api_key)
) -> Dict[str, int]:
    """Queue runs ally-be has recorded; nothing is queued if one is wrong."""
    for run in body.runs:
        if run.player not in players.BY_KEY:
            raise HTTPException(422, f"Unknown practice player: {run.player}")
        if load_roleplay(run.roleplayId) is None:
            raise HTTPException(404, f"Unknown roleplay: {run.roleplayId}")
    if not practice.QUEUE.has_room_for(len(body.runs)):
        raise HTTPException(
            503, "Practice players are busy; try again in a few minutes."
        )
    practice.QUEUE.submit(
        [
            practice.PracticeJob(
                run_id=run.runId,
                room_name=run.roomName,
                roleplay_id=run.roleplayId,
                player=run.player,
                turns=run.turns,
                language=run.language,
            )
            for run in body.runs
        ]
    )
    return {"accepted": len(body.runs)}
