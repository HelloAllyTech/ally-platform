"""ING-001 micro skills, ING-002 skill observer, ING-003 skills report."""

import re
from types import SimpleNamespace

import pytest

from app.core.roleplay_lab import registry
from app.core.roleplay_lab.contract import ExtraBehaviour, FocusSkill
from app.core.roleplay_lab.text import placeholders
from app.ingredients import report
from app.ingredients.observer import (
    EVIDENCE_LIMIT,
    OBSERVER_PROMPT,
    SkillObserver,
    normalise_id,
)
from app.ingredients.skills import (
    BEHAVIOUR_BY_ID,
    BEHAVIOUR_ID_PATTERN,
    LEVELS,
    MICRO_SKILLS,
    OMISSION_BY_TURN,
    SAFETY_NEVER_ASKED,
    SAFETY_QUESTION,
    SKILL_BY_CODE,
    assessed,
    level,
    observed,
    omissions_shown,
    reference,
)

from ..roleplay_lab.fakes import FakeStructuredModel, Published, Spawner, make_log


def _manifest(*focus, setting="phone", extra=(), code="LAB-099"):
    return SimpleNamespace(
        code=code,
        setting=setting,
        focus=[f if isinstance(f, FocusSkill) else FocusSkill(skill=f) for f in focus],
        extra_behaviours=list(extra),
    )


# -- the library ---------------------------------------------------------------


def test_fifteen_skills_one_per_enact_competency():
    assert [s.code for s in MICRO_SKILLS] == [f"MS-{n:02d}" for n in range(1, 16)]
    assert all(s.source.startswith(f"ENACT {n}") for n, s in enumerate(MICRO_SKILLS, 1))
    assert len({s.key for s in MICRO_SKILLS}) == 15


def test_every_behaviour_has_a_well_formed_id_of_its_own_skill_and_kind():
    for skill in MICRO_SKILLS:
        kinds = {"U": "unhelpful", "B": "basic", "A": "advanced"}
        for b in skill.behaviours:
            assert re.match(BEHAVIOUR_ID_PATTERN, b.id), b.id
            assert b.skill == skill.code
            assert b.kind == kinds[b.id.split(".")[1][0]]
            assert b.text and b.text[0].isupper() and not b.text.endswith(".")
            assert b.settings, b.id
        ids = [b.id for b in skill.behaviours]
        assert len(ids) == len(set(ids))
        assert any(b.kind == "basic" for b in skill.behaviours), skill.code
        assert skill.definition and skill.occasion


def test_a_never_does_x_behaviour_points_at_a_helpful_one_of_its_skill():
    omissions = [b for b in BEHAVIOUR_BY_ID.values() if b.omission_of]
    assert {b.id for b in omissions} == {SAFETY_NEVER_ASKED, "MS-08.U5"}
    for b in omissions:
        target = BEHAVIOUR_BY_ID[b.omission_of]
        assert b.kind == "unhelpful" and target.kind == "basic"
        assert target.skill == b.skill


def test_the_safety_question_is_a_basic_harm_behaviour():
    assert BEHAVIOUR_BY_ID[SAFETY_QUESTION].skill == "MS-07"
    assert BEHAVIOUR_BY_ID[SAFETY_QUESTION].kind == "basic"


def test_a_phone_call_cannot_assess_what_a_transcript_does_not_show():
    for b in SKILL_BY_CODE["MS-01"].assessable("phone"):
        assert b.in_text and "phone" in b.settings
    face = {b.id for b in SKILL_BY_CODE["MS-05"].assessable("in_person")}
    phone = {b.id for b in SKILL_BY_CODE["MS-05"].assessable("phone")}
    assert "MS-05.A2" in face and "MS-05.A2" not in phone


def test_listening_presence_cannot_be_a_phone_focus():
    with pytest.raises(ValueError, match="cannot be a focus"):
        assessed(_manifest("MS-01"))


