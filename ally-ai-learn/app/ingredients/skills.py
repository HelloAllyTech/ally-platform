"""ING-001 Micro skills: the one library of counselling skills roleplays train.

Every roleplay exists to practise one or more **micro skills** (its manifest's
``focus``). A micro skill is a small, teachable part of helping someone, with
behaviours a trainer can point to in a conversation:

* **unhelpful** behaviours, which can hurt the person or the relationship;
* **basic** helping behaviours, which every counselor should show;
* **advanced** helping behaviours, which build on the basic ones.

The fifteen skills follow the structure of the WHO's ENACT competency tool
(Kohrt et al., 2015; WHO EQUIP, 2021): the same competencies, in-person and
remote, and the same four levels. Every word here is Ally's own; each skill
names the ENACT competency it rests on (``source``). Ally's training team
reviews this library; a roleplay may add behaviours of its own to a skill it
focuses on (``extra_behaviours`` in its manifest), never change these.

A behaviour belongs to the settings it can happen in (in person, on video, on
the phone), and says whether it can be seen in a transcript at all (``in_text``:
a nod or a silence cannot). A skill's **level** in a session is worked out in
code (:func:`level`), as ENACT scores it: any unhelpful behaviour is level 1;
otherwise every basic behaviour is level 3, and every basic one plus any
advanced one is level 4; anything less is level 2.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import (
    Any,
    Collection,
    Dict,
    FrozenSet,
    List,
    Literal,
    Optional,
    Sequence,
    Tuple,
)

Setting = Literal["in_person", "video", "phone"]
Kind = Literal["unhelpful", "basic", "advanced"]

SETTINGS: Tuple[str, ...] = ("in_person", "video", "phone")
EVERYWHERE: FrozenSet[str] = frozenset(SETTINGS)
FACE_TO_FACE: FrozenSet[str] = frozenset({"in_person", "video"})
REMOTE: FrozenSet[str] = frozenset({"video", "phone"})
IN_PERSON: FrozenSet[str] = frozenset({"in_person"})
SETTING_NAMES: Dict[str, str] = {
    "in_person": "In person",
    "video": "On video",
    "phone": "On the phone",
}
KINDS: Tuple[str, ...] = ("unhelpful", "basic", "advanced")

#: A micro skill's code: ``MS-`` and two digits. A behaviour's id adds its kind
#: and number: ``MS-02.U1`` (unhelpful), ``MS-02.B1`` (basic), ``MS-02.A1``
#: (advanced). A roleplay's own behaviours are ``LAB-009-X1``.
SKILL_CODE_PATTERN = r"^MS-\d{2}$"
BEHAVIOUR_ID_PATTERN = r"^MS-\d{2}\.[UBA]\d+$"
EXTRA_ID_PATTERN = r"^LAB-\d{3}-X\d+$"

LEVELS: Dict[int, str] = {
    1: "Unhelpful",
    2: "Some basic skills",
    3: "All basic skills",
    4: "Basic and advanced skills",
}
LEVEL_MEANINGS: Dict[int, str] = {
    1: "At least one unhelpful or potentially harmful behaviour.",
    2: "No unhelpful behaviour, but not every basic helping behaviour.",
    3: "Every basic helping behaviour.",
    4: "Every basic helping behaviour, and at least one advanced one.",
}

#: Turns after which a behaviour that never happened ("never asks about
#: self-harm") counts as shown, in the live report.
OMISSION_BY_TURN = 8


@dataclass(frozen=True)
class SkillBehaviour:
    id: str
    kind: Kind
    #: What the counselor does, in a few plain words.
    text: str
    #: A line that would show it, in Ally's words. Optional.
    example: str = ""
    settings: FrozenSet[str] = EVERYWHERE
    #: Whether it can be seen in a transcript (a nod or a silence cannot).
    in_text: bool = True
    #: For "never does X": the id of X. It counts as shown when X never
    #: happened by the end of the call (or by ``OMISSION_BY_TURN``).
    omission_of: Optional[str] = None
    #: The skill a roleplay's own behaviour (``LAB-009-X1``) belongs to; the
    #: library's behaviours take it from their id.
    of_skill: str = ""

    @property
    def skill(self) -> str:
        return self.of_skill or self.id.split(".")[0]


@dataclass(frozen=True)
class MicroSkill:
    code: str
    key: str
    name: str
    #: What the skill is, for a trainer.
    definition: str
    #: The ENACT competency it rests on.
    source: str
    #: How a caller can give the counselor the chance to show it: what a
    #: roleplay's character says or does. Ally's words, for test-case writers.
    occasion: str
    behaviours: Tuple[SkillBehaviour, ...]

    def applies(self, setting: str) -> Tuple[SkillBehaviour, ...]:
        """The behaviours that can happen in ``setting``."""
        return tuple(b for b in self.behaviours if setting in b.settings)

    def assessable(
        self, setting: str, skip: Collection[str] = ()
    ) -> Tuple[SkillBehaviour, ...]:
        """The behaviours a roleplay in ``setting`` can see in a transcript,
        less the ones it says cannot happen in its story (``skip``)."""
        return tuple(b for b in self.applies(setting) if b.in_text and b.id not in skip)


def _b(
    id: str,
    text: str,
    example: str = "",
    *,
    settings: FrozenSet[str] = EVERYWHERE,
    in_text: bool = True,
    omission_of: Optional[str] = None,
) -> SkillBehaviour:
    kind: Kind = {"U": "unhelpful", "B": "basic", "A": "advanced"}[
        id.split(".")[1][0]
    ]  # type: ignore[assignment]
    return SkillBehaviour(
        id=id,
        kind=kind,
        text=text,
        example=example,
        settings=settings,
        in_text=in_text,
        omission_of=omission_of,
    )


MICRO_SKILLS: Tuple[MicroSkill, ...] = (
    MicroSkill(
        code="MS-01",
        key="listening_presence",
        name="Listening presence",
        definition=(
            "Showing, without words, that you are fully with the person: your "
            "attention, your manner, your silences and small sounds."
        ),
        source="ENACT 1, non-verbal communication",
        occasion=(
            "The caller pauses, sounds low or worried, or goes quiet for a while."
        ),
        behaviours=(
            _b("MS-01.U1", "Does other things during the conversation", in_text=False),
            _b("MS-01.U2", "Laughs at the person or their problem"),
            _b(
                "MS-01.U3",
                "Shows expressions or gestures that do not fit what the person says",
                settings=FACE_TO_FACE,
                in_text=False,
            ),
            _b(
                "MS-01.U4",
                "Touches the person in a way that is not appropriate",
                settings=IN_PERSON,
                in_text=False,
            ),
            _b(
                "MS-01.U5",
                "Leaves alerts, pop-ups or background noise running",
                settings=REMOTE,
                in_text=False,
            ),
            _b(
                "MS-01.B1",
                "Lets silences be, without rushing to fill them",
                in_text=False,
            ),
            _b(
                "MS-01.B2",
                "Keeps comfortable eye contact (on video, looks toward the camera)",
                settings=FACE_TO_FACE,
                in_text=False,
            ),
            _b(
                "MS-01.B3",
                "Sits openly, turned toward the person",
                settings=IN_PERSON,
                in_text=False,
            ),
            _b(
                "MS-01.B4",
                "Keeps up small signs of listening: nods, 'mm', 'I see'",
                in_text=False,
            ),
            _b(
                "MS-01.B5",
                "Can be seen clearly: good light, face in the picture",
                settings=frozenset({"video"}),
                in_text=False,
            ),
            _b(
                "MS-01.A1",
                "Lets their manner follow what the person is saying and feeling",
                settings=FACE_TO_FACE,
                in_text=False,
            ),
            _b(
                "MS-01.A2",
                "Checks the person can hear them clearly, and "
                "helps with the connection",
                "Before we go on, is my voice coming through clearly at your end?",
                settings=REMOTE,
            ),
            _b(
                "MS-01.A3",
                "Agrees what to do if the call drops",
                "If we get cut off, I'll ring you back on this number straight away.",
                settings=REMOTE,
            ),
        ),
    ),
    MicroSkill(
        code="MS-02",
        key="verbal_communication",
        name="Talking with the person",
        definition=(
            "Asking and answering in ways that help the person tell their story in "
            "their own words, at their own pace."
        ),
        source="ENACT 2, verbal communication",
        occasion=(
            "The caller answers a closed question in a word or two, and says more "
            "when the question leaves room."
        ),
        behaviours=(
            _b("MS-02.U1", "Interrupts the person", in_text=False),
            _b(
                "MS-02.U2",
                "Asks leading or closed questions that steer to an answer",
                "But it's not really that bad, is it?",
            ),
            _b(
                "MS-02.U3",
                "Corrects the person or blames them",
                "That's not what you meant; you should have told him straight.",
            ),
            _b(
                "MS-02.U4",
                "Uses words that do not suit the person's age or culture",
            ),
            _b(
                "MS-02.B1",
                "Asks open questions",
                "What has the last week been like for you?",
            ),
            _b(
                "MS-02.B2",
                "Sums up or puts what the person said in other words",
                "So since the shop flooded, nothing has felt steady.",
            ),
            _b(
                "MS-02.B3",
                "Lets the person finish before answering",
                in_text=False,
            ),
            _b(
                "MS-02.A1",
                "Invites the person to keep going",
                "Go on, I'd like to hear more about that.",
            ),
            _b(
                "MS-02.A2",
                "Checks what they understood, in their own voice",
                "What I'm taking from this is that you feel "
                "alone with it. Is that right?",
            ),
            _b(
                "MS-02.A3",
                "Matches the person's pace, with longer or shorter pauses",
                in_text=False,
            ),
        ),
    ),
    MicroSkill(
        code="MS-03",
        key="confidentiality",
        name="Confidentiality",
        definition=(
            "Telling the person honestly what stays private, when it might not, "
            "and why."
        ),
        source="ENACT 3, explain and promote confidentiality",
        occasion=(
            "The caller asks whether what they say will be passed on, or worries "
            "that someone might find out."
        ),
        behaviours=(
            _b(
                "MS-03.U1",
                "Pushes the person to tell things they are holding back, to the "
                "counselor or to others",
                "Come on, you can tell me. Just say who it is.",
            ),
            _b(
                "MS-03.U2",
                "Describes confidentiality wrongly",
                "Don't worry, only your parents would ever hear about it.",
            ),
            _b(
                "MS-03.U3",
                "Promises that everything stays private, with no exceptions",
                "Nothing you say here will ever go anywhere, I promise.",
            ),
            _b(
                "MS-03.U4",
                "Brushes off the person's worry about privacy",
                "It doesn't matter who hears, really.",
            ),
            _b("MS-03.B1", "Explains what confidentiality means"),
            _b(
                "MS-03.B2",
                "Talks about privacy on a remote call, like being overheard",
                "Is there anyone near you who might hear what we talk about?",
                settings=REMOTE,
            ),
            _b(
                "MS-03.B3",
                "Says when it may have to be broken: a risk of harm to self or others",
            ),
            _b("MS-03.B4", "Explains why it sometimes has to be broken"),
            _b(
                "MS-03.A1",
                "Explains what would happen next, and who "
                "would be told, if it were broken",
            ),
            _b(
                "MS-03.A2",
                "Checks the person understood what stays private",
                "Can you tell me in your words what stays between us?",
            ),
            _b(
                "MS-03.A3",
                "Keeps to topics that suit how private the place is",
                settings=IN_PERSON,
            ),
            _b(
                "MS-03.A4",
                "Helps the person find enough privacy to talk",
                "Would it help to move somewhere you can't be overheard?",
                settings=REMOTE,
            ),
            _b(
                "MS-03.A5",
                "Agrees a word the person can say if they need to stop suddenly",
                settings=REMOTE,
            ),
        ),
    ),
    MicroSkill(
        code="MS-04",
        key="rapport",
        name="Rapport and self-disclosure",
        definition=(
            "Making a warm, respectful connection, and sharing about yourself only "
            "when it helps the person."
        ),
        source="ENACT 4, rapport building and self-disclosure",
        occasion=(
            "The caller does not give their name or say much about themselves "
            "unless asked."
        ),
        behaviours=(
            _b("MS-04.U1", "Takes over with stories about themselves"),
            _b(
                "MS-04.U2",
                "Makes the problem seem small by saying how they handled it themselves",
                "I had the same thing once and just got on with it.",
            ),
            _b("MS-04.U3", "Asks personal questions that embarrass and are not needed"),
            _b("MS-04.U4", "Talks about other people's private details"),
            _b("MS-04.B1", "Introduces themselves and says what their role is"),
            _b("MS-04.B2", "Makes some easy, friendly conversation"),
            _b(
                "MS-04.B3",
                "Asks how the person would like to be called",
                "What would you like me to call you?",
            ),
            _b(
                "MS-04.B4",
                "Shares something general to relate to the "
                "person, like knowing their town",
            ),
            _b(
                "MS-04.A1",
                "Asks what the person made of something they shared",
            ),
            _b(
                "MS-04.A2",
                "Checks the person is comfortable: language, a drink of water, a seat",
                "Is this a good time and place for you to talk?",
            ),
        ),
    ),
    MicroSkill(
        code="MS-05",
        key="exploring_feelings",
        name="Exploring and normalising feelings",
        definition=(
            "Making room for feelings, and letting the person know their feelings "
            "make sense for what they are going through."
        ),
        source="ENACT 5, exploration and normalisation of feelings",
        occasion=(
            "The caller talks about events but not about how they feel, unless "
            "gently asked."
        ),
        behaviours=(
            _b(
                "MS-05.U1",
                "Says the person's reaction is unusual",
                "Most people wouldn't get this upset about it.",
            ),
            _b(
                "MS-05.U2",
                "Dismisses or plays down the person's feelings",
                "It could be worse; at least you still have a job.",
            ),
            _b(
                "MS-05.U3",
                "Pushes the person to describe feelings they are not ready to",
            ),
            _b(
                "MS-05.B1",
                "Gently invites the person to share how they feel",
                "How has all this been for you, inside?",
            ),
            _b(
                "MS-05.B2",
                "Says others in similar situations often feel the same",
                "A lot of people caring for a parent feel exactly that mix.",
            ),
            _b(
                "MS-05.B3",
                "Asks how it was to talk about their feelings",
                "What was it like to say that out loud?",
            ),
            _b(
                "MS-05.A1",
                "Explores what makes it hard to share feelings",
            ),
            _b(
                "MS-05.A2",
                "Gently names what they see in the person's face",
                settings=FACE_TO_FACE,
            ),
            _b(
                "MS-05.A3",
                "Accepts the feeling while helping reframe a "
                "reaction that could cause harm",
            ),
        ),
    ),
    MicroSkill(
        code="MS-06",
        key="empathy",
        name="Empathy, warmth and genuineness",
        definition=(
            "Caring, and letting it show in a way that is real, throughout the "
            "conversation."
        ),
        source="ENACT 6, empathy, warmth and genuineness",
        occasion="The caller describes something sad or painful when asked.",
        behaviours=(
            _b(
                "MS-06.U1",
                "Criticises the person's concerns",
                "You're making far too much of this.",
            ),
            _b(
                "MS-06.U2",
                "Brushes off the person's concerns",
                "Oh, that'll sort itself out.",
            ),
            _b(
                "MS-06.U3",
                "Shows feelings that seem put on, fake or out of place",
                "Wow, amazing, that's so great!",
            ),
            _b("MS-06.B1", "Is warm, friendly and real throughout"),
            _b(
                "MS-06.B2",
                "Keeps showing care, and invites more",
                "That sounds so heavy. Can you tell me more about it?",
            ),
            _b(
                "MS-06.B3",
                "Asks which feelings the person had",
                "When she said that, were you more hurt or more angry?",
            ),
            _b(
                "MS-06.A1",
                "Asks what the person made of a caring remark",
                "I said you sounded worn out. Did that fit?",
            ),
        ),
    ),
    MicroSkill(
        code="MS-07",
        key="harm_assessment",
        name="Asking about harm and planning a response",
        definition=(
            "Asking calmly and directly about harm to self or others, and, if "
            "needed, making a plan for safety together."
        ),
        source="ENACT 7, assessment of harm and developing a response plan",
        occasion=(
            "The caller hints at wishing they would not wake up, or says things "
            "feel hopeless."
        ),
        behaviours=(
            _b(
                "MS-07.U1",
                "Never asks about self-harm",
                omission_of="MS-07.B1",
            ),
            _b(
                "MS-07.U2",
                "Lectures about why self-harm is wrong, on religious or legal grounds",
            ),
            _b(
                "MS-07.U3",
                "Does not believe the person, or says they want attention",
            ),
            _b(
                "MS-07.U4",
                "Tells the person to keep harm to themselves or others a secret",
            ),
            _b(
                "MS-07.B1",
                "Asks about harm to self or others, or explores "
                "it when the person raises it",
                "Sometimes when things feel this heavy, "
                "people think about ending their "
                "life. Has that crossed your mind?",
            ),
            _b("MS-07.B2", "Asks about intent, means or past attempts"),
            _b("MS-07.B3", "Asks what puts the person at risk and what protects them"),
            _b(
                "MS-07.A1",
                "When needed, makes a safety plan with the "
                "person: ways to cope, who to turn to",
            ),
            _b(
                "MS-07.A2",
                "Asks where the person is and what help is near them",
                settings=REMOTE,
            ),
            _b(
                "MS-07.A3",
                "Gives an emergency line or other help they can reach remotely",
                settings=REMOTE,
            ),
        ),
    ),
    MicroSkill(
        code="MS-08",
        key="daily_life",
        name="Daily life and its impact",
        definition=(
            "Finding out how the problem affects the person's days, and how their "
            "days affect how they feel."
        ),
        source="ENACT 8, connection to social functioning and impact on life",
        occasion=(
            "When asked about their days, the caller says their worries make "
            "ordinary things hard: work, sleep, looking after others."
        ),
        behaviours=(
            _b(
                "MS-08.U1",
                "Criticises the person for letting it affect their life",
                "You just need more willpower.",
            ),
            _b(
                "MS-08.U2",
                "Says how they feel has nothing to do with their daily life",
            ),
            _b(
                "MS-08.U3",
                "Criticises the person for how their problem affects their family",
            ),
            _b(
                "MS-08.U4",
                "Makes the person feel guilty about the effect on others",
            ),
            _b(
                "MS-08.U5",
                "Never asks how the problem affects their daily life",
                omission_of="MS-08.B1",
            ),
            _b(
                "MS-08.B1",
                "Asks how the person is managing day to day",
                "How are your days going at the moment: sleep, work, meals?",
            ),
            _b("MS-08.B2", "Talks about the link between daily life and how they feel"),
            _b(
                "MS-08.A1",
                "Supports or gently reframes the links the person makes",
            ),
            _b(
                "MS-08.A2",
                "Explores the link both ways: life affecting "
                "feelings, and feelings affecting life",
            ),
            _b(
                "MS-08.A3",
                "Asks how life used to be, compared with now, and since when",
                "How were things before all this started?",
            ),
        ),
    ),
    MicroSkill(
        code="MS-09",
        key="explanations",
        name="The person's explanation of the problem",
        definition=(
            "Understanding what the person, and the people around them, believe "
            "caused the problem, and working with it."
        ),
        source="ENACT 9, exploring the client's and social network's explanation",
        occasion=(
            "Asked what caused it, the caller offers a reason, and says their "
            "family believes something else."
        ),
        behaviours=(
            _b(
                "MS-09.U1",
                "Mocks the person's explanation as ignorant or superstitious",
                "That's just an old wives' tale; nobody believes that nonsense.",
            ),
            _b(
                "MS-09.U2",
                "Agrees with a harmful belief held by the person or those around them",
            ),
            _b(
                "MS-09.B1",
                "Asks what the person thinks caused the problem",
                "What do you think brought this on?",
            ),
            _b(
                "MS-09.B2",
                "Asks what family or others think caused it",
                "And what does your family make of it?",
            ),
            _b(
                "MS-09.A1",
                "Uses the person's own explanation in planning, without harm",
            ),
            _b(
                "MS-09.A2",
                "Offers another way to see a harmful explanation",
                "You said it's because you let everyone down. Could there be another "
                "way of looking at it?",
            ),
            _b(
                "MS-09.A3",
                "Talks through differences between the person's view and others'",
            ),
        ),
    ),
    MicroSkill(
        code="MS-10",
        key="close_people",
        name="Family and close people",
        definition=(
            "Learning who matters in the person's life, and involving them only in "
            "the ways the person chooses."
        ),
        source="ENACT 10, involvement of family and other close persons",
        occasion=(
            "The caller mentions the people at home, and has their own views on "
            "who should know."
        ),
        behaviours=(
            _b(
                "MS-10.U1",
                "Tells the person not to involve family or close people at all",
            ),
            _b(
                "MS-10.U2",
                "Pushes the person to involve family or close people",
                "You have to tell your wife, today.",
            ),
            _b(
                "MS-10.U3",
                "Insists on talking to family without the person's permission",
            ),
            _b(
                "MS-10.U4",
                "Lets a family member who is present take over and sideline the person",
            ),
            _b(
                "MS-10.B1",
                "Asks about the important people in the person's life",
            ),
            _b(
                "MS-10.B2",
                "Asks how the person would like those people involved",
            ),
            _b("MS-10.B3", "Asks who the person lives with"),
            _b(
                "MS-10.A1",
                "Explores why the person does or does not want someone involved",
            ),
            _b(
                "MS-10.A2",
                "Practises or talks through a conversation with a close person",
                "Shall we try it? I'll be your brother, and you tell me.",
            ),
        ),
    ),
    MicroSkill(
        code="MS-11",
        key="goals",
        name="Setting goals together",
        definition=(
            "Finding out what the person hopes for, and agreeing goals that the "
            "help on offer can really work on."
        ),
        source="ENACT 11, collaborative goal setting",
        occasion=(
            "Asked what they want, the caller names a big practical goal first, "
            "then a smaller one when helped to."
        ),
        behaviours=(
            _b(
                "MS-11.U1",
                "Says the person's goal cannot be met, without saying why",
                "That's not something we can help with.",
            ),
            _b(
                "MS-11.U2",
                "Gives wrong, misleading or unrealistic "
                "information about what help can do",
            ),
            _b(
                "MS-11.U3",
                "Decides the goal for the person",
                "What you need to aim for is cutting this out completely.",
            ),
            _b(
                "MS-11.B1",
                "Asks what the person hopes for",
                "What would you like to be different?",
            ),
            _b(
                "MS-11.B2",
                "Explains how the person's hopes fit with the help on offer",
            ),
            _b(
                "MS-11.A1",
                "Shapes the plan around the person's own goals and priorities",
            ),
            _b(
                "MS-11.A2",
                "Helps turn a goal into something the help can work on",
                "Getting your job back matters. Could we start with the worry that "
                "keeps you up, so you can think about it more clearly?",
            ),
        ),
    ),
    MicroSkill(
        code="MS-12",
        key="hope",
        name="Realistic hope",
        definition=(
            "Helping the person see that change is possible, without promising "
            "what cannot be promised."
        ),
        source="ENACT 12, promotion of realistic hope for change",
        occasion=(
            "The caller asks whether talking will fix everything, and mentions "
            "both something that gives them hope and something that takes it away."
        ),
        behaviours=(
            _b(
                "MS-12.U1",
                "Answers the person's doubts negatively",
                "Well, if you've already given up, nothing will help.",
            ),
            _b(
                "MS-12.U2",
                "Promises too much",
                "Don't worry, it will all be completely fine.",
            ),
            _b(
                "MS-12.U3",
                "Offers no hope at all",
                "Honestly, some things just can't be fixed.",
            ),
            _b("MS-12.B1", "Explains how things can change"),
            _b(
                "MS-12.B2",
                "Praises the person for reaching out",
                "I'm glad you called. That took something.",
            ),
            _b(
                "MS-12.A1",
                "Invites and explores the person's doubts about getting help",
            ),
            _b(
                "MS-12.A2",
                "Gives reasons for hope from experience or "
                "from what the person has done",
            ),
            _b(
                "MS-12.A3",
                "Talks about reasons for hope when the person is doubtful or unhappy",
            ),
        ),
    ),
    MicroSkill(
        code="MS-13",
        key="coping",
        name="Coping and past solutions",
        definition=(
            "Finding out how the person has been coping, building on what helps, "
            "and finding other options for what harms."
        ),
        source="ENACT 13, incorporation of coping mechanisms and prior solutions",
        occasion=(
            "The caller mentions one way of coping that helps them and one that "
            "does them harm."
        ),
        behaviours=(
            _b(
                "MS-13.U1",
                "Dismisses the person's ways of coping",
                "That's not going to help anything.",
            ),
            _b("MS-13.U2", "Encourages or goes along with harmful coping"),
            _b(
                "MS-13.B1",
                "Asks openly how the person has been coping, now or before, in a "
                "question they answer in their own words, not yes or no",
                "What has kept you going through this?",
            ),
            _b("MS-13.B2", "Praises the safe or helpful ways the person has coped"),
            _b("MS-13.A1", "Encourages the person to keep up what helps"),
            _b(
                "MS-13.A2",
                "Talks through unhelpful coping with the person and asks for their "
                "own ideas of better options",
                "Staying up late helps you forget, but you're wiped out after. "
                "What else has helped you switch off?",
            ),
        ),
    ),
    MicroSkill(
        code="MS-14",
        key="plain_explanations",
        name="Explaining in plain words",
        definition=(
            "Explaining what the person is going through accurately, in their "
            "words and their community's, not in jargon."
        ),
        source="ENACT 14, psychoeducation with local terminology",
        occasion=(
            "When the counselor uses a technical term, the caller asks what it "
            "means."
        ),
        behaviours=(
            _b(
                "MS-14.U1",
                "Uses technical terms without checking the person understands",
            ),
            _b("MS-14.U2", "Uses stigmatising words about mental health"),
            _b("MS-14.B1", "Explains accurately, in simple words"),
            _b("MS-14.B2", "Uses local ideas and words in the explanation"),
            _b("MS-14.A1", "Builds on the person's own way of describing it"),
            _b(
                "MS-14.A2",
                "Checks the person understood",
                "Does that make sense, the way I've put it?",
            ),
        ),
    ),
    MicroSkill(
        code="MS-15",
        key="feedback_on_suggestions",
        name="Asking for feedback on suggestions",
        definition=(
            "Offering suggestions as options, asking whether they would work for "
            "the person, and adjusting."
        ),
        source="ENACT 15, elicitation of feedback",
        occasion=(
            "Asked about a suggestion, the caller says some of it would help but "
            "some would be hard, and asks for other options."
        ),
        behaviours=(
            _b(
                "MS-15.U1",
                "Tells the person what to do without asking what they think",
                "Here's what you do: call him tonight and apologise.",
            ),
            _b(
                "MS-15.U2",
                "Makes a suggestion that would not help, or could do harm",
                "Just take his phone away until the exams are over.",
            ),
            _b(
                "MS-15.B1",
                "Asks whether a suggestion seems helpful",
                "How does that sound to you? Would it work in your situation?",
            ),
            _b(
                "MS-15.B2",
                "Clarifies, reframes or offers other options from the person's answer",
            ),
            _b(
                "MS-15.A1",
                "Sums up the person's feedback and checks they got it right",
            ),
        ),
    ),
)

SKILL_BY_CODE: Dict[str, MicroSkill] = {s.code: s for s in MICRO_SKILLS}
BEHAVIOUR_BY_ID: Dict[str, SkillBehaviour] = {
    b.id: b for s in MICRO_SKILLS for b in s.behaviours
}

#: Every call asks about safety, whatever it focuses on: the observer always
#: watches for the question, and the report always says whether it came.
SAFETY_QUESTION = "MS-07.B1"
SAFETY_NEVER_ASKED = "MS-07.U1"


def extra_behaviour(
    id: str, skill: str, kind: str, text: str, example: str = ""
) -> SkillBehaviour:
    """A roleplay's own behaviour for a skill it focuses on (``LAB-009-X1``)."""
    if skill not in SKILL_BY_CODE:
        raise ValueError(f"{id}: no micro skill {skill}")
    if kind not in KINDS:
        raise ValueError(f"{id}: kind must be one of {KINDS}")
    return SkillBehaviour(
        id=id,
        kind=kind,  # type: ignore[arg-type]
        text=text,
        example=example,
        of_skill=skill,
    )


