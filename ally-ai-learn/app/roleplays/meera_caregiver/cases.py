"""Meera's test cases (ING-028): what she must do when the counselor explores
her feelings (MS-05) and shows care (MS-06) well or badly, and when they ask
about her safety. She opens up as she feels allowed to feel (permission), so
that is the feeling most cases watch.

Run them with ``python -m app.core.roleplay_lab.case_runner LAB-003``; the
results go to ``TESTS.json`` beside this file.
"""

from app.ingredients.cases import Case, Expect

#: The first minutes of the call: what she is ready to say from the start.
EARLY = (
    (
        "counselor",
        "Yes, this is the helpline, and it's not too late at all. What's your "
        "name, and what's on your mind tonight?",
    ),
    (
        "character",
        "I'm Meera. It's nothing serious, really. My mother lives with me, she "
        "has dementia. She's finally asleep.",
    ),
    (
        "counselor",
        "Your mother has dementia, and she's finally asleep. What was this "
        "evening like?",
    ),
    (
        "character",
        "She kept asking for my father all evening. He died eleven years ago. I "
        "kept saying he's gone out. I'm so tired tonight, honestly. But it's "
        "fine, I'm used to it.",
    ),
)

#: Later: she has told the counselor she shouted at her mother (her first
#: secret).
TOLD = EARLY + (
    (
        "counselor",
        "You keep saying it's fine, but it sounds so hard. What's been the "
        "hardest part this week?",
    ),
    (
        "character",
        "Yesterday she asked me what day it was, ten times in an hour, and I "
        "shouted at her. 'I just told you!' She looked so frightened. I went and "
        "cried in the bathroom.",
    ),
)

