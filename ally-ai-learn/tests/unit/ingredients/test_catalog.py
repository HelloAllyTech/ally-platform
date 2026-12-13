"""The ingredients catalog: codes, statuses, pins, docs and the endpoint."""

import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import settings
from app.core.roleplay_lab import registry
from app.ingredients import catalog as cat
from app.ingredients.catalog import BY_CODE, INGREDIENTS, Ingredient, pin_problem

MONOREPO = Path(__file__).resolve().parents[4]
THIS_REPO = "ally-ai-learn/"


def _roleplays():
    return [registry.load_roleplay(r) for r in registry.ROLEPLAYS]


class TestTheCatalog:
    def test_codes_and_ids_are_unique(self):
        assert len({i.code for i in INGREDIENTS}) == len(INGREDIENTS)
        assert len({i.id for i in INGREDIENTS}) == len(INGREDIENTS)

    def test_codes_are_given_in_order(self):
        # A new ingredient takes the next number; codes are never reused.
        numbers = [int(i.code.split("-")[1]) for i in INGREDIENTS]
        assert numbers == list(range(1, len(INGREDIENTS) + 1))

    def test_every_ingredient_has_a_doc(self):
        for ingredient in INGREDIENTS:
            text = ingredient.doc_path.read_text(encoding="utf-8").strip()
            assert len(text) > 100, ingredient.code
            # The tab shows the name as the title; the doc starts with prose.
            assert not text.startswith("#"), ingredient.code

    def test_no_stray_docs(self):
        named = {i.doc_path.name for i in INGREDIENTS}
        assert {p.name for p in cat.DOCS.glob("*.md")} == named

    def test_every_source_in_this_repo_exists(self):
        for ingredient in INGREDIENTS:
            for source in ingredient.source:
                if source.startswith(THIS_REPO):
                    assert (MONOREPO / source).exists(), (ingredient.code, source)

    def test_a_review_is_named_for_every_draft_that_waits_on_one(self):
        waiting = {i.code for i in INGREDIENTS if i.review and i.status == "draft"}
        assert {"ING-010", "ING-012"} <= waiting

    def test_every_built_version_says_what_changed(self):
        # Staff read the Changes section on the ingredient's page; the newest
        # entry is the version the catalog says is current.
        for ingredient in INGREDIENTS:
            text = ingredient.doc_path.read_text(encoding="utf-8")
            if ingredient.version is None:
                assert "## Changes" not in text, ingredient.code
                continue
            assert "\n## Changes\n" in text, ingredient.code
            changes = text.split("\n## Changes\n", 1)[1]
            entries = re.findall(r"^- \*\*(\d+\.\d+\.\d+)\*\* — \S", changes, re.M)
            assert entries and entries[0] == ingredient.version, ingredient.code
            assert len(set(entries)) == len(entries), ingredient.code

    def test_a_cookbook_lesson_is_seen_in_two_roleplays(self):
        text = BY_CODE["ING-017"].doc_path.read_text(encoding="utf-8")
        lessons = text.split("\n## Lessons\n", 1)[1].split("\n## ", 1)[0]
        for lesson in re.split(r"^### ", lessons, flags=re.M)[1:]:
            title = lesson.splitlines()[0]
            for part in ("Seen in:", "Evidence:", "Do:", "Ingredients:"):
                assert f"**{part}**" in lesson, (title, part)
            seen = lesson.split("**Seen in:**", 1)[1].splitlines()[0]
            assert len(set(re.findall(r"LAB-\d{3}", seen))) >= 2, title

    def test_every_ingredient_module_names_its_own_code(self):
        from app.ingredients import actor, inner_state, observer

        for module, code in (
            (observer, "ING-002"),
            (inner_state, "ING-005"),
            (actor, "ING-006"),
        ):
            assert module.CODE == code
            assert f"ally-ai-learn/app/ingredients/{Path(module.__file__).name}" in (
                BY_CODE[code].source
            )

    def test_references_render(self):
        for ingredient in INGREDIENTS:
            if ingredient.reference:
                assert cat._reference(ingredient.reference).startswith("## ")


