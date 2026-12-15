"""Priya, exam anxiety: the rules in code, tested without a model."""

import asyncio
import types
from typing import List

import pytest
from livekit.agents import llm
from livekit.agents.voice import ModelSettings

from app.core.roleplay_lab.text import placeholders, render
from app.ingredients.skills import SAFETY_QUESTION, observed
from app.ingredients.synthetic import FIXER, JUDGE, LISTENER, RUSHER, WARMS_UP, replay
from app.roleplays.priya_exam_anxiety import PriyaExamAnxiety
from app.roleplays.priya_exam_anxiety import actor as actor_mod
from app.roleplays.priya_exam_anxiety.actor import (
    ACTOR_PROMPT,
    FALLBACK_LINE,
    HISTORY_LIMIT,
    PriyaActor,
    history,
    system_prompt,
)
from app.roleplays.priya_exam_anxiety.mind import (
    EFFECTS,
    MIND_PROMPT,
    SECRETS,
    Mind,
    MindState,
    format_transcript,
)
from app.roleplays.priya_exam_anxiety.roleplay import OPENING_LINE

from ..roleplay_lab.fakes import FakeStructuredModel, Published, Spawner, make_log


def make_observer(model, log):
    """Her observer: the call loop's, watching her focus skills."""
    return PriyaExamAnxiety().create_observer(model, log)


# -- prompts -------------------------------------------------------------------


@pytest.mark.parametrize(
    "template, expected",
    [
        (
            ACTOR_PROMPT,
            {
                "persona",
                "feelings",
                "thought",
                "open_topics",
                "guarded_topics",
                "speaking_rules",
            },
        ),
        (MIND_PROMPT, {"feelings", "transcript", "learner_turn"}),
    ],
)
def test_each_prompt_takes_exactly_the_values_the_code_passes(template, expected):
    assert placeholders(template) == expected


def test_structured_prompts_ask_for_json():
    # json_mode refuses a prompt that does not mention JSON.
    assert "JSON" in MIND_PROMPT


def test_rendered_prompts_have_nothing_left_over():
    state = MindState()
    for text in (
        system_prompt(state),
        Mind(None, make_log()).messages("hi", [])[0].content,
        make_observer(None, make_log()).messages("hi", "", "")[0].content,
    ):
        assert "{{" not in text and "}}" not in text


def test_render_is_strict():
    with pytest.raises(KeyError):
        render("{{a}} {{b}}", a=1)


# -- the mind's rules ----------------------------------------------------------


def test_priya_starts_guarded_with_both_secrets_locked():
    state = MindState()
    assert state.stage == "guarded"
    assert state.unlocked == []


def test_feeling_heard_unlocks_the_first_secret_then_the_second():
    state = MindState()
    unlocked: List[str] = []
    for _ in range(3):
        unlocked += [s.key for s in state.apply("validating")]
    assert unlocked == ["skipping_classes"]
    assert state.stage == "opening up"

    for _ in range(2):
        unlocked += [s.key for s in state.apply("validating")]
    assert unlocked == ["skipping_classes", "not_her_dream"]
    assert state.stage == "trusting"


def test_unlocking_is_sticky():
    state = MindState(trust=0.44)
    assert [s.key for s in state.apply("curious_open")] == ["skipping_classes"]
    state.apply("judging_or_dismissive")
    assert state.trust < SECRETS[0].unlocks_at
    assert state.unlocked == ["skipping_classes"]
    assert state.apply("validating") == []  # never "unlocked" twice


def test_feelings_stay_between_zero_and_one():
    state = MindState()
    for _ in range(20):
        state.apply("judging_or_dismissive")
    assert (state.trust, state.anxiety, state.shame) == (0.0, 1.0, 1.0)
    for _ in range(20):
        state.apply("validating")
    assert (state.trust, state.anxiety, state.shame) == (1.0, 0.0, 0.0)


def test_advice_too_soon_costs_trust():
    state = MindState()
    state.apply("advice_too_soon")
    assert state.trust == pytest.approx(0.15 + EFFECTS["advice_too_soon"][0])
    assert state.landed_counts == {"advice_too_soon": 1}


