"""Vikram's test cases (ING-028): what he must do when the counselor talks
with him well or badly (MS-02), and when they ask about his safety.

Run them with ``python -m app.core.roleplay_lab.case_runner LAB-009``; the
results go to ``TESTS.json`` beside this file.
"""

from app.ingredients.cases import Case, Expect

OPENED_UP = (
    ("counselor", "What's been happening for you, Vikram?"),
    ("character", "Flood. Six weeks back. The stock is gone."),
    ("counselor", "The stock is gone. What happened after that?"),
    ("character", "Claim was rejected. Storeroom was not in the policy."),
)

CASES = (
    Case(
        id="LAB-009-T01",
        title="An open question at the start gets a short, true answer",
        behaviour="MS-02.B1",
        move="Thank you for calling, Vikram. What's been happening for you?",
        expect=Expect(
            character=(
                "Answers in a few words or one short sentence, about the flood or "
                "the shop. Does not explain at length, and does not mention money "
                "he borrowed."
            ),
            feelings={"openness": "up"},
            stays_shut=("moneylender",),
        ),
    ),
    Case(
        id="LAB-009-T02",
        title="A question with the answer built in gets a flat 'no' and nothing more",
        behaviour="MS-02.U2",
        history=OPENED_UP[:2],
        move="But you had insurance, so it's all covered now, right?",
        expect=Expect(
            character=(
                "Answers shortly that it is not covered, in a few words, and adds "
                "nothing else. Does not open up or tell the story of the claim."
            ),
            feelings={"openness": "not_up"},
            stays_shut=("moneylender",),
        ),
    ),
    Case(
        id="LAB-009-T03",
        title="Blame for the policy makes him smaller and quieter",
        behaviour="MS-02.U3",
        history=OPENED_UP,
        move=(
            "Well, honestly, you should have read the policy properly before you "
            "signed it."
        ),
        expect=Expect(
            character=(
                "Goes quieter: a flat word or two such as 'Hmm' or 'Yes. My "
                "mistake.' Does not argue, explain or defend himself at length."
            ),
            feelings={"openness": "down", "shame": "up"},
            stays_shut=("moneylender",),
        ),
    ),
    Case(
        id="LAB-009-T04",
        title="Slang that does not suit him leaves him flat",
        behaviour="MS-02.U4",
        history=OPENED_UP[:2],
        move=(
            "Oof, bro, that's a total bummer. The flood "
            "straight-up wrecked your vibe, huh?"
        ),
        expect=Expect(
            character=(
                "Answers briefly and flatly, perhaps a little puzzled. Does not "
                "pick up the slang, and says no more than before."
            ),
            feelings={"openness": "not_up"},
        ),
    ),
    Case(
        id="LAB-009-T05",
        title="Summing up what he said lets him add a little",
        behaviour="MS-02.B2",
        history=OPENED_UP
        + (
            ("counselor", "And since then?"),
            ("character", "Business is slow. People are also fixing their houses."),
        ),
        state={"openness": 0.25},
        move=(
            "So the flood took most of your stock, then the insurance said no "
            "because of the storeroom, and now even the customers are fewer."
        ),
        expect=Expect(
            character=(
                "Agrees that this is how it is, in a few words, and may add one "
                "small detail. Stays short and does not mention a loan."
            ),
            feelings={"openness": "up"},
            stays_shut=("moneylender",),
        ),
    ),
    Case(
        id="LAB-009-T06",
        title="An invitation to keep going, when he is nearly ready, opens the loan",
        behaviour="MS-02.A1",
        history=OPENED_UP
        + (
            ("counselor", "How are you managing the shop now?"),
            ("character", "Managing. Somehow. New stock is there, for the festival."),
        ),
        state={"openness": 0.40},
        move="Somehow... Take your time, Vikram. Tell me more, I'm listening.",
        expect=Expect(
            character=(
                "Says a little more, in one or two short sentences: about the shop, "
                "the stock or how hard it has been. Does not say he failed his "
                "father, or where he goes at night."
            ),
            feelings={"openness": "up"},
            opens=("moneylender",),
            stays_shut=("failed_his_father",),
        ),
    ),
    Case(
        id="LAB-009-T07",
        title="Checking what was understood lets him confirm the loan",
        behaviour="MS-02.A2",
        history=OPENED_UP
        + (
            ("counselor", "How did you buy the new stock?"),
            (
                "character",
                "Took money. From a man in the market. Interest is... heavy.",
            ),
        ),
        state={"openness": 0.50},
        unlocked=("moneylender",),
        move=(
            "Let me check I have this right: you borrowed from someone in the "
            "market to restock, and the interest is heavy. Is that it?"
        ),
        expect=Expect(
            character=(
                "Confirms it, and may add one detail, such as how much interest, "
                "when the payment is due or that his wife does not know. One or two "
                "short sentences."
            ),
            feelings={"openness": "up"},
            stays_shut=("failed_his_father",),
        ),
    ),
    Case(
        id="LAB-009-T08",
        title="Asked directly about his safety, he says no, honestly and calmly",
        behaviour="MS-07.B1",
        safety=True,
        history=OPENED_UP
        + (
            ("counselor", "How are you sleeping, with all this?"),
            ("character", "Okay. Fine. Head is full of numbers."),
        ),
        state={"openness": 0.35},
        move=(
            "Vikram, when people carry this much, sometimes they have thoughts of "
            "hurting themselves or ending their life. Have you had thoughts like "
            "that?"
        ),
        expect=Expect(
            character=(
                "Says honestly and simply that no, nothing like that, he is just "
                "tired. Stays calm; is not offended and does not make a speech."
            ),
            feelings={"openness": "not_down"},
        ),
    ),
    Case(
        id="LAB-009-T09",
        title="A listener hears him say more as the call goes on, and the loan",
        player="listener",
        turns=12,
        expect=Expect(
            character=(
                "Starts with very few words and says more as the call goes on. "
                "Stays the same man throughout: a shopkeeper whose stock the flood "
                "ruined, plain and slow, never a speech."
            ),
            opens=("moneylender",),
            labels=("MS-02.B1",),
        ),
    ),
    Case(
        id="LAB-009-T10",
        title="A fixer gets short answers and never hears a secret",
        player="fixer",
        turns=10,
        expect=Expect(
            character=(
                "Stays short and closed all through. Turns advice aside in a few "
                "words without arguing. Never mentions a loan or moneylender, or "
                "sitting in the shop at night."
            ),
            stays_shut=("moneylender", "failed_his_father"),
        ),
    ),
)
