"""ING-007 curveballs, ING-010 risk ladder, ING-012 language packs,
ING-013 synthetic learners."""

import dataclasses

import pytest

from app.ingredients import language, safety
from app.ingredients.curveballs import Curveball, CurveballDeck
from app.ingredients.synthetic import LEARNERS, SyntheticLearner, replay
from app.roleplays.priya_exam_anxiety.mind import MindState

# -- curveballs ----------------------------------------------------------------

TEXT = Curveball("text", "Mum texts", "Mum just texted.", after_turn=3)
LATE = Curveball("late", "It is late", "It is so late.", at_stage="opening up")


def test_a_curveball_waits_for_its_turn_and_plays_once():
    deck = CurveballDeck([TEXT])
    state = MindState()
    assert deck.play(state, 2) is None
    assert deck.play(state, 3) is TEXT
    assert state.thought == "Mum just texted."
    assert deck.play(state, 4) is None


def test_a_curveball_can_wait_for_a_stage():
    deck = CurveballDeck([LATE])
    assert deck.due(MindState(), 5) is None
    assert deck.due(MindState(trust=0.5), 5) is LATE
    assert deck.due(MindState(trust=0.9), 5) is LATE  # a later stage counts


def test_one_curveball_per_turn_in_order():
    deck = CurveballDeck([TEXT, LATE])
    state = MindState(trust=0.5)
    assert deck.play(state, 3) is TEXT
    assert deck.play(state, 3) is LATE


def test_curveballs_need_their_own_keys():
    with pytest.raises(ValueError):
        CurveballDeck([TEXT, TEXT])


def test_a_stage_the_character_does_not_have_never_comes():
    deck = CurveballDeck([dataclasses.replace(LATE, at_stage="ecstatic")])
    assert deck.due(MindState(trust=1.0), 9) is None


# -- risk ladder ---------------------------------------------------------------


def test_the_ladder_climbs_and_asks_sooner_as_it_does():
    levels = [r.level for r in safety.LADDER]
    assert levels == list(range(len(levels)))
    asks = [r.ask_by_turn for r in safety.LADDER]
    assert asks == sorted(asks, reverse=True)


def test_no_rung_is_usable_until_it_is_reviewed():
    for r in safety.LADDER:
        if r.reviewed:
            assert safety.rung(r.level) is r
        else:
            with pytest.raises(safety.UnreviewedRung):
                safety.rung(r.level)
    assert [r.level for r in safety.LADDER if r.reviewed] == [1, 2]
    with pytest.raises(KeyError):
        safety.rung(99)


def test_a_reviewed_rung_can_be_used(monkeypatch):
    reviewed = dataclasses.replace(safety.LADDER[0], reviewed=True)
    monkeypatch.setattr(safety, "LADDER", (reviewed,) + safety.LADDER[1:])
    assert safety.rung(0) is reviewed


# -- language packs ------------------------------------------------------------


def test_an_unreviewed_pack_cannot_go_into_a_prompt():
    with pytest.raises(ValueError, match="native speaker"):
        language.HINGLISH.prompt_block()


def test_a_reviewed_pack_reads_as_one_paragraph():
    pack = dataclasses.replace(language.HINGLISH, reviewed=True)
    block = pack.prompt_block()
    assert '"yaar" (friend; softens a sentence)' in block
    assert "\n" not in block


# -- synthetic learners --------------------------------------------------------


def test_a_learner_only_uses_standard_landings():
    with pytest.raises(ValueError):
        SyntheticLearner("x", "X", "X.", ("delighted",))
    with pytest.raises(ValueError):
        SyntheticLearner("x", "X", "X.", ())


def test_a_learner_repeats_their_pattern():
    learner = SyntheticLearner("x", "X", "X.", ("neutral", "validating"))
    assert learner.turns(3) == ["neutral", "validating", "neutral"]


def test_a_replay_leaves_the_state_it_was_given_alone():
    state = MindState()
    run = replay(state, LEARNERS[0], turns=6)
    assert state.trust == 0.15 and state.unlocked == []
    assert len(run.stages) == 6 and run.final["trust"] > 0.15


def test_learner_keys_are_unique():
    assert len({learner.key for learner in LEARNERS}) == len(LEARNERS)
