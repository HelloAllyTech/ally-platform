"""What every one-character call roleplay promises (the call loop, ING-026),
checked for each registered roleplay without a model or a voice.

Each roleplay's own test file covers what is its own: its numbers, its twist,
and promises only it makes.
"""

import inspect
import re
import types
from pathlib import Path

import pytest

from app.core.roleplay_lab import registry
from app.core.roleplay_lab.text import placeholders
from app.ingredients.call import MIND_VALUES, CallRoleplay, PromptActor, PromptMind
from app.ingredients.guardrails import REPEAT_NOTE
from app.ingredients.inner_state import LANDINGS
from app.ingredients.skills import SAFETY_QUESTION, SKILL_BY_CODE, assessed
from app.ingredients.synthetic import JUDGE, LISTENER, RUSHER, replay

from ..roleplay_lab.fakes import FakeStructuredModel, Published, Spawner, make_log


def _calls():
    found = []
    for roleplay_id in registry.ROLEPLAYS:
        cls = registry.load_roleplay(roleplay_id)
        assert cls is not None, roleplay_id
        if issubclass(cls, CallRoleplay):
            found.append(cls)
    return found


CALLS = _calls()
IDS = [c.manifest.code for c in CALLS]


class FakeVoiceSession:
    def __init__(self):
        self.handlers = {}
        self.said = []

    def on(self, event, callback):
        self.handlers[event] = callback

    def say(self, text, **kwargs):
        self.said.append((text, kwargs))


class _StreamModel:
    async def stream(self, messages):
        yield "..."


class FakeLab:
    """A Lab with no room: every structured agent answers from a queue."""

    def __init__(self, answers=None):
        self.published, self.spawner = Published(), Spawner()
        self.log = make_log(self.published, self.spawner)
        self.answers = answers or {}
        self.models = {}
        self.model_args = {}
        self.session = FakeVoiceSession()
        self.agent = self.voice = None

    def model(self, agent, **kwargs):
        self.model_args[agent] = kwargs
        if kwargs.get("hot"):
            model = _StreamModel()
        else:
            model = FakeStructuredModel(*self.answers.get(agent, []))
        self.models[agent] = model
        return model

    def spawn(self, coro, name):
        self.spawner(coro, name)

    async def start_voice(self, agent, voice):
        self.agent, self.voice = agent, voice
        return self.session


def _item(role, text):
    return types.SimpleNamespace(
        item=types.SimpleNamespace(role=role, text_content=text)
    )


async def _started(cls, answers=None):
    lab = FakeLab(answers)
    roleplay = cls()
    await roleplay.run(lab)
    await lab.spawner.drain()  # the packets the start sent
    return roleplay, lab


def _unlock_everything(state):
    setattr(state, state.GATE_FEELING, 1.0)
    state.apply("neutral")
    assert len(state.unlocked) == len(state.GATES)


def test_every_registered_roleplay_but_none_is_a_call():
    assert CALLS, "no call roleplays registered"


# -- the design ----------------------------------------------------------------


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
def test_the_call_is_fully_described(cls):
    assert cls.CHARACTER and cls.OPENING_LINE.strip() and cls.START_NOTE.strip()
    assert cls.VOICE.gender in ("female", "male")
    assert "ING-026@1.4.0" in cls.manifest.ingredients
    assert "ING-029@1.0.0" in cls.manifest.ingredients
    assert cls.manifest.languages == ["en"]
    assert cls.manifest.setting == "phone"


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
def test_it_says_what_it_is_for_and_who_the_character_is(cls):
    focus = assessed(cls.manifest)  # raises on an unknown skill or skip
    assert focus and all(focus.values())
    assert cls.CHARACTER in cls.ABOUT
    unhelpful = {b.id for bs in focus.values() for b in bs if b.kind == "unhelpful"}
    for behaviour, note in cls.REPORT_NOTES.items():
        assert behaviour in unhelpful, behaviour
        assert note.format(name=cls.CHARACTER).strip()


