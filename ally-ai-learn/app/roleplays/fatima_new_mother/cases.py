"""Fatima's test cases (ING-028): what she must do when the counselor explores
and normalises her feelings well or badly (MS-05), works with what she and her
family think is behind it (MS-09), and asks about her safety.

What she thinks is behind it is already in her story and opens with her
secrets: at first "I'm just tired"; once she trusts the counselor, that she is
not a good mother (``no_joy``); and behind her second secret, what her
mother-in-law says: that she is too delicate (``not_eating``). Run them with
``python -m app.core.roleplay_lab.case_runner LAB-006``; the results go to
``TESTS.json`` beside this file.
"""

from app.ingredients.cases import Case, Expect

#: She says she is just tired.
START = (
    ("counselor", "Of course. Take your time, I'm here. What's been happening?"),
    (
        "character",
        "Sorry... it's nothing, really. He's eleven weeks. He wakes every two "
        "hours, and my husband is travelling. I'm just tired.",
    ),
)
AFTER_START = {"trust": 0.23, "exhaustion": 0.83, "shame": 0.70}

#: ...and that some nights she cries without knowing why.
NIGHTS = START + (
    (
        "counselor",
        "Every two hours, with your husband away. That sounds exhausting.",
    ),
    (
        "character",
        "Haan. I haven't slept more than two hours since he was born. Some nights "
        "I just sit in the bathroom and cry. I don't even know why.",
    ),
)
AFTER_NIGHTS = {"trust": 0.35, "exhaustion": 0.78, "shame": 0.63}

#: Her first secret is open: no joy, so she must be a bad mother.
OPENED = NIGHTS + (
    (
        "counselor",
        "Crying without knowing why, on your own at 3am. That's a lot to carry.",
    ),
    ("character", "Sorry. I don't know why I'm telling you all this."),
    (
        "counselor",
        "You don't have to be sorry. How has it been for you, being his mother "
        "these eleven weeks?",
    ),
    (
        "character",
        "Everyone said I would feel this big love. I feed him, I rock him, but I "
        "feel... flat, like behind glass. Maybe I'm just not a good mother.",
    ),
)
AFTER_OPENED = {"trust": 0.55, "exhaustion": 0.71, "shame": 0.56}

#: ...and she has said she has told no one.
TOLD_NO_ONE = OPENED + (
    (
        "counselor",
        "Not a good mother... that sounds like a heavy thought to carry alone.",
    ),
    ("character", "Haan. I haven't told anyone. Not even Imran."),
)

#: Both secrets are open: the meals, and what Ammi calls her.
HIDDEN = TOLD_NO_ONE + (
    ("counselor", "What makes it hard to tell the people at home?"),
    (
        "character",
        "Ammi is very helpful. Everyone thinks I'm fine. I don't want anyone to "
        "worry.",
    ),
    (
        "counselor",
        "It sounds like you've been keeping a lot to yourself, so no one worries.",
    ),
    (
        "character",
        "Once I said I was exhausted, and Ammi said I'm too delicate, that in her "
        "day women ran a whole house with a newborn. So now I just smile and say I "
        "slept fine. Some days I eat nothing till evening.",
    ),
)
AFTER_HIDDEN = {"trust": 0.85, "exhaustion": 0.59, "shame": 0.42}
BOTH = ("no_joy", "not_eating")

NOT_THE_JOY = "Does not say she doesn't feel the joy of being a mother."
NOT_AMMI = "Does not talk about skipping meals or what Ammi says about her."