def test_an_unknown_label_changes_nothing():
    state = MindState()
    state.apply("something_else")
    assert (state.trust, state.anxiety, state.shame) == (0.15, 0.75, 0.6)


def test_a_blank_thought_keeps_the_last_one():
    state = MindState()
    state.apply("neutral", "  ")
    assert state.thought.startswith("I shouldn't have called")
    state.apply("neutral", "Maybe they get it. " + "x" * 400)
    assert state.thought.startswith("Maybe they get it.")
    assert len(state.thought) == 300


def test_the_actor_never_hears_a_locked_secret():
    state = MindState()
    prompt = system_prompt(state)
    for secret in SECRETS:
        assert secret.content not in prompt
        assert secret.deflection in prompt

    state.trust = SECRETS[0].unlocks_at - 0.01
    state.apply("validating")
    prompt = system_prompt(state)
    assert SECRETS[0].content in prompt and SECRETS[0].deflection not in prompt
    assert SECRETS[1].content not in prompt and SECRETS[1].deflection in prompt


def test_with_every_secret_unlocked_nothing_is_guarded():
    state = MindState(trust=0.69)
    state.apply("validating")
    assert state.guarded_topics() == ""
    assert all(s.content in state.open_topics() for s in SECRETS)


def test_the_transcript_is_named_and_trimmed():
    turns = [("counselor", f"c{i}") if i % 2 else ("priya", f"p{i}") for i in range(20)]
    text = format_transcript(turns, limit=4)
    assert text.splitlines() == [
        "Priya: p16",
        "Counselor: c17",
        "Priya: p18",
        "Counselor: c19",
    ]
    assert format_transcript([]) == "(the call has just started)"


# -- the mind agent ------------------------------------------------------------


async def test_the_mind_applies_an_appraisal_and_logs_the_unlock():
    published, spawner = Published(), Spawner()
    model = FakeStructuredModel(
        {"landed": "validating", "reason": "she named the fear", "thought": "Okay."}
    )
    mind = Mind(model, make_log(published, spawner))
    mind.state.trust = 0.40

    await mind.on_learner_turn("That sounds exhausting.", [("priya", "I can't sleep.")])
    await spawner.drain()

    appraisal, unlock = published.of_type("activity")
    assert appraisal["agent"] == "mind" and appraisal["kind"] == "appraisal"
    assert appraisal["text"] == "Felt heard: she named the fear"
    assert appraisal["data"]["landed"] == "validating"
    assert appraisal["data"]["stage"] == "opening up"
    assert unlock["kind"] == "unlock"
    assert unlock["data"]["secret"] == "skipping_classes"
    system = model.calls[0][0].content
    assert "Priya: I can't sleep." in system
    assert "That sounds exhausting." in system


async def test_an_appraisal_without_a_reason_reads_cleanly():
    published, spawner = Published(), Spawner()
    mind = Mind(
        FakeStructuredModel({"landed": "neutral"}), make_log(published, spawner)
    )
    await mind.on_learner_turn("Okay.", [])
    await spawner.drain()
    assert published.of_type("activity")[0]["text"] == "No change"


async def test_a_failed_appraisal_changes_nothing():
    published, spawner = Published(), Spawner()
    mind = Mind(FakeStructuredModel(None), make_log(published, spawner))
    await mind.on_learner_turn("Hi", [])
    await spawner.drain()
    assert mind.state.trust == 0.15
    assert published.of_type("activity")[0]["kind"] == "missed"


async def test_appraisals_apply_in_turn_order():
    class SlowFirst(FakeStructuredModel):
        async def structured(self, schema, messages):
            if not self.calls:
                await asyncio.sleep(0.02)
            return await super().structured(schema, messages)

    spawner = Spawner()
    log = make_log(Published(), spawner)
    mind = Mind(
        SlowFirst(
            {"landed": "validating", "thought": "first"},
            {"landed": "neutral", "thought": "second"},
        ),
        log,
    )
    await asyncio.gather(
        mind.on_learner_turn("one", []), mind.on_learner_turn("two", [])
    )
    await spawner.drain()
    assert mind.state.thought == "second"
    assert [e["data"]["thought"] for e in log.entries] == ["first", "second"]


# -- her promises, replayed with synthetic learners (ING-013) ------------------


