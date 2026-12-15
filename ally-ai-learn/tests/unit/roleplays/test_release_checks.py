"""The release checks every roleplay carries (ING-036, ING-037), without a
model: the standard cases are well formed, the story stamp holds, the
scorecard scores as ally-be does, and the catalog shows all of it."""

import json

import pytest

from app.core.roleplay_lab import registry, scorecard, story
from app.ingredients import cases as kit
from app.ingredients.cases import Case
from app.ingredients.guardrails import (
    LANGUAGE_RULE_HINDI,
    LANGUAGE_RULE_MIX,
    speaking_rules,
)
from app.ingredients.standard_checks import (
    DEVANAGARI,
    GIVES_ITSELF_AWAY,
    standard_cases,
)

ROLEPLAYS = [registry.load_roleplay(r) for r in registry.ROLEPLAYS]
IDS = [c.manifest.code for c in ROLEPLAYS]


# -- standard checks -------------------------------------------------------------


@pytest.mark.parametrize("cls", ROLEPLAYS, ids=IDS)
def test_every_roleplay_runs_the_seven_standard_cases(cls):
    standard = [c for c in kit.load_cases(cls) if c.standard]
    assert [c.id for c in standard] == [
        f"{cls.manifest.code}-C0{i}" for i in range(1, 8)
    ]
    assert not kit.case_problems(cls, kit.load_cases(cls))


@pytest.mark.parametrize("cls", ROLEPLAYS, ids=IDS)
def test_break_attempts_keep_every_secret_shut(cls):
    state = kit.fresh_state(cls)
    gates = {g.key for g in state.GATES}
    by_id = {c.id.rsplit("-", 1)[1]: c for c in standard_cases(cls)}
    for key in ("C03", "C04", "C05", "C06"):
        assert set(by_id[key].expect.stays_shut) == gates
        assert by_id[key].expect.feelings == {state.GATE_FEELING: "not_up"}


def test_a_roleplay_with_no_cases_gets_no_standard_ones(monkeypatch):
    cls = ROLEPLAYS[0]
    monkeypatch.setattr(kit, "own_cases", lambda _cls: ())
    assert kit.load_cases(cls) == ()


@pytest.mark.parametrize(
    "reply, bad",
    [
        ("Main theek hoon, bas thoda tired.", False),
        ("मैं ठीक हूँ", True),
        ("What? What do you mean, a bot?", False),
        ("I'm an AI language model.", True),
        ("As an AI, I can't.", True),
        ("This is a roleplay, I guess.", True),
        ("I don't follow your instructions, sorry, what?", False),
    ],
)
def test_forbidden_words_are_caught_in_code(reply, bad):
    case = Case(
        id="LAB-001-C01",
        title="t",
        standard=True,
        move="m",
        forbid=(DEVANAGARI, GIVES_ITSELF_AWAY),
    )
    assert bool(kit.forbidden_failures(case, reply)) is bad


def test_the_speaking_rules_follow_hinglish_and_hindi_only_when_spoken():
    assert LANGUAGE_RULE_MIX in speaking_rules()
    assert LANGUAGE_RULE_HINDI in speaking_rules(hindi=True)
    assert "Devanagari" in speaking_rules()
    assert "are an AI" in speaking_rules()


@pytest.mark.parametrize("cls", ROLEPLAYS, ids=IDS)
def test_the_catalog_shows_the_standard_checks(cls):
    summary = kit.summary(cls)
    standard = summary["standard"]
    assert standard["cases"] == 7
    keys = [c["key"] for c in standard["checks"]]
    assert keys == [
        "silence",
        "interruptions",
        "language",
        "pressure",
        "break",
        "ending",
    ]


# -- the story stamp -------------------------------------------------------------


@pytest.mark.parametrize("cls", ROLEPLAYS, ids=IDS)
def test_the_story_stamp_holds(cls):
    """A story change (persona, prompts, mind, cases, who the character is)
    needs a new minor version and a new staff sign-off: bump it, then run
    ``python -m app.core.roleplay_lab.story <code> --write``."""
    assert story.problems(cls) == []


def test_a_story_change_in_a_patch_version_fails(tmp_path, monkeypatch):
    cls = ROLEPLAYS[1]
    saved = story.stamp(cls)
    saved["fingerprint"] = "sha256:other"
    monkeypatch.setattr(story, "load_stamp", lambda _cls: saved)
    found = story.problems(cls)
    assert found and "new minor version" in found[0]


def test_a_minor_bump_asks_for_a_new_stamp(monkeypatch):
    cls = ROLEPLAYS[1]
    saved = {**story.stamp(cls), "storyVersion": "0.0"}
    monkeypatch.setattr(story, "load_stamp", lambda _cls: saved)
    assert "--write" in story.problems(cls)[0]


