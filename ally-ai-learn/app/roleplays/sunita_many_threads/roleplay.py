"""Sunita, many threads at once: a Roleplay Lab roleplay.

Sunita, 44, a Hindi teacher at a government school in Jaipur, calls a helpline
late at night and talks about everything at once. Five agents, two lanes, on
the call loop (ING-026):

* **Actor** (hot): speaks as Sunita, from what her mind has unlocked.
* **Mind** (warm): how each counselor turn landed; code moves her focus,
  overwhelm and sadness and opens her two secrets as she focuses.
* **Skill observer** (warm): labels the counselor's behaviours in her focus
  skill, talking with the person (MS-02): summing up and checking what was
  understood matter most with her many threads.
* **Ramble** (warm, code only): from her focus, tells the actor how much to
  jump between topics: two at once and the first left unfinished, then one
  with a side road, then the one thing that matters, with silences.
* **Report** (warm, code only): the live report, the counselor's level in
  MS-02.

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
from app.roleplays.sunita_many_threads.mind import MIND_PROMPT, SECRETS, SunitaState

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = "Sorry, sorry, I lost my thread. What were you saying?"

#: How she talks while her focus is low, in the middle, and high.
SCATTERED = (
    "You are scattered. In every reply, jump between at least two of your topics "
    "(the inspection, Mahesh's sugar, the drilling next door, Riya's packing), "
    "and leave the first one unfinished: start it, then 'and on top of that...', "
    "and you are on the next. If the counselor has just picked out one of them, "
    "start with that one and stay on it a little longer before the next slips in."
)
SLOWING_DOWN = (
    "You are slowing down. Stay mostly on one topic, with one small side road "
    "('...anyway, the drilling, leave it'), then come back to it."
)
FOCUSED = (
    "You are focused. Stay with the one thing that matters to you now. Speak "
    "slowly, in short sentences, and let silences happen; you don't need to fill "
    "them."
)


def ramble(focus: float) -> str:
    """How much she jumps between topics, from her focus: the bands are the
    stages, which begin at the secrets' levels."""
    if focus < SECRETS[0].unlocks_at:
        return SCATTERED
    if focus < SECRETS[1].unlocks_at:
        return SLOWING_DOWN
    return FOCUSED


class SunitaActor(PromptActor):
    """The standard actor, told how much Sunita rambles right now."""

    def prompt_values(self) -> Dict[str, str]:
        values = super().prompt_values()
        values["ramble"] = ramble(self.state.gate_level)  # her focus
        return values


class SunitaManyThreads(CallRoleplay):
    manifest = RoleplayManifest(
        id="sunita-many-threads",
        code="LAB-008",
        version="0.2.4",
        title="Sunita, many threads at once",
        summary=(
            "Sunita, 44, a Hindi teacher in Jaipur, calls late at night and talks "
            "about everything at once: the school inspection, her husband's sugar, "
            "the neighbour's drilling, her daughter's packing. She slows down only "
            "when the counselor picks out one thread and stays with it, and keeps "
            "two things back."
        ),
        brief=(
            "A 44-year-old schoolteacher in Jaipur is calling a helpline for teachers "
            "late on a weeknight. She couldn't sleep, and a lot is on her mind."
        ),
        focus=[FocusSkill(skill="MS-02")],
        languages=["en"],
        cast=[
            CastMember(
                name="Actor",
                role=(
                    "Speaks as Sunita. Sees only what the Mind has unlocked, so it "
                    "cannot let a secret slip early."
                ),
                lane="hot",
            ),
            CastMember(
                name="Mind",
                role=(
                    "Judges how each counselor turn landed. Code moves her focus, "
                    "overwhelm and sadness, and unlocks secrets at set focus levels."
                ),
                lane="warm",
            ),
            CastMember(
                name="Skill observer",
                role=(
                    "Labels each counselor turn with the helpful and unhelpful "
                    "behaviours of talking with the person (MS-02), and the "
                    "safety question."
                ),
                lane="warm",
            ),
            CastMember(
                name="Ramble",
                role=(
                    "Plain code: from her focus, tells the Actor how much Sunita "
                    "jumps between topics: two at once, then one with a side road, "
                    "then one thing, with silences."
                ),
                lane="warm",
            ),
            CastMember(
                name="Report",
                role=(
                    "Plain code: the counselor's level in MS-02, and how far "
                    "Sunita got, as a live report."
                ),
                lane="warm",
            ),
            CastMember(
                name="Coach",
                role=(
                    "Now and then gives the counselor one short note on the focus "
                    "skills. Reads only the brief and the call, never Sunita's "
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
        "Hello? Is this the helpline? Sorry, it's so late. I couldn't sleep, there "
        "is the inspection on Friday, and my husband's sugar, and the packing... "
        "see, I'm already going here and there."
    )
    VOICE = VoiceSpec(gender="female", google_speaker="Sulafat")
    CHARACTER = "Sunita"
    START_NOTE = (
        "Sunita starts scattered and overwhelmed, jumping between topics; two "
        "secrets are locked."
    )
    ABOUT = "Sunita, a 44-year-old teacher who called a helpline late at night"
    REPORT_NOTES = {
        "MS-02.U2": (
            "A question with the answer built in added one more thing to {name}'s "
            "pile, and she jumped to the next worry."
        ),
        "MS-02.U3": "{name} heard blame, said sorry, and talked faster.",
        "MS-02.U4": "{name} did not follow those words, and went back to her list.",
    }

    mind: PromptMind

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(
            model, log, SunitaState(), prompt=MIND_PROMPT, character="Sunita"
        )

    def create_actor(self, model: Any, log: ActivityLog) -> SunitaActor:
        return SunitaActor(
            state=self.mind.state,
            model=model,
            log=log,
            name="Sunita",
            fallback_line=FALLBACK_LINE,
            persona=PERSONA,
            prompt=ACTOR_PROMPT,
        )
