"""The roleplay contract, the registry and the catalog endpoint."""

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import settings
from app.core.roleplay_lab import registry
from app.core.roleplay_lab.contract import (
    Budgets,
    CastMember,
    ExtraBehaviour,
    FocusSkill,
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
        brief="A caller for tests.",
        focus=[FocusSkill(skill="MS-02")],
        languages=["en", "hi"],
        cast=[CastMember(name="Actor", role="Speaks.", lane="hot")],
        budgets=Budgets(
            first_audio_p95_s=2.0,
            model_calls_per_learner_turn=2,
            cost_per_minute_usd=0.05,
        ),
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
            {"focus": []},
            {"focus": [FocusSkill(skill="MS-02"), FocusSkill(skill="MS-02")]},
            {"focus": [{"skill": "reflective_listening"}]},
            {"focus": [FocusSkill(skill="MS-02", skip={"MS-05.B1": "Not his."})]},
            {"setting": "chat"},
            {
                "extra_behaviours": [
                    ExtraBehaviour(
                        id="LAB-998-X1", skill="MS-02", kind="basic", text="x"
                    )
                ]
            },
            {
                "extra_behaviours": [
                    ExtraBehaviour(
                        id="LAB-999-X1", skill="MS-05", kind="basic", text="x"
                    )
                ]
            },
            {
                "extra_behaviours": [
                    ExtraBehaviour(
                        id="LAB-999-X1", skill="MS-02", kind="basic", text="x"
                    )
                ]
                * 2
            },
            {"brief": ""},
            {"brief": "x" * 401},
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

    def test_a_focus_with_skips_and_its_own_behaviours(self):
        manifest = _manifest(
            focus=[FocusSkill(skill="MS-02", skip={"MS-02.U4": "Same town."})],
            extra_behaviours=[
                ExtraBehaviour(
                    id="LAB-999-X1", skill="MS-02", kind="advanced", text="Uses Hindi"
                )
            ],
        )
        assert manifest.setting == "phone"
        assert manifest.focus[0].skip == {"MS-02.U4": "Same town."}
        assert manifest.extra_behaviours[0].id == "LAB-999-X1"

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
            {"cost_per_minute_usd": 0},
            {"cost_per_minute_usd": 2},
        ],
    )
    def test_budgets_are_bounded(self, overrides):
        fields = {
            "first_audio_p95_s": 2.0,
            "model_calls_per_learner_turn": 2,
            "cost_per_minute_usd": 0.05,
        }
        fields.update(overrides)
        with pytest.raises(ValidationError):
            Budgets(**fields)

    def test_cost_per_minute_is_required(self):
        with pytest.raises(ValidationError):
            Budgets(first_audio_p95_s=2.0, model_calls_per_learner_turn=2)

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

    def test_the_catalog_gives_the_brief_portrait_and_voice(self):
        priya = next(m for m in registry.catalog() if m["id"] == "priya-exam-anxiety")
        assert priya["brief"].startswith("A 19-year-old student")
        assert priya["portrait"] is True
        assert priya["voice"] == {
            "name": "en-IN-Chirp3-HD-Leda",
            "provider": "google",
        }

    def test_a_roleplay_without_a_portrait_or_voice_says_so(self, monkeypatch):
        monkeypatch.setattr(
            registry, "ROLEPLAYS", {"test-roleplay": f"{__name__}:_Good"}
        )
        [entry] = registry.catalog()
        assert entry["portrait"] is False and entry["voice"] is None
        assert entry["brief"] == "A caller for tests."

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


class TestPortraitEndpoint:
    URL = "/api/v1/roleplay-lab/roleplays/{}/portrait"

    @pytest.fixture
    def client(self):
        from app.main import app

        return TestClient(app)

    def test_it_needs_the_api_key(self, client):
        url = self.URL.format("priya-exam-anxiety")
        assert client.get(url).status_code == 422
        assert client.get(url, headers={"x-api-key": "wrong"}).status_code == 401

    def test_it_serves_the_portrait(self, client):
        response = client.get(
            self.URL.format("priya-exam-anxiety"),
            headers={"x-api-key": settings.X_API_KEY},
        )
        assert response.status_code == 200
        assert response.headers["content-type"] == "image/webp"
        assert response.content[:4] == b"RIFF" and response.content[8:12] == b"WEBP"

    @pytest.mark.parametrize("roleplay_id", ["nobody", "test-roleplay"])
    def test_no_portrait_is_a_404(self, client, monkeypatch, roleplay_id):
        monkeypatch.setitem(registry.ROLEPLAYS, "test-roleplay", f"{__name__}:_Good")
        response = client.get(
            self.URL.format(roleplay_id), headers={"x-api-key": settings.X_API_KEY}
        )
        assert response.status_code == 404
