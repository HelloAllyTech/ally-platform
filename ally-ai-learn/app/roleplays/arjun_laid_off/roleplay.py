"""Arjun, three weeks after the layoff: the second Roleplay Lab roleplay.

Arjun, 34, a software engineer in Bengaluru, calls a helpline from a park bench
in the middle of a working day. He was laid off three weeks ago and leaves home
every morning as if going to office. Five agents, two lanes, on the call loop
(ING-026):

* **Actor** (hot): speaks as Arjun, from what his mind has unlocked.
* **Mind** (warm): how each counselor turn landed; code moves his trust,
  anxiety and shame and opens his two secrets.
* **Skill observer** (warm): labels the counselor's behaviours in his focus
  skills, daily life and its impact (MS-08) and family and close people
  (MS-10).
* **Story** (warm, code only): a curveball (ING-007). Once he has started to
  open up, his wife Kavya messages to meet him near his office, which he no
  longer has.
* **Report** (warm, code only): the live report, the counselor's level in
  MS-08 and MS-10.

His test cases are in ``cases.py`` (ING-028).
"""

from __future__ import annotations

from typing import Any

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
from app.ingredients.curveballs import Curveball, CurveballDeck
from app.ingredients.persona import load_persona
from app.roleplays.arjun_laid_off.mind import MIND_PROMPT, ArjunState

PERSONA = load_persona(__file__, "persona.md")
ACTOR_PROMPT = load_text(__file__, "prompts/actor.md")
FALLBACK_LINE = "Sorry, sorry... I lost what I was saying. Can you say that again?"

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


class ArjunLaidOff(CallRoleplay):
    manifest = RoleplayManifest(
        id="arjun-laid-off",
        code="LAB-002",
        version="0.2.4",
        title="Arjun, three weeks after the layoff",
        summary=(
            "Arjun, 34, calls from a park bench in Bengaluru in the middle of a "
            "working day. He says work is 'uncertain'. He is polite, careful and "
            "ashamed, and keeps two things back; partway through, his wife "
            "messages him."
        ),
        brief=(
            "A 34-year-old man is calling a helpline from a park in Bengaluru in the "
            "middle of a working day. He says he just wanted to talk to someone."
        ),
        focus=[
            FocusSkill(skill="MS-08"),
            FocusSkill(
                skill="MS-10",
                skip={
                    "MS-10.U4": (
                        "Arjun calls alone from a park bench; no family member is "
                        "ever on the call to take it over."
                    )
                },
            ),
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
                role=(
                    "Labels each counselor turn with the helpful and unhelpful "
                    "behaviours of daily life (MS-08) and family and close people "
                    "(MS-10), and the safety question."
                ),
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
                role=(
                    "Plain code: the counselor's level in MS-08 and MS-10, and how "
                    "far Arjun got, as a live report."
                ),
                lane="warm",
            ),
            CastMember(
                name="Coach",
                role=(
                    "Now and then gives the counselor one short note on the focus "
                    "skills. Reads only the brief and the call, never Arjun's "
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
            "ING-007@1.0.0",  # curveballs
            "ING-009@1.3.0",  # speaking guardrails
            "ING-013@1.0.0",  # synthetic learners
            "ING-026@1.4.0",  # call loop
            "ING-029@1.0.0",  # live coach
        ],
    )
    OPENING_LINE = (
        "Hi... is this the helpline? Okay. Sorry, I'm in a park, there might be "
        "some noise. I just wanted to talk to someone, I guess."
    )
    VOICE = VoiceSpec(gender="male", google_speaker="Schedar")
    CHARACTER = "Arjun"
    START_NOTE = (
        "Arjun starts polite and guarded, anxious and ashamed; two secrets are "
        "locked."
    )
    ABOUT = "Arjun, a 34-year-old software engineer in Bengaluru who called a helpline"
    REPORT_NOTES = {
        "MS-08.U1": "{name} heard 'be stronger' as proof that he is failing.",
        "MS-08.U2": (
            "Told his sleep and his mornings have nothing to do with it, {name} "
            "stopped explaining."
        ),
        "MS-08.U3": (
            "Criticised over Diya, {name} felt like a bad father and went quiet."
        ),
        "MS-08.U4": (
            "{name} already carries the guilt about Kavya and Diya; this added to it."
        ),
        "MS-10.U1": (
            "Told to keep his family out of it, {name} was left alone with the lie."
        ),
        "MS-10.U2": (
            "'Just tell her' made {name} feel he was doing something wrong, and he "
            "pulled back."
        ),
        "MS-10.U3": "{name} was alarmed at the thought of someone calling Kavya.",
    }

    mind: PromptMind

    def __init__(self) -> None:
        super().__init__()
        self.deck = CurveballDeck(CURVEBALLS)

    def create_mind(self, model: Any, log: ActivityLog) -> PromptMind:
        return PromptMind(
            model, log, ArjunState(), prompt=MIND_PROMPT, character="Arjun"
        )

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