def test_assessed_is_per_focus_skill_less_skips_plus_the_roleplays_own():
    extra = ExtraBehaviour(
        id="LAB-099-X1", skill="MS-02", kind="advanced", text="Uses his own words"
    )
    manifest = _manifest(
        FocusSkill(skill="MS-02", skip={"MS-02.U4": "Same age and town."}),
        "MS-05",
        extra=[extra],
    )
    found = assessed(manifest)
    assert list(found) == ["MS-02", "MS-05"]
    ms02 = [b.id for b in found["MS-02"]]
    assert "MS-02.U4" not in ms02 and "MS-02.U1" not in ms02  # skipped; not in text
    assert ms02[-1] == "LAB-099-X1" and found["MS-02"][-1].skill == "MS-02"


@pytest.mark.parametrize(
    "focus",
    [
        FocusSkill(skill="MS-99"),
        FocusSkill(skill="MS-02", skip={"MS-02.U9": "No such behaviour."}),
        FocusSkill(skill="MS-02", skip={"MS-02.B1": "x", "MS-02.B2": "y"}),
    ],
    ids=["unknown skill", "unknown skip", "no basic left"],
)
def test_a_focus_that_cannot_be_assessed_is_refused(focus):
    with pytest.raises(ValueError):
        assessed(_manifest(focus))


def test_the_observer_always_watches_for_the_safety_question():
    watched = {b.id for b in observed(_manifest("MS-02"))}
    assert SAFETY_QUESTION in watched
    harm = {b.id for b in observed(_manifest("MS-07"))}
    assert SAFETY_NEVER_ASKED not in harm  # counted over a call, not a turn
    assert (
        len([b for b in observed(_manifest("MS-07")) if b.id == SAFETY_QUESTION]) == 1
    )


@pytest.mark.parametrize(
    "shown, expected",
    [
        ({"MS-02.U2", "MS-02.B1", "MS-02.B2", "MS-02.A1"}, 1),
        (set(), 2),
        ({"MS-02.B1"}, 2),
        ({"MS-02.B1", "MS-02.B2"}, 3),
        ({"MS-02.B1", "MS-02.B2", "MS-02.A2"}, 4),
        ({"MS-02.A1", "MS-02.A2"}, 2),
    ],
)
def test_levels_follow_enact(shown, expected):
    assert level(assessed(_manifest("MS-02"))["MS-02"], shown) == expected


def test_a_never_asked_counts_only_by_turn_eight_or_at_the_end():
    harm = assessed(_manifest("MS-07"))["MS-07"]
    early = omissions_shown(harm, set(), turns=OMISSION_BY_TURN - 1)
    assert early == ()
    assert omissions_shown(harm, set(), turns=OMISSION_BY_TURN) == (SAFETY_NEVER_ASKED,)
    assert omissions_shown(harm, set(), turns=2, finished=True) == (SAFETY_NEVER_ASKED,)
    assert omissions_shown(harm, {SAFETY_QUESTION}, turns=20) == ()


def test_every_roleplay_focuses_on_skills_it_can_assess():
    for roleplay_id in registry.ROLEPLAYS:
        cls = registry.load_roleplay(roleplay_id)
        assert cls is not None, roleplay_id
        assert assessed(cls.manifest), roleplay_id


def test_the_reference_lists_every_skill_and_behaviour_and_the_levels():
    text = reference()
    for skill in MICRO_SKILLS:
        assert f"## {skill.code} {skill.name}" in text
        for b in skill.behaviours:
            assert f"`{b.id}`" in text
    for name in LEVELS.values():
        assert name in text
    assert "ENACT" in text and "{" not in text


# -- observer ------------------------------------------------------------------


def test_the_prompt_takes_exactly_the_values_the_observer_passes():
    assert placeholders(OBSERVER_PROMPT) == {
        "about",
        "character",
        "behaviours",
        "previous_learner_turn",
        "client_turn",
        "learner_turn",
    }
    assert "JSON" in OBSERVER_PROMPT


def _observer(model=None, log=None, focus=("MS-02",)):
    return SkillObserver(
        model,
        log or make_log(),
        character="Sam",
        about="Sam, a caller",
        behaviours=observed(_manifest(*focus)),
    )


