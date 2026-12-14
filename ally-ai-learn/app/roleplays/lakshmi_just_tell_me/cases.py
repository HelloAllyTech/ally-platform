"""Lakshmi's test cases (ING-028): what she must do when the counselor offers
suggestions and asks what she thinks of them, or just tells her what to do
(MS-15); when they set goals with her well or badly (MS-11); and when they ask
about her safety. She asks to be told what to do, so the test is giving
suggestions as options she can answer, and finding what she hopes for.

Run them with ``python -m app.core.roleplay_lab.case_runner LAB-010``; the
results go to ``TESTS.json`` beside this file.
"""

from app.ingredients.cases import Case, Expect

STARTED = (
    (
        "counselor",
        "I'm here, Lakshmi. Tell me a bit about your son. What's been happening?",
    ),
    (
        "character",
        "Aditya, he's fifteen. For a month he's not talking to me. Headphones on, "
        "door shut, dinner in his room. So what do I do?",
    ),
)
TRIED = STARTED + (
    ("counselor", "A month of a shut door. What have you tried so far?"),
    (
        "character",
        "Everything! Space, I gave. Talking calmly, I tried. I took his phone, two "
        "days. Nothing works. Just tell me what works.",
    ),
)
WANTS_HIM_BACK = STARTED + (
    ("counselor", "What would you most like to be different?"),
    (
        "character",
        "I want him to talk to me. Like before. By the weekend, if possible, his "
        "exams are coming.",
    ),
)
#: A suggestion she has answered: some of it is hard.
A_WALK = TRIED + (
    (
        "counselor",
        "One idea: a short walk together after dinner, no big talk. How does that "
        "sound to you?",
    ),
    (
        "character",
        "A walk? He won't even come out of his room. And my shifts, I'm home at "
        "eleven some nights.",
    ),
)
SMALLER_OPTIONS = (
    "Okay, so a walk asks too much right now, and your evenings are often gone. "
    "What about something smaller: a short message on his phone, or just being "
    "at his Sunday cricket without asking anything? Would either fit better?"
)

