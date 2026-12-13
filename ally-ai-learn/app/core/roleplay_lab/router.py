"""FastAPI router: GET /api/v1/roleplay-lab/roleplays

ally-be lists the Lab's roleplays from here, so the code that defines a
roleplay is the only place its title, summary, cast and languages live.
"""

from typing import Any, Dict, List

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.api.dependencies import verify_api_key
from app.core.roleplay_lab.registry import catalog

router = APIRouter(prefix="/roleplay-lab", tags=["roleplay-lab"])


class RoleplayCatalog(BaseModel):
    roleplays: List[Dict[str, Any]]


@router.get("/roleplays", response_model=RoleplayCatalog)
async def list_roleplays(_: None = Depends(verify_api_key)) -> RoleplayCatalog:
    return RoleplayCatalog(roleplays=catalog())
