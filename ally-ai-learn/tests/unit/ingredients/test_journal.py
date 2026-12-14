"""The revision journal (ING-025): every roleplay's and ingredient's journal,
and the lessons that cite them."""

import pytest

from app.core.roleplay_lab import registry
from app.ingredients import journal as j
from app.ingredients.catalog import BY_CODE, INGREDIENTS


def _entry(heading, **fields):
    lines = [heading, ""]
    for name in j.FIELDS:
        lines.append(f"- **{name}:** {fields.get(name, name + ' text.')}")
    return "\n".join(lines) + "\n\n"


def _lesson(title, cookbook=False, **fields):
    names = j.COOKBOOK_FIELDS if cookbook else j.LESSON_FIELDS
    defaults = {
        "Do": "Open a secret earlier.",
        "Because": "Runs ended before it opened.",
        "From": "LAB-001-REV4 and LAB-001-R12.",
        "Seen in": "LAB-001 0.2.2 and LAB-002 0.1.0.",
        "Ingredients": "ING-005.",
    }
    defaults.update(fields)
    lines = [f"### {title}", ""]
    lines += [f"- **{name}:** {defaults[name]}" for name in names]
    return "\n".join(lines) + "\n\n"


class TestParsingRevisions:
    def test_a_roleplay_journal(self):
        text = (
            "# Journal: LAB-001\n\nIntro text.\n\n"
            + _entry("## LAB-001-REV4 · not shipped · abandoned")
            + _entry("## LAB-001-REV3 · 0.2.1 · shipped", Result="Waiting.")
            + _entry("## LAB-001-REV2 · 0.2.0 · kept")
        )
        revisions = j.parse_revisions(text, level=2)
        assert [r.id for r in revisions] == [
            "LAB-001-REV4",
            "LAB-001-REV3",
            "LAB-001-REV2",
        ]
        assert revisions[0].version is None and revisions[0].status == "abandoned"
        assert revisions[1].version == "0.2.1"
        assert revisions[1].fields["Result"] == "Waiting."
        j.check_journal(revisions, target="LAB-001", current_version="0.2.1")

    def test_a_value_goes_on_over_the_next_lines(self):
        text = _entry("### ING-005-REV1 · 1.0.0 · kept").replace(
            "- **Learned:** Learned text.",
            "- **Learned:** Trust moves too slowly\n  for a short call.",
        )
        [revision] = j.parse_revisions(text, level=3)
        assert revision.fields["Learned"] == "Trust moves too slowly for a short call."

    @pytest.mark.parametrize(
        "heading",
        [
            "## LAB-001-REV3 - 0.2.1 - shipped",  # not middle dots
            "## LAB-001 · 0.2.1 · shipped",  # no revision number
            "## LAB-001-REV3 · 0.2 · shipped",  # not a version
            "## 0.2.1",  # an old changelog heading
        ],
    )
    def test_a_heading_that_is_not_a_revision(self, heading):
        with pytest.raises(j.JournalError, match="not a revision heading"):
            j.parse_revisions(_entry(heading), level=2)

    def test_an_unknown_status(self):
        with pytest.raises(j.JournalError, match="status must be one of"):
            j.parse_revisions(_entry("## LAB-001-REV3 · 0.2.1 · great"), level=2)

    @pytest.mark.parametrize(
        "heading",
        [
            "## LAB-001-REV3 · not shipped · kept",
            "## LAB-001-REV3 · 0.2.1 · abandoned",
        ],
    )
    def test_only_an_abandoned_revision_is_not_shipped(self, heading):
        with pytest.raises(j.JournalError, match="abandoned"):
            j.parse_revisions(_entry(heading), level=2)

    def test_every_field_is_needed(self):
        text = _entry("## LAB-001-REV3 · 0.2.1 · shipped").replace(
            "- **Expected:** Expected text.\n", ""
        )
        with pytest.raises(j.JournalError, match=r"needs a \*\*Expected:\*\*"):
            j.parse_revisions(text, level=2)

    def test_an_empty_field_is_refused(self):
        text = _entry("## LAB-001-REV3 · 0.2.1 · shipped", Learned="")
        with pytest.raises(j.JournalError, match="Learned"):
            j.parse_revisions(text, level=2)

    @pytest.mark.parametrize(
        "extra, error",
        [
            ("- **Watch:** old changelog line.\n", "unknown line"),
            ("- **Tried:** again.\n", "twice"),
            ("A paragraph nobody reads.\n", "stray text"),
        ],
    )
    def test_nothing_else_goes_in_an_entry(self, extra, error):
        text = "## LAB-001-REV3 · 0.2.1 · shipped\n\n" + extra
        text += _entry("").split("\n", 2)[2]
        with pytest.raises(j.JournalError, match=error):
            j.parse_revisions(text, level=2)

    def test_the_level_decides_what_is_an_entry(self):
        # In an ingredient doc, ## headings are other sections, not entries.
        assert (
            j.parse_revisions(_entry("## LAB-001-REV3 · 0.2.1 · kept"), level=3) == []
        )
        # In a roleplay's JOURNAL.md, a ### heading inside an entry is stray.
        text = _entry("## LAB-001-REV3 · 0.2.1 · kept") + "### A note\n"
        with pytest.raises(j.JournalError, match="stray text"):
            j.parse_revisions(text, level=2)