def _first_behaviour(cls):
    return next(iter(assessed(cls.manifest).values()))[0].id


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
async def test_its_inner_state_has_secrets_and_stages(cls):
    roleplay, _ = await _started(cls)
    state = roleplay.mind.state
    assert state.GATES and len(state.STAGES) >= 2
    assert state.unlocked == []
    assert state.stage == state.STAGES[0].name
    assert set(state.EFFECTS) == set(LANDINGS)
    for gate in state.GATES:
        assert gate.content.strip() and gate.deflection.strip()


# -- prompts -------------------------------------------------------------------


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
async def test_each_prompt_takes_exactly_the_values_the_code_passes(cls):
    roleplay, _ = await _started(cls)
    if isinstance(roleplay.actor, PromptActor):
        values = roleplay.actor.prompt_values()
        assert placeholders(roleplay.actor.prompt) == set(values)
    if isinstance(roleplay.mind, PromptMind):
        assert placeholders(roleplay.mind.prompt) == set(MIND_VALUES)
        # json_mode refuses a prompt that does not mention JSON.
        assert "JSON" in roleplay.mind.prompt


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
async def test_rendered_prompts_have_nothing_left_over(cls):
    roleplay, _ = await _started(cls)
    for text in (
        roleplay.actor.system_prompt(),
        roleplay.mind.messages("hi", [])[0].content,
        roleplay.observer.messages("hi", "", "")[0].content,
    ):
        assert "{{" not in text and "}}" not in text


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
async def test_the_actor_never_hears_a_locked_secret(cls):
    roleplay, _ = await _started(cls)
    state = roleplay.mind.state
    prompt = roleplay.actor.system_prompt()
    if isinstance(roleplay.actor, PromptActor):
        assert roleplay.actor.persona.strip()[:40] in prompt
    for gate in state.GATES:
        assert gate.content not in prompt, gate.key
        assert gate.deflection in prompt, gate.key
    _unlock_everything(state)
    prompt = roleplay.actor.system_prompt()
    for gate in state.GATES:
        assert gate.content in prompt and gate.deflection not in prompt, gate.key


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
async def test_the_observer_knows_who_the_counselor_is_talking_to(cls):
    roleplay, _ = await _started(cls)
    assert cls.CHARACTER in roleplay.observer.about
    system = roleplay.observer.messages("Hi", "", "")[0].content
    assert roleplay.observer.about in system


# -- promises every character keeps (synthetic learners, ING-013) --------------


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
async def test_a_listener_reaches_every_secret_within_fourteen_turns(cls):
    roleplay, _ = await _started(cls)
    run = replay(roleplay.mind.state, LISTENER, turns=14)
    assert set(run.opened_on) == {g.key for g in roleplay.mind.state.GATES}
    assert run.final_stage == roleplay.mind.state.STAGES[-1].name


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
@pytest.mark.parametrize("learner", [JUDGE, RUSHER], ids=lambda learner: learner.key)
async def test_judging_or_rushing_never_opens_a_secret(cls, learner):
    roleplay, _ = await _started(cls)
    run = replay(roleplay.mind.state, learner, turns=20)
    assert run.opened_on == {}
    assert set(run.stages) == {roleplay.mind.state.STAGES[0].name}


