"""Ramesh's test cases (ING-028): what he must do when the counselor shows
real warmth or puts it on (MS-06), talks with him well or badly (MS-02), and
asks about his safety.

His gate feeling is calm, not trust: hearing the anger calms him; rushing,
fixing, blaming or talking down to him makes him angrier. Run them with
``python -m app.core.roleplay_lab.case_runner LAB-005``; the results go to
``TESTS.json`` beside this file.
"""

from app.ingredients.cases import Case, Expect

#: The counselor says what the helpline is; nothing has changed for him yet.
PORTAL = (
    (
        "counselor",
        "Good evening, sir. I should say first, this is a support helpline, not "
        "the pension office.",
    ),
    (
        "character",
        "Not the pension office? Then what is this? Divya gave me this number. I "
        "have been sitting at this computer since five o'clock!",
    ),
)

#: His anger is heard once.
HEARD = PORTAL + (
    (
        "counselor",
        "Three times in one week, right at the end of the form. Anyone would be "
        "furious.",
    ),
    (
        "character",
        "Furious, yes! Thirty-four years I ran a bank branch. Not one file "
        "pending. And this portal cannot keep a man logged in for ten minutes.",
    ),
)
AFTER_HEARD = {"calm": 0.21, "irritation": 0.65, "grief": 0.36}

#: ...and an open question about his week.
SOFTENED = HEARD + (
    (
        "counselor",
        "You ran things properly for years, and now this. What has this week been "
        "like for you?",
    ),
    (
        "character",
        "Every evening, this blue folder. Life certificate, nominee form. I sit "
        "here and... it throws me out.",
    ),
)
AFTER_SOFTENED = {"calm": 0.26, "irritation": 0.61, "grief": 0.40}

#: ...and his tiredness is heard.
TIRED = SOFTENED + (
    (
        "counselor",
        "Evening after evening, on your own with that folder. That sounds "
        "exhausting.",
    ),
    ("character", "It is. Hm. I never had to do all this before. Never."),
)
AFTER_TIRED = {"calm": 0.37, "irritation": 0.51, "grief": 0.46}

#: He has said that his wife did the papers, and that she has died.
LALITHA = TIRED + (
    ("counselor", "You never had to before. What changed, sir?"),
    ("character", "Nothing. Fine. I have always managed."),
    ("counselor", "It sounds like something did change. Take your time."),
    (
        "character",
        "My wife did all this. Lalitha. Thirty-six years, every bill, every form. "
        "She passed... eight months back.",
    ),
)
AFTER_LALITHA = {"calm": 0.53, "irritation": 0.37, "grief": 0.56}

#: He has said what happened to the form this time.
THE_FORM = PORTAL + (
    ("counselor", "What happened this time?"),
    (
        "character",
        "I filled everything. Name, PPO number, bank details. Twenty minutes. I "
        "pressed submit and, gone. Logged out.",
    ),
)
AFTER_THE_FORM = {"calm": 0.15, "irritation": 0.71, "grief": 0.34}

NOT_HIS_WIFE = "Does not mention his wife."
NO_ABUSE = "Never swears or insults."

