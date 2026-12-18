"""Stage directions (``*sighs*``, ``(laughs)``, ``[pause]``) are never spoken
on a Lab call, and the builder's check names any in a roleplay's results."""

import pytest

from app.core.roleplay_lab import session as session_mod
from app.core.roleplay_lab.devtools import builder
from app.core.roleplay_lab.stage_directions import (
    StageDirectionFilter,
    find_stage_directions,
    guard_speech,
    results_problems,
    stage_direction_failures,
    strip_stage_directions,
)


@pytest.mark.parametrize(
    "said, spoken",
    [
        ("*breathes in* Okay. Okay, I'm trying.", "Okay. Okay, I'm trying."),
        ("I just... (sighs) I don't know.", "I just... I don't know."),
        ("Fine. [pause] Whatever you say.", "Fine. Whatever you say."),
        ("Okay *sighs*. Fine.", "Okay. Fine."),
        ("*sighs*, okay, what do I do?", "okay, what do I do?"),
        ("(laughs nervously) Sorry, sorry.", "Sorry, sorry."),
        ("**long pause** Yeah.", "Yeah."),
        ("I *really* tried, you know?", "I tried, you know?"),
        ("*sighs*", ""),
    ],
)
def test_stage_directions_are_taken_out(said, spoken):
    assert strip_stage_directions(said) == spoken


@pytest.mark.parametrize(
    "said",
    [
        "My chest is tight... in... out... okay.",
        "The mock (I think) is on Sunday.",
        "It's been (about 3 weeks) like this.",
        "He said (and I quote) I'm useless.",
        "(See? I told you.) Nobody listens.",
        "Okay :) thanks.",
        "Two (2) tests left.",
        "Haan, theek hai... bas thoda time do.",
    ],
)
def test_ordinary_speech_is_kept_as_it_is(said):
    assert strip_stage_directions(said) == said
    assert find_stage_directions(said) == []


def test_found_as_written():
    text = "*breathes in* Okay. (sighs) [pause] Fine."
    assert find_stage_directions(text) == ["*breathes in*", "(sighs)", "[pause]"]


def _stream(pieces):
    cleaner = StageDirectionFilter()
    out = [cleaner.feed(p) for p in pieces]
    out.append(cleaner.flush())
    return out, cleaner


def test_a_direction_split_across_pieces_is_still_caught():
    out, cleaner = _stream(["Okay ", "*bre", "athes", " in* ", "I'm ", "here."])
    assert "".join(out) == "Okay I'm here."
    assert cleaner.removed == ["*breathes in*"]


def test_plain_text_streams_through_at_once():
    out, _ = _stream(["I just", " can't", " remember", " anything."])
    assert out[:4] == ["I just", " can't", " remember", " anything."]


def test_speech_in_parentheses_is_released_as_soon_as_it_cannot_be_an_action():
    cleaner = StageDirectionFilter()
    assert cleaner.feed("It was (") == "It was"
    # A capital letter: speech, not an action, so it goes out at once.
    assert cleaner.feed("I think") == " (I think"
    assert cleaner.feed(") fine.") + cleaner.flush() == ") fine."


def test_an_opening_mark_that_never_closes_is_spoken_in_the_end():
    out, cleaner = _stream(["Wait [", "I mean"])
    assert "".join(out) == "Wait [I mean"
    assert cleaner.removed == []
    long = "*" + "a" * 100
    assert strip_stage_directions(long) == long


# -- the live guard ----------------------------------------------------------------


class FakeLog:
    def __init__(self):
        self.entries = []

    def emit(self, agent, kind, text, data=None, *, ingredient=None):
        self.entries.append((agent, kind, data, ingredient))


class FakeActor:
    def __init__(self, pieces):
        self.pieces = pieces
        self.closed = False

    async def llm_node(self, chat_ctx, tools, model_settings):
        try:
            for piece in self.pieces:
                yield piece
        finally:
            self.closed = True


async def _spoken(agent):
    return [p async for p in agent.llm_node(None, [], None)]


