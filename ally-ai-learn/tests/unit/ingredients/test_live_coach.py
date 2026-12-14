"""ING-029 live coach: its limits, what it reads and what it reports."""

import asyncio

import pytest

from app.ingredients import coach as coach_mod
from app.ingredients.coach import MAX_NOTE_CHARS, MAX_NOTES, LiveCoach, trim_note
from app.ingredients.skills import assessed
from app.roleplays.priya_exam_anxiety.roleplay import PriyaExamAnxiety

from ..roleplay_lab.fakes import FakeStructuredModel, Published, Spawner, make_log

NOTE = {"note": "She told you how tired she is; you could say that back first."}
TRANSCRIPT = [("priya", "I can't sleep."), ("counselor", "What's going on?")]


class _Waiting(FakeStructuredModel):
    """Answers only once released, to test what happens meanwhile."""

    def __init__(self, *answers):
        super().__init__(*answers)
        self.release = asyncio.Event()

    async def structured(self, schema, messages):
        await self.release.wait()
        return await super().structured(schema, messages)


def _coach(model, active=lambda: True):
    published, spawner = Published(), Spawner()
    log = make_log(published, spawner)
    coach = LiveCoach(
        model,
        log,
        character="Priya",
        brief=PriyaExamAnxiety.manifest.brief,
        focus=assessed(PriyaExamAnxiety.manifest),
        active=active,
    )
    return coach, log, spawner


async def _turn(coach, turn, labels=("MS-06.B2",)):
    return await coach.on_learner_turn(
        turn=turn, labels=list(labels), tally={"MS-06.B2": 1}, transcript=TRANSCRIPT
    )


async def test_a_note_is_logged_with_its_turn():
    coach, log, spawner = _coach(FakeStructuredModel(NOTE))
    assert await _turn(coach, 1) == NOTE["note"]
    await spawner.drain()
    [entry] = log.entries
    assert (entry["agent"], entry["kind"], entry["text"]) == (
        "coach",
        "note",
        NOTE["note"],
    )
    assert entry["data"] == {"turn": 1} and entry["ingredient"] == "ING-029"
    assert log.signals["coach"] == {"notes": 1, "skipped": 0, "silent": 0, "missed": 0}


async def test_notes_are_at_least_two_turns_apart():
    model = FakeStructuredModel(NOTE, NOTE, NOTE)
    coach, log, spawner = _coach(model)
    assert await _turn(coach, 1)
    assert await _turn(coach, 2) is None  # too soon: no model call at all
    assert len(model.calls) == 1
    assert await _turn(coach, 3)
    await spawner.drain()
    assert log.signals["coach"]["skipped"] == 1


async def test_a_call_has_at_most_ten_notes():
    model = FakeStructuredModel(*[NOTE] * (MAX_NOTES + 2))
    coach, log, spawner = _coach(model)
    for turn in range(1, 2 * (MAX_NOTES + 2), 2):
        await _turn(coach, turn)
    await spawner.drain()
    assert len(coach.notes) == MAX_NOTES and len(model.calls) == MAX_NOTES
    assert log.signals["coach"]["notes"] == MAX_NOTES


async def test_one_look_at_a_time():
    model = _Waiting(NOTE)
    coach, _, spawner = _coach(model)
    first = asyncio.ensure_future(_turn(coach, 1))
    await asyncio.sleep(0)
    assert await _turn(coach, 3) is None  # the first is still thinking
    model.release.set()
    assert await first == NOTE["note"]
    assert len(model.calls) == 1
    await spawner.drain()


async def test_a_hidden_coach_makes_no_model_call():
    model = FakeStructuredModel(NOTE)
    coach, log, spawner = _coach(model, active=lambda: False)
    assert await _turn(coach, 1) is None
    assert model.calls == []
    await spawner.drain()
    assert log.entries == [] and log.signals["coach"]["skipped"] == 1


async def test_a_note_ready_after_the_call_was_paused_is_dropped():
    state = {"active": True}
    model = _Waiting(NOTE)
    coach, log, spawner = _coach(model, active=lambda: state["active"])
    looking = asyncio.ensure_future(_turn(coach, 1))
    await asyncio.sleep(0)
    state["active"] = False  # paused, or hidden, while the model thinks
    model.release.set()
    assert await looking is None
    await spawner.drain()
    assert log.entries == [] and coach.notes == []


async def test_an_active_check_that_fails_means_quiet():
    def broken():
        raise RuntimeError("no lab")

    model = FakeStructuredModel(NOTE)
    coach, _, _ = _coach(model, active=broken)
    assert await _turn(coach, 1) is None and model.calls == []


@pytest.mark.parametrize("answer", [{"note": None}, {"note": "  "}, {"note": "null"}])
async def test_staying_quiet_is_counted(answer):
    coach, log, spawner = _coach(FakeStructuredModel(answer))
    assert await _turn(coach, 1) is None
    await spawner.drain()
    assert log.signals["coach"]["silent"] == 1 and log.entries == []
    assert coach.last_note_turn is None  # quiet: the next turn may have one


async def test_a_failed_call_is_counted_as_missed():
    coach, log, spawner = _coach(FakeStructuredModel(None))
    assert await _turn(coach, 1) is None
    await spawner.drain()
    assert log.signals["coach"]["missed"] == 1


def test_a_long_note_is_cut_at_a_word():
    long = "You could " + " ".join(["reflect"] * 60) + "."
    note = trim_note(long)
    assert len(note) <= MAX_NOTE_CHARS and note.endswith("…")
    assert note[:-1].split(" ")[-1] == "reflect"
    assert trim_note('"Say it back.\nThen ask."') == "Say it back. Then ask."
    assert (
        trim_note('She said "never"; ask about it.')
        == 'She said "never"; ask about it.'
    )
    assert trim_note(None) == ""


async def test_the_prompt_asks_for_json_and_gives_only_what_a_supervisor_knows():
    model = FakeStructuredModel(NOTE)
    coach, _, spawner = _coach(model)
    await _turn(coach, 1, labels=("MS-06.B2", "MS-05.U1"))
    await spawner.drain()
    system, ask = model.calls[0]
    assert "JSON" in system.content and "JSON" in ask.content
    assert PriyaExamAnxiety.manifest.brief in system.content
    assert "What's going on?" in system.content
    assert "(helpful)" in system.content and "(unhelpful)" in system.content
    assert "{{" not in system.content
    assert coach_mod.CODE == "ING-029"
