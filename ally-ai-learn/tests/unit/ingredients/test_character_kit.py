"""ING-004 persona card, ING-005 inner state, ING-006 actor, ING-009 guardrails."""

from dataclasses import dataclass, field
from typing import ClassVar, Dict, List, Tuple

import pytest
from livekit.agents import llm

from app.ingredients import actor
from app.ingredients.guardrails import SPEAKING_RULES
from app.ingredients.inner_state import (
    LANDINGS,
    Gate,
    InnerState,
    MindAgent,
    Stage,
    appraisal_schema,
    format_transcript,
)
from app.ingredients.persona import PARTS, load_persona, missing_parts

# -- persona card --------------------------------------------------------------

FULL = "\n\n".join(["You are Sam."] + [f"{part} something." for part in PARTS])


def test_a_full_persona_has_every_part():
    assert missing_parts(FULL) == []


def test_a_part_must_start_a_paragraph_and_say_something():
    text = FULL.replace("What helps you: something.", "What helps you:")
    assert missing_parts(text) == ["What helps you:"]
    inline = FULL.replace("\n\nHow you talk:", " How you talk:")
    assert missing_parts(inline) == ["How you talk:"]


def test_loading_an_incomplete_persona_fails(tmp_path):
    (tmp_path / "persona.md").write_text("You are Sam.", encoding="utf-8")
    with pytest.raises(ValueError, match="persona.md has no paragraph"):
        load_persona(tmp_path / "roleplay.py", "persona.md")


# -- inner state ---------------------------------------------------------------

_EFFECTS = {landed: (0.0,) for landed in LANDINGS}
_EFFECTS["validating"] = (0.3,)


@dataclass
class _Sam(InnerState):
    FEELINGS: ClassVar[Tuple[str, ...]] = ("trust",)
    EFFECTS: ClassVar[Dict[str, Tuple[float, ...]]] = _EFFECTS
    GATES: ClassVar[Tuple[Gate, ...]] = (
        Gate("secret", "A secret", 0.5, "The secret.", "Stay vague."),
    )
    STAGES: ClassVar[Tuple[Stage, ...]] = (Stage("shut", 0.0), Stage("open", 0.5))
    OPEN_TOPICS: ClassVar[str] = "The weather."

    trust: float = 0.0
    thought: str = "Hm."
    unlocked: List[str] = field(default_factory=list)
    landed_counts: Dict[str, int] = field(default_factory=dict)

    def describe_feelings(self) -> str:
        return "fine"


def test_a_gate_opens_once_and_stays_open():
    sam = _Sam()
    assert sam.stage == "shut" and "Stay vague." in sam.guarded_topics()
    assert sam.apply("validating") == []
    assert [g.key for g in sam.apply("validating")] == ["secret"]
    assert sam.stage == "open"
    assert sam.open_topics() == "The weather. The secret."
    assert sam.guarded_topics() == ""
    assert sam.apply("validating") == []


def test_progress_and_snapshot():
    sam = _Sam(trust=0.6, unlocked=["secret"])
    assert sam.snapshot() == {"trust": 0.6, "stage": "open", "unlocked": ["secret"]}
    assert sam.progress() == {
        "trust": 0.6,
        "stage": "open",
        "secretsUnlocked": ["A secret"],
        "secretsTotal": 1,
    }


def _define(**classvars):
    body = {"FEELINGS": ("trust",), "EFFECTS": _EFFECTS, **classvars}
    return type("Broken", (InnerState,), body)


@pytest.mark.parametrize(
    "classvars",
    [
        {"EFFECTS": {"validating": (0.1,)}},  # a landing without an effect
        {"EFFECTS": {k: (0.1, 0.2) for k in LANDINGS}},  # two changes, one feeling
        {"GATE_FEELING": "anxiety"},
        {"STAGES": (Stage("a", 0.2),)},  # does not start at 0
        {"STAGES": (Stage("a", 0.0), Stage("b", 0.6), Stage("c", 0.4))},
        {"GATES": (Gate("g", "G", 0.0, "c", "d"),)},  # opens at once
    ],
)
def test_an_inner_state_that_cannot_work_is_refused_when_defined(classvars):
    with pytest.raises(ValueError):
        _define(**classvars)


