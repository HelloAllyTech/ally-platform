"""Lakshmi, who wants to be told what to do: a Roleplay Lab roleplay.

Lakshmi, 38, a nurse and single mother in Kochi, calls a helpline because her
son Aditya, 15, has stopped talking to her. She opens with "Just tell me what
to do." Five agents, two lanes, on the call loop (ING-026):

* **Actor** (hot): speaks as Lakshmi, from what her mind has unlocked.
* **Mind** (warm): how each counselor turn landed; code moves her trust,
  urgency and fear and opens her two secrets.
* **Skill observer** (warm): labels the counselor's behaviours in her focus
  skills, asking for feedback on suggestions (MS-15) and setting goals
  together (MS-11).
* **Pressure** (warm, code only): how hard she pushes for an answer, set from
  her urgency: she demands one, asks now and then, or thinks aloud.
* **Report** (warm, code only): the live report, the counselor's level in
  MS-15 and MS-11.

Her test cases are in ``cases.py`` (ING-028).
"""

from __future__ import annotations

from typing import Any, Dict

from app.core.roleplay_lab.activity import ActivityLog
from app.core.roleplay_lab.contract import (
    Budgets,
    CastMember,
    FocusSkill,
    RoleplayManifest,
)
from app.core.roleplay_lab.speech import VoiceSpec
from app.core.roleplay_lab.text import load_text
from app.ingredients.call import CallRoleplay, PromptActor, PromptMind
from app.ingredients.persona import load_persona
from app.roleplays.lakshmi_just_tell_me.mind import MIND_PROMPT, LakshmiState

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = "Sorry, what? I didn't catch that. Can you say it again?"

#: Above this urgency she pushes hard; above ``PRESSURE_EASES_AT`` she still
#: asks now and then; at or below it she thinks aloud.
PRESSURE_HIGH_ABOVE = 0.65
PRESSURE_EASES_AT = 0.35
#: How hard Lakshmi pushes the counselor for an answer, by band of urgency.
PRESSURES: Dict[str, str] = {
    "high": (
        "You push hard for an answer. Ask the counselor directly what you should "
        "do, answer their questions quickly, and come back to it: 'But what "
        "should I do?'"
    ),
    "middle": (
        "You push less now. Now and then you still ask what you should do, but "
        "not in every reply, even if you did before: most of your replies end "
        "without a question. You listen to the answer, answer the counselor's "
        "questions properly, and say more about Aditya and about yourself."
    ),
    "low": (
        "You are not pushing for an answer now, and you don't ask the counselor "
        "what to do. You think aloud, slowly, about Aditya and about yourself: how "
        "tired you are, how alone you have been with this."
    ),
}


def pressure(urgency: float) -> str:
    """How hard Lakshmi pushes for an answer: the more urgent she feels, the
    harder she presses."""
    if urgency > PRESSURE_HIGH_ABOVE:
        return PRESSURES["high"]
    if urgency > PRESSURE_EASES_AT:
        return PRESSURES["middle"]
    return PRESSURES["low"]


class LakshmiActor(PromptActor):
    """The standard actor, told how hard to push (``{{pressure}}``)."""

    state: LakshmiState

    def prompt_values(self) -> Dict[str, str]:
        values = super().prompt_values()
        values["pressure"] = pressure(self.state.urgency)
        return values


