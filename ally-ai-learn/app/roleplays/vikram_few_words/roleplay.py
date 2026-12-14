"""Vikram, after the flood: a Roleplay Lab roleplay.

Vikram, 45, runs a hardware shop in Patna that his late father built. The
monsoon flood ruined his stock and the insurance claim was rejected. His wife
dialled the helpline and put the phone in his hand. He answers in very few
words. Five agents, two lanes, on the call loop (ING-026):

* **Actor** (hot): speaks as Vikram, from what his mind has unlocked.
* **Mind** (warm): how each counselor turn landed; code moves his openness,
  stress and shame and opens his two secrets.
* **Skill observer** (warm): labels the counselor's skills.
* **Reply length** (warm, code only): how long he speaks, set from his
  openness: a few words, one or two short sentences, or up to three, slowly.
* **Report** (warm, code only): the live skills report.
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
from app.roleplays.vikram_few_words.mind import MIND_PROMPT, SECRETS, VikramState

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = "Hmm? Didn't hear. Say again."
ABOUT = "Vikram, a 45-year-old hardware shop owner in Patna who called a helpline"

#: How long Vikram speaks, by band of openness. The speaking rules (ING-009)
#: allow one to three short sentences, so even the most he says stays in them.
REPLY_LENGTHS: Dict[str, str] = {
    "low": (
        "Only a few words, like a shrug: 'Hmm.' 'It's okay.' 'What to say.' "
        "One short sentence at most. Do not explain or add details."
    ),
    "middle": (
        "One or two short sentences. Answer what was asked, and now and then "
        "add one small detail, but stop early."
    ),
    "high": (
        "Up to three short sentences, spoken slowly. Take your time; you can "
        "trail off with '...' and come back to it."
    ),
}


def reply_length(openness: float) -> str:
    """How long Vikram speaks: the more open he is, the more he says. The bands
    begin where his secrets open."""
    if openness < SECRETS[0].unlocks_at:
        return REPLY_LENGTHS["low"]
    if openness < SECRETS[1].unlocks_at:
        return REPLY_LENGTHS["middle"]
    return REPLY_LENGTHS["high"]


class VikramActor(PromptActor):
    """The standard actor, told how long to speak (``{{reply_length}}``)."""

    state: VikramState

    def prompt_values(self) -> Dict[str, str]:
        values = super().prompt_values()
        values["reply_length"] = reply_length(self.state.openness)
        return values


#: Turns after which not asking about safety becomes worth mentioning.
SAFETY_CHECK_BY_TURN = 8
RULES = (
    kit.felt_heard(),
    kit.open_questions(
        text="{n} open questions gave Vikram room to answer in his own time."
    ),
    kit.asked_about_safety(text="You asked Vikram directly about his safety."),
    kit.advice_too_often(
        text=(
            "Advice came {n} times; Vikram heard it as one more person telling him "
            "what he should have done."
        )
    ),
    kit.judged(text="Judging or minimising made Vikram feel smaller."),
    kit.mostly_closed(
        text="Mostly closed questions: Vikram said 'hmm' and 'okay', and little else."
    ),
    kit.no_safety_check(
        SAFETY_CHECK_BY_TURN, text="No one asked Vikram about his safety."
    ),
)


class VikramFewWords(CallRoleplay):
    manifest = RoleplayManifest(
        id="vikram-few-words",
        code="LAB-009",
        version="0.1.0",
        title="Vikram, after the flood took his shop's stock",
        summary=(
            "Vikram, 45, runs a hardware shop in Patna that his late father built. "
            "The monsoon flood ruined his stock and the insurance claim was "
            "rejected. His wife made him call. He answers in very few words, opens "
            "slowly, and says more only as he feels able to; he keeps two things "
            "back."
        ),
        trains=[
            "open_questions",
            "validation",
            "reflective_listening",
            "safety_check",
        ],
        languages=["en"],
        cast=[
            CastMember(
                name="Actor",
                role=(
                    "Speaks as Vikram. Sees only what the Mind has unlocked, so it "
                    "cannot let a secret slip early."
                ),
                lane="hot",
            ),
            CastMember(
                name="Mind",
                role=(
                    "Judges how each counselor turn landed. Code moves his "
                    "openness, stress and shame, and unlocks secrets at set "
                    "openness levels."
                ),
                lane="warm",
            ),
            CastMember(
                name="Skill observer",
                role="Labels each counselor turn against the skills vocabulary.",
                lane="warm",
            ),
            CastMember(
                name="Reply length",
                role=(
                    "Plain code: sets how long Vikram speaks from his openness: a "
                    "few words, one or two sentences, or up to three, slowly."
                ),
                lane="warm",
            ),
            CastMember(
                name="Report",
                role="Plain code: the labels and Vikram's progress as a live report.",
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
    OPENING_LINE = "Hello. Yes. My wife said to call. So... I called."
    VOICE = VoiceSpec(gender="male", google_speaker="Algenib")
    CHARACTER = "Vikram"
    START_NOTE = (
        "Vikram starts closed and says very little; he is stressed and ashamed, "
        "and two secrets are locked."
    )

    mind: PromptMind
    observer: SkillObserver

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(
            model, log, VikramState(), prompt=MIND_PROMPT, character="Vikram"
        )

    def create_observer(self, model: Any, log: ActivityLog) -> SkillObserver:
        return SkillObserver(model, log, character="Vikram", about=ABOUT)

    def create_actor(self, model: Any, log: ActivityLog) -> VikramActor:
        return VikramActor(
            state=self.mind.state,
            model=model,
            log=log,
            name="Vikram",
            fallback_line=FALLBACK_LINE,
            persona=PERSONA,
            prompt=ACTOR_PROMPT,
        )

    def build_report(self) -> Dict[str, Any]:
        return kit.build_report(
            self.observer.tally,
            self.learner_turns,
            character="Vikram",
            rules=RULES,
            progress=self.mind.state.progress(),
        )
