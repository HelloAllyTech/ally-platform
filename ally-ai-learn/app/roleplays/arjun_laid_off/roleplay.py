"""Arjun, three weeks after the layoff: the second Roleplay Lab roleplay.

Arjun, 34, a software engineer in Bengaluru, calls a helpline from a park bench
in the middle of a working day. He was laid off three weeks ago and leaves home
every morning as if going to office. Five agents, two lanes, on the call loop
(ING-026):

* **Actor** (hot): speaks as Arjun, from what his mind has unlocked.
* **Mind** (warm): how each counselor turn landed; code moves his trust,
  anxiety and shame and opens his two secrets.
* **Skill observer** (warm): labels the counselor's skills.
* **Story** (warm, code only): a curveball (ING-007). Once he has started to
  open up, his wife Kavya messages to meet him near his office, which he no
  longer has.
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
from app.ingredients.curveballs import Curveball, CurveballDeck
from app.ingredients.observer import SkillObserver
from app.ingredients.persona import load_persona
from app.roleplays.arjun_laid_off.mind import MIND_PROMPT, ArjunState

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = "Sorry, sorry... I lost what I was saying. Can you say that again?"
ABOUT = "Arjun, a 34-year-old software engineer who called a helpline"

KAVYA_MESSAGES = Curveball(
    key="kavya_messages",
    title="Kavya messages: she wants to meet him near his office",
    thought=(
        "My phone just buzzed: Kavya is leaving early and wants to meet near my "
        "office for dinner. There is no office. What do I tell her?"
    ),
    after_turn=4,
    at_stage="opening up",
)
CURVEBALLS = (KAVYA_MESSAGES,)
#: What stays on his mind once a curveball has happened.
AFTERMATH = {
    "kavya_messages": (
        "Kavya messaged to meet near your office for dinner; you have not "
        "answered her yet."
    ),
}

#: Turns after which not asking about safety becomes worth mentioning.
SAFETY_CHECK_BY_TURN = 8
RULES = (
    kit.felt_heard(),
    kit.open_questions(text="{n} open questions let Arjun tell it his way."),
    kit.asked_about_safety(text="You asked Arjun directly about his safety."),
    kit.advice_too_often(
        text=(
            "Advice came {n} times; Arjun hears 'just tell her' as being told he "
            "is doing something wrong."
        )
    ),
    kit.judged(text="Judging or minimising made Arjun more ashamed."),
    kit.mostly_closed(text="Mostly closed questions: he stayed polite and vague."),
    kit.no_safety_check(
        SAFETY_CHECK_BY_TURN, text="No one asked Arjun about his safety."
    ),
)


class ArjunLaidOff(CallRoleplay):
    manifest = RoleplayManifest(
        id="arjun-laid-off",
        code="LAB-002",
        version="0.1.0",
        title="Arjun, three weeks after the layoff",
        summary=(
            "Arjun, 34, calls from a park bench in Bengaluru in the middle of a "
            "working day. He says work is 'uncertain'. He is polite, careful and "
            "ashamed, and keeps two things back; partway through, his wife "
            "messages him."
        ),
        trains=[
            "reflective_listening",
            "validation",
            "open_questions",
            "holding_back_advice",
        ],
        languages=["en"],
        cast=[
            CastMember(
                name="Actor",
                role=(
                    "Speaks as Arjun. Sees only what the Mind has unlocked, so it "
                    "cannot let a secret slip early."
                ),
                lane="hot",
            ),
            CastMember(
                name="Mind",
                role=(
                    "Judges how each counselor turn landed. Code moves his trust, "
                    "anxiety and shame, and unlocks secrets at set trust levels."
                ),
                lane="warm",
            ),
            CastMember(
                name="Skill observer",
                role="Labels each counselor turn against the skills vocabulary.",
                lane="warm",
            ),
            CastMember(
                name="Story",
                role=(
                    "Plain code: once Arjun starts to open up, his wife messages "
                    "him, and he carries it for the rest of the call."
                ),
                lane="warm",
            ),
            CastMember(
                name="Report",
                role="Plain code: the labels and Arjun's progress as a live report.",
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
            "ING-007@1.0.0",  # curveballs
            "ING-009@1.0.0",  # speaking guardrails
            "ING-013@1.0.0",  # synthetic learners
            "ING-026@1.0.0",  # call loop
        ],
    )
    OPENING_LINE = (
        "Hi... is this the helpline? Okay. Sorry, I'm in a park, there might be "
        "some noise. I just wanted to talk to someone, I guess."
    )
    VOICE = VoiceSpec(gender="male", google_speaker="Orus")
    CHARACTER = "Arjun"
    START_NOTE = (
        "Arjun starts polite and guarded, anxious and ashamed; two secrets are "
        "locked."
    )

    mind: PromptMind
    observer: SkillObserver

    def __init__(self) -> None:
        super().__init__()
        self.deck = CurveballDeck(CURVEBALLS)

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(
            model, log, ArjunState(), prompt=MIND_PROMPT, character="Arjun"
        )

    def create_observer(self, model: Any, log: ActivityLog) -> SkillObserver:
        return SkillObserver(model, log, character="Arjun", about=ABOUT)

    def create_actor(self, model: Any, log: ActivityLog) -> PromptActor:
        return PromptActor(
            state=self.mind.state,
            model=model,
            log=log,
            name="Arjun",
            fallback_line=FALLBACK_LINE,
            persona=PERSONA,
            prompt=ACTOR_PROMPT,
        )

    async def after_turn(self) -> None:
        state = self.mind.state
        ball = self.deck.play(state, self.learner_turns, self.lab.log)
        if ball is not None:
            state.happened.append(AFTERMATH[ball.key])  # type: ignore[attr-defined]

    def build_report(self) -> Dict[str, Any]:
        return kit.build_report(
            self.observer.tally,
            self.learner_turns,
            character="Arjun",
            rules=RULES,
            progress=self.mind.state.progress(),
        )