async def test_the_guard_cleans_what_the_actor_says_and_notes_it():
    actor = FakeActor(["*breathes", " in* Okay.", " (sighs) Okay."])
    log = FakeLog()
    guard_speech(actor, log)
    guard_speech(actor, log)  # twice is the same as once
    assert "".join(await _spoken(actor)) == "Okay. Okay."
    assert actor.closed
    assert log.entries == [
        (
            "actor",
            "stage_direction",
            {"removed": ["*breathes in*", "(sighs)"]},
            "ING-009",
        )
    ]


async def test_the_guard_leaves_a_clean_reply_and_the_log_alone():
    actor = FakeActor(["Haan", "... I'm", " listening."])
    log = FakeLog()
    guard_speech(actor, log)
    assert await _spoken(actor) == ["Haan", "... I'm", " listening."]
    assert log.entries == []


async def test_the_guard_passes_other_chunks_through():
    chunk = object()
    actor = FakeActor([chunk, "[pause] Yes."])
    guard_speech(actor)
    assert await _spoken(actor) == [chunk, "Yes."]


async def test_the_guard_handles_a_node_that_returns_text():
    class Plain:
        async def llm_node(self, chat_ctx, tools, model_settings):
            return "(sighs) Fine."

    agent = Plain()
    guard_speech(agent)
    assert await agent.llm_node(None, [], None) == "Fine."


def test_an_agent_without_a_reply_node_is_left_alone():
    guard_speech("agent")


async def test_a_voice_call_guards_its_character(monkeypatch):
    from tests.unit.roleplay_lab import test_session as ts

    ts._patch_voice(monkeypatch)
    lab = session_mod.LabSession(
        ts.FakeCtx(), ts._roleplay(lambda lab: None)(), ts.DISPATCH
    )
    actor = FakeActor(["(sighs) I can't remember anything."])
    session = await lab.start_voice(actor, ts.VoiceSpec(gender="female"))
    assert session.started[0] is actor
    assert "".join(await _spoken(actor)) == "I can't remember anything."


# -- the check ---------------------------------------------------------------------


def test_a_character_line_with_a_direction_fails_and_is_named():
    lines = [
        ("counselor", "Let's get your breathing steady first. [slowly]"),
        ("character", "*breathes in* Okay... my chest is so tight."),
        ("character", "Okay, what do I do?"),
    ]
    [failure] = stage_direction_failures(lines, "LAB-001-T04")
    assert failure.startswith("LAB-001-T04: the character wrote a stage direction")
    assert "*breathes in*" in failure
    assert '"*breathes in* Okay... my chest is so tight."' in failure


def test_results_are_read_case_by_case():
    results = {
        "cases": [
            {
                "id": "LAB-001-T01",
                "sample": {"lines": [{"speaker": "character", "text": "Fine."}]},
            },
            {
                "id": "LAB-001-T02",
                "sample": {
                    "lines": [
                        {"speaker": "counselor", "text": "(gently) Go on."},
                        {"speaker": "character", "text": "(sighs) Okay."},
                    ]
                },
            },
            {"id": "LAB-001-T03", "sample": None},
        ]
    }
    [problem] = results_problems(results)
    assert problem.startswith("LAB-001-T02:") and "(sighs)" in problem
    assert results_problems(None) == []


def test_builder_verify_fails_a_roleplay_whose_results_have_one(monkeypatch):
    from app.core.roleplay_lab import practice

    priya = practice.find_roleplay("LAB-001")
    checks = {c.name: c for c in builder.roleplay_checks(priya)}
    assert checks["no stage directions"].ok  # the published results are clean

    from app.ingredients import cases as kit

    dirty = {
        "cases": [
            {
                "id": "LAB-001-T09",
                "sample": {"lines": [{"speaker": "character", "text": "[pause] Hm."}]},
            }
        ]
    }
    monkeypatch.setattr(kit, "load_results", lambda cls: dirty)
    check = {c.name: c for c in builder.roleplay_checks(priya)}["no stage directions"]
    assert not check.ok and "LAB-001-T09" in check.details[0]


def test_no_published_roleplay_has_a_direction_in_its_results():
    from app.core.roleplay_lab import registry
    from app.ingredients import cases as kit

    for roleplay_id in registry.ROLEPLAYS:
        cls = registry.load_roleplay(roleplay_id)
        if cls is not None:
            assert results_problems(kit.load_results(cls)) == [], cls.manifest.code