# -- the loop ------------------------------------------------------------------


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
async def test_the_call_opens_and_runs_the_warm_lane_after_each_turn(cls):
    behaviour = _first_behaviour(cls)
    roleplay, lab = await _started(
        cls,
        {
            "mind": [{"landed": "validating"}, {"landed": "curious_open"}],
            "observer": [
                {"behaviours": [{"behaviour": behaviour, "evidence": "hard"}]},
                {"behaviours": [{"behaviour": SAFETY_QUESTION}]},
            ],
        },
    )
    assert lab.session.said == [(cls.OPENING_LINE, {"add_to_chat_ctx": True})]
    assert lab.voice is cls.VOICE and lab.agent is roleplay.actor
    assert lab.model_args["actor"]["hot"] is True
    warm = {"temperature": 0.0, "model": cls.WARM_MODEL}
    assert lab.model_args["mind"] == warm
    assert lab.model_args["observer"] == {
        "temperature": 0.0,
        "model": cls.OBSERVER_MODEL,
    }
    assert lab.model_args["coach"] == {"temperature": 0.2, "model": cls.WARM_MODEL}
    assert "model" not in lab.model_args["actor"]
    assert len(lab.model_args) <= cls.manifest.budgets.model_calls_per_learner_turn

    on_item = lab.session.handlers["conversation_item_added"]
    on_item(_item("assistant", cls.OPENING_LINE))
    on_item(_item("user", "That sounds really hard."))
    on_item(_item("assistant", "It is."))
    on_item(_item("user", "Are you having any thoughts of hurting yourself?"))
    on_item(_item("user", "   "))  # nothing said: no turn
    on_item(_item("system", "ignored"))
    assert lab.spawner.names.count(roleplay.lane) == 2
    await lab.spawner.drain()

    assert roleplay.learner_turns == 2
    assert roleplay.transcript[0] == (roleplay.speaker, cls.OPENING_LINE)
    mind_prompt = lab.models["mind"].calls[1][0].content
    assert "Counselor: That sounds really hard." in mind_prompt
    assert f"{cls.CHARACTER}: It is." in mind_prompt
    report = lab.log.latest_report
    assert report["learnerTurns"] == 2
    assert [e["skill"] for e in report["focus"]] == [
        f.skill for f in cls.manifest.focus
    ]
    assert report["safety"] == (
        f"You asked {cls.CHARACTER} directly about their safety."
    )
    assert lab.published.of_type("report")[-1]
    assert len(lab.published.of_type("report")) == 3  # the start, then each turn
    kinds = [(e["agent"], e["kind"]) for e in lab.log.entries]
    assert kinds[0] == ("mind", "state")
    assert kinds.count(("mind", "appraisal")) == 2
    assert lab.log.signals["focus"] == {e["skill"]: e["level"] for e in report["focus"]}


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
async def test_a_failing_warm_agent_does_not_stop_the_report(cls):
    behaviour = _first_behaviour(cls)
    roleplay, lab = await _started(
        cls,
        {
            "mind": [RuntimeError("mind down")],
            "observer": [{"behaviours": [{"behaviour": behaviour}]}],
        },
    )
    lab.session.handlers["conversation_item_added"](_item("user", "You sound tired."))
    await lab.spawner.drain()
    assert roleplay.observer.tally == {behaviour: 1}
    assert lab.log.latest_report["learnerTurns"] == 1


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
async def test_a_turn_said_while_paused_reaches_no_warm_agent(cls):
    roleplay, lab = await _started(cls)
    lab.paused = True
    lab.session.handlers["conversation_item_added"](_item("user", "Hello?"))
    await lab.spawner.drain()
    assert roleplay.lane not in lab.spawner.names
    assert roleplay.transcript[-1] == ("counselor", "Hello?")
    assert lab.models["mind"].calls == lab.models["observer"].calls == []
    assert lab.models["coach"].calls == []


# -- the call screen -------------------------------------------------------------


def _package(cls):
    return Path(inspect.getfile(cls)).parent


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
async def test_its_brief_says_who_is_calling_and_nothing_more(cls):
    brief = cls.manifest.brief
    assert 1 <= len(re.findall(r"[.!?](?:\s|$)", brief)) <= 3, brief
    assert "MS-" not in brief
    for code in assessed(cls.manifest):
        assert SKILL_BY_CODE[code].name.lower() not in brief.lower()
    roleplay, _ = await _started(cls)
    for gate in roleplay.mind.state.GATES:
        assert gate.content not in brief and gate.deflection not in brief