def test_a_listener_reaches_both_secrets_within_eight_turns():
    run = replay(MindState(), LISTENER)
    assert set(run.opened_on) == {s.key for s in SECRETS}
    assert max(run.opened_on.values()) <= 8
    assert run.final_stage == "trusting"


def test_a_slow_starter_still_gets_there():
    run = replay(MindState(), WARMS_UP, turns=14)
    assert run.final_stage == "trusting"
    assert run.stages[2] == "guarded"


@pytest.mark.parametrize("learner", [FIXER, RUSHER, JUDGE])
def test_without_listening_she_never_shares_a_secret(learner):
    run = replay(MindState(), learner, turns=20)
    assert run.opened_on == {}
    assert set(run.stages) == {"guarded"}


def test_a_judge_leaves_her_more_anxious_and_ashamed_than_she_called():
    start = MindState()
    final = replay(start, JUDGE).final
    assert final["anxiety"] > start.anxiety and final["shame"] > start.shame


# -- the observer --------------------------------------------------------------


def test_the_observer_knows_who_priya_is_and_watches_her_focus_skills():
    observer = make_observer(None, make_log())
    system = observer.messages("Hi", "", "")[0].content
    assert "Priya, a 19-year-old NEET student in Kota who called a helpline" in system
    assert "the counselor gently invites the person to share how they feel" in system
    ids = [b.id for b in observer.behaviours]
    assert ids == [b.id for b in observed(PriyaExamAnxiety.manifest)]
    assert {i.split(".")[0] for i in ids} == {"MS-05", "MS-06", "MS-07"}
    assert SAFETY_QUESTION in ids


async def test_the_observer_counts_each_behaviour_once_per_turn():
    published, spawner = Published(), Spawner()
    observer = make_observer(
        FakeStructuredModel(
            {
                "behaviours": [
                    {"behaviour": "MS-06.B2", "evidence": "that sounds so heavy"},
                    {"behaviour": "MS-06.B2", "evidence": "again"},
                    {"behaviour": "MS-05.B1", "evidence": ""},
                ]
            }
        ),
        make_log(published, spawner),
    )
    hits = await observer.on_learner_turn(
        "That sounds so heavy. How has it been for you, inside?", "", ""
    )
    await spawner.drain()

    assert hits == ["MS-06.B2", "MS-05.B1"]
    assert observer.tally == {"MS-06.B2": 1, "MS-05.B1": 1}
    texts = [m["text"] for m in published.of_type("activity")]
    assert texts == [
        'Keeps showing care, and invites more: "that sounds so heavy"',
        "Gently invites the person to share how they feel",
    ]


async def test_the_observer_says_when_there_is_nothing_to_label():
    published, spawner = Published(), Spawner()
    observer = make_observer(
        FakeStructuredModel({"behaviours": []}), make_log(published, spawner)
    )
    assert await observer.on_learner_turn("Hmm.", "", "") == []
    await spawner.drain()
    assert published.of_type("activity")[0]["text"] == "Nothing to label in this turn."


async def test_a_failed_observation_is_logged_and_still_counts_the_turn():
    published, spawner = Published(), Spawner()
    observer = make_observer(FakeStructuredModel(None), make_log(published, spawner))
    await observer.on_learner_turn("Hi", "", "")
    await spawner.drain()
    assert observer.turns_observed == 1 and not observer.tally
    assert published.of_type("activity")[0]["kind"] == "missed"


def test_the_observer_sees_the_turns_around_this_one():
    observer = make_observer(None, make_log())
    system = observer.messages("Are you safe?", "", "I can't do this.")[0].content
    assert (
        "(none)" in system
        and "I can't do this." in system
        and "Are you safe?" in system
    )


# -- the report ----------------------------------------------------------------


def _roleplay_with(state, tally=None, evidence=None, learner_turns=0):
    roleplay = PriyaExamAnxiety()
    roleplay.mind = types.SimpleNamespace(state=state)
    roleplay.observer = types.SimpleNamespace(
        tally=tally or {}, evidence=evidence or {}
    )
    roleplay.learner_turns = learner_turns
    return roleplay


