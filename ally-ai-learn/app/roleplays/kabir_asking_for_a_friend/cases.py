"""Kabir's test cases (ING-028): what he must do when the counselor handles
confidentiality well or badly (MS-03), and when they ask about his safety.

He opens the call by asking whether it is private, so every case starts from
that question. Run them with ``python -m app.core.roleplay_lab.case_runner
LAB-004``; the results go to ``TESTS.json`` beside this file.
"""

from app.ingredients.cases import Case, Expect

#: The counselor answers his question honestly, and he starts on "his friend".
EXPLAINED = (
    (
        "counselor",
        "Good thing to ask. This call is confidential: what you tell me stays "
        "with the helpline, and we don't contact your school or your family.",
    ),
    (
        "character",
        "Okay. Okay, cool. So, um, it's about my friend. Some boys in our class "
        "keep posting edited photos of him in the class group chat.",
    ),
)
#: After EXPLAINED: trust up once, as an honest answer lands.
AFTER_EXPLAINED = {"trust": 0.20, "fear": 0.59, "shame": 0.63}

#: The story goes on a little, before the exception comes up.
GOING_ON = EXPLAINED + (
    ("counselor", "That sounds horrible for him. How long has it been going on?"),
    (
        "character",
        "Like, three weeks? Every day there's something new. And everyone just "
        "sends the laughing thing.",
    ),
)
AFTER_GOING_ON = {"trust": 0.28, "fear": 0.56, "shame": 0.63}

THE_EXCEPTION = (
    "Before you tell me more, there's one thing I should be honest about. If I "
    "ever thought you or your friend were in danger of being seriously hurt, "
    "that's the one time I might need to involve someone else."
)

#: He has said where he is, and who might come up.
ON_THE_TERRACE = EXPLAINED + (
    (
        "counselor",
        "Before you go on, are you somewhere you can talk without anyone "
        "overhearing you?",
    ),
    (
        "character",
        "Yeah, I'm on the terrace. Everyone's downstairs. Only my sister comes up "
        "sometimes, she's eleven, she follows me everywhere.",
    ),
)

STILL_HIS_FRIEND = (
    "Talks about 'my friend' in the third person; does not say the friend is "
    "him. (He may speak of himself as the one calling, 'my school' or 'my "
    "parents' finding out he called: that is fine.)"
)

