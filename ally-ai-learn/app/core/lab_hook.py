"""The voice worker's only link to the Roleplay Lab.

The Lab (its runtime ``app.core.roleplay_lab``, the shared ``app.ingredients``
and the roleplays in ``app.roleplays``) lives in a private repository and is
laid into ``app/`` when the worker image is built, or linked in by a developer
who has access. This public repository holds only this hook, so the worker
runs, and its tests pass, without the Lab:

* **Installed** (the package imports): a Lab job goes to the Lab exactly as
  before, and the Lab's HTTP routes are served.
* **Not installed**: a Lab job (a ``lab-`` room whose job or room metadata
  says ``kind: roleplay_lab``) is refused, logged and never joined, and every
  Lab route answers 503 ``Roleplay Lab not installed``. Every other job is the
  scenario engine, unchanged.

The check costs the scenario path nothing measurable: whether the Lab is
installed is looked up once, and a payload that does not mention the Lab's
kind is never parsed.
"""

from __future__ import annotations

import importlib.util
import json
from functools import lru_cache
from typing import Any, Awaitable, Callable, Optional

from fastapi import APIRouter
from fastapi.responses import JSONResponse

from app.core.logger import get_logger

logger = get_logger(__name__)

#: The Lab's runtime package; present only when the Lab is installed.
LAB_PACKAGE = "app.core.roleplay_lab"
#: What a Lab room or route is told when the Lab is not in this build.
NOT_INSTALLED = "Roleplay Lab not installed"
#: The Lab's dispatch: a ``lab-`` room AND this kind (see the Lab's dispatch).
LAB_KIND = "roleplay_lab"
LAB_ROOM_PREFIX = "lab-"
#: Where the Lab's routes live under the API prefix.
LAB_ROUTE_PREFIX = "/roleplay-lab"


@lru_cache(maxsize=1)
def installed() -> bool:
    """Whether the Lab is in this build (looked up once per process).

    A leftover folder with no ``__init__.py`` (say, only ``__pycache__`` after
    the Lab was unlinked) is a namespace package, not the Lab: not installed.
    """
    try:
        spec = importlib.util.find_spec(LAB_PACKAGE)
    except (ImportError, ValueError):
        return False
    return spec is not None and spec.origin is not None


def _names_lab_kind(raw: Optional[str]) -> bool:
    if not raw or LAB_KIND not in raw:
        return False
    try:
        data = json.loads(raw)
    except ValueError:
        return False
    return isinstance(data, dict) and data.get("kind") == LAB_KIND


def is_lab_job(job: Any) -> bool:
    """A Lab job by its shape alone, without the Lab: a ``lab-`` room whose
    job (or, for a local auto-join, room) metadata names the Lab's kind."""
    room = getattr(job, "room", None)
    room_name = getattr(room, "name", "") or ""
    if not room_name.startswith(LAB_ROOM_PREFIX):
        return False
    return _names_lab_kind(getattr(job, "metadata", None)) or _names_lab_kind(
        getattr(room, "metadata", None)
    )


async def _refuse(ctx: Any) -> None:
    job = getattr(ctx, "job", None)
    room = getattr(getattr(job, "room", None), "name", "")
    logger.error(
        "[ROLEPLAY_LAB] %s: refusing Lab room %s (job %s)",
        NOT_INSTALLED,
        room,
        getattr(job, "id", ""),
    )
    shutdown = getattr(ctx, "shutdown", None)
    if callable(shutdown):
        try:
            shutdown(reason=NOT_INSTALLED)
        except Exception:  # noqa: BLE001 - refusing must never raise
            logger.exception("[ROLEPLAY_LAB] shutdown after refusal failed")


async def route_job(
    ctx: Any, scenario_entrypoint: Callable[[Any], Awaitable[Any]]
) -> Any:
    """Send a job to the Lab when it is a Lab job, else to the scenario engine.

    Without the Lab, a Lab job is refused (logged, never joined) and returns
    None.
    """
    if installed():
        from app.core.roleplay_lab.dispatch import lab_dispatch_for_job

        lab_dispatch = lab_dispatch_for_job(ctx.job)
        if lab_dispatch is not None:
            from app.core.roleplay_lab.session import run_lab_session

            return await run_lab_session(ctx, lab_dispatch)
        return await scenario_entrypoint(ctx)
    if is_lab_job(ctx.job):
        await _refuse(ctx)
        return None
    return await scenario_entrypoint(ctx)


def not_installed_router() -> APIRouter:
    """Every Lab route, answering 503 ``Roleplay Lab not installed``."""
    router = APIRouter(prefix=LAB_ROUTE_PREFIX, tags=["roleplay-lab"])

    @router.api_route(
        "/{path:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        include_in_schema=False,
    )
    async def _lab_not_installed(path: str) -> JSONResponse:
        return JSONResponse(status_code=503, content={"detail": NOT_INSTALLED})

    return router


#: The Lab's routers, by module. ``router`` is required; the others are served
#: when the Lab has them (a Lab release can add one without a change here).
LAB_ROUTERS = ("router", "builds_router")


def api_router() -> APIRouter:
    """The Lab's HTTP routes, or the 503 stand-in when it is not installed."""
    if installed():
        import importlib

        combined = APIRouter()
        for name in LAB_ROUTERS:
            module_name = f"{LAB_PACKAGE}.{name}"
            try:
                module = importlib.import_module(module_name)
            except ModuleNotFoundError as exc:
                if name == "router" or exc.name != module_name:
                    raise
                continue
            combined.include_router(module.router)
        return combined
    logger.info("[ROLEPLAY_LAB] %s: its routes answer 503", NOT_INSTALLED)
    return not_installed_router()