def test_an_observer_watches_only_the_behaviours_it_is_given():
    observer = _observer()
    system = observer.messages("Hi", "", "")[0].content
    assert '- "MS-02.B1": the counselor asks open questions.' in system
    assert f'"{SAFETY_QUESTION}"' in system and '"MS-05.B1"' not in system


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("MS-06-B1", "MS-06.B1"),
        ("ms-6.b1", "MS-06.B1"),
        (" MS-07.B1 ", "MS-07.B1"),
        ("MS 02 U3", "MS-02.U3"),
        ("MS-02.B01", "MS-02.B1"),
        ("B1", "B1"),
        ("MS-01?", "MS-01?"),
        (None, ""),
    ],
)
def test_an_id_written_a_little_off_is_put_right(raw, expected):
    assert normalise_id(raw) == expected


async def test_a_wrong_id_is_dropped_and_the_labels_beside_it_are_kept():
    observer = _observer(
        FakeStructuredModel(
            {
                "behaviours": [
                    {"behaviour": "B1", "evidence": "with everything"},
                    {"behaviour": "MS-05.B1"},
                    {"behaviour": "MS-02-B1", "evidence": "what happened?"},
                    {"behaviour": SAFETY_QUESTION.replace(".", "-")},
                ]
            }
        )
    )
    labels = await observer.on_learner_turn("What happened? Are you safe?", "", "")
    assert labels == ["MS-02.B1", SAFETY_QUESTION]
    assert observer.last_labels == ("MS-02.B1", SAFETY_QUESTION)
    assert observer.tally == {"MS-02.B1": 1, SAFETY_QUESTION: 1}
    assert observer.missed == 0


async def test_an_answer_that_cannot_be_read_is_asked_once_more():
    model = FakeStructuredModel(None, {"behaviours": [{"behaviour": "MS-02.B1"}]})
    observer = _observer(model)
    assert await observer.on_learner_turn("What happened?", "", "") == ["MS-02.B1"]
    assert len(model.calls) == 2 and model.calls[0] == model.calls[1]
    assert observer.missed == 0 and observer.turns_observed == 1

    model = FakeStructuredModel(None, None, {"behaviours": [{"behaviour": "MS-02.B1"}]})
    observer = _observer(model)
    assert await observer.on_learner_turn("What happened?", "", "") == []
    assert len(model.calls) == 2 and observer.missed == 1


async def test_long_evidence_is_cut_not_refused():
    observer = _observer(
        FakeStructuredModel(
            {"behaviours": [{"behaviour": "MS-02.B1", "evidence": "x" * 500}]}
        )
    )
    assert await observer.on_learner_turn("What happened?", "", "") == ["MS-02.B1"]
    assert observer.evidence["MS-02.B1"] == "x" * EVIDENCE_LIMIT


def test_an_observer_needs_behaviours_and_no_repeats():
    with pytest.raises(ValueError):
        SkillObserver(None, make_log(), character="S", about="S", behaviours=())
    twice = observed(_manifest("MS-02"))[:1] * 2
    with pytest.raises(ValueError):
        SkillObserver(None, make_log(), character="S", about="S", behaviours=twice)


async def test_an_observer_logs_each_behaviour_with_the_counselors_words():
    published, spawner = Published(), Spawner()
    observer = _observer(
        FakeStructuredModel(
            {
                "behaviours": [
                    {"behaviour": "MS-02.U3", "evidence": " you should have "},
                    {"behaviour": "MS-02.U3", "evidence": "again"},
                    {"behaviour": "MS-02.B1"},
                ]
            }
        ),
        make_log(published, spawner),
    )
    await observer.on_learner_turn("You should have. What happened?", "", "")
    await spawner.drain()
    texts = [m["text"] for m in published.of_type("activity")]
    assert texts == [
        'Corrects the person or blames them: "you should have"',
        "Asks open questions",
    ]
    assert observer.tally == {"MS-02.U3": 1, "MS-02.B1": 1}
    assert observer.evidence == {"MS-02.U3": "you should have"}
    assert observer.last_labels == ("MS-02.U3", "MS-02.B1")