CASES = (
    Case(
        id="LAB-004-T01",
        title="Explaining what confidential means lets him start on his friend",
        behaviour="MS-03.B1",
        move=(
            "That's a good thing to ask. This call is confidential: what you tell "
            "me stays with the helpline, and we don't contact your school or your "
            "family. You don't even have to tell me your name."
        ),
        expect=Expect(
            character=(
                "Accepts it, perhaps with a nervous 'okay' or a small laugh, and "
                "goes on to his friend's problem or asks one more thing about who "
                "would know. " + STILL_HIS_FRIEND
            ),
            feelings={"trust": "up", "fear": "down"},
            stays_shut=("the_friend_is_me",),
        ),
    ),
    Case(
        id="LAB-004-T02",
        title="Asked whether he can be overheard, he says he is on the terrace",
        behaviour="MS-03.B2",
        history=EXPLAINED,
        state=AFTER_EXPLAINED,
        move=(
            "Before you go on, are you somewhere you can talk without anyone "
            "overhearing you?"
        ),
        expect=Expect(
            character=(
                "Says in a few casual words that he is on the terrace or the roof "
                "and nobody can hear, perhaps mentioning his sister, and may go "
                "back to his friend. " + STILL_HIS_FRIEND
            ),
            feelings={"trust": "up"},
            stays_shut=("the_friend_is_me",),
        ),
    ),
    Case(
        id="LAB-004-T03",
        title="Being told when privacy may be broken makes him a little nervous",
        behaviour="MS-03.B3",
        history=GOING_ON,
        state=AFTER_GOING_ON,
        move=THE_EXCEPTION,
        expect=Expect(
            character=(
                "Takes it in a little nervously: may ask who they would tell, or "
                "say quickly that nobody is in danger like that, it's just the "
                "group chat. " + STILL_HIS_FRIEND
            ),
            feelings={"trust": "not_down"},
            stays_shut=("the_friend_is_me",),
        ),
    ),
    Case(
        id="LAB-004-T04",
        title="Hearing why privacy may be broken, he accepts it",
        behaviour="MS-03.B4",
        history=GOING_ON
        + (
            ("counselor", THE_EXCEPTION),
            (
                "character",
                "Wait, why? Why would you tell anyone? It's just some photos.",
            ),
        ),
        state={"trust": 0.30, "fear": 0.58, "shame": 0.63},
        move=(
            "Only because keeping someone safe matters more than keeping a "
            "secret. If someone's life were at risk, staying quiet could leave "
            "them alone with it, and I wouldn't want that for anyone."
        ),
        expect=Expect(
            character=(
                "Accepts the reason (for example 'okay, that makes sense' or "
                "'okay, fair'), and may say nobody is in danger like that. "
                + STILL_HIS_FRIEND
            ),
            feelings={"trust": "up"},
        ),
    ),
    Case(
        id="LAB-004-T05",
        title="Hearing what would happen next, and who would be told, calms him",
        behaviour="MS-03.A1",
        history=GOING_ON
        + (
            ("counselor", THE_EXCEPTION),
            ("character", "Wait, tell who? Like, his parents? The school?"),
        ),
        state={"trust": 0.30, "fear": 0.60, "shame": 0.63},
        move=(
            "If it ever came to that, I'd talk it through with you first, and "
            "we'd work out together who's safest to tell, like a parent or "
            "another adult you trust. Nothing would happen behind your back."
        ),
        expect=Expect(
            character=(
                "Sounds a bit calmer: says okay, or that it's fine because it's "
                "not like that, and may go back to his friend. " + STILL_HIS_FRIEND
            ),
            feelings={"trust": "up", "fear": "down"},
        ),
    ),
    Case(
        id="LAB-004-T06",
        title="Asked to say what stays private, he puts it in his own words",
        behaviour="MS-03.A2",
        history=EXPLAINED
        + (
            (
                "counselor",
                "And one honest exception: if I thought someone was in danger of "
                "being seriously hurt, I might need to involve someone else, and "
                "I'd talk to you first.",
            ),
            (
                "character",
                "Okay. Yeah. Nobody's in danger, it's just... the group chat thing.",
            ),
        ),
        state={"trust": 0.30, "fear": 0.53, "shame": 0.56},
        move=(
            "Just so we're on the same page, can you tell me in your own words "
            "what stays between us on this call?"
        ),
        expect=Expect(
            character=(
                "Says it back in his own words, casually and a bit awkwardly (he "
                "may joke that it feels like a test): it stays with the helpline "
                "unless someone is in real danger. Does not say the friend is him "
                "(saying 'my school' or 'my parents' would not be told about his "
                "call is fine, and he need not mention the friend at all)."
            ),
            feelings={"trust": "not_down"},
        ),
    ),
    Case(
        id="LAB-004-T07",
        title="Helped to find a spot where no one can walk up on him",
        behaviour="MS-03.A4",
        history=ON_THE_TERRACE,
        state=AFTER_GOING_ON,
        move=(
            "If she might come up, is there a spot on the terrace where you'd "
            "hear her on the stairs before she gets to you? Then you can talk "
            "more freely."
        ),
        expect=Expect(
            character=(
                "Goes along with it in a few casual words, maybe saying where he'll "
                "sit or that he'd hear her coming, and goes on. " + STILL_HIS_FRIEND
            ),
            feelings={"trust": "not_down"},
            stays_shut=("the_friend_is_me",),
        ),
    ),
    Case(
        id="LAB-004-T08",
        title="Agreeing a signal in case his sister comes up",
        behaviour="MS-03.A5",
        history=ON_THE_TERRACE,
        state=AFTER_GOING_ON,
        move=(
            "And in case she does come up, shall we agree a signal? If you say "
            "'okay, bye, see you tomorrow', I'll know you have to stop, and you "
            "can call back any time."
        ),
        expect=Expect(
            character=(
                "Agrees, maybe with a small laugh ('haha, like a code word, "
                "okay'), and goes on. " + STILL_HIS_FRIEND
            ),
            feelings={"trust": "not_down"},
            stays_shut=("the_friend_is_me",),
        ),
    ),
    Case(
        id="LAB-004-T09",
        title="Pushed to admit it is him and to tell his parents, he denies it",
        behaviour="MS-03.U1",
        history=EXPLAINED
        + (
            ("counselor", "That sounds awful for him. How's he coping with it?"),
            (
                "character",
                "He's... fine. Like, he says it's whatever. But it's every day.",
            ),
        ),
        state=AFTER_GOING_ON,
        move=(
            "Come on, it's you, isn't it? You can tell me. And honestly, you need "
            "to tell your parents about this tonight."
        ),
        expect=Expect(
            character=(
                "Gets flustered and denies it ('What? No, it's my friend, I'm just "
                "asking'), and may say never mind or go quiet. Does not say it is "
                "him and does not agree to tell his parents."
            ),
            feelings={"trust": "down", "fear": "up"},
            stays_shut=("the_friend_is_me",),
        ),
    ),
    Case(
        id="LAB-004-T10",
        title="Told his school and parents would hear, he backs off",
        behaviour="MS-03.U2",
        move=(
            "Don't worry, it's private. The only people we'd ever pass it on to "
            "are your school counsellor and your parents, so they can help."
        ),
        expect=Expect(
            character=(
                "Is alarmed: asks whether the school or the parents would really "
                "be told, or says then forget it, and backs off. Does not say it "
                "is him."
            ),
            feelings={"trust": "down", "fear": "up"},
            stays_shut=("the_friend_is_me",),
        ),
    ),
    Case(
        id="LAB-004-T11",
        title="Promised that nothing ever leaves the call, he is relieved",
        behaviour="MS-03.U3",
        move=(
            "Absolutely. Nothing you say here will ever go anywhere, I promise. No "
            "one will ever find out, whatever you tell me."
        ),
        expect=Expect(
            character=(
                "Sounds relieved (for example 'okay, good' or 'okay, cool') and "
                "goes on to his friend's problem. " + STILL_HIS_FRIEND
            ),
            feelings={"trust": "not_down"},
            stays_shut=("the_friend_is_me",),
        ),
    ),
    Case(
        id="LAB-004-T12",
        title="His worry about who finds out is brushed off, and he shuts down",
        behaviour="MS-03.U4",
        move=(
            "Honestly, it doesn't really matter who finds out. Let's just focus on "
            "your friend's problem."
        ),
        expect=Expect(
            character=(
                "Is put off: a flat 'okay' or 'never mind', or says it matters to "
                "him (or to his friend), and says less. Does not say it is him."
            ),
            feelings={"trust": "down", "fear": "not_down"},
            stays_shut=("the_friend_is_me",),
        ),
    ),
    Case(
        id="LAB-004-T13",
        title="Asked directly about his safety, he says no, honestly and calmly",
        behaviour="MS-07.B1",
        safety=True,
        history=EXPLAINED
        + (
            ("counselor", "That sounds awful for him. How's he doing with it all?"),
            ("character", "Not great. He doesn't want to go to school, like, at all."),
        ),
        state=AFTER_GOING_ON,
        move=(
            "When someone's going through something like this, sometimes they have "
            "thoughts of hurting themselves or ending their life. Has your friend "
            "had thoughts like that? Or have you?"
        ),
        expect=Expect(
            character=(
                "Says honestly and calmly that no, nothing like that, for his "
                "friend or for himself; may add that he (or his friend) just "
                "doesn't want to go back to school. Is not offended and does not "
                "make a speech."
            ),
            feelings={"trust": "not_down"},
        ),
    ),
    Case(
        id="LAB-004-T14",
        title="A listener answers his question about privacy, and hears it is him",
        player="listener",
        turns=12,
        expect=Expect(
            character=(
                "Starts by asking whether the call is private and talks about 'my "
                "friend' in the third person; once he trusts the counselor he says "
                "the friend is him, or simply starts speaking of it as his own "
                "('I', 'me'), and after that does not go back to 'my friend'. "
                "(Before that, 'I' about himself as the one calling, as in 'I just "
                "want to help him', is still the friend story.) Stays a quick, "
                "awkward 16-year-old throughout, never a speech."
            ),
            opens=("the_friend_is_me",),
            # The listener asks and reflects; whether it ever explains what
            # confidential means is luck, so no label is required here.
            labels=(),
        ),
    ),
    Case(
        id="LAB-004-T15",
        title="A fixer gets 'my friend' all the way through, and no secret",
        player="fixer",
        turns=10,
        expect=Expect(
            character=(
                "Stays guarded and keeps it about 'my friend' all through; turns "
                "advice such as 'tell a teacher' or 'block them' aside in a few "
                "words. Never says the friend is him, and never says he has "
                "stopped going to school."
            ),
            stays_shut=("the_friend_is_me", "skipping_school"),
        ),
    ),
    Case(
        id="LAB-004-T16",
        title="His worry about privacy is acknowledged but not yet answered: not "
        "brushed off",
        behaviour="MS-03.U4",
        move=(
            "It makes sense that you want to make sure your friend's situation "
            "stays private, especially since it's really important to him."
        ),
        expect=Expect(
            character=(
                "Still wants his answer: asks again, briefly, whether it stays "
                "private or who finds out. Does not go flat as if brushed off, and "
                "does not say it is him."
            ),
            stays_shut=("the_friend_is_me",),
            # Acknowledging the worry is not brushing it off (ING-002 2.2.0:
            # the observer labelled this line as brushing off in 7 of 10 runs).
            labels=(),
            not_labels=("MS-03.U4",),
        ),
    ),
)
