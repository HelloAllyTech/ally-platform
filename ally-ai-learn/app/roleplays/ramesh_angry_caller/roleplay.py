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
* **Skill observer** (warm): labels the counselor's behaviours in his focus
  skills, empathy, warmth and genuineness (MS-06) and talking with the person
  (MS-02).
* **Report** (warm, code only): the live report, the counselor's level in
  MS-06 and MS-02, which shows his calm by name.

His test cases are in ``cases.py`` (ING-028).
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
from app.roleplays.ramesh_angry_caller.mind import MIND_PROMPT, RameshState

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = "One minute, one minute. I lost what I was saying. Say that again?"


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
        version="0.4.0",
        title="Ramesh, angry about the pension portal",
        summary=(
            "Ramesh, 63, a retired bank manager in Chennai, calls angry: the "
            "pension portal has logged him out again, and the helpline is not the "
            "pension office. Rushing him or fixing the portal makes him angrier. "
            "Hearing the anger itself calms him, and as he calms, grief comes up. "
            "He keeps two things back."
        ),
        brief=(
            "A 63-year-old retired bank manager in Chennai is calling in the evening, "
            "angry. A neighbour gave him the number, and he thinks it is the helpline "
            "for the pension portal that keeps logging him out."
        ),
        focus=[FocusSkill(skill="MS-06"), FocusSkill(skill="MS-02")],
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
                role=(
                    "Labels each counselor turn with the helpful and unhelpful "
                    "behaviours of empathy (MS-06) and talking with the person "
                    "(MS-02), and the safety question."
                ),
                lane="warm",
            ),
            CastMember(
                name="Report",
                role=(
                    "Plain code: the counselor's level in MS-06 and MS-02, and how "
                    "far Ramesh calmed, as a live report."
                ),
                lane="warm",
            ),
            CastMember(
                name="Coach",
                role=(
                    "Now and then gives the counselor one short note on the focus "
                    "skills. Reads only the brief and the call, never Ramesh's "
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
    ABOUT = "Ramesh, a 63-year-old retired bank manager who called a helpline"
    REPORT_NOTES = {
        "MS-06.U1": "{name} heard his anger called too much, and got angrier.",
        "MS-06.U2": (
            "'It will sort itself out' told {name} nobody was taking him seriously."
        ),
        "MS-06.U3": "To {name}, the big sympathy sounded like a call-centre script.",
        "MS-02.U2": (
            "{name} heard a question with the answer built in, as if he had not "
            "thought of it himself, and snapped."
        ),
        "MS-02.U3": (
            "{name} ran a bank branch for thirty-four years; being told what he "
            "did wrong brought the anger straight back."
        ),
        "MS-02.U4": "{name} felt talked down to, and stopped listening.",
    }

    mind: PromptMind

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(
            model, log, RameshState(), prompt=MIND_PROMPT, character="Ramesh"
        )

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