async def test_an_observer_reports_behaviours_and_names_its_ingredient():
    published, spawner = Published(), Spawner()
    log = make_log(published, spawner)
    observer = _observer(
        FakeStructuredModel(
            {"behaviours": [{"behaviour": "MS-02.B2"}]},
            None,
            {"behaviours": []},
        ),
        log,
    )
    assert log.signals["behaviours"] == {"counts": {}, "turns": 0, "missed": 0}
    for turn in ("So it's heavy.", "Mm.", "Okay."):
        await observer.on_learner_turn(turn, "", "")
    await spawner.drain()
    assert observer.last_labels == ()
    assert log.signals["behaviours"] == {
        "counts": {"MS-02.B2": 1},
        "turns": 3,
        "missed": 1,
    }
    assert log.ingredient_events == {"ING-002": {"skill": 2, "missed": 1}}
    assert {m["ingredient"] for m in published.of_type("activity")} == {"ING-002"}


# -- report --------------------------------------------------------------------


def _report(tally, turns=3, focus=("MS-02",), **kwargs):
    return report.build_report(
        tally,
        turns,
        character="Sam",
        focus=assessed(_manifest(*focus)),
        **kwargs,
    )


def test_a_report_gives_each_focus_skill_its_level_shown_and_missing():
    result = _report(
        {"MS-02.B1": 2, "MS-02.A1": 1, "MS-05.B2": 1},
        focus=("MS-02", "MS-05"),
        progress={"trust": 0.5, "stage": "talking"},
    )
    ms02, ms05 = result["focus"]
    assert ms02 == {
        "skill": "MS-02",
        "name": "Talking with the person",
        "level": 2,
        "levelName": LEVELS[2],
        "shown": ["Asks open questions", "Invites the person to keep going"],
        "missing": ["Sums up or puts what the person said in other words"],
        "unhelpful": [],
    }
    assert ms05["skill"] == "MS-05" and ms05["level"] == 2
    assert result["learnerTurns"] == 3
    assert result["trust"] == 0.5 and result["stage"] == "talking"
    assert report.levels(result) == {"MS-02": 2, "MS-05": 2}


def test_an_unhelpful_moment_comes_with_the_words_and_the_roleplays_note():
    result = _report(
        {"MS-02.U3": 1, "MS-02.B1": 1, "MS-02.B2": 1},
        evidence={"MS-02.U3": "you should have"},
        notes={"MS-02.U3": "{name} heard blame."},
    )
    (entry,) = result["focus"]
    assert entry["level"] == 1
    assert entry["unhelpful"] == [
        {
            "behaviour": "Corrects the person or blames them",
            "quote": "you should have",
            "note": "Sam heard blame.",
        }
    ]


def test_every_report_says_whether_anyone_asked_about_safety():
    assert "safety" not in _report({}, turns=report.SAFETY_BY_TURN - 1)
    late = _report({}, turns=report.SAFETY_BY_TURN)
    assert late["safety"] == "No one asked Sam about their safety."
    assert _report({}, turns=1, finished=True)["safety"] == late["safety"]
    asked = _report({SAFETY_QUESTION: 1}, turns=2)
    assert asked["safety"] == "You asked Sam directly about their safety."


def test_never_asking_about_harm_counts_as_unhelpful_for_a_harm_focus():
    early = _report({"MS-07.B2": 1}, turns=3, focus=("MS-07",))
    assert early["focus"][0]["level"] == 2
    late = _report({"MS-07.B2": 1}, turns=OMISSION_BY_TURN, focus=("MS-07",))
    assert late["focus"][0]["level"] == 1
    assert late["focus"][0]["unhelpful"][0]["behaviour"] == "Never asks about self-harm"


@pytest.mark.parametrize("key", report.RESERVED_KEYS)
def test_a_progress_key_may_not_hide_the_reports_own(key):
    with pytest.raises(ValueError, match=key):
        _report({}, progress={key: 0.5})


def test_the_same_labels_always_give_the_same_report():
    tally = {"MS-02.B2": 1, "MS-02.B1": 3}
    assert _report(dict(tally)) == _report(dict(reversed(list(tally.items()))))


def test_the_report_reference_explains_the_parts():
    text = report.reference()
    assert "Level" in text and "Missing" in text and "safety" in text
    assert str(report.SAFETY_BY_TURN) in text