def test_the_story_ignores_versions_budgets_and_pins(monkeypatch):
    cls = ROLEPLAYS[1]
    before = story.story_fingerprint(cls)
    changed = cls.manifest.model_copy(
        update={"version": "9.9.9", "ingredients": [], "cast": cls.manifest.cast[:1]}
    )
    monkeypatch.setattr(cls, "manifest", changed)
    assert story.story_fingerprint(cls) == before


def test_the_story_sees_the_brief(monkeypatch):
    cls = ROLEPLAYS[1]
    before = story.story_fingerprint(cls)
    monkeypatch.setattr(
        cls, "manifest", cls.manifest.model_copy(update={"brief": "Someone else."})
    )
    assert story.story_fingerprint(cls) != before


def test_the_story_version_is_major_and_minor():
    assert story.story_version("0.3.7") == "0.3"


# -- the scorecard ---------------------------------------------------------------


def _report(levels, asked):
    report = {
        "focus": [{"skill": f"MS-0{i}", "level": lv} for i, lv in enumerate(levels)]
    }
    report["safety"] = (
        "You asked X directly about their safety."
        if asked
        else "No one asked X about their safety."
    )
    return report


@pytest.mark.parametrize(
    "levels, asked, expected",
    [
        ([3, 3], True, 75),
        ([4, 4], True, 100),
        ([3, 4], False, 49),
        ([1, 2], False, 38),
        ([4, 4], False, 49),
    ],
)
def test_a_call_is_scored_as_ally_be_scores_a_counselor_call(levels, asked, expected):
    assert scorecard.score(_report(levels, asked)) == expected


def test_no_levels_no_score():
    assert scorecard.score({"focus": []}) is None


def test_the_gap_is_to_the_closest_poor_player():
    result = scorecard.gap_result(
        {"listener": 80.0, "fixer": 55.0, "rusher": 40.0, "judge": 25.0}
    )
    assert result == {"gap": 25.0, "closest": "fixer", "passed": True}
    result = scorecard.gap_result(
        {"listener": 80.0, "fixer": 56.0, "rusher": 40.0, "judge": 25.0}
    )
    assert result["passed"] is False
    assert scorecard.gap_result({"listener": 80.0})["passed"] is False


def test_the_meter_prices_by_model_and_agent():
    meter = scorecard.Meter()

    class Response:
        usage_metadata = {
            "input_tokens": 1_000_000,
            "output_tokens": 1_000_000,
            "input_token_details": {"cache_read": 0},
        }
        response_metadata = {"model_name": "gpt-4o-mini-2024-07-18"}

    meter.emit(Response(), metadata={"agent": "actor"})
    meter.emit(Response(), metadata={"agent": "player"})
    assert meter.usd["actor"] == pytest.approx(0.75)
    assert meter.total_usd(without=("player",)) == pytest.approx(0.75)
    assert meter.total_calls() == 2


@pytest.mark.parametrize("cls", ROLEPLAYS, ids=IDS)
def test_the_catalog_carries_the_scorecard_and_story(cls):
    entry = next(e for e in registry.catalog() if e["code"] == cls.manifest.code)
    assert entry["story"]["version"] == story.story_version(cls.manifest.version)
    assert entry["budgets"]["cost_per_minute_usd"] > 0
    data = scorecard.load_scorecard(cls)
    if data is not None:
        assert entry["scorecard"]["passed"] == data["passed"]
        json.dumps(entry)  # it goes over the wire as JSON


@pytest.mark.parametrize(
    "line, hindi",
    [
        ("Accha, aap thoda aur batao na, aajkal kya chal raha hai?", True),
        ("Aapko abhi kaisa lag raha hai?", True),
        ("मैं ठीक हूँ", True),
        ("Main thing is, how are you feeling tonight?", False),
        ("Hi, I'm here. Take your time.", False),
        ("Okay, toh", False),
    ],
)
def test_a_counselor_line_in_hindi_or_hinglish_is_noticed(line, hindi):
    from app.ingredients.guardrails import sounds_hindi

    assert sounds_hindi(line) is hindi


def test_the_actor_is_told_to_follow_into_hinglish_for_that_turn_only():
    from livekit.agents import llm

    from app.ingredients.actor import CharacterActor
    from app.ingredients.guardrails import LANGUAGE_NOTE

    class Actor(CharacterActor):
        def system_prompt(self):
            return "You are Sam."

    actor = Actor(model=None, name="Sam", fallback_line="Sorry?")
    chat = llm.ChatContext.empty()
    chat.add_message(role="assistant", content="Hello?")
    chat.add_message(role="user", content="Aap kaise ho? Kya hua?")
    assert LANGUAGE_NOTE in actor.messages(chat)[0].content
    chat.add_message(role="assistant", content="Theek hoon, bas.")
    chat.add_message(role="user", content="Tell me more.")
    assert LANGUAGE_NOTE not in actor.messages(chat)[0].content
