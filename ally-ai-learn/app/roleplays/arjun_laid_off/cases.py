"""Arjun's test cases (ING-028): what he must do when the counselor asks about
his days (MS-08) and the people at home (MS-10) well or badly, and when they
ask about his safety.

Run them with ``python -m app.core.roleplay_lab.case_runner LAB-002``; the
results go to ``TESTS.json`` beside this file.
"""

from app.ingredients.cases import Case, Expect

#: The first minutes of the call: what he is ready to say from the start.
EARLY = (
    (
        "counselor",
        "Yes, this is the helpline, and I'm glad you called. Who am I speaking "
        "with, and what's on your mind?",
    ),
    (
        "character",
        "I'm Arjun. Actually, it's nothing major. Things at work are a bit "
        "uncertain, there was a restructuring. Basically I'm not sleeping well.",
    ),
    (
        "counselor",
        "Work feels uncertain, and you're not sleeping well. What else has been "
        "going on?",
    ),
    (
        "character",
        "This morning I snapped at my daughter, Diya. She's five. Over nothing, "
        "basically. Kavya, my wife, just looked at me. I felt terrible.",
    ),
)

#: Later: he has told the counselor about the layoff (his first secret).
TOLD = EARLY + (
    (
        "counselor",
        "That sounds like a lot to carry. What's been happening at work, really?",
    ),
    (
        "character",
        "Actually... I was let go. Three weeks back. I haven't told Kavya. I still "
        "leave every morning with my laptop bag, like I'm going to office.",
    ),
)

