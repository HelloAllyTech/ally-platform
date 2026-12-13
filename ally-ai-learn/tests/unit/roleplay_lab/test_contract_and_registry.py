"""The roleplay contract, the registry and the catalog endpoint."""

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import settings
from app.core.roleplay_lab import registry
from app.core.roleplay_lab.contract import (
    Budgets,
    CastMember,
    Roleplay,
    RoleplayManifest,
)


def _manifest(**overrides):
    fields = dict(
        id="test-roleplay",
        code="LAB-999",
        version="1.0.0",
        title="A test",
        summary="For tests.",
        trains=["validation"],
        languages=["en", "hi"],
        cast=[CastMember(name="Actor", role="Speaks.", lane="hot")],
        budgets=Budgets(first_audio_p95_s=2.0, model_calls_per_learner_turn=2),
    )
    fields.update(overrides)
    return RoleplayManifest(**fields)


class TestManifest:
    def test_a_valid_manifest(self):
        assert _manifest().id == "test-roleplay"

    @pytest.mark.parametrize(
        "overrides",
        [
            {"id": "Test Roleplay"},
            {"id": "test_roleplay"},
            {"id": "-test"},
            {"code": "LAB-1"},
            {"code": "lab-001"},
            {"code": "LAB-0001"},
            {"code": "RP-001"},
            {"version": "1.0"},
            {"title": ""},
            {"trains": []},
            {"trains": ["Reflective Listening"]},
            {"languages": []},
            {"languages": ["en-IN"]},
            {"cast": []},
            {"ingredients": ["ING-5@1.0.0"]},
            {"ingredients": ["ING-005"]},
            {"ingredients": ["ING-005@1.0"]},
            {"ingredients": ["ING-005@1.0.0", "ING-005@1.1.0"]},
        ],
    )
    def test_invalid_manifests_are_refused(self, overrides):
        with pytest.raises(ValidationError):
            _manifest(**overrides)

    def test_ingredients_are_pinned_and_optional(self):
        assert _manifest().ingredients == []
        pinned = _manifest(ingredients=["ING-001@1.0.0", "ING-005@1.2.3"])
        assert pinned.ingredients == ["ING-001@1.0.0", "ING-005@1.2.3"]

    def test_unknown_fields_are_refused(self):
        with pytest.raises(ValidationError):
            RoleplayManifest(**_manifest().model_dump(), extra_field=1)

    @pytest.mark.parametrize(
        "overrides",
        [
            {"first_audio_p95_s": 0},
            {"first_audio_p95_s": 6},
            {"model_calls_per_learner_turn": 0},
            {"model_calls_per_learner_turn": 11},
        ],
    )
    def test_budgets_are_bounded(self, overrides):
        fields = {"first_audio_p95_s": 2.0, "model_calls_per_learner_turn": 2}
        fields.update(overrides)
        with pytest.raises(ValidationError):
            Budgets(**fields)

    def test_an_unknown_lane_is_refused(self):
        with pytest.raises(ValidationError):
            CastMember(name="Actor", role="Speaks.", lane="lukewarm")

    @pytest.mark.parametrize(
        "asked, served",
        [("hi", "hi"), ("hi-IN", "hi"), ("EN", "en"), ("ta", "en"), (None, "en")],
    )
    def test_a_session_speaks_the_asked_language_or_the_default(self, asked, served):
        assert _manifest().speaks(asked) == served


class _Good(Roleplay):
    manifest = _manifest()

    async def run(self, lab):  # pragma: no cover - never run here
        return None


class _NotARoleplay:
    manifest = _manifest()


class _WrongId(Roleplay):
    manifest = _manifest(id="some-other-id")

    async def run(self, lab):  # pragma: no cover
        return None


class TestRegistry:
    def test_every_registered_roleplay_loads_under_its_own_id(self):
        for roleplay_id in registry.ROLEPLAYS:
            cls = registry.load_roleplay(roleplay_id)
            assert cls is not None, roleplay_id
            assert cls.manifest.id == roleplay_id

    def test_an_unknown_id_loads_nothing(self):
        assert registry.load_roleplay("nobody") is None

    @pytest.mark.parametrize(
        "target",
        [
            "app.roleplays.does_not_exist:Nope",
            f"{__name__}:Missing",
            f"{__name__}:_NotARoleplay",
            f"{__name__}:_WrongId",
        ],
    )
    def test_a_broken_entry_loads_nothing(self, monkeypatch, target):
        monkeypatch.setattr(registry, "ROLEPLAYS", {"test-roleplay": target})
        assert registry.load_roleplay("test-roleplay") is None

    def test_the_catalog_skips_broken_roleplays(self, monkeypatch):
        monkeypatch.setattr(
            registry,
            "ROLEPLAYS",
            {
                "test-roleplay": f"{__name__}:_Good",
                "broken": "app.roleplays.does_not_exist:Nope",
            },
        )
        assert [m["id"] for m in registry.catalog()] == ["test-roleplay"]

    def test_the_catalog_lists_priya_as_lab_001(self):
        codes = {m["id"]: m["code"] for m in registry.catalog()}
        assert codes["priya-exam-anxiety"] == "LAB-001"

    def test_no_two_roleplays_share_a_code(self):
        codes = [
            registry.load_roleplay(roleplay_id).manifest.code
            for roleplay_id in registry.ROLEPLAYS
        ]
        assert len(codes) == len(set(codes))


class TestCatalogEndpoint:
    URL = "/api/v1/roleplay-lab/roleplays"

    @pytest.fixture
    def client(self):
        from app.main import app

        return TestClient(app)

    def test_it_needs_the_api_key(self, client):
        assert client.get(self.URL).status_code == 422
        assert client.get(self.URL, headers={"x-api-key": "wrong"}).status_code == 401

    def test_it_lists_the_manifests(self, client):
        response = client.get(self.URL, headers={"x-api-key": settings.X_API_KEY})
        assert response.status_code == 200
        roleplays = response.json()["roleplays"]
        priya = next(r for r in roleplays if r["id"] == "priya-exam-anxiety")
        assert priya["languages"] == ["en"]
        assert {c["lane"] for c in priya["cast"]} <= {"hot", "warm", "cold"}


def test_every_roleplay_says_what_changed_in_its_current_version():
    # Claude Code starts from the changelog when it improves a roleplay, and
    # checks the next version against what the last entry said to watch.
    import inspect
    import re
    from pathlib import Path

    for roleplay_id in registry.ROLEPLAYS:
        cls = registry.load_roleplay(roleplay_id)
        changelog = Path(inspect.getfile(cls)).parent / "CHANGELOG.md"
        assert changelog.exists(), roleplay_id
        text = changelog.read_text(encoding="utf-8")
        versions = re.findall(r"^## (\d+\.\d+\.\d+)\s*$", text, re.M)
        assert versions and versions[0] == cls.manifest.version, roleplay_id
        assert cls.manifest.code in text.splitlines()[0], roleplay_id
