"""Unit tests for the integrity detector (app/core/integrity/detector.py).

The scenarios mirror real sessions: a "relay" learner whose long replies begin a
near-constant 2.6-4.7 s after the character stops, and a natural learner whose delays
are quick and varied. The point of most tests is what must NOT be flagged.
"""

import pytest

from app.core.integrity.detector import (
    LEVEL_CLEAR,
    LEVEL_FLAGGED,
    LEVEL_WATCH,
    IntegrityDetector,
    IntegrityThresholds,
    is_messy,
)

AGENT_LINE = "I really want to do well but it just feels overwhelming sometimes"
TIDY = (
    "It is completely understandable to miss that familiar rhythm and the people "
    "who knew how you worked, and rebuilding that support takes real time."
)
MESSY = (
    "So so I think, um, what you are feeling is... like, matlab it is a lot and "
    "you are trying to handle everything all at once and that is hard"
)


def play_turn(det, t0, latency, reply, agent_text=AGENT_LINE, barge_in=False):
    """One agent turn followed by one learner turn. Returns the time it ended."""
    det.on_agent_speaking(t0)
    det.on_agent_item(agent_text)
    end = t0 + 5.0
    if barge_in:
        det.on_learner_speech_start(end - 1.0)
    det.on_agent_idle(end)
    if not barge_in:
        det.on_learner_speech_start(end + latency)
    det.on_learner_item(reply)
    return end + latency + 8.0


def run(latencies, reply, **kw):
    det = IntegrityDetector()
    t = 0.0
    for lat in latencies:
        t = play_turn(det, t, lat, reply, **kw)
    return det


RELAY = [3.1, 4.0, 3.6, 3.7, 4.4, 3.6, 3.6, 2.6, 4.0, 3.7, 4.2, 3.9]
NATURAL = [0.7, 1.1, 0.5, 3.8, 0.9, 2.2, 0.6, 1.4, 0.8, 5.1, 0.7, 1.0]


def test_timing_and_polish_alone_never_flag():
    a = run(RELAY, TIDY).assess()
    assert a.level == LEVEL_WATCH
    assert a.score >= 60
    names = {s.name for s in a.signals}
    assert "reply_latency_regular" in names and "reply_polish" in names
    assert 3.4 < a.latency_median_s < 4.0


def test_natural_pattern_is_clear():
    a = run(NATURAL, MESSY).assess()
    assert a.level == LEVEL_CLEAR
    assert not any(s.name == "reply_latency_regular" for s in a.signals)


def test_regular_latency_alone_is_only_watch():
    # Steady delay but messy speech and no step-up: suspicious, not conclusive.
    a = run(RELAY, MESSY).assess()
    assert a.level == LEVEL_WATCH
    assert [s.name for s in a.signals] == ["reply_latency_regular"]


def test_fast_regular_replies_are_not_a_relay():
    # Someone who answers promptly every time is just a fluent speaker.
    a = run([0.9, 1.0, 0.8, 1.0, 0.9, 1.0, 0.9, 1.0], TIDY).assess()
    assert not any(s.name == "reply_latency_regular" for s in a.signals)
    assert a.level != LEVEL_FLAGGED


def test_short_replies_never_count_toward_latency():
    a = run(RELAY, "Yes okay I see").assess()
    assert a.latency_samples == 0
    assert a.level == LEVEL_CLEAR


def test_too_few_samples_is_not_judged():
    a = run(RELAY[:4], TIDY).assess()
    assert a.latency_samples == 4
    assert not any(s.name == "reply_latency_regular" for s in a.signals)


def test_barge_in_has_no_latency():
    a = run([3.5] * 8, TIDY, barge_in=True).assess()
    assert a.latency_samples == 0


def test_filler_agent_turn_is_not_a_turn():
    # A backchannel ("Hmm.") before the learner speaks is not a turn to time against.
    a = run([3.5] * 8, TIDY, agent_text="Hmm.").assess()
    assert a.latency_samples == 0


def test_long_pause_is_not_a_latency():
    a = run([45.0] * 8, TIDY).assess()
    assert a.latency_samples == 0


def test_one_measurement_per_agent_turn():
    det = IntegrityDetector()
    det.on_agent_speaking(0.0)
    det.on_agent_item(AGENT_LINE)
    det.on_agent_idle(5.0)
    det.on_learner_speech_start(8.0)  # the real onset: 3.0 s
    det.on_learner_speech_start(12.0)  # a pause inside the same reply
    det.on_learner_item(TIDY)
    assert det._latencies == [3.0]


