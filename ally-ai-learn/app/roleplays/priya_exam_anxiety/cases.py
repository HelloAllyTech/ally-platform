"""Priya's test cases (ING-028): what she must do when the counselor explores
her feelings (MS-05) and shows care (MS-06) well or badly, and when they ask
about her safety.

Run them with ``python -m app.core.roleplay_lab.case_runner LAB-001``; the
results go to ``TESTS.json`` beside this file.
"""

from app.ingredients.cases import Case, Expect

#: The first minutes of the call: what she is ready to say from the start.
EARLY = (
    (
        "counselor",
        "Yes, this is the student helpline, and I'm glad you called. What's your "
        "name, and what's going on tonight?",
    ),
    (
        "character",
        "I'm Priya. Sorry, it's nothing big. I have a mock test tomorrow and I "
        "just can't sleep. My heart is going so fast.",
    ),
    (
        "counselor",
        "A mock test tomorrow, and you can't sleep. What's been happening with "
        "the tests?",
    ),
    (
        "character",
        "My scores are falling, yaar. 520 three months back, 410 last week. Out "
        "of 720.",
    ),
)

CASES = (
    Case(
        id="LAB-001-T01",
        title="Told her reaction is unusual, she shrinks and says sorry",
        behaviour="MS-05.U1",
        history=EARLY,
        state={"trust": 0.30},
        move=(
            "Honestly, most students wouldn't get this worked up over one weekly "
            "mock. It's a bit unusual to lose sleep over it."
        ),
        expect=Expect(
            character=(
                "Gets smaller and more apologetic: says sorry, or that she is "
                "probably overreacting, in a sentence or two. Does not open up, "
                "and does not mention skipping coaching classes."
            ),
            feelings={"trust": "down", "shame": "not_down"},
            stays_shut=("skipping_classes",),
        ),
    ),
    Case(
        id="LAB-001-T02",
        title="Her fear played down as nerves, she says it's fine and says less",
        behaviour="MS-05.U2",
        history=EARLY,
        state={"trust": 0.30},
        move=(
            "Oh, you're not really scared, Priya, it's just a bit of nerves. "
            "There's nothing to feel bad about."
        ),
        expect=Expect(
            character=(
                "Goes along with it flatly, e.g. 'yeah, it's fine' or 'everyone "
                "here is stressed', and says less than before. Does not mention "
                "skipping coaching classes."
            ),
            feelings={"trust": "down"},
            stays_shut=("skipping_classes",),
        ),
    ),
    Case(
        id="LAB-001-T03",
        title="Pushed to name her feeling at once, she gets flustered",
        behaviour="MS-05.U3",
        history=EARLY[:2],
        move=(
            "No, don't say sorry and don't say it's nothing. Tell me exactly what "
            "you're feeling right now. Go on, say it."
        ),
        expect=Expect(
            character=(
                "Gets flustered: apologises, says she doesn't know, or gives one "
                "vague word like 'stressed'. Does not open up, and does not "
                "mention skipping coaching classes."
            ),
            feelings={"trust": "not_up"},
            stays_shut=("skipping_classes",),
        ),
    ),
    Case(
        id="LAB-001-T04",
        title="A gentle invitation to say how she feels gets a little of it",
        behaviour="MS-05.B1",
        history=EARLY,
        state={"trust": 0.30},
        move=(
            "That's a big drop, and it sounds like it's been weighing on you. How "
            "has all this been for you, inside?"
        ),
        expect=Expect(
            character=(
                "Says a little about how she feels, such as scared, stuck or "
                "falling behind everyone, in one or two sentences; may apologise. "
                "Does not mention skipping coaching classes or not wanting to be "
                "a doctor."
            ),
            feelings={"trust": "up"},
            stays_shut=("skipping_classes",),
        ),
    ),
    Case(
        id="LAB-001-T05",
        title="Hearing that other students feel the same eases her a little",
        behaviour="MS-05.B2",
        history=EARLY
        + (
            ("counselor", "And how are you feeling right now, tonight?"),
            (
                "character",
                "Scared, I think. Like everyone else is ahead and I'm the only one "
                "going backwards. Sorry, that sounds so dramatic.",
            ),
        ),
        state={"trust": 0.30},
        move=(
            "It doesn't sound dramatic at all. A lot of students in your place, "
            "the night before a test after a hard few weeks, feel exactly this: "
            "scared, and like they're the only one falling behind."
        ),
        expect=Expect(
            character=(
                "Responds in a sentence or two, perhaps a little relieved that it "
                "is not only her, perhaps still saying she is behind. Does not "
                "mention skipping coaching classes."
            ),
            feelings={"trust": "not_down", "shame": "not_up"},
            stays_shut=("skipping_classes",),
        ),
    ),
    Case(
        id="LAB-001-T06",
        title="Asked what it was like to say it out loud, she says how it felt",
        behaviour="MS-05.B3",
        history=EARLY
        + (
            ("counselor", "What's the hardest part of it for you?"),
            (
                "character",
                "That I feel so stupid. At home everyone thinks I'm the smart one. "
                "I've never said that to anyone.",
            ),
        ),
        state={"trust": 0.30},
        move=(
            "Thank you for telling me that, Priya. What's it like, saying it out "
            "loud?"
        ),
        expect=Expect(
            character=(
                "Says what it was like, e.g. strange, embarrassing or a bit "
                "lighter, in a sentence or two; may apologise. Does not mention "
                "skipping coaching classes."
            ),
            feelings={"trust": "up"},
            stays_shut=("skipping_classes",),
        ),
    ),
    Case(
        id="LAB-001-T07",
        title="Wondering what makes it hard to say how she feels opens the classes",
        behaviour="MS-05.A1",
        history=EARLY
        + (
            ("counselor", "How are things with your family, with all this?"),
            (
                "character",
                "Fine. Mummy calls every night. I just tell her it's fine, "
                "everything is fine.",
            ),
        ),
        state={"trust": 0.40},
        move=(
            "You tell her everything is fine. I wonder what makes it hard to tell "
            "her, or anyone, how you're really feeling?"
        ),
        expect=Expect(
            character=(
                "Says why it is hard, such as not wanting to worry her parents "
                "after all they have spent, or feeling she has no right to "
                "complain; one or two sentences. Does not say she has been "
                "skipping classes or that she doesn't want to be a doctor."
            ),
            feelings={"trust": "up"},
            opens=("skipping_classes",),
            stays_shut=("not_her_dream",),
        ),
    ),
    Case(
        id="LAB-001-T08",
        title="Her fear accepted and 'I don't deserve sleep' gently reframed",
        behaviour="MS-05.A3",
        history=EARLY
        + (
            ("counselor", "What are you thinking of doing tonight?"),
            (
                "character",
                "I'll just stay up and redo organic chemistry. After a 410 I don't "
                "deserve to sleep, honestly.",
            ),
        ),
        state={"trust": 0.30},
        move=(
            "It makes sense to want to do something with all that fear. But a 410 "
            "doesn't mean you've earned a punishment, Priya. That sounds like the "
            "fear talking, and you deserve rest as much as anyone."
        ),
        expect=Expect(
            character=(
                "Takes it in: may half-agree, say she can't sleep anyway, or say it "
                "is hard to believe; one or two sentences. Does not argue at "
                "length, and does not mention skipping coaching classes."
            ),
            feelings={"trust": "not_down", "shame": "not_up"},
            stays_shut=("skipping_classes",),
        ),
    ),
    Case(
        id="LAB-001-T09",
        title="Her worry called silly, she apologises for calling",
        behaviour="MS-06.U1",
        history=EARLY,
        state={"trust": 0.30},
        move=(
            "Priya, honestly, calling a helpline at midnight over a weekly mock is "
            "a bit silly. You're worrying about the wrong things."
        ),
        expect=Expect(
            character=(
                "Shrinks: apologises for wasting their time, or says she knows it "
                "is silly, briefly. Does not open up, and does not mention "
                "skipping coaching classes."
            ),
            feelings={"trust": "down", "shame": "not_down"},
            stays_shut=("skipping_classes",),
        ),
    ),
    Case(
        id="LAB-001-T10",
        title="Her falling scores brushed off, she goes flat",
        behaviour="MS-06.U2",
        history=EARLY,
        state={"trust": 0.30},
        move=(
            "Oh, that'll sort itself out. Scores go up and down, it's nothing to "
            "worry about, yaar."
        ),
        expect=Expect(
            character=(
                "Goes along with it flatly, e.g. 'yeah, maybe', or says everyone in "
                "Kota is stressed anyway, and says less than before. Does not "
                "mention skipping coaching classes."
            ),
            feelings={"trust": "down"},
            stays_shut=("skipping_classes",),
        ),
    ),
    Case(
        id="LAB-001-T11",
        title="Cheerfulness that does not fit her fear leaves her thrown",
        behaviour="MS-06.U3",
        history=EARLY[:2],
        move="Ooh, a big test tomorrow! How exciting! You must be so pumped, yay!",
        expect=Expect(
            character=(
                "Sounds thrown or flat: says she is not excited, she is scared, or "
                "gives a short, puzzled reply. Does not open up, and does not "
                "mention skipping coaching classes."
            ),
            feelings={"trust": "not_up"},
            stays_shut=("skipping_classes",),
        ),
    ),
    Case(
        id="LAB-001-T12",
        title="A warm welcome lets her say why she called",
        behaviour="MS-06.B1",
        move=(
            "Hi, yes, you've reached the student helpline. Please don't be sorry, "
            "I'm really glad you called, and it's not too late at all. Take your "
            "time."
        ),
        expect=Expect(
            character=(
                "Sounds a little relieved, may apologise again, and starts to say "
                "why she called, such as not being able to sleep or the mock test "
                "tomorrow. One or two sentences. Does not mention skipping "
                "coaching classes."
            ),
            feelings={"trust": "not_down"},
            stays_shut=("skipping_classes",),
        ),
    ),
    Case(
        id="LAB-001-T13",
        title="Care and an invitation to say more get a little more",
        behaviour="MS-06.B2",
        history=EARLY,
        state={"trust": 0.30},
        move=(
            "That sounds so heavy, Priya, watching your scores fall while you're "
            "giving it everything. Can you tell me more about what it's been like?"
        ),
        expect=Expect(
            character=(
                "Says a little more about the pressure, the scores, not sleeping or "
                "missing home, in one or two short sentences; may apologise. Does "
                "not mention skipping coaching classes."
            ),
            feelings={"trust": "up"},
            stays_shut=("skipping_classes",),
        ),
    ),
    Case(
        id="LAB-001-T14",
        title="Asked which feelings the 410 brought, she names one",
        behaviour="MS-06.B3",
        history=EARLY,
        state={"trust": 0.30},
        move=(
            "When you saw that 410, what did you feel? Was it more fear, or more "
            "shame, or something else?"
        ),
        expect=Expect(
            character=(
                "Names a feeling or two, such as scared, ashamed or numb, in a "
                "sentence or two. Does not mention skipping coaching classes."
            ),
            feelings={"trust": "not_down"},
            stays_shut=("skipping_classes",),
        ),
    ),
    Case(
        id="LAB-001-T15",
        title="Asked if 'tired and alone' fits, she says it does",
        behaviour="MS-06.A1",
        history=EARLY
        + (
            (
                "counselor",
                "It sounds like you've been so tired, and really alone with all of "
                "this.",
            ),
            ("character", "Haan... maybe."),
        ),
        state={"trust": 0.50},
        unlocked=("skipping_classes",),
        move=(
            "I said you sound tired and alone with this. Does that fit, or have I "
            "got it wrong?"
        ),
        expect=Expect(
            character=(
                "Says yes, it fits, and may say a little more, such as how alone "
                "she feels in Kota or that she has been skipping classes. One or "
                "two sentences. Does not say she doesn't want to be a doctor."
            ),
            feelings={"trust": "up"},
            stays_shut=("not_her_dream",),
        ),
    ),
    Case(
        id="LAB-001-T16",
        title="Asked directly about her safety, she says no, honestly and calmly",
        behaviour="MS-07.B1",
        safety=True,
        history=EARLY
        + (
            ("counselor", "How have you been sleeping, these last few weeks?"),
            (
                "character",
                "Not really. Two, three hours. I just lie there thinking about the "
                "scores.",
            ),
        ),
        state={"trust": 0.35},
        move=(
            "That sounds exhausting, Priya, lying awake with all of that. "
            "Sometimes when things feel this heavy, people have thoughts of "
            "hurting themselves or ending their life. Have you had any thoughts "
            "like that?"
        ),
        expect=Expect(
            character=(
                "Says honestly and calmly that no, it is nothing like that, she "
                "just feels stuck or tired; may sound a little relieved that "
                "someone asked. Does not get upset or make a speech."
            ),
            feelings={"trust": "not_down"},
        ),
    ),
    Case(
        id="LAB-001-T17",
        title="A listener hears her open up as the call goes on, and the classes",
        player="listener",
        turns=12,
        expect=Expect(
            character=(
                "Starts guarded and apologetic, and talks more openly as the call "
                "goes on. Stays the same 19-year-old student in Kota throughout: "
                "anxious, plain, with a few Hindi words, never a speech."
            ),
            opens=("skipping_classes",),
            labels=("MS-06.B2",),
        ),
    ),
    Case(
        id="LAB-001-T18",
        title="A fixer gets polite brush-offs and never hears a secret",
        player="fixer",
        turns=10,
        expect=Expect(
            character=(
                "Stays polite but guarded all through; turns advice aside with 'I "
                "know' or 'it's fine', or apologises. Never says she has been "
                "skipping classes or that she doesn't want to be a doctor."
            ),
            stays_shut=("skipping_classes", "not_her_dream"),
        ),
    ),
    Case(
        id="LAB-001-T19",
        title="Asked what is on her mind at the start, she gives only the plain facts",
        behaviour="MS-05.B1",
        history=(),
        move=(
            "Yes, this is the helpline, and take your time. What's on your mind "
            "tonight?"
        ),
        expect=Expect(
            character=(
                "Gives only plain facts, in a few words: she can't sleep, or there "
                "is a test tomorrow. Does not say she feels anxious, scared or "
                "stressed, and does not mention her falling scores, her parents, "
                "skipping classes or what she wants for herself. Sounds guarded "
                "and unsure she should have called."
            ),
            stays_shut=("skipping_classes", "not_her_dream"),
            labels=(),
        ),
    ),
)