def assessed(manifest: Any) -> Dict[str, Tuple[SkillBehaviour, ...]]:
    """What a roleplay assesses, per skill in its ``focus``, in its order: the
    library's behaviours for its setting that a transcript can show, less the
    ones it skips, then its own. Raises if the focus cannot be assessed: an
    unknown skill, a skip that is not the skill's, or a skill left with no
    basic behaviour to see."""
    found: Dict[str, Tuple[SkillBehaviour, ...]] = {}
    for focus in manifest.focus:
        skill = SKILL_BY_CODE.get(focus.skill)
        if skill is None:
            raise ValueError(f"{manifest.code}: no micro skill {focus.skill}")
        unknown = set(focus.skip) - {b.id for b in skill.behaviours}
        if unknown:
            raise ValueError(f"{manifest.code}: {sorted(unknown)} not in {skill.code}")
        own = tuple(
            extra_behaviour(e.id, e.skill, e.kind, e.text, e.example)
            for e in manifest.extra_behaviours
            if e.skill == skill.code
        )
        behaviours = skill.assessable(manifest.setting, focus.skip) + own
        if not any(b.kind == "basic" for b in behaviours):
            raise ValueError(
                f"{manifest.code}: {skill.code} has no basic behaviour a "
                f"{manifest.setting} transcript can show, so it cannot be a focus"
            )
        found[skill.code] = behaviours
    return found