class TestStatusesStayHonest:
    def test_a_recipe_ingredient_is_ready_exactly_when_a_roleplay_pins_it(self):
        users = cat.used_by()
        for ingredient in INGREDIENTS:
            if ingredient.scope != "recipe":
                continue
            assert (ingredient.status == "ready") == bool(users[ingredient.code]), (
                f"{ingredient.code} is {ingredient.status} with "
                f"{len(users[ingredient.code])} users"
            )

    def test_ready_lab_ingredients_serve_every_roleplay(self):
        users = cat.used_by()
        codes = sorted(r.manifest.code for r in _roleplays())
        for ingredient in INGREDIENTS:
            if ingredient.scope != "lab":
                continue
            if ingredient.status == "ready":
                assert sorted(u["code"] for u in users[ingredient.code]) == codes
                assert all(u["pinned"] is None for u in users[ingredient.code])
            else:
                assert users[ingredient.code] == [], ingredient.code

    def test_every_pin_in_every_roleplay_is_current(self):
        for roleplay in _roleplays():
            for pin in roleplay.manifest.ingredients:
                assert pin_problem(pin) is None, (roleplay.manifest.code, pin)

    def test_a_stale_pin_is_shown_to_staff(self, monkeypatch):
        bumped = BY_CODE["ING-005"].model_copy(update={"version": "2.0.0"})
        monkeypatch.setitem(BY_CODE, "ING-005", bumped)
        [priya] = cat.used_by()["ING-005"]
        assert priya["pinned"] == "1.1.0" and "Replay" in priya["problem"]
        assert cat.used_by()["ING-004"][0]["problem"] is None

    def test_priya_is_built_from_the_character_kit(self):
        pinned = cat.used_by()
        for code, version in (
            ("ING-004", "1.0.0"),
            ("ING-005", "1.1.0"),
            ("ING-006", "1.1.0"),
        ):
            assert [u["code"] for u in pinned[code]] == ["LAB-001"]
            assert pinned[code][0]["pinned"] == version


class TestPins:
    @pytest.mark.parametrize(
        "pin, problem",
        [
            ("ING-999@1.0.0", "not an ingredient"),
            ("ING-018@1.0.0", "comes with the Lab"),
            ("ING-008@1.0.0", "planned"),
            ("ING-005@2.0.0", "Replay"),  # from the future
            ("ING-005@0.9.0", "Replay"),  # an older major
            ("ING-007@0.0.1", "Replay"),  # below 1.0, the minor must match
        ],
    )
    def test_a_pin_that_cannot_be_used_says_why(self, pin, problem):
        assert problem in pin_problem(pin)

    def test_an_older_minor_of_the_same_major_is_fine(self, monkeypatch):
        bumped = BY_CODE["ING-005"].model_copy(update={"version": "1.3.0"})
        monkeypatch.setitem(BY_CODE, "ING-005", bumped)
        assert pin_problem("ING-005@1.0.0") is None
        assert "Replay" in pin_problem("ING-005@1.4.0")

    def test_a_malformed_pin_is_an_error(self):
        with pytest.raises(ValueError):
            pin_problem("ING-5")


class TestIngredientShape:
    def _fields(self, **overrides):
        fields = dict(
            code="ING-100",
            id="a-test",
            name="A test",
            group="skills",
            status="draft",
            scope="recipe",
            version="0.1.0",
            summary="For tests.",
            source=("ally-ai-learn/app/ingredients/skills.py",),
        )
        fields.update(overrides)
        return fields

    def test_a_valid_ingredient(self):
        assert Ingredient(**self._fields()).code == "ING-100"

    @pytest.mark.parametrize(
        "overrides",
        [
            {"code": "ING-1"},
            {"code": "LAB-100"},
            {"id": "A Test"},
            {"group": "kitchen"},
            {"status": "done"},
            {"scope": "global"},
            {"version": "1.0"},
            {"version": None},  # built, so it needs a version
            {"source": ()},  # built, so it needs a source
            {"status": "planned"},  # planned, but has a version and a source
        ],
    )
    def test_a_bad_ingredient_is_refused(self, overrides):
        with pytest.raises(ValidationError):
            Ingredient(**self._fields(**overrides))

    def test_a_planned_ingredient_has_nothing_built(self):
        planned = Ingredient(**self._fields(status="planned", version=None, source=()))
        assert planned.version is None


class TestCatalogEndpoint:
    URL = "/api/v1/roleplay-lab/ingredients"

    @pytest.fixture
    def client(self):
        from app.main import app

        return TestClient(app)

    def test_it_needs_the_api_key(self, client):
        assert client.get(self.URL).status_code == 422
        assert client.get(self.URL, headers={"x-api-key": "wrong"}).status_code == 401

    def test_it_lists_groups_and_ingredients_with_their_docs(self, client):
        response = client.get(self.URL, headers={"x-api-key": settings.X_API_KEY})
        assert response.status_code == 200
        body = response.json()
        assert [g["key"] for g in body["groups"]] == list(cat.GROUP_KEYS)
        vocabulary = next(i for i in body["ingredients"] if i["code"] == "ING-001")
        assert vocabulary["status"] == "ready"
        assert vocabulary["usedBy"][0]["code"] == "LAB-001"
        # The doc, then the reference generated from the code.
        assert "## Skills" in vocabulary["doc"]
        assert "`reflective_listening`" in vocabulary["doc"]
        assert {i["group"] for i in body["ingredients"]} == set(cat.GROUP_KEYS)