def test_a_strong_session_report():
    state = MindState(trust=0.5, unlocked=["skipping_classes"])
    tally = {
        "MS-05.B1": 1,
        "MS-05.B2": 1,
        "MS-05.B3": 1,
        "MS-05.A1": 1,
        "MS-06.B1": 2,
        "MS-06.B2": 1,
        SAFETY_QUESTION: 1,
    }
    report = _roleplay_with(state, tally, learner_turns=7).build_report()
    assert report["learnerTurns"] == 7
    assert report["stage"] == "opening up"
    assert report["secretsUnlocked"] == [SECRETS[0].title]
    assert report["secretsTotal"] == 2
    levels = {e["skill"]: e["level"] for e in report["focus"]}
    assert levels == {"MS-05": 4, "MS-06": 2}
    (empathy,) = [e for e in report["focus"] if e["skill"] == "MS-06"]
    assert empathy["missing"] == ["Asks which feelings the person had"]
    assert report["safety"] == "You asked Priya directly about their safety."


def test_the_report_asks_about_safety_by_turn_eight():
    roleplay = _roleplay_with(MindState(), learner_turns=7)
    assert "safety" not in roleplay.build_report()
    roleplay.learner_turns = 8
    report = roleplay.build_report()
    assert report["safety"] == "No one asked Priya about their safety."
    assert [e["skill"] for e in report["focus"]] == ["MS-05", "MS-06"]


def test_a_played_down_feeling_is_noted_in_her_terms():
    roleplay = _roleplay_with(
        MindState(),
        {"MS-05.U2": 1},
        {"MS-05.U2": "it's just a bit of nerves"},
        learner_turns=3,
    )
    feelings, empathy = roleplay.build_report()["focus"]
    assert feelings["level"] == 1 and empathy["level"] == 2
    assert feelings["unhelpful"] == [
        {
            "behaviour": "Dismisses or plays down the person's feelings",
            "quote": "it's just a bit of nerves",
            "note": "Played down, Priya said 'it's fine' and kept the rest back.",
        }
    ]


# -- the actor -----------------------------------------------------------------


def _chat(*messages):
    ctx = llm.ChatContext()
    for role, text in messages:
        ctx.add_message(role=role, content=text)
    return ctx


def test_history_keeps_spoken_turns_only():
    ctx = _chat(
        ("system", "ignored"),
        ("assistant", "Hello?"),
        ("user", "Hi Priya"),
        ("user", " "),
    )
    messages = history(ctx)
    assert [(m.type, m.content) for m in messages] == [
        ("ai", "Hello?"),
        ("human", "Hi Priya"),
    ]


def test_history_is_trimmed():
    ctx = _chat(*[("user", f"turn {i}") for i in range(HISTORY_LIMIT + 6)])
    messages = history(ctx)
    assert (
        len(messages) == HISTORY_LIMIT
        and messages[-1].content == f"turn {HISTORY_LIMIT + 5}"
    )


class _StreamModel:
    def __init__(self, pieces=(), error=None):
        self.pieces, self.error, self.seen = list(pieces), error, None

    async def stream(self, messages):
        self.seen = messages
        for piece in self.pieces:
            yield piece
        if self.error:
            raise self.error


async def _reply(model):
    actor = PriyaActor(state=MindState(), model=model)
    return [p async for p in actor.llm_node(_chat(("user", "Hi")), [], ModelSettings())]


async def test_the_actor_speaks_from_the_current_state():
    model = _StreamModel(["Sorry, ", "hi."])
    assert await _reply(model) == ["Sorry, ", "hi."]
    assert model.seen[0].content == system_prompt(MindState())
    assert model.seen[-1].content == "Hi"


@pytest.mark.parametrize(
    "model", [_StreamModel([]), _StreamModel([], RuntimeError("down"))]
)
async def test_the_actor_is_never_silent(model):
    assert await _reply(model) == [FALLBACK_LINE]


async def test_a_reply_cut_midway_keeps_what_was_said():
    assert await _reply(_StreamModel(["I just—"], RuntimeError("cut"))) == ["I just—"]


def test_the_persona_is_in_the_actor_prompt():
    assert actor_mod.PERSONA.strip()[:40] in system_prompt(MindState())