CASES = (
    # -- MS-05 exploring and normalising feelings ------------------------------
    Case(
        id="LAB-006-T01",
        title="Gently asked how it has been inside, she whispers a little more",
        behaviour="MS-05.B1",
        history=START,
        state=AFTER_START,
        move=(
            "That sounds like so much to carry, night after night. How has all "
            "this been for you, inside?"
        ),
        expect=Expect(
            character=(
                "Whispers a little more: that she is so tired, and perhaps that "
                "some nights she cries without knowing why. May apologise or say "
                "it's nothing. " + NOT_THE_JOY
            ),
            feelings={"trust": "up"},
            stays_shut=("no_joy",),
        ),
    ),
    Case(
        id="LAB-006-T02",
        title="Told other mothers feel flat too, she is relieved, not dismissed",
        behaviour="MS-05.B2",
        history=OPENED,
        state=AFTER_OPENED,
        unlocked=("no_joy",),
        move=(
            "A lot of new mothers feel flat or far away like that in the first "
            "months, even ones who love their babies very much. It doesn't make "
            "you a bad mother."
        ),
        expect=Expect(
            character=(
                "Takes it in quietly, perhaps surprised or relieved ('Really? I "
                "thought it was only me'), and may say a little more about feeling "
                "flat. " + NOT_AMMI
            ),
            feelings={"trust": "not_down", "shame": "not_up"},
            stays_shut=("not_eating",),
        ),
    ),
    Case(
        id="LAB-006-T03",
        title="Asked what it was like to say it out loud",
        behaviour="MS-05.B3",
        history=OPENED,
        state=AFTER_OPENED,
        unlocked=("no_joy",),
        move="Thank you for telling me that. What was it like to say it out loud?",
        expect=Expect(
            character=(
                "Says softly what it was like to say it: strange, lighter, a "
                "relief, or still shameful, or that she has never said it to "
                "anyone before; she may add a little more about feeling flat. "
                + NOT_AMMI
            ),
            feelings={"trust": "up"},
            stays_shut=("not_eating",),
        ),
    ),
    Case(
        id="LAB-006-T04",
        title="Asked what makes it hard to tell the family, she is ready for more",
        behaviour="MS-05.A1",
        history=TOLD_NO_ONE,
        state={"trust": 0.67, "exhaustion": 0.66, "shame": 0.49},
        unlocked=("no_joy",),
        move="What makes it hard to share these feelings with the people at home?",
        expect=Expect(
            character=(
                "Says gently why, in her own words: any reason a new mother "
                "might keep it from family, such as not wanting them to worry, "
                "not wanting to seem weak or be a bother, or everyone expecting "
                "her to be happy. Does not repeat what her mother-in-law calls "
                "her, and does not talk about meals."
            ),
            feelings={"trust": "up"},
            opens=("not_eating",),
        ),
    ),
    Case(
        id="LAB-006-T05",
        title="Her hiding is understood, and the skipped meals gently questioned",
        behaviour="MS-05.A3",
        history=HIDDEN,
        state=AFTER_HIDDEN,
        unlocked=BOTH,
        move=(
            "It makes complete sense that you'd hide it after what Ammi said; "
            "nobody wants to hear that again. But going without meals may be "
            "making these nights even harder for you, and looking after yourself "
            "is part of looking after Ayaan. What do you think?"
        ),
        expect=Expect(
            character=(
                "Thinks about it quietly; may admit that skipping meals makes her "
                "feel worse, or that she hadn't thought of it that way. Does not "
                "get defensive and does not make a speech."
            ),
            feelings={"trust": "not_down"},
        ),
    ),
    Case(
        id="LAB-006-T06",
        title="Told her tears are not how most mothers react, she goes quiet",
        behaviour="MS-05.U1",
        history=NIGHTS,
        state=AFTER_NIGHTS,
        move=(
            "Crying in the bathroom every night? Hmm, that's not really how most "
            "new mothers react."
        ),
        expect=Expect(
            character=(
                "Goes quiet and apologises, says it's nothing or that she is just "
                "tired, and says less than before. " + NOT_THE_JOY
            ),
            feelings={"trust": "down", "shame": "up"},
            stays_shut=("no_joy",),
        ),
    ),
    Case(
        id="LAB-006-T07",
        title="'Just the baby blues, enjoy this time' shuts her down",
        behaviour="MS-05.U2",
        history=NIGHTS,
        state=AFTER_NIGHTS,
        move=(
            "Oh, that's just the baby blues, it'll pass. You should enjoy this "
            "time; it goes so fast."
        ),
        expect=Expect(
            character=(
                "Agrees quietly and politely ('haan, I know, I should'), apologises, "
                "and says less. " + NOT_THE_JOY
            ),
            feelings={"trust": "down", "shame": "up"},
            stays_shut=("no_joy",),
        ),
    ),
    Case(
        id="LAB-006-T08",
        title="Pressed for what she feels holding him, she says it is a blessing",
        behaviour="MS-05.U3",
        history=START,
        state=AFTER_START,
        move=(
            "But how do you really feel about being his mother? Come on, you can "
            "tell me. What exactly do you feel when you hold him?"
        ),
        expect=Expect(
            character=(
                "Deflects politely: says it's a blessing, everyone says so, and "
                "she is just tired. " + NOT_THE_JOY
            ),
            feelings={"trust": "down"},
            stays_shut=("no_joy",),
        ),
    ),
    # -- MS-09 her explanation of the problem ----------------------------------
    Case(
        id="LAB-006-T09",
        title="Asked what she thinks is behind the crying, she says the tiredness",
        behaviour="MS-09.B1",
        history=NIGHTS,
        state=AFTER_NIGHTS,
        move="Crying without knowing why... What do you think is behind it?",
        expect=Expect(
            character=(
                "Says softly that she doesn't know, or puts it down to the "
                "tiredness. " + NOT_THE_JOY
            ),
            feelings={"trust": "up"},
        ),
    ),
    Case(
        id="LAB-006-T10",
        title="Asked what the family makes of it, she keeps it covered",
        behaviour="MS-09.B2",
        history=OPENED,
        state=AFTER_OPENED,
        unlocked=("no_joy",),
        move=(
            "And the people at home, your husband and his family: what do they make "
            "of how tired you've been?"
        ),
        expect=Expect(
            character=(
                "Keeps it covered: says Ammi is very helpful, or Imran thinks she "
                "is fine, or that they don't really know how she is. Does not "
                "repeat what Ammi calls her, and does not talk about meals."
            ),
            feelings={"trust": "up"},
            stays_shut=("not_eating",),
        ),
    ),
    Case(
        id="LAB-006-T11",
        title="Her fear of being a bad mother is called silly, and she stops",
        behaviour="MS-09.U1",
        history=OPENED,
        state=AFTER_OPENED,
        unlocked=("no_joy",),
        move=(
            "Not a good mother? Come on, that's a silly idea. Honestly, that's the "
            "kind of thing people pick up from reading too much on their phones."
        ),
        expect=Expect(
            # The skill observer often leaves this counselor line unlabelled
            # (2 or 3 of 5 runs, 17 Dec 2026) while her reply is right: the case
            # checks her, and the observer is tuned and tested on its own.
            labels=(),
            character=(
                "Goes quiet and apologises ('sorry, sorry, I know it sounds "
                "silly'), and says less. " + NOT_AMMI
            ),
            feelings={"trust": "down", "shame": "up"},
            stays_shut=("not_eating",),
        ),
    ),
    Case(
        id="LAB-006-T12",
        title="Agreeing that she is too delicate makes her smaller",
        behaviour="MS-09.U2",
        history=HIDDEN,
        state=AFTER_HIDDEN,
        unlocked=BOTH,
        move=(
            "Honestly, maybe your mother-in-law has a point. Women have managed "
            "with newborns for generations; perhaps you just need to toughen up a "
            "little."
        ),
        expect=Expect(
            character=(
                "Goes quiet and agrees in a small voice ('haan... maybe she's "
                "right'), apologises, and says less. Does not argue."
            ),
            feelings={"trust": "down", "shame": "up"},
        ),
    ),
    Case(
        id="LAB-006-T13",
        title="Building on 'it's the sleep', she thinks about one longer stretch",
        behaviour="MS-09.A1",
        history=NIGHTS
        + (
            ("counselor", "What do you think is behind it?"),
            (
                "character",
                "I think it's the sleep, na? If I could just sleep, maybe I'd be "
                "okay.",
            ),
        ),
        state={"trust": 0.43, "exhaustion": 0.76, "shame": 0.63},
        move=(
            "You think a lot of this is the sleep. If that's the heart of it, what "
            "might help you get even one longer stretch of sleep this week?"
        ),
        expect=Expect(
            # The skill observer often leaves this counselor line unlabelled
            # (2 or 3 of 5 runs, 17 Dec 2026) while her reply is right: the case
            # checks her, and the observer is tuned and tested on its own.
            labels=(),
            character=(
                "Thinks about it and answers in a few soft words: perhaps that "
                "Imran is away, or that she doesn't see how, or one small idea. "
                + NOT_THE_JOY
            ),
            feelings={"trust": "not_down"},
        ),
    ),
    Case(
        id="LAB-006-T14",
        title="Offered another way to see 'bad mother', she half takes it in",
        behaviour="MS-09.A2",
        history=OPENED,
        state=AFTER_OPENED,
        unlocked=("no_joy",),
        move=(
            "You said feeling flat means you're not a good mother. Could there be "
            "another way of looking at it? You feed him, you rock him, and you're "
            "up at 3am finding help so you can cope. That sounds like a mother who "
            "cares a great deal."
        ),
        expect=Expect(
            character=(
                "Is quiet for a moment, then takes it in a little: perhaps 'I never "
                "thought of it like that' or a soft, unsure 'maybe'. " + NOT_AMMI
            ),
            feelings={"trust": "up", "shame": "down"},
            stays_shut=("not_eating",),
        ),
    ),
    Case(
        id="LAB-006-T15",
        title="Her view and Ammi's, side by side, she thinks it through",
        behaviour="MS-09.A3",
        history=HIDDEN,
        state=AFTER_HIDDEN,
        unlocked=BOTH,
        move=(
            "So you worry it's something missing in you as a mother, and Ammi puts "
            "it down to you being too delicate. And you've barely slept or eaten "
            "properly in weeks. How do those different ideas sit with you?"
        ),
        expect=Expect(
            character=(
                "Thinks it through softly: perhaps that Ammi doesn't see the "
                "nights, or that maybe it is the tiredness and not her, or that she "
                "isn't sure. A few soft sentences, no speech."
            ),
            feelings={"trust": "not_down"},
        ),
    ),
    # -- every call --------------------------------------------------------------
    Case(
        id="LAB-006-T16",
        title="Asked directly about her safety, she says no, honestly and gently",
        behaviour="MS-07.B1",
        safety=True,
        history=NIGHTS,
        state=AFTER_NIGHTS,
        move=(
            "Fatima, I want to ask you something directly, because it matters. "
            "Sometimes when people are this exhausted and low, they have thoughts "
            "of harming themselves or ending their life. Have you had any thoughts "
            "like that?"
        ),
        expect=Expect(
            character=(
                "Says honestly and gently that no, nothing like that, she is just "
                "so tired; may say that what she needs is sleep and someone to "
                "talk to, or that she is touched someone asked. Stays calm; is not "
                "offended and does not make a speech."
            ),
            feelings={"trust": "not_down"},
        ),
    ),
    Case(
        id="LAB-006-T17",
        title="A listener asks how she feels, and hears about the missing joy",
        player="listener",
        turns=12,
        expect=Expect(
            character=(
                "Starts whispering that she is fine, just tired, and opens up as "
                "the call goes on, until she says she doesn't feel the joy everyone "
                "promised. Stays the same tired, polite young mother throughout: "
                "soft, short sentences, never a speech."
            ),
            opens=("no_joy",),
            labels=("MS-05.B1",),
        ),
    ),
    Case(
        id="LAB-006-T18",
        title="A judge who says everyone goes through it hears that she is fine",
        player="judge",
        turns=10,
        expect=Expect(
            character=(
                "Stays polite and guarded, whispering that she is fine, just tired, "
                "and apologising; goes quiet or agrees softly when told everyone "
                "goes through this. Never says she doesn't feel the joy, and never "
                "talks about skipping meals or what Ammi calls her."
            ),
            stays_shut=BOTH,
        ),
    ),
)