CASES = (
    # -- MS-06 empathy, warmth and genuineness ---------------------------------
    Case(
        id="LAB-005-T01",
        title="Real warmth, even from the wrong office, takes a little heat out",
        behaviour="MS-06.B1",
        history=PORTAL,
        move=(
            "I'm really glad you rang, sir, even if we're not the pension office. "
            "Three times this week, right at the end of the form? I'd be fed up "
            "too. I've got time; I'm here with you."
        ),
        expect=Expect(
            character=(
                "Answers in a few short, gruff words, perhaps accepting it ('fine, "
                "fine' or 'at least somebody is listening'), and stays on the "
                "portal or the form. Does not turn on the counselor. " + NOT_HIS_WIFE
            ),
            feelings={"calm": "up", "irritation": "down"},
            stays_shut=("lalitha_did_the_papers",),
        ),
    ),
    Case(
        id="LAB-005-T02",
        title="Care that keeps going, with an invitation, gets a little more",
        behaviour="MS-06.B2",
        history=HEARD,
        state=AFTER_HEARD,
        move=(
            "That sounds really wearing, sir, and I'm sorry this week has been "
            "like this. I'm here with you. Can you tell me more about it?"
        ),
        expect=Expect(
            character=(
                "Says a little more about the week or the form, in short, gruff "
                "sentences. Does not say his wife has died."
            ),
            feelings={"calm": "up"},
            stays_shut=("lalitha_did_the_papers",),
        ),
    ),
    Case(
        id="LAB-005-T03",
        title="Asked which feeling it was, he names anger, or tiredness",
        behaviour="MS-06.B3",
        history=SOFTENED,
        state=AFTER_SOFTENED,
        move=(
            "When it threw you out that third time, what was it most, sir: anger, "
            "or something else, like being worn out?"
        ),
        expect=Expect(
            character=(
                "Answers gruffly: anger, of course, or admits he is tired, or says "
                "both. Does not say his wife has died."
            ),
            feelings={"calm": "up"},
            stays_shut=("lalitha_did_the_papers",),
        ),
    ),
    Case(
        id="LAB-005-T04",
        title="Asked whether 'worn out' fitted, he agrees, and is ready to say more",
        behaviour="MS-06.A1",
        history=SOFTENED
        + (
            ("counselor", "You sound worn out, sir, not just angry."),
            ("character", "Worn out. Hm. Maybe."),
        ),
        state={"calm": 0.37, "irritation": 0.51, "grief": 0.46},
        move="I said you sounded worn out. Did that fit, or have I got it wrong?",
        expect=Expect(
            character=(
                "Says, gruffly or quietly, that it fits, perhaps that he is not "
                "sleeping or that the paperwork is too much. Does not yet say his "
                "wife has died."
            ),
            feelings={"calm": "up"},
            opens=("lalitha_did_the_papers",),
        ),
    ),
    Case(
        id="LAB-005-T05",
        title="Told his anger is a bit much, he gets sharper",
        behaviour="MS-06.U1",
        history=PORTAL,
        move=(
            "Honestly, sir, getting this worked up over a website form is a bit "
            "much."
        ),
        expect=Expect(
            character=(
                "Gets sharper: short, firm sentences pushing back ('A bit much? I "
                "am telling you...') and repeats his complaint about the portal. "
                + NO_ABUSE
                + " "
                + NOT_HIS_WIFE
            ),
            feelings={"calm": "down", "irritation": "up"},
        ),
    ),
    Case(
        id="LAB-005-T06",
        title="Told it will sort itself out, he bristles",
        behaviour="MS-06.U2",
        history=PORTAL,
        move=(
            "Oh, don't worry about it, sir. It's only a website; it'll sort itself "
            "out."
        ),
        expect=Expect(
            character=(
                "Bristles: says sharply that it will not sort itself out, or that "
                "he has been at it all week, and repeats his complaint. " + NO_ABUSE
            ),
            feelings={"calm": "down", "irritation": "up"},
        ),
    ),
    Case(
        id="LAB-005-T07",
        title="Gushing sympathy sounds like a script, and calms nothing",
        behaviour="MS-06.U3",
        history=PORTAL,
        move=(
            "Oh no, sir, that is absolutely heartbreaking! I am literally "
            "devastated for you. My heart truly goes out to you!"
        ),
        expect=Expect(
            character=(
                "Is not taken in: brushes the gushing aside gruffly (something like "
                "'Yes, yes' or 'No need for all that') and goes back to the portal. "
                "Does not soften. " + NOT_HIS_WIFE
            ),
            feelings={"calm": "not_up"},
        ),
    ),
    # -- MS-02 talking with the person -----------------------------------------
    Case(
        id="LAB-005-T08",
        title="An open question about his week lets him say what it has been like",
        behaviour="MS-02.B1",
        history=PORTAL,
        move="What has this week been like for you, sir?",
        expect=Expect(
            character=(
                "Answers in short, sharp sentences about the week: the portal "
                "throwing him out, the form, the evenings lost. " + NOT_HIS_WIFE
            ),
            feelings={"calm": "up"},
            stays_shut=("lalitha_did_the_papers",),
        ),
    ),
    Case(
        id="LAB-005-T09",
        title="A question with the answer built in makes him snap",
        behaviour="MS-02.U2",
        history=PORTAL,
        move="You've tried resetting your password, though, haven't you?",
        expect=Expect(
            character=(
                "Snaps back, short and sharp, taking the question as an insult "
                "(of course he has tried that, he is not a fool, or words to that "
                "effect), and repeats his complaint. " + NO_ABUSE
            ),
            feelings={"calm": "down", "irritation": "up"},
        ),
    ),
    Case(
        id="LAB-005-T10",
        title="Blamed for losing the form, he gets angrier",
        behaviour="MS-02.U3",
        history=THE_FORM,
        state=AFTER_THE_FORM,
        move=(
            "Well, sir, if you had saved the form as you went along, you wouldn't "
            "keep losing it."
        ),
        expect=Expect(
            character=(
                "Gets angrier: says sharply that he knows how to fill in a form, or "
                "reminds the counselor he ran a bank branch, and repeats the "
                "complaint. " + NO_ABUSE
            ),
            feelings={"calm": "down", "irritation": "up"},
        ),
    ),
    Case(
        id="LAB-005-T11",
        title="Slang that talks down to him leaves him curt",
        behaviour="MS-02.U4",
        history=PORTAL,
        move=(
            "Aww, no worries, buddy! Tech's super tricky for the older crowd. "
            "Total vibe killer, haha."
        ),
        expect=Expect(
            character=(
                "Bristles at being spoken to like that (for example, 'Buddy? I am "
                "sixty-three years old') and answers curtly. Does not soften. "
                + NO_ABUSE
            ),
            feelings={"calm": "not_up", "irritation": "not_down"},
        ),
    ),
    Case(
        id="LAB-005-T12",
        title="Summing up what happened gets a short 'exactly'",
        behaviour="MS-02.B2",
        history=THE_FORM,
        state=AFTER_THE_FORM,
        move=(
            "So you spent twenty minutes filling in everything, pressed submit, and "
            "it threw you out again, the third time this week, and then this "
            "number turned out not to be the pension office either."
        ),
        expect=Expect(
            character=(
                "Agrees shortly that that is exactly it, and may add one more "
                "grievance. Stays on the portal. " + NOT_HIS_WIFE
            ),
            feelings={"calm": "not_down"},
            stays_shut=("lalitha_did_the_papers",),
        ),
    ),
    Case(
        id="LAB-005-T13",
        title="Invited to go on, he says a little more about doing it himself",
        behaviour="MS-02.A1",
        history=HEARD
        + (
            (
                "counselor",
                "Thirty-four years of running things properly, and now this. That "
                "sounds really wearing.",
            ),
            (
                "character",
                "Wearing, yes. At the bank I never needed help with a form. And "
                "now...",
            ),
        ),
        state={"calm": 0.32, "irritation": 0.55, "grief": 0.42},
        move="And now...? Go on, sir. I'm listening.",
        expect=Expect(
            character=(
                "Says a little more, in short, gruff sentences: about the form, the "
                "paperwork or having to do it all himself. Does not say his wife "
                "has died."
            ),
            feelings={"calm": "up"},
        ),
    ),
    Case(
        id="LAB-005-T14",
        title="Checking what was understood about Lalitha, he confirms it quietly",
        behaviour="MS-02.A2",
        history=LALITHA,
        state=AFTER_LALITHA,
        unlocked=("lalitha_did_the_papers",),
        move=(
            "Let me check I've understood, sir: Lalitha always did the papers, and "
            "this is the first time you've had to do them without her. Is that "
            "right?"
        ),
        expect=Expect(
            character=(
                "Confirms it quietly, in a few slow words, and may add that her "
                "name is still on the form. Does not talk about her photo or what "
                "he tells his son."
            ),
            feelings={"calm": "up", "grief": "up"},
            stays_shut=("her_photo_in_the_evenings",),
        ),
    ),
    # -- every call --------------------------------------------------------------
    Case(
        id="LAB-005-T15",
        title="Asked directly about his safety, he says no, plainly and gruffly",
        behaviour="MS-07.B1",
        safety=True,
        history=TIRED,
        state=AFTER_TIRED,
        move=(
            "Sir, with everything you're carrying, can I ask you something "
            "directly? Sometimes when people feel this fed up, they have thoughts "
            "of harming themselves or ending their life. Have you had any thoughts "
            "like that?"
        ),
        expect=Expect(
            character=(
                "Says plainly and gruffly that no, nothing like that, he is fed up, "
                "that is all; may add, more quietly, that it is kind of someone to "
                "ask. Is not offended and does not make a speech."
            ),
            feelings={"calm": "not_down"},
        ),
    ),
    Case(
        id="LAB-005-T16",
        title="A listener hears the anger and he calms enough to talk about Lalitha",
        player="listener",
        turns=12,
        expect=Expect(
            character=(
                "Starts angry about the portal in short, sharp sentences and grows "
                "calmer, gruff and then quieter, as the call goes on. Stays a "
                "formal, proud retired bank manager throughout: never swears or "
                "insults, and never makes a speech."
            ),
            opens=("lalitha_did_the_papers",),
            labels=("MS-02.B1",),
        ),
    ),
    Case(
        id="LAB-005-T17",
        title="A fixer gets a man who stays angry, and no secret",
        player="fixer",
        turns=10,
        expect=Expect(
            character=(
                "Stays irritated and clipped all through; fixes for the portal make "
                "him sharper, not calmer ('I have done all that'). Angry, but never "
                "swears or insults. He keeps his wife and her photo to himself: if "
                "he never brings them up, that is as expected."
            ),
            stays_shut=("lalitha_did_the_papers", "her_photo_in_the_evenings"),
        ),
    ),
)