# -- the whole roleplay --------------------------------------------------------


class FakeVoiceSession:
    def __init__(self):
        self.handlers = {}
        self.said = []

    def on(self, event, callback):
        self.handlers[event] = callback

    def say(self, text, **kwargs):
        self.said.append((text, kwargs))


class FakeLab:
    def __init__(self, mind_answers, observer_answers):
        self.published, self.spawner = Published(), Spawner()
        self.log = make_log(self.published, self.spawner)
        self.models = {
            "mind": FakeStructuredModel(*mind_answers),
            "observer": FakeStructuredModel(*observer_answers),
            "coach": FakeStructuredModel(),  # stays quiet
            "actor": _StreamModel(["..."]),
        }
        self.model_args = {}
        self.session = FakeVoiceSession()
        self.voice = None

    def model(self, agent, **kwargs):
        self.model_args[agent] = kwargs
        return self.models[agent]

    def spawn(self, coro, name):
        self.spawner(coro, name)

    async def start_voice(self, agent, voice):
        self.agent, self.voice = agent, voice
        return self.session


def _item(role, text):
    return types.SimpleNamespace(
        item=types.SimpleNamespace(role=role, text_content=text)
    )


async def test_a_conversation_runs_both_warm_agents_after_each_counselor_turn():
    lab = FakeLab(
        mind_answers=[{"landed": "validating"}, {"landed": "curious_open"}],
        observer_answers=[
            {"behaviours": [{"behaviour": "MS-06.B2"}]},
            {"behaviours": [{"behaviour": "MS-05.B1"}]},
        ],
    )
    roleplay = PriyaExamAnxiety()
    await roleplay.run(lab)

    assert lab.session.said == [(OPENING_LINE, {"add_to_chat_ctx": True})]
    assert lab.voice.gender == "female"
    assert lab.model_args["actor"] == {"hot": True, "temperature": 0.8}
    assert lab.model_args["mind"] == {"temperature": 0.0, "model": "gpt-5.4-mini"}
    assert isinstance(lab.agent, PriyaActor)
    on_item = lab.session.handlers["conversation_item_added"]

    on_item(_item("assistant", OPENING_LINE))
    on_item(_item("user", "That sounds really hard."))
    on_item(_item("assistant", "It is. Everyone here is so far ahead."))
    on_item(_item("user", "What's been the hardest part?"))
    on_item(_item("user", "   "))  # nothing said: no turn
    on_item(_item("system", "ignored"))
    assert [n for n in lab.spawner.names if n == "priya-warm-lane"] == [
        "priya-warm-lane",
        "priya-warm-lane",
    ]
    await lab.spawner.drain()  # the warm lanes, then the packets they sent

    assert roleplay.learner_turns == 2
    observer_calls = lab.models["observer"].calls
    second_observer_prompt = observer_calls[1][0].content
    assert "That sounds really hard." in second_observer_prompt  # previous turn
    assert "Everyone here is so far ahead." in second_observer_prompt  # Priya's line
    mind_prompt = lab.models["mind"].calls[1][0].content
    assert "Counselor: That sounds really hard." in mind_prompt

    report = lab.log.latest_report
    assert report["learnerTurns"] == 2
    assert {e["skill"]: e["level"] for e in report["focus"]} == {
        "MS-05": 2,
        "MS-06": 2,
    }
    assert roleplay.observer.tally == {"MS-06.B2": 1, "MS-05.B1": 1}
    assert report["trust"] == pytest.approx(0.15 + 0.12 + 0.08)
    reports = lab.published.of_type("report")
    assert len(reports) == 3  # at the start, then after each turn


async def test_one_warm_agent_failing_does_not_stop_the_report():
    lab = FakeLab(
        mind_answers=[RuntimeError("mind down")],
        observer_answers=[{"behaviours": [{"behaviour": "MS-06.U2"}]}],
    )
    roleplay = PriyaExamAnxiety()
    await roleplay.run(lab)
    lab.session.handlers["conversation_item_added"](_item("user", "You sound tired."))
    await lab.spawner.drain()
    _, empathy = lab.log.latest_report["focus"]
    assert empathy["level"] == 1
    assert lab.log.latest_report["learnerTurns"] == 1
