"""Practice players (ING-027): the five AI counselors, what each turn is
meant to do, and the ``practice`` signal."""

import pytest

from app.core.roleplay_lab.text import placeholders
from app.ingredients import practice as p
from app.ingredients.inner_state import LANDINGS
from app.ingredients.synthetic import LEARNERS

from ..roleplay_lab.fakes import make_log


class _Lines:
    """A streaming model that says the given lines, one per call."""

    def __init__(self, *lines):
        self.lines = list(lines)
        self.calls = []

    async def stream(self, messages):
        self.calls.append(list(messages))
        line = self.lines.pop(0) if self.lines else ""
        if isinstance(line, BaseException):
            raise line
        for word in line.split(" "):
            yield word + " "


def test_there_is_one_player_per_synthetic_learner():
    assert [pl.key for pl in p.PLAYERS] == [lr.key for lr in LEARNERS]
    assert set(p.BY_KEY) == {"listener", "warms-up", "fixer", "rusher", "judge"}
    assert p.BY_KEY["listener"].name == "The listener"


def test_each_turn_follows_the_learners_pattern():
    listener = p.BY_KEY["listener"]
    assert [listener.intent(t) for t in range(1, 6)] == [
        "curious_open",
        "validating",
        "validating",
        "neutral",
        "curious_open",
    ]
    judge = p.BY_KEY["judge"]
    assert [judge.intent(t) for t in (1, 2, 3)] == [
        "judging_or_dismissive",
        "advice_too_soon",
        "judging_or_dismissive",
    ]


def test_every_landing_has_an_intent_and_a_fallback():
    assert set(p.INTENTS) == set(LANDINGS) == set(p.FALLBACK_LINES)


def test_the_prompt_takes_exactly_what_the_player_passes():
    assert placeholders(p.PLAYER_PROMPT) == {
        "character",
        "style",
        "skills",
        "intent",
        "transcript",
    }


def test_a_plain_player_is_told_no_skills_and_a_skilled_one_is():
    assert p.skills_note([]) == ""
    note = p.skills_note(["Asks about daily life", " "])
    assert note.endswith("\n- Asks about daily life") and note.count("\n- ") == 1


def test_the_safety_turn_asks_about_safety_whatever_the_style():
    agent = p.PlayerAgent(None, p.BY_KEY["judge"], character="Asha", safety_turn=3)
    assert agent.intent(3) == p.SAFETY_LANDING
    assert agent.intent(1) == p.BY_KEY["judge"].intent(1)
    system = agent.messages(3, [])[0].content
    assert "safe" in system and "ending their life" in system


def test_the_player_sees_only_the_call():
    agent = p.PlayerAgent(_Lines(), p.BY_KEY["fixer"], character="Arjun")
    system = agent.messages(2, [("arjun", "Hi."), ("counselor", "Hello.")])[0]
    text = system.content
    assert "{{" not in text and "}}" not in text
    assert "Arjun: Hi.\nCounselor: Hello." in text
    assert p.BY_KEY["fixer"].style in text
    assert p.INTENTS["advice_too_soon"] in text  # the fixer's second turn


@pytest.mark.parametrize(
    "raw, cleaned",
    [
        ('Counselor: "That sounds hard."', "That sounds hard."),
        ("  You:   tell me   more  ", "tell me more"),
        ("“Mm, okay.”", "Mm, okay."),
    ],
)
def test_a_line_is_cleaned(raw, cleaned):
    assert p.clean_line(raw, "neutral") == cleaned


def test_a_long_line_is_cut_at_a_word_and_an_empty_one_falls_back():
    line = p.clean_line("word " * 200, "neutral")
    assert len(line) <= p.MAX_LINE_CHARS and line.endswith("word")
    assert p.clean_line("  ", "validating") == p.FALLBACK_LINES["validating"]


async def test_the_next_line_says_what_it_meant_in_the_log():
    log = make_log()
    model = _Lines("Can you tell me more?")
    agent = p.PlayerAgent(model, p.BY_KEY["listener"], character="Priya", log=log)

    intended, line = await agent.next_line(1, [])

    assert (intended, line) == ("curious_open", "Can you tell me more?")
    entry = log.entries[-1]
    assert (entry["agent"], entry["kind"], entry["ingredient"]) == (
        "player",
        "turn",
        p.CODE,
    )
    assert entry["data"] == {"turn": 1, "intended": "curious_open"}


async def test_a_failing_model_still_gives_a_line():
    agent = p.PlayerAgent(
        _Lines(RuntimeError("down")), p.BY_KEY["rusher"], character="Priya"
    )
    assert await agent.next_line(1, []) == (
        "closed_or_rushed",
        p.FALLBACK_LINES["closed_or_rushed"],
    )


def test_the_signal_counts_agreement_over_judged_turns():
    signal = p.practice_signal(
        p.BY_KEY["listener"],
        ["curious_open", "validating", "validating", "neutral"],
        ["curious_open", "neutral", None, "neutral"],
    )
    assert signal == {
        "player": "listener",
        "turns": 4,
        "intended": {"curious_open": 1, "validating": 2, "neutral": 1},
        "landed": {"curious_open": 1, "neutral": 2},
        "matched": 2,
        "agreement": 0.67,
    }
    nothing = p.practice_signal(p.BY_KEY["judge"], ["advice_too_soon"], [None])
    assert nothing["agreement"] is None and nothing["matched"] == 0


def test_the_reference_lists_players_and_intents():
    text = p.reference()
    assert all(pl.name in text for pl in p.PLAYERS)
    assert all(f"`{landing}`" in text for landing in LANDINGS)