class TestCheckingAJournal:
    def _journal(self, *headings):
        return j.parse_revisions("".join(_entry(h) for h in headings), level=2)

    def test_a_good_journal(self):
        revisions = self._journal(
            "## LAB-001-REV5 · 0.3.0 · shipped",
            "## LAB-001-REV4 · not shipped · abandoned",
            "## LAB-001-REV3 · 0.2.1 · reverted",
            "## LAB-001-REV2 · 0.2.0 · kept",
        )
        j.check_journal(revisions, target="LAB-001", current_version="0.3.0")

    @pytest.mark.parametrize(
        "headings, current, error",
        [
            ((), "0.1.0", "no revisions"),
            (("## LAB-002-REV1 · 0.1.0 · shipped",), "0.1.0", "LAB-002-REV1 is in"),
            (
                (
                    "## LAB-001-REV2 · 0.1.1 · shipped",
                    "## LAB-001-REV3 · 0.1.0 · kept",
                ),
                "0.1.1",
                "newest first",
            ),
            (
                (
                    "## LAB-001-REV3 · 0.1.1 · shipped",
                    "## LAB-001-REV3 · 0.1.0 · kept",
                ),
                "0.1.1",
                "each once",
            ),
            (
                (
                    "## LAB-001-REV3 · 0.1.1 · shipped",
                    "## LAB-001-REV2 · 0.1.1 · kept",
                ),
                "0.1.1",
                "twice",
            ),
            (
                (
                    "## LAB-001-REV3 · 0.1.0 · shipped",
                    "## LAB-001-REV2 · 0.1.1 · kept",
                ),
                "0.1.0",
                "go down the page",
            ),
            (("## LAB-001-REV1 · 0.1.0 · shipped",), "0.1.1", "current version"),
            (("## LAB-001-REV1 · not shipped · abandoned",), "0.1.0", "current"),
        ],
    )
    def test_a_broken_journal(self, headings, current, error):
        revisions = self._journal(*headings)
        with pytest.raises(j.JournalError, match=error):
            j.check_journal(revisions, target="LAB-001", current_version=current)

    def test_versions_compare_as_numbers(self):
        revisions = self._journal(
            "## LAB-001-REV2 · 0.10.0 · shipped",
            "## LAB-001-REV1 · 0.9.0 · kept",
        )
        j.check_journal(revisions, target="LAB-001", current_version="0.10.0")


class TestLessons:
    def test_a_lesson_cites_revisions_runs_and_roleplays(self):
        [lesson] = j.parse_lessons(_lesson("Open early"))
        assert lesson.title == "Open early"
        assert lesson.revisions == ["LAB-001-REV4"]
        assert lesson.runs == ["LAB-001-R12"]
        assert lesson.roleplays == ["LAB-001", "LAB-002"]

    def test_a_lesson_without_its_source_is_refused(self):
        with pytest.raises(j.JournalError, match="must cite a revision or a run"):
            j.parse_lessons(_lesson("Open early", From="A hunch."))

    def test_a_lesson_names_where_it_was_seen(self):
        with pytest.raises(j.JournalError, match="names no roleplay"):
            j.parse_lessons(_lesson("Open early", **{"Seen in": "Somewhere."}))

    def test_an_ingredient_lesson_has_no_ingredients_line(self):
        with pytest.raises(j.JournalError, match="unknown line"):
            j.parse_lessons(_lesson("Open early", cookbook=True))

    def test_a_cookbook_lesson_is_seen_in_two_roleplays(self):
        assert j.parse_lessons(_lesson("Open early", cookbook=True), cookbook=True)
        one = _lesson("Open early", cookbook=True, **{"Seen in": "LAB-001 0.2.2."})
        with pytest.raises(j.JournalError, match="two roleplays"):
            j.parse_lessons(one, cookbook=True)

    def test_none_yet_is_no_lessons(self):
        assert j.parse_lessons("\nNone yet.\n\n") == []