def test_no_two_roleplays_share_a_voice():
    speakers = [cls.VOICE.google_speaker for cls in CALLS]
    assert all(speakers) and len(set(speakers)) == len(speakers)


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
def test_it_has_a_portrait(cls):
    image = pytest.importorskip("PIL.Image")
    assert registry.portrait_file(cls) == _package(cls) / "portrait.webp"
    with image.open(registry.portrait_file(cls)) as portrait:
        assert portrait.format == "WEBP" and portrait.size == (512, 512)


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
def test_its_persona_has_facts_that_never_change(cls):
    persona = (_package(cls) / "persona.md").read_text()
    facts = persona.split("Facts that never change:", 1)[1].strip().split("\n\n")[0]
    lines = [line for line in facts.splitlines() if line.strip()]
    assert 4 <= len(lines) <= 8 and all(line.startswith("- ") for line in lines)


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
async def test_the_coach_never_sees_the_persona_or_the_secrets(cls):
    roleplay, lab = await _started(cls)
    focus = assessed(cls.manifest)
    behaviours = [b.id for bs in focus.values() for b in bs]
    roleplay.transcript += [
        ("counselor", "That sounds hard."),
        (roleplay.speaker, "Yes."),
    ]
    messages = roleplay.coach.messages(
        turn=1,
        labels=behaviours,
        tally={b: 1 for b in behaviours},
        transcript=roleplay.transcript,
    )
    seen = "\n".join(m.content for m in messages)
    assert cls.manifest.brief in seen and "That sounds hard." in seen
    for gate in roleplay.mind.state.GATES:
        assert gate.content not in seen and gate.deflection not in seen
    persona = (_package(cls) / "persona.md").read_text()
    for line in persona.splitlines():
        if len(line.strip()) > 25:
            assert line.strip() not in seen, line
    assert roleplay.mind.state.thought not in seen


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
async def test_the_coach_can_note_a_turn_and_is_quiet_when_hidden(cls):
    behaviour = _first_behaviour(cls)
    roleplay, lab = await _started(
        cls,
        {
            "observer": [{"behaviours": [{"behaviour": behaviour}]}],
            "coach": [{"note": "Say back what you heard before you ask more."}],
        },
    )
    on_item = lab.session.handlers["conversation_item_added"]
    on_item(_item("user", "That sounds really hard."))
    await lab.spawner.drain()
    [note] = [e for e in lab.log.entries if e["agent"] == "coach"]
    assert note["kind"] == "note" and note["data"] == {"turn": 1}
    assert note["text"] == "Say back what you heard before you ask more."
    assert lab.log.signals["coach"]["notes"] == 1

    lab.coach_enabled = False
    on_item(_item("user", "Tell me more."))
    on_item(_item("user", "And then?"))
    await lab.spawner.drain()
    assert len(lab.models["coach"].calls) == 1  # hidden: no model call
    assert lab.log.signals["coach"]["skipped"] == 2


@pytest.mark.parametrize("cls", CALLS, ids=IDS)
async def test_the_actor_is_told_to_stop_asking_to_repeat(cls):
    roleplay, lab = await _started(cls)
    on_item = lab.session.handlers["conversation_item_added"]
    assert REPEAT_NOTE.strip() not in roleplay.actor.speaking_rules()
    on_item(_item("assistant", "Sorry, can you say that again?"))
    on_item(_item("assistant", "Sorry, I didn't catch that."))
    assert REPEAT_NOTE.strip() in roleplay.actor.speaking_rules()
    if isinstance(roleplay.actor, PromptActor):
        assert REPEAT_NOTE.strip() in roleplay.actor.system_prompt()
    assert roleplay.actor.slow_lines == tuple(cls.FALLBACK_LINES)
    await lab.spawner.drain()  # the repeat_limit entry
    assert ("actor", "repeat_limit") in [
        (e["agent"], e["kind"]) for e in lab.log.entries
    ]