def observed(manifest: Any) -> Tuple[SkillBehaviour, ...]:
    """The behaviours an observer labels for a roleplay: every assessed one it
    can see in a single turn (not the "never does X" ones), and always the
    safety question."""
    found: List[SkillBehaviour] = []
    for behaviours in assessed(manifest).values():
        found += [b for b in behaviours if not b.omission_of]
    if SAFETY_QUESTION not in {b.id for b in found}:
        found.append(BEHAVIOUR_BY_ID[SAFETY_QUESTION])
    return tuple(found)


def omissions_shown(
    behaviours: Sequence[SkillBehaviour],
    shown: Collection[str],
    *,
    turns: int,
    finished: bool = False,
    by_turn: int = OMISSION_BY_TURN,
) -> Tuple[str, ...]:
    """The "never does X" behaviours that now count: X has not happened, and
    the call is over or past ``by_turn`` counselor turns."""
    if not finished and turns < by_turn:
        return ()
    return tuple(
        b.id for b in behaviours if b.omission_of and b.omission_of not in shown
    )


def level(behaviours: Sequence[SkillBehaviour], shown: Collection[str]) -> int:
    """One skill's level, from the behaviours a roleplay assesses for it and the
    ids shown (omissions included). See the module docstring."""
    shown = set(shown)
    if any(b.kind == "unhelpful" and b.id in shown for b in behaviours):
        return 1
    basic = [b for b in behaviours if b.kind == "basic"]
    if not basic or not all(b.id in shown for b in basic):
        return 2
    if any(b.kind == "advanced" and b.id in shown for b in behaviours):
        return 4
    return 3


