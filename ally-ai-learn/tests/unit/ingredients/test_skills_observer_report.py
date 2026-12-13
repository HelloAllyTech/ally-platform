"""ING-001 skills vocabulary, ING-002 skill observer, ING-003 skills report."""

import pytest
from pydantic import ValidationError

from app.core.roleplay_lab import registry
from app.core.roleplay_lab.text import placeholders
from app.ingredients import report
from app.ingredients.observer import OBSERVER_PROMPT, SkillObserver
from app.ingredients.skills import BEHAVIOURS, SKILL_BY_KEY, SKILLS, reference

from ..roleplay_lab.fakes import FakeStructuredModel, Published, Spawner, make_log

# -- vocabulary ----------------------------------------------------------------


def test_keys_are_unique_snake_case():
    keys = [s.key for s in SKILLS] + [b.key for b in BEHAVIOURS]
    assert len({s.key for s in SKILLS}) == len(SKILLS)
    assert len({b.key for b in BEHAVIOURS}) == len(BEHAVIOURS)
    assert all(k.replace("_", "").isalpha() and k.islower() for k in keys)


def test_every_behaviour_points_at_a_real_skill():
    for b in BEHAVIOURS:
        assert b.shows is None or b.shows in SKILL_BY_KEY
        assert b.undermines is None or b.undermines in SKILL_BY_KEY
        assert not (b.shows and b.undermines)


def test_every_skill_can_be_seen_in_a_turn():
    seen = {b.shows for b in BEHAVIOURS} | {b.undermines for b in BEHAVIOURS}
    assert set(SKILL_BY_KEY) <= seen


def test_every_roleplay_trains_only_skills_in_the_vocabulary():
    for roleplay_id in registry.ROLEPLAYS:
        manifest = registry.load_roleplay(roleplay_id).manifest
        assert set(manifest.trains) <= set(SKILL_BY_KEY), manifest.code


def test_the_reference_lists_everything_without_placeholders():
    text = reference()
    assert all(f"`{s.key}`" in text for s in SKILLS)
    assert all(f"`{b.key}`" in text for b in BEHAVIOURS)
    assert "{name}" not in text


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


def _observer(model=None, log=None, **kwargs):
    return SkillObserver(
        model, log or make_log(), character="Sam", about="Sam, a caller", **kwargs
    )


def test_an_observer_watches_only_the_behaviours_it_is_given():
    observer = _observer(behaviours=["reflection", "advice_giving"])
    system = observer.messages("Hi", "", "")[0].content
    assert '"reflection": puts Sam\'s feelings' in system
    assert '"advice_giving"' in system and '"validation"' not in system
    with pytest.raises(ValidationError):
        observer.schema.model_validate({"skills": [{"skill": "validation"}]})


@pytest.mark.parametrize("behaviours", [[], ["made_up"]])
def test_an_observer_refuses_behaviours_outside_the_vocabulary(behaviours):
    with pytest.raises(ValueError):
        _observer(behaviours=behaviours)


async def test_an_observer_logs_with_the_vocabulary_names():
    published, spawner = Published(), Spawner()
    observer = _observer(
        FakeStructuredModel(
            {"skills": [{"skill": "judgment_or_minimizing", "evidence": " calm down "}]}
        ),
        make_log(published, spawner),
    )
    await observer.on_learner_turn("Calm down.", "", "")
    await spawner.drain()
    activity = published.of_type("activity")[0]
    assert activity["agent"] == "observer"
    assert activity["text"] == 'Judgment or minimising: "calm down"'


# -- report --------------------------------------------------------------------


def test_the_standard_rules_with_their_default_wording():
    built = report.build_report(
        {
            "reflection": 2,
            "validation": 1,
            "open_question": 2,
            "asked_about_safety": 1,
            "advice_giving": 3,
            "judgment_or_minimizing": 1,
        },
        learner_turns=8,
        character="Sam",
        rules=report.standard_rules(),
    )
    assert built["strengths"] == [
        "Sam felt heard: 3 reflections or validations.",
        "2 open questions invited Sam to say more.",
        "You asked Sam directly about their safety.",
    ]
    assert built["watch"] == [
        "Advice came 3 times, before Sam felt understood.",
        "Judging or minimising made Sam pull back.",
    ]
    assert built["learnerTurns"] == 8


def test_thresholds_belong_to_the_roleplay():
    rules = [report.felt_heard(at_least=5), report.no_safety_check(by_turn=2)]
    built = report.build_report(
        {"reflection": 4}, learner_turns=2, character="Sam", rules=rules
    )
    assert built["strengths"] == []
    assert built["watch"] == ["No one asked Sam about their safety."]


def test_mostly_closed_needs_a_clear_margin():
    rule = report.mostly_closed(margin=2)
    assert rule.count({"closed_question": 4, "open_question": 2}, 5) is None
    assert rule.count({"closed_question": 5, "open_question": 2}, 5) == 5


def test_progress_is_merged_and_skills_are_sorted():
    built = report.build_report(
        {"validation": 1, "advice_giving": 1},
        learner_turns=1,
        character="Sam",
        rules=[],
        progress={"trust": 0.4, "stage": "guarded"},
    )
    assert list(built["skills"]) == ["advice_giving", "validation"]
    assert built["trust"] == 0.4 and built["stage"] == "guarded"


def test_the_report_reference_names_every_standard_rule():
    text = report.reference()
    assert text.count("| `") == len(report.standard_rules())
    assert "{n}" not in text and "{name}" not in text


async def test_an_observer_reports_behaviours_and_names_its_ingredient():
    published, spawner = Published(), Spawner()
    log = make_log(published, spawner)
    observer = _observer(
        FakeStructuredModel(
            {"skills": [{"skill": "reflection"}, {"skill": "reflection"}]},
            None,
            {"skills": []},
        ),
        log,
    )
    assert log.signals["behaviours"] == {"counts": {}, "turns": 0, "missed": 0}
    for turn in ("So it's heavy.", "Mm.", "Okay."):
        await observer.on_learner_turn(turn, "", "")
    await spawner.drain()
    assert log.signals["behaviours"] == {
        "counts": {"reflection": 1},
        "turns": 3,
        "missed": 1,
    }
    assert log.ingredient_events == {"ING-002": {"skill": 2, "missed": 1}}
    assert {m["ingredient"] for m in published.of_type("activity")} == {"ING-002"}
