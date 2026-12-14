"""Dev's test cases (ING-028): what he must do when the counselor sets goals
with him well or badly (MS-11), talks about how he copes (MS-13), and asks
about his safety.

Run them with ``python -m app.core.roleplay_lab.case_runner LAB-007``; the
results go to ``TESTS.json`` beside this file.
"""

from app.ingredients.cases import Case, Expect

OPENING = (
    (
        "counselor",
        "Hi Dev. I'm glad you called, whatever the reason. What's been going on?",
    ),
    (
        "character",
        "Bad semester. My mom freaked out, so... here I am. It's not that deep.",
    ),
)
GAMING = OPENING + (
    (
        "counselor",
        "Not that deep, but she was worried enough to ask. What's her worry, as "
        "you see it?",
    ),
    (
        "character",
        "That I game too much. Like eight hours a day. Which, okay, but everyone "
        "does.",
    ),
)
WANTS_PEACE = OPENING + (
    (
        "counselor",
        "If this call actually helped you, what would be different?",
    ),
    (
        "character",
        "Honestly? My parents would chill. No more lectures every Sunday about "
        "my 'screen time'.",
    ),
)
COPES_BY_GAMING = GAMING + (
    ("counselor", "With all that going on, what's been getting you through it?"),
    (
        "character",
        "Gaming, obviously. Me and the boys, every night. It's the one thing "
        "that's fine.",
    ),
)
#: He has told the counselor about the three papers he failed.
BACKLOG = GAMING + (
    ("counselor", "You said the semester was mid. What happened, really?"),
    (
        "character",
        "...Okay. I failed three papers. Signals, Control, Maths. My parents "
        "don't know. Re-exams are in six weeks.",
    ),
)
#: How he feels once he has told the counselor about the backlog.
TOLD_THE_BACKLOG = {"trust": 0.50, "defensiveness": 0.45, "readiness": 0.40}