class LakshmiJustTellMe(CallRoleplay):
    manifest = RoleplayManifest(
        id="lakshmi-just-tell-me",
        code="LAB-010",
        version="0.5.0",
        title="Lakshmi, who wants to be told what to do",
        summary=(
            "Lakshmi, 38, a nurse and single mother in Kochi, calls because her son "
            "Aditya, 15, has stopped talking to her. She opens with 'Just tell me "
            "what to do' and keeps pushing for an answer. Advice eases her for a "
            "moment but costs her trust; she keeps two things back."
        ),
        brief=(
            "A 38-year-old nurse in Kochi is calling a helpline late at night, just "
            "home from her shift. Her 15-year-old son has stopped talking to her, and "
            "she wants to know what to do."
        ),
        focus=[FocusSkill(skill="MS-15"), FocusSkill(skill="MS-11")],
        languages=["en"],
        cast=[
            CastMember(
                name="Actor",
                role=(
                    "Speaks as Lakshmi. Sees only what the Mind has unlocked, so it "
                    "cannot let a secret slip early."
                ),
                lane="hot",
            ),
            CastMember(
                name="Mind",
                role=(
                    "Judges how each counselor turn landed. Code moves her trust, "
                    "urgency and fear, and unlocks secrets at set trust levels."
                ),
                lane="warm",
            ),
            CastMember(
                name="Skill observer",
                role=(
                    "Labels each counselor turn with the helpful and unhelpful "
                    "behaviours of asking for feedback (MS-15) and setting goals "
                    "(MS-11), and the safety question."
                ),
                lane="warm",
            ),
            CastMember(
                name="Pressure",
                role=(
                    "Plain code: sets how hard Lakshmi pushes for an answer from her "
                    "urgency: she demands one, asks now and then, or thinks aloud."
                ),
                lane="warm",
            ),
            CastMember(
                name="Report",
                role=(
                    "Plain code: the counselor's level in MS-15 and MS-11, and how "
                    "far Lakshmi got, as a live report."
                ),
                lane="warm",
            ),
            CastMember(
                name="Coach",
                role=(
                    "Now and then gives the counselor one short note on the focus "
                    "skills. Reads only the brief and the call, never Lakshmi's "
                    "persona or secrets."
                ),
                lane="warm",
            ),
        ],
        budgets=Budgets(
            first_audio_p95_s=2.5,
            model_calls_per_learner_turn=4,
            cost_per_minute_usd=0.055,
        ),
        ingredients=[
            "ING-001@2.3.0",  # micro skills
            "ING-002@2.4.0",  # skill observer
            "ING-003@2.0.0",  # skills report
            "ING-004@1.1.0",  # persona card
            "ING-005@1.1.0",  # inner state and disclosure gates
            "ING-006@1.3.0",  # character actor
            "ING-009@1.3.0",  # speaking guardrails
            "ING-013@1.0.0",  # synthetic learners
            "ING-026@1.4.0",  # call loop
            "ING-029@1.0.0",  # live coach
        ],
    )
    OPENING_LINE = (
        "Hello? Yes, it's about my son. Just tell me what to do. Please. You "
        "people must know."
    )
    VOICE = VoiceSpec(gender="female", google_speaker="Pulcherrima")
    CHARACTER = "Lakshmi"
    START_NOTE = (
        "Lakshmi starts urgent, pushing for an answer; she is frightened and wary, "
        "and two secrets are locked."
    )
    ABOUT = "Lakshmi, a 38-year-old nurse and single mother who called a helpline"
    REPORT_NOTES = {
        "MS-15.U1": (
            "'Yes, but I tried that': {name} had tried it already, and trusted "
            "the call a little less."
        ),
        "MS-15.U2": (
            "That suggestion frightened {name}: it could push Aditya further away."
        ),
        "MS-11.U1": (
            "{name} heard that what she wants for Aditya cannot happen, and was "
            "more frightened."
        ),
        "MS-11.U2": (
            "{name} could not see how that promise could be kept: Aditya will not "
            "even open his door."
        ),
        "MS-11.U3": (
            "{name} was handed a goal that was not hers, and had tried it already."
        ),
    }

    mind: PromptMind

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(
            model, log, LakshmiState(), prompt=MIND_PROMPT, character="Lakshmi"
        )

    def create_actor(self, model: Any, log: ActivityLog) -> LakshmiActor:
        return LakshmiActor(
            state=self.mind.state,
            model=model,
            log=log,
            name="Lakshmi",
            fallback_line=FALLBACK_LINE,
            persona=PERSONA,
            prompt=ACTOR_PROMPT,
        )