def test_the_appraisal_takes_only_the_standard_landings():
    schema = appraisal_schema(list(LANDINGS))
    assert schema.model_validate({"landed": "neutral"}).reason == ""
    with pytest.raises(Exception):
        schema.model_validate({"landed": "delighted"})


def test_the_transcript_names_both_sides():
    text = format_transcript(
        [("counselor", "Hi"), ("sam", "Hello")], character="Sam", learner="You"
    )
    assert text == "You: Hi\nSam: Hello"


# -- actor and guardrails -------------------------------------------------------


def test_history_takes_a_limit():
    ctx = llm.ChatContext()
    for i in range(5):
        ctx.add_message(role="user", content=f"turn {i}")
    assert [m.content for m in actor.history(ctx, limit=2)] == ["turn 3", "turn 4"]


def test_an_actor_must_say_how_it_builds_its_prompt():
    plain = actor.CharacterActor(model=None, name="Sam", fallback_line="Sorry?")
    with pytest.raises(NotImplementedError):
        plain.system_prompt()


def test_the_speaking_rules_are_ready_to_drop_into_a_prompt():
    assert SPEAKING_RULES.startswith("- ") and "{{" not in SPEAKING_RULES
    assert "short spoken sentences" in SPEAKING_RULES


# -- signals ---------------------------------------------------------------------


def test_the_outcome_counts_what_every_roleplay_shares():
    sam = _Sam()
    sam.apply("validating")
    sam.apply("advice_too_soon")
    sam.apply("validating")
    assert sam.outcome() == {
        "gateFeeling": "trust",
        "level": 0.6,
        "stage": "open",
        "stageIndex": 1,
        "stagesTotal": 2,
        "secretsUnlocked": 1,
        "secretsTotal": 1,
        "landed": {"validating": 2, "advice_too_soon": 1},
    }


class _SamMind(MindAgent):
    def messages(self, learner_turn, transcript):
        return [learner_turn]


async def test_the_mind_reports_progress_and_names_its_ingredient():
    from ..roleplay_lab.fakes import FakeStructuredModel, Published, Spawner, make_log

    published, spawner = Published(), Spawner()
    log = make_log(published, spawner)
    mind = _SamMind(
        FakeStructuredModel({"landed": "validating"}, None, {"landed": "validating"}),
        log,
        _Sam(),
    )
    assert log.signals["progress"]["secretsUnlocked"] == 0
    for turn in ("I hear you.", "Mm.", "That sounds hard."):
        await mind.on_learner_turn(turn, [])
    await spawner.drain()
    assert log.signals["progress"]["secretsUnlocked"] == 1
    assert log.signals["progress"]["landed"] == {"validating": 2}
    assert log.ingredient_events == {
        "ING-005": {"appraisal": 2, "missed": 1, "unlock": 1}
    }
    assert {m["ingredient"] for m in published.of_type("activity")} == {"ING-005"}


class _Sammy(actor.CharacterActor):
    def system_prompt(self):
        return "You are Sam."


class _Broken:
    async def stream(self, messages):
        raise RuntimeError("down")
        yield  # pragma: no cover - makes this an async generator


async def test_a_fallback_reply_is_logged_when_the_actor_has_the_log():
    from livekit.agents.voice import ModelSettings

    from app.core.roleplay_lab.activity import ActivityLog

    log = ActivityLog(None, lambda coro, name: None, clock=lambda: 0.0)
    ctx = llm.ChatContext()
    ctx.add_message(role="user", content="Hi")
    sam = _Sammy(model=_Broken(), name="Sam", fallback_line="Sorry?", log=log)
    assert [p async for p in sam.llm_node(ctx, [], ModelSettings())] == ["Sorry?"]
    assert log.ingredient_events == {"ING-006": {"fallback": 1}}
    quiet = _Sammy(model=_Broken(), name="Sam", fallback_line="Sorry?")
    assert [p async for p in quiet.llm_node(ctx, [], ModelSettings())] == ["Sorry?"]
