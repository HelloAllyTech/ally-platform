"""FastAPI router: the Roleplay Lab's catalogs, read by ally-be.

* ``GET /api/v1/roleplay-lab/roleplays`` — the roleplays the Lab can play, so
  the code that defines a roleplay is the only place its title, summary, brief,
  cast, languages, focus skills, test cases (with their latest results) and
  default voice live;
* ``GET /api/v1/roleplay-lab/roleplays/{roleplay_id}/portrait`` — the
  character's portrait (``image/webp``), 404 when it has none;
* ``GET /api/v1/roleplay-lab/roleplays/{roleplay_id}/practice-calls`` — one
  whole call per practice player from its release scorecard, 404 before one;
* ``GET /api/v1/roleplay-lab/ingredients`` — the shared ingredients roleplays
  are built from (``app/ingredients/``), with their docs and who uses them;
* ``GET /api/v1/roleplay-lab/wisdom`` — the revision journals and lessons, for
  the one-time import into ally-be's private wisdom store
  (``app/core/roleplay_lab/wisdom/export.py``).
"""

from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.api.dependencies import verify_api_key
from app.core.roleplay_lab.registry import catalog, load_roleplay, portrait_file
from app.core.roleplay_lab.wisdom.export import wisdom_export
from app.ingredients import catalog as ingredients

router = APIRouter(prefix="/roleplay-lab", tags=["roleplay-lab"])


class RoleplayCatalog(BaseModel):
    roleplays: List[Dict[str, Any]]


class IngredientCatalog(BaseModel):
    groups: List[Dict[str, Any]]
    ingredients: List[Dict[str, Any]]


@router.get("/roleplays", response_model=RoleplayCatalog)
async def list_roleplays(_: None = Depends(verify_api_key)) -> RoleplayCatalog:
    return RoleplayCatalog(roleplays=catalog())


@router.get("/roleplays/{roleplay_id}/portrait")
async def roleplay_portrait(
    roleplay_id: str, _: None = Depends(verify_api_key)
) -> FileResponse:
    cls = load_roleplay(roleplay_id)
    path = portrait_file(cls) if cls is not None else None
    if path is None:
        raise HTTPException(status_code=404, detail="No portrait for this roleplay")
    return FileResponse(path, media_type="image/webp")


@router.get("/roleplays/{roleplay_id}/practice-calls")
async def roleplay_practice_calls(
    roleplay_id: str, _: None = Depends(verify_api_key)
) -> Dict[str, Any]:
    """One whole call per practice player from the roleplay's latest release
    scorecard, for the Lab's tests page; 404 before it has been run."""
    from app.core.roleplay_lab import scorecard

    cls = load_roleplay(roleplay_id)
    calls = scorecard.practice_calls(cls) if cls is not None else None
    if calls is None:
        raise HTTPException(status_code=404, detail="No practice calls yet")
    return calls


@router.get("/ingredients", response_model=IngredientCatalog)
async def list_ingredients(_: None = Depends(verify_api_key)) -> IngredientCatalog:
    return IngredientCatalog(**ingredients.catalog())


class WisdomExport(BaseModel):
    revisions: List[Dict[str, Any]]
    lessons: List[Dict[str, Any]]


@router.get("/wisdom", response_model=WisdomExport)
async def export_wisdom(_: None = Depends(verify_api_key)) -> WisdomExport:
    return WisdomExport(**wisdom_export())
