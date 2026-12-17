"""The worker's hook to the Roleplay Lab (``app.core.lab_hook``).

The Lab lives in a private repository. Without it, this public worker must
still take every scenario job, refuse Lab rooms, and answer every Lab route
with a clear 503. With it, Lab jobs and routes go to the Lab (the routing is
tested in ``test_worker.py`` with a stand-in Lab, and with the real Lab in its
own repository).
"""

import json
import types

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core import lab_hook

LAB = json.dumps({"kind": "roleplay_lab", "roleplayId": "priya-exam-anxiety"})


def _ctx(room_name, metadata, room_metadata=""):
    shutdowns = []
    ctx = types.SimpleNamespace(
        job=types.SimpleNamespace(
            id="job-1",
            metadata=metadata,
            room=types.SimpleNamespace(name=room_name, metadata=room_metadata),
        ),
        shutdown=lambda reason="": shutdowns.append(reason),
    )
    return ctx, shutdowns


@pytest.fixture
def no_lab(monkeypatch):
    monkeypatch.setattr(lab_hook, "installed", lambda: False)


@pytest.fixture
def scenario():
    called = []

    async def _entrypoint(ctx):
        called.append(ctx)
        return "scenario"

    _entrypoint.called = called
    return _entrypoint


class TestIsLabJob:
    def test_a_lab_room_with_the_lab_kind(self):
        ctx, _ = _ctx("lab-priya-1a2b", LAB)
        assert lab_hook.is_lab_job(ctx.job)

    def test_the_room_metadata_counts_for_a_local_auto_join(self):
        ctx, _ = _ctx("lab-priya-1a2b", "", room_metadata=LAB)
        assert lab_hook.is_lab_job(ctx.job)

    def test_a_lab_payload_outside_a_lab_room_is_not(self):
        ctx, _ = _ctx("room-42", LAB)
        assert not lab_hook.is_lab_job(ctx.job)

    @pytest.mark.parametrize(
        "metadata",
        ["", "{}", "not json roleplay_lab", json.dumps({"kind": "scenario"})],
    )
    def test_a_lab_room_without_the_kind_is_not(self, metadata):
        ctx, _ = _ctx("lab-priya-1a2b", metadata)
        assert not lab_hook.is_lab_job(ctx.job)

    def test_a_job_with_no_room(self):
        assert not lab_hook.is_lab_job(types.SimpleNamespace(metadata=LAB))


class TestWithoutTheLab:
    async def test_a_lab_room_is_refused(self, no_lab, scenario):
        ctx, shutdowns = _ctx("lab-priya-1a2b", LAB)
        assert await lab_hook.route_job(ctx, scenario) is None
        assert scenario.called == []
        assert shutdowns == [lab_hook.NOT_INSTALLED]

    async def test_refusing_survives_a_failing_shutdown(self, no_lab, scenario):
        ctx, _ = _ctx("lab-priya-1a2b", LAB)

        def _boom(reason=""):
            raise RuntimeError("no")

        ctx.shutdown = _boom
        assert await lab_hook.route_job(ctx, scenario) is None

    async def test_every_other_job_is_the_scenario_engine(self, no_lab, scenario):
        ctx, shutdowns = _ctx("room-42", LAB)
        assert await lab_hook.route_job(ctx, scenario) == "scenario"
        assert scenario.called == [ctx] and shutdowns == []

    @pytest.mark.parametrize("method", ["get", "post"])
    @pytest.mark.parametrize(
        "path",
        [
            "/api/v1/roleplay-lab/roleplays",
            "/api/v1/roleplay-lab/roleplays/priya/portrait",
            "/api/v1/roleplay-lab/ingredients",
            "/api/v1/roleplay-lab/wisdom",
        ],
    )
    def test_every_lab_route_answers_not_installed(self, method, path):
        app = FastAPI()
        app.include_router(lab_hook.not_installed_router(), prefix="/api/v1")
        response = getattr(TestClient(app), method)(path)
        assert response.status_code == 503
        assert response.json() == {"detail": "Roleplay Lab not installed"}

    def test_api_router_is_the_stand_in(self, no_lab):
        router = lab_hook.api_router()
        assert router.prefix == "/roleplay-lab"
        assert [r.path for r in router.routes] == ["/roleplay-lab/{path:path}"]

    def test_other_routes_are_untouched(self):
        app = FastAPI()
        app.include_router(lab_hook.not_installed_router(), prefix="/api/v1")

        @app.get("/api/v1/other")
        def _other():
            return {"ok": True}

        assert TestClient(app).get("/api/v1/other").json() == {"ok": True}


def test_installed_reflects_the_package():
    lab_hook.installed.cache_clear()
    try:
        import importlib.util

        spec = importlib.util.find_spec(lab_hook.LAB_PACKAGE)
        expected = spec is not None and spec.origin is not None
        assert lab_hook.installed() is expected
    finally:
        lab_hook.installed.cache_clear()


def test_a_leftover_folder_is_not_the_lab(monkeypatch):
    import importlib.machinery

    namespace = importlib.machinery.ModuleSpec(lab_hook.LAB_PACKAGE, None)
    monkeypatch.setattr(lab_hook.importlib.util, "find_spec", lambda name: namespace)
    lab_hook.installed.cache_clear()
    try:
        assert lab_hook.installed() is False
    finally:
        lab_hook.installed.cache_clear()


class TestWithTheLab:
    @staticmethod
    def _lab(monkeypatch, **routers):
        import sys

        monkeypatch.setattr(lab_hook, "installed", lambda: True)
        for name, router in routers.items():
            monkeypatch.setitem(
                sys.modules,
                f"{lab_hook.LAB_PACKAGE}.{name}",
                types.SimpleNamespace(router=router),
            )

    @staticmethod
    def _router(prefix, path):
        from fastapi import APIRouter

        router = APIRouter(prefix=prefix)

        @router.get(path)
        def _route():
            return {"from": prefix + path}

        return router

    def test_every_lab_router_is_served(self, monkeypatch):
        self._lab(
            monkeypatch,
            router=self._router("/roleplay-lab", "/roleplays"),
            builds_router=self._router("/roleplay-lab/builds", ""),
        )
        app = FastAPI()
        app.include_router(lab_hook.api_router(), prefix="/api/v1")
        client = TestClient(app)
        assert client.get("/api/v1/roleplay-lab/roleplays").json() == {
            "from": "/roleplay-lab/roleplays"
        }
        assert client.get("/api/v1/roleplay-lab/builds").json() == {
            "from": "/roleplay-lab/builds"
        }

    def test_a_lab_without_the_builds_router_still_serves_its_routes(self, monkeypatch):
        import sys

        self._lab(monkeypatch, router=self._router("/roleplay-lab", "/roleplays"))
        monkeypatch.setitem(sys.modules, f"{lab_hook.LAB_PACKAGE}.builds_router", None)
        app = FastAPI()
        app.include_router(lab_hook.api_router(), prefix="/api/v1")
        assert TestClient(app).get("/api/v1/roleplay-lab/roleplays").status_code == 200