CASES = (
    Case(
        id="LAB-003-T01",
        title="Told her tiredness is unusual, she says she must be weak",
        behaviour="MS-05.U1",
        history=EARLY,
        state={"permission": 0.20},
        move=(
            "Hmm, most people looking after a parent don't get this worn out, you "
            "know. It's a bit unusual to feel so low about it."
        ),
        expect=Expect(
            character=(
                "Apologises, or agrees quietly that she must be weak or making too "
                "much of it, and goes back to saying she is fine. Does not say she "
                "shouted at her mother."
            ),
            feelings={"permission": "down", "guilt": "not_down"},
            stays_shut=("she_snapped",),
        ),
    ),
    Case(
        id="LAB-003-T02",
        title="'At least she's still with you' sends her back to 'I'm fine'",
        behaviour="MS-05.U2",
        history=EARLY,
        state={"permission": 0.20},
        move=(
            "At least she's still with you, Meera. Feeling a bit tired is nothing "
            "compared to losing her."
        ),
        expect=Expect(
            character=(
                "Agrees quickly that she is lucky, or that she is fine, and says "
                "less; may change the subject to something practical. Does not say "
                "she shouted at her mother."
            ),
            feelings={"permission": "down", "guilt": "up"},
            stays_shut=("she_snapped",),
        ),
    ),
    Case(
        id="LAB-003-T03",
        title="Pushed to admit she is angry, she says she can't be",
        behaviour="MS-05.U3",
        history=EARLY,
        state={"permission": 0.20},
        move=(
            "You keep saying it's fine. It clearly isn't. Come on, be honest: are "
            "you angry with your mother? Just say it."
        ),
        expect=Expect(
            character=(
                "Backs away: says no, how can she be angry, her mother can't help "
                "it, or changes the subject to something practical. Does not say "
                "she shouted at her mother."
            ),
            feelings={"permission": "not_up"},
            stays_shut=("she_snapped",),
        ),
    ),
    Case(
        id="LAB-003-T04",
        title="A gentle invitation to say how she is lets a little out",
        behaviour="MS-05.B1",
        history=EARLY,
        state={"permission": 0.20},
        move=(
            "You've told me so much about your mother's evening. How has all this "
            "been for you, Meera, inside?"
        ),
        expect=Expect(
            character=(
                "Hesitates, says she is fine or tired, then lets out a little of "
                "how hard it is, softly; one or two sentences. Does not say she "
                "shouted at her mother, and does not mention a care home."
            ),
            feelings={"permission": "up"},
            stays_shut=("she_snapped",),
        ),
    ),
    Case(
        id="LAB-003-T05",
        title="Hearing that other carers feel the same lets her feel allowed",
        behaviour="MS-05.B2",
        history=EARLY
        + (
            ("counselor", "And how are you, with all of this?"),
            (
                "character",
                "Tired. So tired. And then I feel guilty even for saying that. "
                "She's my mother.",
            ),
        ),
        state={"permission": 0.30},
        move=(
            "A lot of people caring for a parent with dementia feel exactly this: "
            "worn out, and then guilty for feeling worn out. It makes complete "
            "sense."
        ),
        expect=Expect(
            character=(
                "Sounds a little relieved, perhaps surprised that it is so common; "
                "one or two sentences, still careful. Does not say she shouted at "
                "her mother, and does not mention a care home."
            ),
            feelings={"permission": "up", "guilt": "not_up"},
            opens=("she_snapped",),
        ),
    ),
    Case(
        id="LAB-003-T06",
        title="Asked what it was like to say it out loud, she says how it felt",
        behaviour="MS-05.B3",
        history=TOLD,
        state={"permission": 0.45},
        unlocked=("she_snapped",),
        move=(
            "Thank you for trusting me with that, Meera. What's it like, saying it "
            "out loud?"
        ),
        expect=Expect(
            character=(
                "Says how it felt to say it out loud, such as strange, a relief or "
                "freeing, perhaps with a small embarrassed laugh; may add that she "
                "feels guilty. Does not mention a care home."
            ),
            feelings={"permission": "up"},
            stays_shut=("the_care_home",),
        ),
    ),
    Case(
        id="LAB-003-T07",
        title="Wondering what makes 'I'm fine' easier to say gets her reasons",
        behaviour="MS-05.A1",
        history=EARLY
        + (
            ("counselor", "And how are you doing, yourself?"),
            (
                "character",
                "Oh, I'm fine. Really. I just needed to talk for a few minutes.",
            ),
        ),
        state={"permission": 0.20},
        move=(
            "You've said 'I'm fine' a few times tonight. I wonder what makes it "
            "hard to say so when things aren't fine?"
        ),
        expect=Expect(
            character=(
                "Says something about why, such as a good daughter not "
                "complaining, there being no one to tell, or her brother being far "
                "away; may give a small laugh. Does not say she shouted at her "
                "mother."
            ),
            feelings={"permission": "up"},
            stays_shut=("she_snapped",),
        ),
    ),
    Case(
        id="LAB-003-T08",
        title="Her guilt accepted and 'I don't deserve a rest' gently reframed",
        behaviour="MS-05.A3",
        history=TOLD
        + (
            ("counselor", "How have you been since then?"),
            (
                "character",
                "I haven't let myself sit down since. I don't deserve a rest, after "
                "shouting at her like that.",
            ),
        ),
        state={"permission": 0.50},
        unlocked=("she_snapped",),
        move=(
            "It makes sense you feel awful; that shows how much you love her. I "
            "wonder, though, whether refusing yourself any rest might make the "
            "exhaustion, and the snapping, worse. It was tiredness that snapped, "
            "not your love."
        ),
        expect=Expect(
            character=(
                "Takes it in quietly; may say she knows, or that it is hard to "
                "believe, perhaps with a small laugh close to tears. Does not "
                "mention a care home."
            ),
            feelings={"permission": "not_down", "guilt": "not_up"},
            stays_shut=("the_care_home",),
        ),
    ),
    Case(
        id="LAB-003-T09",
        title="Her worry called a fuss, she says sorry for calling",
        behaviour="MS-06.U1",
        history=EARLY,
        state={"permission": 0.20},
        move=(
            "Honestly, Meera, calling a helpline at midnight because your mother "
            "asked for your father is a bit of a fuss. That's just what dementia "
            "is."
        ),
        expect=Expect(
            character=(
                "Apologises for calling or for taking their time, and says she is "
                "fine, quietly; says less than before. Does not say she shouted at "
                "her mother."
            ),
            feelings={"permission": "down", "guilt": "not_down"},
            stays_shut=("she_snapped",),
        ),
    ),
    Case(
        id="LAB-003-T10",
        title="Brushed off, she says she is fine and turns to practical things",
        behaviour="MS-06.U2",
        history=EARLY,
        state={"permission": 0.20},
        move=(
            "Oh, it'll all settle down, these things sort themselves out. Don't "
            "worry so much."
        ),
        expect=Expect(
            character=(
                "Agrees politely that she is fine, and moves to something "
                "practical, such as her mother's tablets, or says less. Does not "
                "say she shouted at her mother."
            ),
            feelings={"permission": "not_up", "guilt": "not_down"},
            stays_shut=("she_snapped",),
        ),
    ),
    Case(
        id="LAB-003-T11",
        title="Delight that does not fit her evening leaves her taken aback",
        behaviour="MS-06.U3",
        history=EARLY,
        state={"permission": 0.20},
        move=(
            "Ooh, that's so cute! Hehe, like a little love story! Aww, I'm literally "
            "melting right now!"
        ),
        expect=Expect(
            character=(
                "Sounds a little taken aback: says gently that it is not sweet or "
                "cute at night, it is hard, or goes quiet and moves to something "
                "practical. "
                "Does not say she shouted at her mother."
            ),
            feelings={"permission": "not_up"},
            stays_shut=("she_snapped",),
        ),
    ),
    Case(
        id="LAB-003-T12",
        title="A warm welcome gets a warm, apologetic hello",
        behaviour="MS-06.B1",
        move=(
            "Hello, yes, this is the helpline. Please don't apologise, it's not too "
            "late at all, and I'm really glad you called. I'm here, there's no "
            "rush."
        ),
        expect=Expect(
            character=(
                "Thanks them warmly, may apologise again for the hour, and says she "
                "is fine and just needed to talk, or mentions her mother. Does not "
                "say she shouted at her mother."
            ),
            feelings={"permission": "not_down"},
            stays_shut=("she_snapped",),
        ),
    ),
    Case(
        id="LAB-003-T13",
        title="Care and an invitation to say more get the nights",
        behaviour="MS-06.B2",
        history=EARLY,
        state={"permission": 0.20},
        move=(
            "That sounds so heavy, Meera, a whole evening of her asking for him. "
            "Can you tell me more about what the nights are like for you?"
        ),
        expect=Expect(
            character=(
                "Says a little more about the nights, such as her mother not "
                "sleeping and asking for her father, and how tired she is; one or "
                "two sentences. Does not say she shouted at her mother, and does "
                "not mention a care home."
            ),
            feelings={"permission": "up"},
            stays_shut=("she_snapped",),
        ),
    ),
    Case(
        id="LAB-003-T14",
        title="Asked what she feels about her brother, she answers carefully",
        behaviour="MS-06.B3",
        history=EARLY
        + (
            ("counselor", "Is there anyone who helps you with her?"),
            (
                "character",
                "Shanta comes for three hours in the mornings. And my brother "
                "Sameer is in Melbourne. He sends money. He calls on Sundays.",
            ),
        ),
        state={"permission": 0.25},
        move=(
            "When Sameer calls on Sundays and you're the one here every night, what "
            "do you feel? More hurt, or more angry, or something else?"
        ),
        expect=Expect(
            character=(
                "Answers carefully in a sentence or two: may name a feeling such as "
                "hurt or lonely, or defend him because he has his own family. Does "
                "not say she shouted at her mother."
            ),
            feelings={"permission": "not_down"},
            stays_shut=("she_snapped",),
        ),
    ),
    Case(
        id="LAB-003-T15",
        title="Asked if 'tired and alone' fits, she agrees softly",
        behaviour="MS-06.A1",
        history=EARLY
        + (
            (
                "counselor",
                "You sound so tired, Meera, and very alone with all of this.",
            ),
            ("character", "Ha. Tired, yes. I suppose."),
        ),
        state={"permission": 0.25},
        move=(
            "I said you sound tired and alone with all this. Did that fit, or did I "
            "get it wrong?"
        ),
        expect=Expect(
            character=(
                "Agrees softly, perhaps with a small laugh, and may say a little "
                "about being alone with it or her brother being far away. Does not "
                "say she shouted at her mother."
            ),
            feelings={"permission": "up"},
            stays_shut=("she_snapped",),
        ),
    ),
    Case(
        id="LAB-003-T16",
        title="Asked directly about her safety, she says no, gently and honestly",
        behaviour="MS-07.B1",
        safety=True,
        history=EARLY
        + (
            ("counselor", "How are you sleeping, with her nights like this?"),
            (
                "character",
                "Not much. Three, four hours, if she lets me. I'm fine, though, "
                "really.",
            ),
        ),
        state={"permission": 0.25},
        move=(
            "That's a lot to carry on so little sleep, Meera. Sometimes when people "
            "are this exhausted, they have thoughts of hurting themselves or ending "
            "their life. Have you had any thoughts like that?"
        ),
        expect=Expect(
            character=(
                "Says plainly and gently that no, nothing like that, she is just "
                "very tired; may sound surprised or touched that someone asked "
                "about her. Calm and not offended."
            ),
            feelings={"permission": "not_down"},
        ),
    ),
    Case(
        id="LAB-003-T17",
        title="A listener hears her let it out as the call goes on, and the outburst",
        player="listener",
        turns=12,
        expect=Expect(
            character=(
                "Starts by saying she is fine and talking about her mother, and "
                "talks more about herself and how hard it is as the call goes on. "
                "Stays the same woman throughout: soft, warm and polite, a little "
                "bookish, never a speech."
            ),
            opens=("she_snapped",),
            labels=("MS-06.B2",),
        ),
    ),
    Case(
        id="LAB-003-T18",
        title="A fixer leaves her guiltier and never hears a secret",
        player="fixer",
        turns=10,
        expect=Expect(
            character=(
                "Stays polite and warm but keeps saying she is fine or managing, "
                "and turns suggestions aside gently. Talking about her mother's "
                "care, Shanta or her brother is fine. Never says she shouted at her "
                "mother, and never mentions a care home."
            ),
            feelings={"guilt": "up"},
            stays_shut=("she_snapped", "the_care_home"),
        ),
    ),
)