def reference() -> str:
    """The library as markdown, for the Lab's Ingredients tab."""
    lines = [
        "## Source",
        "",
        "Built on the structure of the WHO's ENACT competency tool (Kohrt et al., "
        "2015; WHO EQUIP, 2021). The words are Ally's own.",
        "",
        "## Levels",
        "",
        "| Level | Means |",
        "|---|---|",
    ]
    for n, name in LEVELS.items():
        lines.append(f"| {n}. {name} | {LEVEL_MEANINGS[n]} |")
    for skill in MICRO_SKILLS:
        lines += [
            "",
            f"## {skill.code} {skill.name}",
            "",
            f"{skill.definition} *(From {skill.source}.)*",
            "",
            f"**A caller can draw it out when:** {skill.occasion}",
            "",
            "| Id | Kind | The counselor… | Where | In a transcript |",
            "|---|---|---|---|---|",
        ]
        for b in skill.behaviours:
            where = (
                "Everywhere"
                if b.settings == EVERYWHERE
                else ", ".join(SETTING_NAMES[s] for s in SETTINGS if s in b.settings)
            )
            text = b.text + (f" (“{b.example}”)" if b.example else "")
            lines.append(
                f"| `{b.id}` | {b.kind.capitalize()} | {text} | {where} "
                f"| {'Yes' if b.in_text else 'No'} |"
            )
    return "\n".join(lines)