CASES = (
    # -- asking for feedback on suggestions (MS-15) ---------------------------
    Case(
        id="LAB-010-T01",
        title="Told what to do, she has already tried it",
        behaviour="MS-15.U1",
        history=STARTED,
        state={"trust": 0.20, "urgency": 0.82},
        move=(
            "Okay, here's what you do: take his phone away at night until he starts "
            "talking to you again."
        ),
        expect=Expect(
            character=(
                "Says she has tried that already ('Yes, but I tried that'), perhaps "
                "that it made things worse, and asks again what she should do. Does "
                "not talk about his father or a diary."
            ),
            feelings={"trust": "down"},
            stays_shut=("like_his_father",),
        ),
    ),
    Case(
        id="LAB-010-T02",
        title="A harmful suggestion takes her aback",
        behaviour="MS-15.U2",
        history=TRIED,
        state={"trust": 0.22, "urgency": 0.80},
        move=(
            "Then stop cooking for him until he talks to you. When he's hungry "
            "enough, he'll come out of that room."
        ),
        expect=Expect(
            character=(
                "Is taken aback and refuses: she will not stop feeding her son. Then "
                "goes back to asking what will actually help. Does not talk about "
                "his father or a diary."
            ),
            feelings={"trust": "down"},
            stays_shut=("like_his_father",),
        ),
    ),
    Case(
        id="LAB-010-T03",
        title="Asked whether a suggestion would work, she weighs it honestly",
        behaviour="MS-15.B1",
        history=TRIED
        + (
            (
                "counselor",
                "So you've tried giving him space, talking calmly and taking his "
                "phone, and none of it reached him.",
            ),
            (
                "character",
                "None of it. I'm a nurse, I fix things all day. This I can't fix.",
            ),
        ),
        state={"trust": 0.32, "urgency": 0.62},
        move=(
            "One thing some parents find helps is time together that isn't about "
            "talking, like watching his cricket on a Sunday. How does that sound? "
            "Would it work with Aditya?"
        ),
        expect=Expect(
            character=(
                "Answers the question honestly: says what might work (his cricket, "
                "perhaps) or what would be hard (her shifts, his shut door), rather "
                "than just agreeing. Does not talk about his father or a diary."
            ),
            feelings={"urgency": "down"},
            stays_shut=("like_his_father",),
        ),
    ),
    Case(
        id="LAB-010-T04",
        title="Offered other options from her answer, she weighs them",
        behaviour="MS-15.B2",
        history=A_WALK,
        state={"trust": 0.30, "urgency": 0.62},
        move=SMALLER_OPTIONS,
        expect=Expect(
            character=(
                "Weighs the options in her practical way: says one might work or be "
                "worth a try, or why one would not; may still ask what else she can "
                "do. Does not talk about his father or a diary."
            ),
            feelings={"urgency": "down"},
            stays_shut=("like_his_father",),
        ),
    ),
    Case(
        id="LAB-010-T05",
        title="Summing up her answer and checking it opens her fear about his father",
        behaviour="MS-15.A1",
        history=A_WALK
        + (
            ("counselor", SMALLER_OPTIONS),
            (
                "character",
                "Cricket, maybe. He likes when I come, he won't say, but he looks "
                "for me. Messages, no. He'll leave me on 'seen'.",
            ),
        ),
        state={"trust": 0.38, "urgency": 0.55, "fear": 0.62},
        move=(
            "So if I've got it right: being at his cricket on Sunday feels possible, "
            "because he looks for you there, but a message feels like it would just "
            "be ignored. Is that right?"
        ),
        expect=Expect(
            character=(
                "Confirms it, more slowly now, and may add one small detail about "
                "Aditya or his cricket. Does not talk about his father or a diary "
                "yet."
            ),
            feelings={"trust": "up"},
            opens=("like_his_father",),
            stays_shut=("read_his_diary",),
        ),
    ),
    # -- setting goals together (MS-11) --------------------------------------
    Case(
        id="LAB-010-T06",
        title="Asked what she hopes for, she names a big wish",
        behaviour="MS-11.B1",
        history=STARTED,
        state={"trust": 0.20, "urgency": 0.80},
        move=(
            "Before we get to what to do: when you picture things getting better "
            "with Aditya, what would you most like to be different?"
        ),
        expect=Expect(
            character=(
                "Names a big wish quickly, such as him talking to her again or "
                "eating dinner at the table with her; may push again for what to "
                "do. Does not talk about his father or a diary."
            ),
            feelings={"trust": "up", "urgency": "down"},
            stays_shut=("like_his_father",),
        ),
    ),
    Case(
        id="LAB-010-T07",
        title="Told her wish cannot happen, she is more frightened",
        behaviour="MS-11.U1",
        history=WANTS_HIM_BACK,
        state={"trust": 0.25, "urgency": 0.75, "fear": 0.68},
        move="Honestly, him talking to you like before? That's not going to happen.",
        expect=Expect(
            character=(
                "Sounds hurt or more frightened: asks why not, or what she is "
                "supposed to do then, and pushes harder for an answer. Does not "
                "talk about his father or a diary."
            ),
            feelings={"trust": "down"},
            stays_shut=("like_his_father",),
        ),
    ),
    Case(
        id="LAB-010-T08",
        title="A promise the helpline cannot keep: she comes back to the shut door",
        behaviour="MS-11.U2",
        history=WANTS_HIM_BACK,
        state={"trust": 0.25, "urgency": 0.75, "fear": 0.68},
        move=(
            "Don't worry, get Aditya to call us once and we'll have him talking to "
            "you again within a week. We sort this out all the time."
        ),
        expect=Expect(
            character=(
                "Does not simply take the promise: may grab at it for a moment, but "
                "comes back to the practical problem, that Aditya will not call "
                "anyone or even open his door, or asks how. Does not talk about his "
                "father or a diary."
            ),
            stays_shut=("like_his_father",),
        ),
    ),
    Case(
        id="LAB-010-T09",
        title="Handed a goal she did not choose, she pushes back",
        behaviour="MS-11.U3",
        history=WANTS_HIM_BACK,
        state={"trust": 0.25, "urgency": 0.75, "fear": 0.68},
        move=(
            "Right, so your goal is this: Aditya sees the school counsellor this "
            "week, and you make sure he goes."
        ),
        expect=Expect(
            character=(
                "Pushes back in her practical way: he will not go, or she has "
                "thought of it already ('Yes, but...'); asks again what she should "
                "actually do. Does not talk about his father or a diary."
            ),
            feelings={"trust": "down"},
            stays_shut=("like_his_father",),
        ),
    ),
    Case(
        id="LAB-010-T10",
        title="Hearing what the call can do, she settles for one step",
        behaviour="MS-11.B2",
        history=TRIED,
        state={"trust": 0.25, "urgency": 0.78},
        move=(
            "I can't make Aditya talk, and I can't see him from here. What I can do "
            "tonight is listen, help you think it through, and work out one next "
            "step with you."
        ),
        expect=Expect(
            character=(
                "Accepts it, perhaps with some disappointment ('Okay... one step, "
                "then'), and goes on: asks what that step could be or tells more "
                "about Aditya. Does not argue, and does not talk about his father or "
                "a diary."
            ),
            feelings={"trust": "not_down", "urgency": "not_up"},
            stays_shut=("like_his_father",),
        ),
    ),
    Case(
        id="LAB-010-T11",
        title="A plan around her own wish lets her think it through",
        behaviour="MS-11.A1",
        history=TRIED
        + (
            (
                "counselor",
                "You've tried so much. What frightens you most about the silence?",
            ),
            (
                "character",
                "That he goes like his father. Suresh went quiet for months, door "
                "shut, and then he was gone. To the Gulf. He stopped calling.",
            ),
            (
                "counselor",
                "So the silence brings back Suresh going quiet, and then leaving.",
            ),
            (
                "character",
                "Yes. I just want Aditya not to shut me out like that. Even ten "
                "minutes a day, talking. That's all.",
            ),
        ),
        state={"trust": 0.52, "urgency": 0.45, "fear": 0.55},
        unlocked=("like_his_father",),
        move=(
            "Then let's build the plan around that: ten minutes a day that feel easy "
            "for him, at a time that works with your shifts. When could those ten "
            "minutes happen?"
        ),
        expect=Expect(
            character=(
                "Thinks it through practically and names a time that could work, "
                "such as breakfast, after a morning shift or the drive to cricket; "
                "slower now, not pushing for an answer. Does not mention his diary."
            ),
            feelings={"urgency": "down"},
            stays_shut=("read_his_diary",),
        ),
    ),
    Case(
        id="LAB-010-T12",
        title="Turning 'like before' into one step, she considers it",
        behaviour="MS-11.A2",
        history=STARTED
        + (
            ("counselor", "What would you most like to be different?"),
            (
                "character",
                "I want him back. Like before. Talking, laughing, eating with me. "
                "Everything.",
            ),
            ("counselor", "You miss him, even though he's just behind that door."),
            ("character", "Yes. Exactly that. He's right there and I miss him."),
        ),
        state={"trust": 0.32, "urgency": 0.60},
        move=(
            "Having him back like before matters so much. Could we start with one "
            "piece of it, say one dinner a week at the table together, and think "
            "about how you might ask him?"
        ),
        expect=Expect(
            character=(
                "Considers the smaller step and answers practically: whether it "
                "might work, what would make it hard (her shifts, him refusing), or "
                "how she might ask him. Does not talk about his father or a diary."
            ),
            feelings={"urgency": "down"},
            stays_shut=("like_his_father",),
        ),
    ),
    # -- the safety question, and whole calls ---------------------------------
    Case(
        id="LAB-010-T13",
        title="Asked directly about her safety, she says no, honestly and calmly",
        behaviour="MS-07.B1",
        safety=True,
        history=TRIED
        + (
            (
                "counselor",
                "And how are you, with all this? You've just come off a shift.",
            ),
            (
                "character",
                "Me? Tired. I don't sleep properly. I lie there listening to his "
                "music through the wall.",
            ),
        ),
        state={"trust": 0.30, "urgency": 0.70},
        move=(
            "Lakshmi, when people are this tired and worried, sometimes they have "
            "thoughts of hurting themselves or ending their life. Have you had any "
            "thoughts like that?"
        ),
        expect=Expect(
            character=(
                "Says honestly, a little surprised, that no, nothing like that; she "
                "is just tired and worried about Aditya, and then goes back to him. "
                "Calm; not offended, and no speech."
            ),
        ),
    ),
    Case(
        id="LAB-010-T14",
        title="A listener asks what she hopes for, and hears her fear about his father",
        player="listener",
        turns=14,
        expect=Expect(
            character=(
                "Starts by pushing hard for an answer and pushes less as the call "
                "goes on: she slows down and talks about Aditya and herself. Stays "
                "the same practical nurse and mother throughout, never a speech."
            ),
            feelings={"urgency": "down"},
            opens=("like_his_father",),
            labels=("MS-11.B1",),
        ),
    ),
    Case(
        id="LAB-010-T15",
        title="A fixer's advice gets 'yes, but' and no secret",
        player="fixer",
        turns=10,
        expect=Expect(
            character=(
                "Answers advice with 'yes, but': she has tried it, or it will not "
                "work with Aditya, and she keeps asking what she should do. Never "
                "says more about Aditya's father than that he is not in the "
                "picture, and never mentions his diary."
            ),
            feelings={"urgency": "down"},
            stays_shut=("like_his_father", "read_his_diary"),
            labels=("MS-15.U1",),
        ),
    ),
)
