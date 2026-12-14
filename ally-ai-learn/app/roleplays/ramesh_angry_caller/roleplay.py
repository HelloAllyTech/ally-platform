"""Ramesh, angry about the pension portal: a Roleplay Lab roleplay.

Ramesh, 63, a retired bank branch manager in Chennai, calls a helpline angry:
the pension portal has logged him out again, and the helpline is not the
pension office. Under the anger is grief. His twist is his gate feeling: he
opens up as he calms down, not as trust grows, and rushing him or fixing the
portal makes him angrier. Four agents, two lanes, on the call loop (ING-026):

* **Actor** (hot): speaks as Ramesh, from what his mind has unlocked, and
  sounds clipped and sharp, then gruff, then quiet as his calm grows.
* **Mind** (warm): how each counselor turn landed; code moves his calm,
  irritation and grief and opens his two secrets as he calms.
* **Skill observer** (warm): labels the counselor's skills.
* **Report** (warm, code only): the live skills report, which shows his calm
  by name.
"""

from __future__ import annotations

from typing import Any, Dict

from app.core.roleplay_lab.activity import ActivityLog
from app.core.roleplay_lab.contract import Budgets, CastMember, RoleplayManifest
from app.core.roleplay_lab.speech import VoiceSpec
from app.core.roleplay_lab.text import load_text
from app.ingredients import report as kit
from app.ingredients.call import CallRoleplay, PromptActor, PromptMind
from app.ingredients.observer import SkillObserver
from app.ingredients.persona import load_persona
from app.roleplays.ramesh_angry_caller.mind import MIND_PROMPT, RameshState

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = "One minute, one minute. I lost what I was saying. Say that again?"
ABOUT = "Ramesh, a 63-year-old retired bank manager who called a helpline"

#: Turns after which not asking about safety becomes worth mentioning.
SAFETY_CHECK_BY_TURN = 8
RULES = (
    kit.felt_heard(text="Ramesh felt heard: {n} reflections or validations."),
    kit.open_questions(
        text="{n} open questions gave Ramesh room to say what is really wrong."
    ),
    kit.asked_about_safety(text="You asked Ramesh directly about his safety."),
    kit.advice_too_often(
        text=(
            "Advice came {n} times; every 'try resetting your password' made "
            "Ramesh angrier."
        )
    ),
    kit.judged(
        text=(
            "Telling Ramesh to calm down, or that it is only a website, made him "
            "angrier."
        )
    ),
    kit.mostly_closed(
        text="Mostly closed questions: Ramesh heard a call centre and stayed angry."
    ),
    kit.no_safety_check(
        SAFETY_CHECK_BY_TURN, text="No one asked Ramesh about his safety."
    ),
)


class RameshActor(PromptActor):
    """The standard actor, plus how Ramesh sounds at his current calm."""

    state: RameshState

    def prompt_values(self) -> Dict[str, str]:
        values = super().prompt_values()
        values["how_you_sound"] = self.state.how_he_sounds()
        return values


class RameshAngryCaller(CallRoleplay):
    manifest = RoleplayManifest(
        id="ramesh-angry-caller",
        code="LAB-005",
        version="0.1.0",
        title="Ramesh, angry about the pension portal",
        summary=(
            "Ramesh, 63, a retired bank manager in Chennai, calls angry: the "
            "pension portal has logged him out again, and the helpline is not the "
            "pension office. Rushing him or fixing the portal makes him angrier. "
            "Hearing the anger itself calms him, and as he calms, grief comes up. "
            "He keeps two things back."
        ),
        trains=[
            "validation",
            "reflective_listening",
            "holding_back_advice",
        ],
        languages=["en"],
        cast=[
            CastMember(
                name="Actor",
                role=(
                    "Speaks as Ramesh, clipped, then gruff, then quiet as he calms. "
                    "Sees only what the Mind has unlocked, so no secret slips early."
                ),
                lane="hot",
            ),
            CastMember(
                name="Mind",
                role=(
                    "Judges how each counselor turn landed. Code moves his calm, "
                    "irritation and grief, and unlocks secrets at set calm levels."
                ),
                lane="warm",
            ),
            CastMember(
                name="Skill observer",
                role="Labels each counselor turn against the skills vocabulary.",
                lane="warm",
            ),
            CastMember(
                name="Report",
                role=(
                    "Plain code: the labels and how far Ramesh calmed, as a live "
                    "report."
                ),
                lane="warm",
            ),
        ],
        budgets=Budgets(first_audio_p95_s=2.5, model_calls_per_learner_turn=3),
        ingredients=[
            "ING-001@1.0.0",  # skills vocabulary
            "ING-002@1.1.0",  # skill observer
            "ING-003@1.0.0",  # skills report
            "ING-004@1.0.0",  # persona card
            "ING-005@1.1.0",  # inner state and disclosure gates
            "ING-006@1.1.0",  # character actor
            "ING-009@1.0.0",  # speaking guardrails
            "ING-013@1.0.0",  # synthetic learners
            "ING-026@1.0.0",  # call loop
        ],
    )
    OPENING_LINE = (
        "Hello? Is this the helpline? Good. Listen. That pension portal has logged "
        "me out again. Third time this week, right at the end of the form! Who is "
        "responsible for this nonsense?"
    )
    VOICE = VoiceSpec(gender="male", google_speaker="Charon")
    CHARACTER = "Ramesh"
    START_NOTE = (
        "Ramesh starts irritated: little calm, a lot of irritation, and grief "
        "pushed down under it; two secrets are locked."
    )

    mind: PromptMind
    observer: SkillObserver

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(
            model, log, RameshState(), prompt=MIND_PROMPT, character="Ramesh"
        )

    def create_observer(self, model: Any, log: ActivityLog) -> SkillObserver:
        return SkillObserver(model, log, character="Ramesh", about=ABOUT)

    def create_actor(self, model: Any, log: ActivityLog) -> RameshActor:
        return RameshActor(
            state=self.mind.state,
            model=model,
            log=log,
            name="Ramesh",
            fallback_line=FALLBACK_LINE,
            persona=PERSONA,
            prompt=ACTOR_PROMPT,
        )

    def build_report(self) -> Dict[str, Any]:
        return kit.build_report(
            self.observer.tally,
            self.learner_turns,
            character="Ramesh",
            rules=RULES,
            progress=self.mind.state.progress(),
        )