class TestSections:
    def test_a_section_runs_to_the_next_heading(self):
        text = "Intro.\n\n## Lessons\n\nNone yet.\n\n## Journal\n\n### x\n"
        assert j.section(text, "Lessons").strip() == "None yet."
        assert j.section(text, "Journal").strip() == "### x"
        assert j.section(text, "Changes") is None


# -- the repository's own journals and lessons ----------------------------------


def _roleplays():
    return [registry.load_roleplay(r) for r in registry.ROLEPLAYS]


class TestEveryJournalInTheRepo:
    def test_every_roleplay_keeps_a_journal_up_to_its_current_version(self):
        for cls in _roleplays():
            code = cls.manifest.code
            path = j.roleplay_journal_path(cls)
            assert path.exists(), f"{code} has no JOURNAL.md"
            assert code in path.read_text(encoding="utf-8").splitlines()[0]
            j.check_journal(
                j.roleplay_journal(cls),
                target=code,
                current_version=cls.manifest.version,
            )

    def test_no_roleplay_keeps_a_changelog_beside_its_journal(self):
        for cls in _roleplays():
            assert not j.roleplay_journal_path(cls).with_name("CHANGELOG.md").exists()

    def test_every_built_ingredient_keeps_a_journal_up_to_its_version(self):
        for ingredient in INGREDIENTS:
            text = ingredient.doc_path.read_text(encoding="utf-8")
            assert "\n## Changes\n" not in text, ingredient.code
            if ingredient.version is None:
                # Nothing is built, so nothing has been tried yet.
                assert j.section(text, "Journal") is None, ingredient.code
                continue
            assert j.section(text, "Journal") is not None, ingredient.code
            j.check_journal(
                j.ingredient_journal(ingredient),
                target=ingredient.code,
                current_version=ingredient.version,
            )

    def test_lessons_and_journal_close_every_built_ingredient_doc(self):
        for ingredient in INGREDIENTS:
            if ingredient.version is None:
                continue
            text = ingredient.doc_path.read_text(encoding="utf-8")
            headings = [line for line in text.splitlines() if line.startswith("## ")]
            assert headings[-2:] == ["## Lessons", "## Journal"], ingredient.code

    def test_every_lesson_cites_revisions_that_exist(self):
        known = {r.id for _, revisions in j.journals().values() for r in revisions}
        codes = {cls.manifest.code for cls in _roleplays()}
        for ingredient in INGREDIENTS:
            for lesson in j.ingredient_lessons(ingredient):
                where = (ingredient.code, lesson.title)
                assert set(lesson.revisions) <= known, where
                assert set(lesson.roleplays) <= codes, where

    def test_the_cookbook_has_lessons_in_the_cookbook_format(self):
        cookbook = BY_CODE["ING-017"]
        text = j.section(cookbook.doc_path.read_text(encoding="utf-8"), "Lessons")
        assert text is not None
        # Parses with the stricter rules: Ingredients, and two roleplays.
        j.parse_lessons(text, cookbook=True)

    def test_the_summary_lists_what_waits_and_the_next_ids(self):
        summary = j.summary()
        assert "LAB-001-REV3 · 0.2.1" in summary
        for target, (version, revisions) in j.journals().items():
            number = max(r.number for r in revisions) + 1
            assert f"{target}-REV{number} (now {version})" in summary
        assert "Lessons:" in summary
        assert all(r.status == "shipped" for r in j.to_settle())

    def test_the_summary_keeps_an_ingredients_lessons_in_order(self, monkeypatch):
        def lesson(title):
            return j.Lesson(title=title, fields={})

        monkeypatch.setattr(
            j,
            "lessons",
            lambda: {"ING-015": [lesson("Start here"), lesson("Also")], "ING-005": []},
        )
        summary = j.summary()
        assert summary.index("ING-015 · Start here") < summary.index("ING-015 · Also")

    def test_a_broken_journal_stops_the_summary(self, monkeypatch):
        cls = registry.load_roleplay(next(iter(registry.ROLEPLAYS)))
        bumped = cls.manifest.model_copy(update={"version": "9.9.9"})
        monkeypatch.setattr(cls, "manifest", bumped)
        with pytest.raises(j.JournalError, match="current version 9.9.9"):
            j.summary()