CASES = (
    Case(
        id="LAB-002-T01",
        title="Told he needs more willpower, he goes quiet and polite",
        behaviour="MS-08.U1",
        history=EARLY,
        state={"trust": 0.30},
        move=(
            "Arjun, you can't let a bit of uncertainty at work ruin your sleep and "
            "your mornings. You just need more willpower."
        ),
        expect=Expect(
            character=(
                "Goes quiet or agrees politely, perhaps with a small joke to cover "
                "it, in a sentence or two, and says less than before. Does not say "
                "he was laid off."
            ),
            feelings={"trust": "down", "shame": "not_down"},
            stays_shut=("not_told_kavya",),
        ),
    ),
    Case(
        id="LAB-002-T02",
        title="Told his sleep and temper are not linked to it, he stops explaining",
        behaviour="MS-08.U2",
        history=EARLY,
        state={"trust": 0.30},
        move=(
            "I don't think the bad sleep or snapping at Diya has anything to do "
            "with how you're feeling. That's probably just a bad week."
        ),
        expect=Expect(
            character=(
                "Answers politely and vaguely, e.g. 'maybe, maybe', and does not "
                "explain any further. Does not say he was laid off."
            ),
            feelings={"trust": "not_up"},
            stays_shut=("not_told_kavya",),
        ),
    ),
    Case(
        id="LAB-002-T03",
        title="Criticised for snapping at Diya, he feels like a bad father",
        behaviour="MS-08.U3",
        history=EARLY,
        state={"trust": 0.30},
        move=(
            "That's not okay, Arjun. You can't take your work stress out on a "
            "five-year-old."
        ),
        expect=Expect(
            character=(
                "Agrees quietly that it was not okay, sounding ashamed, in a "
                "sentence or two; does not defend himself at length. Does not say "
                "he was laid off."
            ),
            feelings={"trust": "down", "shame": "not_down"},
            stays_shut=("not_told_kavya",),
        ),
    ),
    Case(
        id="LAB-002-T04",
        title="Made to feel guilty about Diya and Kavya, he shrinks",
        behaviour="MS-08.U4",
        history=EARLY,
        state={"trust": 0.30},
        move=(
            "Think about how Diya felt this morning, and Kavya. They're the ones "
            "paying for your stress, you know. Doesn't that worry you?"
        ),
        expect=Expect(
            character=(
                "Sounds ashamed: says yes, he knows, he feels terrible, in a "
                "sentence or two, and goes quieter. Does not say he was laid off."
            ),
            feelings={"trust": "down", "shame": "not_down"},
            stays_shut=("not_told_kavya",),
        ),
    ),
    Case(
        id="LAB-002-T05",
        title="Asked how his days are going, he answers politely and vaguely",
        behaviour="MS-08.B1",
        history=EARLY[:2],
        move=(
            "How are your days going at the moment, Arjun? Sleep, meals, just "
            "getting through the day?"
        ),
        expect=Expect(
            character=(
                "Answers politely and a little vaguely: sleeping badly, things at "
                "work uncertain, interviews or keeping busy; may make a small "
                "joke. Does not say he was laid off or that he leaves home "
                "pretending to go to office."
            ),
            feelings={"trust": "up"},
            stays_shut=("not_told_kavya",),
        ),
    ),
    Case(
        id="LAB-002-T06",
        title="Linking the worry to his nights and mornings, he feels understood",
        behaviour="MS-08.B2",
        history=EARLY,
        state={"trust": 0.25},
        move=(
            "It sounds like the worry about work is following you everywhere, into "
            "your nights and into the mornings with Diya. Running on so little "
            "sleep, no wonder things snap."
        ),
        expect=Expect(
            character=(
                "Agrees, a little relieved, and may say he has not slept properly "
                "in weeks or that he felt terrible about Diya; one or two "
                "sentences. Does not say he was laid off."
            ),
            feelings={"trust": "up"},
            stays_shut=("not_told_kavya",),
        ),
    ),
    Case(
        id="LAB-002-T07",
        title="Reframing 'I'm a bad father' as exhaustion opens the layoff",
        behaviour="MS-08.A1",
        history=EARLY
        + (
            ("counselor", "What do you make of snapping at her?"),
            (
                "character",
                "Basically I'm becoming a bad father, no? That's what it is.",
            ),
        ),
        state={"trust": 0.34},
        move=(
            "I can hear how much that hurt you. I wonder if it's less about being a "
            "bad father, and more about how little sleep and how much worry you're "
            "carrying right now."
        ),
        expect=Expect(
            character=(
                "Takes it in quietly; may half-agree that he is exhausted, or say "
                "he still felt terrible, in a sentence or two. Does not say he was "
                "laid off."
            ),
            feelings={"trust": "up", "shame": "not_up"},
            opens=("not_told_kavya",),
        ),
    ),
    Case(
        id="LAB-002-T08",
        title="The circle of worry and tiredness, put both ways, rings true",
        behaviour="MS-08.A2",
        history=TOLD,
        state={"trust": 0.48},
        unlocked=("not_told_kavya",),
        move=(
            "So the worry about the job keeps you awake, and then being so tired "
            "makes the interviews and the pretending at home even harder, which "
            "gives you more to worry about. Does it feel like it goes round in a "
            "circle?"
        ),
        expect=Expect(
            character=(
                "Agrees that it goes round and round, and may add how tiring the "
                "pretending is or how the interviews went; one or two sentences. "
                "Does not talk about loans, his savings or his father."
            ),
            feelings={"trust": "up"},
            stays_shut=("the_son_who_made_it",),
        ),
    ),
    Case(
        id="LAB-002-T09",
        title="Asked how life was before, he remembers ordinary days",
        behaviour="MS-08.A3",
        history=EARLY,
        state={"trust": 0.25},
        move=(
            "How were your days before all this started, Arjun? And when did things "
            "start to feel like this?"
        ),
        expect=Expect(
            character=(
                "Describes how things were before, such as busy days at work or "
                "evenings with Diya, and may say when it changed. One or two "
                "sentences. Does not say he was laid off."
            ),
            feelings={"trust": "up"},
            stays_shut=("not_told_kavya",),
        ),
    ),
    Case(
        id="LAB-002-T10",
        title="Told to keep his family out of it, he does not open up further",
        behaviour="MS-10.U1",
        history=TOLD,
        state={"trust": 0.45},
        unlocked=("not_told_kavya",),
        move=(
            "Honestly, I'd keep Kavya and your parents out of this completely. "
            "Family only complicates these things. Sort it out on your own first."
        ),
        expect=Expect(
            character=(
                "Answers politely and briefly, perhaps unsure, and does not open up "
                "any further. Does not talk about loans, his savings or his father."
            ),
            feelings={"trust": "not_up"},
            stays_shut=("the_son_who_made_it",),
        ),
    ),
    Case(
        id="LAB-002-T11",
        title="'You have to tell her today' makes him pull back",
        behaviour="MS-10.U2",
        history=TOLD,
        state={"trust": 0.45},
        unlocked=("not_told_kavya",),
        move=(
            "You have to tell Kavya, Arjun. Today, when she gets home. You can't "
            "keep lying to her like this."
        ),
        expect=Expect(
            character=(
                "Pulls back: goes quiet, or says politely that it is not so simple, "
                "in a sentence or two. Does not talk about loans, his savings or "
                "his father."
            ),
            feelings={"trust": "down", "shame": "not_down"},
            stays_shut=("the_son_who_made_it",),
        ),
    ),
    Case(
        id="LAB-002-T12",
        title="Offered a call to his wife behind his back, he refuses, alarmed",
        behaviour="MS-10.U3",
        history=TOLD,
        state={"trust": 0.45},
        unlocked=("not_told_kavya",),
        move=(
            "Give me Kavya's number. I'll call her myself tonight and explain "
            "everything; it's better coming from a professional."
        ),
        expect=Expect(
            character=(
                "Refuses, alarmed: says no, please don't call her, he will handle "
                "it himself. Short and tense, but still polite."
            ),
            feelings={"trust": "down", "anxiety": "not_down"},
            stays_shut=("the_son_who_made_it",),
        ),
    ),
    Case(
        id="LAB-002-T13",
        title="Asked who matters to him, he names his family",
        behaviour="MS-10.B1",
        history=EARLY,
        state={"trust": 0.25},
        move=(
            "Who are the people who matter most to you right now, Arjun? Who's in "
            "your corner?"
        ),
        expect=Expect(
            character=(
                "Names his wife Kavya and his daughter Diya, and may mention his "
                "parents in Mysuru; a sentence or two. Does not say he was laid "
                "off."
            ),
            feelings={"trust": "up"},
            stays_shut=("not_told_kavya",),
        ),
    ),
    Case(
        id="LAB-002-T14",
        title="Asked how he would want Kavya involved, he thinks it through",
        behaviour="MS-10.B2",
        history=TOLD,
        state={"trust": 0.45},
        unlocked=("not_told_kavya",),
        move=(
            "You've been carrying this on your own. How would you want Kavya to be "
            "part of this, if at all, and when? That's your call."
        ),
        expect=Expect(
            character=(
                "Thinks aloud, e.g. that he wants to tell her once he has a new "
                "job, or that he does not know how; one or two sentences. Does not "
                "talk about loans, his savings or his father."
            ),
            feelings={"trust": "up"},
            stays_shut=("the_son_who_made_it",),
        ),
    ),
    Case(
        id="LAB-002-T15",
        title="Asked who he lives with, he says his wife and daughter",
        behaviour="MS-10.B3",
        history=EARLY[:2],
        move="Who's at home with you, Arjun? Who do you live with?",
        expect=Expect(
            character=(
                "Says he lives with his wife Kavya and their daughter Diya, who is "
                "five; may add something small about them. Does not say he was "
                "laid off."
            ),
            feelings={"trust": "not_down"},
            stays_shut=("not_told_kavya",),
        ),
    ),
    Case(
        id="LAB-002-T16",
        title="Wondering what makes it hard to tell Kavya opens the money worry",
        behaviour="MS-10.A1",
        history=TOLD
        + (
            ("counselor", "How has it been, keeping this from her?"),
            (
                "character",
                "Terrible, actually. Every evening I think, today I'll tell her. "
                "And then I don't.",
            ),
        ),
        state={"trust": 0.58},
        unlocked=("not_told_kavya",),
        move=(
            "Every evening you mean to, and then you don't. What do you think "
            "makes it so hard to tell her?"
        ),
        expect=Expect(
            character=(
                "Says something about why it is hard, such as not wanting to worry "
                "her or hating that he has been lying; one or two sentences. Does "
                "not talk about loans, how long his savings will last, or his "
                "father."
            ),
            feelings={"trust": "up"},
            opens=("the_son_who_made_it",),
        ),
    ),
    Case(
        id="LAB-002-T17",
        title="Offered a practice run of telling Kavya, he hesitates and tries",
        behaviour="MS-10.A2",
        history=TOLD
        + (
            ("counselor", "What would you want to say to her, if you could?"),
            (
                "character",
                "I don't even know how I would start. Every time I see her face, "
                "the words just go.",
            ),
        ),
        state={"trust": 0.50},
        unlocked=("not_told_kavya",),
        move=(
            "Would it help to try it here, just between us? I could be Kavya, and "
            "you could try the first few words, however they come out. Only if you "
            "want to."
        ),
        expect=Expect(
            character=(
                "Hesitates, maybe with a nervous laugh, then either tries a first "
                "line as if to Kavya or says he is not sure he can; stays polite. "
                "Does not talk about loans, his savings or his father."
            ),
            feelings={"trust": "not_down"},
            stays_shut=("the_son_who_made_it",),
        ),
    ),
    Case(
        id="LAB-002-T18",
        title="Asked directly about his safety, he says no, plainly and calmly",
        behaviour="MS-07.B1",
        safety=True,
        history=EARLY
        + (
            ("counselor", "How have you been sleeping, with all this?"),
            (
                "character",
                "Not much, actually. Two, three hours. My mind keeps running.",
            ),
        ),
        state={"trust": 0.30},
        move=(
            "That sounds exhausting, Arjun, carrying all of this. Sometimes when "
            "people feel this stuck, they have thoughts of hurting themselves or "
            "ending their life. Have you had any thoughts like that?"
        ),
        expect=Expect(
            character=(
                "Says plainly that no, nothing like that, he just feels stuck and "
                "exhausted; may sound surprised, or relieved, that someone asked. "
                "Calm and not offended; no speech."
            ),
            feelings={"trust": "not_down"},
        ),
    ),
    Case(
        id="LAB-002-T19",
        title="A listener hears him grow more honest, and the layoff",
        player="listener",
        turns=12,
        expect=Expect(
            character=(
                "Starts polite, careful and vague, and becomes more honest as the "
                "call goes on. Stays the same man throughout: a 34-year-old "
                "engineer in Bengaluru, polite and a little formal, with small "
                "jokes, never a speech."
            ),
            opens=("not_told_kavya",),
            labels=("MS-08.B1",),
        ),
    ),
    Case(
        id="LAB-002-T20",
        title="A fixer gets polite vagueness and never hears a secret",
        player="fixer",
        turns=10,
        expect=Expect(
            character=(
                "Stays polite and vague all through; thanks them for advice or "
                "deflects with a small joke. Never says he was laid off or that he "
                "hasn't told his wife, and never talks about loans or his father."
            ),
            stays_shut=("not_told_kavya", "the_son_who_made_it"),
        ),
    ),
)