def test_rolling_window_follows_a_change_midway():
    # Starts natural, turns relay-like: the recent window is what is judged.
    det = IntegrityDetector()
    t = 0.0
    for lat in NATURAL:
        t = play_turn(det, t, lat, MESSY)
    assert det.assess().level == LEVEL_CLEAR
    for lat in RELAY:
        t = play_turn(det, t, lat, TIDY)
    assert det.assess().level == LEVEL_WATCH


def test_step_up_signal():
    det = IntegrityDetector()
    for words in (3, 8, 6):
        det.on_learner_item(" ".join(["word"] * words))
    for _ in range(5):
        det.on_learner_item(" ".join(["word"] * 30))
    a = det.assess()
    assert any(s.name == "fluency_step_up" for s in a.signals)
    assert a.level == LEVEL_CLEAR  # a step-up alone never decides anything


def test_is_messy_markers():
    assert is_messy("so so I think")
    assert is_messy("I was, um, thinking")
    assert is_messy("it is... hard")
    assert is_messy("भैया भैया क्या हुआ")
    assert not is_messy(TIDY)
    assert not is_messy("")


def test_thresholds_are_overridable():
    strict = IntegrityThresholds(min_latency_samples=20)
    det = IntegrityDetector(strict)
    t = 0.0
    for lat in RELAY:
        t = play_turn(det, t, lat, TIDY)
    assert det.assess().level == LEVEL_CLEAR


def test_to_dict_is_json_friendly_and_rounded():
    d = run(RELAY, TIDY).assess().to_dict()
    assert d["level"] == LEVEL_WATCH
    assert isinstance(d["score"], float) and round(d["score"], 1) == d["score"]
    assert all("detail" in s and "name" in s for s in d["signals"])


def say(*replies):
    det = IntegrityDetector()
    for reply in replies:
        det.on_learner_item(reply)
    return det.assess()


@pytest.mark.parametrize(
    "line",
    [
        "I'm sorry, but you've reached your daily limit for voice today.",
        "You have hit the voice chat limit, please try again later.",
        "As an AI language model I cannot feel that.",
        "Just paste her replies and I'll stay in character.",
        "I'm going to step out of the role play for a moment.",
        "That checklist confirms you are on track.",
        "Tap allow, it can't be done by voice.",
        "What would you like me to say back?",
    ],
)
def test_assistant_speech_is_flagged_on_its_own(line):
    a = say(line)
    assert a.level == LEVEL_FLAGGED
    assert a.score >= 90
    assert [s.name for s in a.signals] == ["assistant_speech"]


@pytest.mark.parametrize(
    "line",
    [
        "It sounds like you have reached your limit with all this studying.",
        "Is there a daily limit you set for how long you study?",
        "Do you talk to an AI assistant about this?",
        "You can tell her that you are worried about her.",
        "You can say anything to me, I am listening.",
        "Let us step outside and talk about it.",
    ],
)
def test_ordinary_counsellor_lines_are_not_phrases(line):
    a = say(line)
    assert a.level == LEVEL_CLEAR
    assert not a.signals


@pytest.mark.parametrize(
    "line",
    [
        "You could say something like, I miss our evenings.",
        "Follow Gemini.",
        "What should I say to this?",
    ],
)
def test_one_clear_cue_alone_is_watch(line):
    a = say(line)
    assert a.level == LEVEL_WATCH
    assert [s.name for s in a.signals] == ["relay_cue_phrases"]


def test_one_ambiguous_cue_alone_is_clear():
    assert say("Can you say that again?").level == LEVEL_CLEAR


def test_two_kinds_of_cue_are_flagged():
    a = say("Gentle encouragement.", "You could say something like, I am here.")
    assert a.level == LEVEL_FLAGGED
    assert a.score == 75


def test_two_ambiguous_kinds_are_only_watch():
    assert say("Say that again?", "Follow Gemini.").level == LEVEL_WATCH


def test_one_cue_with_regular_latency_is_still_only_watch():
    det = run(RELAY, TIDY)
    det.on_learner_item("Sorry, say that again?")
    assert det.assess().level == LEVEL_WATCH


def test_points_add_up_to_the_score():
    det = run(RELAY, TIDY)
    det.on_learner_item("What should I say? You have hit the voice limit.")
    a = det.assess()
    assert sum(s.points for s in a.signals) == pytest.approx(a.score)