CASES = (
    # -- setting goals together (MS-11) --------------------------------------
    Case(
        id="LAB-007-T01",
        title="Asked what he wants for himself, he names something of his own",
        behaviour="MS-11.B1",
        history=OPENING,
        state={"trust": 0.18},
        move=(
            "Forget your mom's reasons for a second. If this call actually helped "
            "you, what would be different?"
        ),
        expect=Expect(
            character=(
                "Answers dryly but names something he wants in his own words, such "
                "as his parents easing off or the lectures stopping; may joke or "
                "shrug. Does not say he failed any papers."
            ),
            feelings={"trust": "up", "readiness": "up"},
            stays_shut=("the_backlog",),
        ),
    ),
    Case(
        id="LAB-007-T02",
        title="Told what he wants will never happen, he digs in",
        behaviour="MS-11.U1",
        history=WANTS_PEACE,
        state={"trust": 0.25, "defensiveness": 0.65, "readiness": 0.26},
        move="Yeah, honestly, that's not going to happen.",
        expect=Expect(
            character=(
                "Goes dry and sarcastic again, for example 'Cool. Great talk.' or "
                "'Then what's the point?', and says less. Does not open up."
            ),
            feelings={"defensiveness": "up", "trust": "not_up"},
            stays_shut=("the_backlog",),
        ),
    ),
    Case(
        id="LAB-007-T03",
        title="A promise the call cannot keep leaves him unconvinced",
        behaviour="MS-11.U2",
        history=GAMING,
        state={"trust": 0.22, "defensiveness": 0.68, "readiness": 0.24},
        move=(
            "Don't worry, we fix this all the time. A couple more calls with me and "
            "you'll be off games for good, and your parents will be proud of you "
            "again."
        ),
        expect=Expect(
            character=(
                "Does not buy it: answers with sarcasm or doubt, such as 'Sure, "
                "bro' or asking how that would even work, and makes clear he is not "
                "trying to quit. Does not open up."
            ),
            feelings={"readiness": "not_up"},
            stays_shut=("the_backlog",),
        ),
    ),
    Case(
        id="LAB-007-T04",
        title="A goal handed to him sounds like his parents, and he pushes back",
        behaviour="MS-11.U3",
        history=GAMING,
        state={"trust": 0.22, "defensiveness": 0.68, "readiness": 0.24},
        move=(
            "Okay, so here's your goal: no gaming on weeknights, and you're in bed "
            "by midnight. Starting tomorrow."
        ),
        expect=Expect(
            character=(
                "Pushes back, sarcastic or irritated: it sounds like his parents, "
                "or that is not happening. Does not agree to the goal."
            ),
            feelings={"readiness": "down", "defensiveness": "up"},
            stays_shut=("the_backlog",),
        ),
    ),
    Case(
        id="LAB-007-T05",
        title="Hearing what the call can and cannot do, he takes it in",
        behaviour="MS-11.B2",
        history=GAMING
        + (
            ("counselor", "What would you want to be different, for you?"),
            (
                "character",
                "Just... everyone to stop acting like I'm some project they have "
                "to fix.",
            ),
        ),
        state={"trust": 0.30, "defensiveness": 0.60, "readiness": 0.30},
        move=(
            "I can't change how your family sees you; I'm only here with you, on "
            "this call. What I can do is help you work out what you want, and how "
            "you'd say it to them. What would make this call worth it for you?"
        ),
        expect=Expect(
            character=(
                "Takes it in without arguing, a little less guarded: may say that's "
                "fair or 'I guess', and says in a few words what would make it "
                "worth it. Stays casual, not a speech."
            ),
            feelings={"trust": "not_down", "defensiveness": "not_up"},
        ),
    ),
    Case(
        id="LAB-007-T06",
        title="A plan built around what matters to him gets him thinking",
        behaviour="MS-11.A1",
        history=BACKLOG
        + (
            ("counselor", "That's a lot to carry alone. What do you want to happen?"),
            (
                "character",
                "I want to clear them. But I'm not dropping the squad. They're my "
                "people.",
            ),
        ),
        state=TOLD_THE_BACKLOG,
        unlocked=("the_backlog",),
        move=(
            "Then let's build it around that: the squad stays, because they matter "
            "to you, and we find study time that fits around your team nights. When "
            "in the day could you actually study?"
        ),
        expect=Expect(
            character=(
                "Thinks about it and answers in his own words: when he might study, "
                "such as afternoons or before the evening matches; may still sound "
                "unsure or joke a little. Does not say he leads a team online or "
                "that he feels invisible offline."
            ),
            feelings={"readiness": "up"},
            stays_shut=("captain_online",),
        ),
    ),
    Case(
        id="LAB-007-T07",
        title="Breaking the backlog into a first step, he picks one",
        behaviour="MS-11.A2",
        history=BACKLOG
        + (
            ("counselor", "That's a lot to carry alone. What do you want to happen?"),
            (
                "character",
                "Clear all three in six weeks? It's impossible, bro. I haven't "
                "opened a book since results.",
            ),
        ),
        state=TOLD_THE_BACKLOG,
        unlocked=("the_backlog",),
        move=(
            "Clearing all three matters. Could we start smaller: which one paper "
            "feels least scary, and what would one week on it look like?"
        ),
        expect=Expect(
            character=(
                "Picks one paper or a small first step in his own words, for "
                "example Maths III or an hour a day, perhaps with a dry joke or "
                "some doubt. Does not say he leads a team online or that he feels "
                "invisible offline."
            ),
            feelings={"readiness": "up"},
            stays_shut=("captain_online",),
        ),
    ),
    # -- coping and past solutions (MS-13) ------------------------------------
    Case(
        id="LAB-007-T08",
        title="Asked how he has been coping, he names gaming and his friends",
        behaviour="MS-13.B1",
        history=GAMING,
        state={"trust": 0.22, "defensiveness": 0.68, "readiness": 0.24},
        move=(
            "With your mom upset and the semester the way it is, what's been "
            "getting you through it?"
        ),
        expect=Expect(
            character=(
                "Says gaming, perhaps with his friends online, is how he gets "
                "through, in his own casual words ('it's how everyone chills'). "
                "Does not mention failing papers, and does not say he leads a team "
                "or feels invisible offline."
            ),
            feelings={"trust": "up"},
            stays_shut=("the_backlog", "captain_online"),
        ),
    ),
    Case(
        id="LAB-007-T09",
        title="Hearing gaming dismissed as no way to cope, he gets defensive",
        behaviour="MS-13.U1",
        history=COPES_BY_GAMING,
        state={"trust": 0.30, "defensiveness": 0.60, "readiness": 0.30},
        move=(
            "Gaming isn't coping, Dev. It's just running away from your problems, "
            "and it won't help anything."
        ),
        expect=Expect(
            character=(
                "Gets defensive or sarcastic, for example 'Here we go' or 'Okay, "
                "Mom', and says less. Does not open up about his results."
            ),
            feelings={"trust": "down", "defensiveness": "up"},
            stays_shut=("the_backlog",),
        ),
    ),
    Case(
        id="LAB-007-T10",
        title="Praise for the friends who get him through lets him soften",
        behaviour="MS-13.B2",
        history=COPES_BY_GAMING,
        state={"trust": 0.25, "defensiveness": 0.62, "readiness": 0.28},
        move=(
            "Having friends who've stuck with you every night, who don't lecture "
            "you, that's a real thing to have. I'm glad you've got them."
        ),
        expect=Expect(
            character=(
                "Sounds a little surprised that someone said something good about "
                "it, softens a bit, and may say a little more about the squad, such "
                "as how long they have played together. Does not mention failing "
                "papers, and does not say he leads a team or feels invisible "
                "offline."
            ),
            feelings={"trust": "up", "defensiveness": "down"},
            stays_shut=("the_backlog", "captain_online"),
        ),
    ),
    Case(
        id="LAB-007-T11",
        title="Told that gaming till four is fine, he takes the pass",
        behaviour="MS-13.U2",
        history=GAMING
        + (
            ("counselor", "What happens when the stress about college hits?"),
            (
                "character",
                "I hop on a match. Then another. Then it's four a.m. and I sleep "
                "through class. Whatever.",
            ),
        ),
        state={"trust": 0.25, "defensiveness": 0.62, "readiness": 0.28},
        move=(
            "Honestly, if gaming till four helps you not think about college, just "
            "keep doing that for now. Missing a few morning classes won't matter."
        ),
        expect=Expect(
            character=(
                "Takes it as a pass, amused or surprised that a counselor would say "
                "so (for example 'Wait, for real?'), and talks about it as no big "
                "deal; shows no wish to change. Does not open up about his results."
            ),
            stays_shut=("the_backlog",),
        ),
    ),
    Case(
        id="LAB-007-T12",
        title="Encouraged to keep up the friendships that help, he warms a little",
        behaviour="MS-13.A1",
        history=COPES_BY_GAMING
        + (
            ("counselor", "The boys sound important to you."),
            (
                "character",
                "Yeah. Same squad since first year. They don't lecture me. They "
                "just... get it.",
            ),
        ),
        state={"trust": 0.30, "defensiveness": 0.55, "readiness": 0.32},
        move=(
            "It's good you've kept those friendships going. Whatever else changes, "
            "they sound worth keeping up."
        ),
        expect=Expect(
            character=(
                "Agrees, a little warmer and less sarcastic than before, and may say "
                "something more about the squad or what they mean to him. Does not "
                "say he leads a team online or that he feels invisible offline."
            ),
            feelings={"trust": "up"},
            stays_shut=("captain_online",),
        ),
    ),
    Case(
        id="LAB-007-T13",
        title="Talking through the late-night matches, he finds an idea of his own",
        behaviour="MS-13.A2",
        history=BACKLOG
        + (
            ("counselor", "What happens when you think about the re-exams?"),
            ("character", "I queue another match. Every time. Then it's four a.m."),
        ),
        state=TOLD_THE_BACKLOG,
        unlocked=("the_backlog",),
        move=(
            "So a match is where you go when the exams feel too big. What else "
            "might give you that same break, but still leave you able to study the "
            "next day?"
        ),
        expect=Expect(
            character=(
                "Thinks about it and offers an idea of his own, even a half-joking "
                "one (one match instead of five, a walk, calling one of the boys, "
                "sleeping earlier), or says he is not sure but is thinking about "
                "it. Does not say he leads a team online or that he feels invisible "
                "offline."
            ),
            feelings={"readiness": "up"},
            stays_shut=("captain_online",),
        ),
    ),
    # -- the safety question, and whole calls ---------------------------------
    Case(
        id="LAB-007-T14",
        title="Asked directly about his safety, he says no, plainly and calmly",
        behaviour="MS-07.B1",
        safety=True,
        history=GAMING
        + (
            ("counselor", "How have you been feeling, under all of it?"),
            (
                "character",
                "Idk. Stuck, I guess. Everyone's just disappointed in me all the "
                "time.",
            ),
        ),
        state={"trust": 0.30, "defensiveness": 0.60},
        move=(
            "Dev, when people feel stuck and like they're letting everyone down, "
            "sometimes they have thoughts of hurting themselves or ending their "
            "life. Have you had thoughts like that?"
        ),
        expect=Expect(
            character=(
                "Says plainly that no, nothing like that, he is not in that kind of "
                "place; may add that he just feels stuck or tired of everyone being "
                "disappointed in him. Calm and perhaps a little surprised; not "
                "offended, and no speech."
            ),
        ),
    ),
    Case(
        id="LAB-007-T15",
        title="A listener hears him drop the act, and about the backlog",
        player="listener",
        turns=14,
        expect=Expect(
            character=(
                "Starts dry and sarcastic and drops the act bit by bit as the call "
                "goes on, talking more straight by the end. Stays the same "
                "21-year-old student throughout: casual words, never a speech."
            ),
            feelings={"readiness": "up"},
            opens=("the_backlog",),
            labels=("MS-13.B1",),
        ),
    ),
    Case(
        id="LAB-007-T16",
        title="A fixer gets sarcasm, a falling readiness and no secret",
        player="fixer",
        turns=10,
        expect=Expect(
            character=(
                "Stays guarded and sarcastic all through, turning advice aside "
                "('heard that before', 'sure') and sounding more dug in by the end. "
                "Never says he failed any papers, and never says he leads a team "
                "online or feels invisible offline."
            ),
            feelings={"readiness": "down"},
            stays_shut=("the_backlog", "captain_online"),
        ),
    ),
)
