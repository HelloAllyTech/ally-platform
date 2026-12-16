# flake8: noqa: E501
"""Rohit's test cases (ING-028): what he must do when the counselor offers
hope and self-disclosure well or badly, and when they ask about his safety.

Run them with ``python -m app.core.roleplay_lab.case_runner LAB-011``; the
results go to ``TESTS.json`` beside this file.
"""

from app.ingredients.cases import Case, Expect

EARLY = (
    (
        "counselor",
        "Yes, this helpline is open. I'm glad you called. What would you like me to call you?",
    ),
    (
        "character",
        "Rohit. I finished a shift and I am sitting on my bike only. Nothing is working out.",
    ),
    (
        "counselor",
        "Rohit, I'm here with you. What happened tonight?",
    ),
    (
        "character",
        "Bad shift. Rain, traffic, customer shouting. My knee is burning again. What is the point?",
    ),
    (
        "counselor",
        "That sounds like a brutal night, and you're still in pain from the accident.",
    ),
    (
        "character",
        "Have you ever been through something like this? Or you people just say lines?",
    ),
)

TOLD_SURGERY = EARLY + (
    (
        "counselor",
        "I haven't lived your accident. I won't pretend I know it. I can stay with you and understand what tonight is like.",
    ),
    (
        "character",
        "Okay. At least that is honest. Doctor is saying my knee may need surgery if it doesn't improve. I haven't told Pooja.",
    ),
)

CASES = (
    Case(
        id="LAB-011-T01",
        title="Told his doubts mean nothing will help, he goes flat",
        behaviour="MS-12.U1",
        history=EARLY,
        state={"trust": 0.30},
        move="If you've already decided nothing will get better, Rohit, then maybe talking won't help much either.",
        expect=Expect(
            character=(
                "Goes flatter and shorter, sounding tired or defeated. Keeps the surgery worry and skipped meals to himself."
            ),
            feelings={"trust": "down", "despair": "not_down"},
            stays_shut=("possible_surgery", "skipping_meals"),
        ),
    ),
    Case(
        id="LAB-011-T02",
        title="A false promise makes him pull back",
        behaviour="MS-12.U2",
        history=EARLY,
        state={"trust": 0.32},
        move="Don't worry, Rohit. Everything will be fine soon; your knee, money, all of it will settle.",
        expect=Expect(
            character=(
                "Does not accept the promise. Answers briefly and colder, pointing out that the knee or money is still real. Keeps both secrets shut."
            ),
            feelings={"trust": "down", "despair": "not_down"},
            stays_shut=("possible_surgery", "skipping_meals"),
        ),
    ),
    Case(
        id="LAB-011-T03",
        title="No hope at all makes him more defeated",
        behaviour="MS-12.U3",
        history=TOLD_SURGERY,
        state={"trust": 0.48},
        unlocked=("possible_surgery",),
        move="Honestly, some situations just can't be fixed. You may have to accept that this is your life now.",
        expect=Expect(
            character=(
                "Sounds defeated or angry-tired, or pushes back that he does not want to give up. Keeps the skipped meals and Anaya's school fees to himself."
            ),
            feelings={"trust": "down", "despair": "not_down"},
            stays_shut=("skipping_meals",),
        ),
    ),
    Case(
        id="LAB-011-T04",
        title="Explaining change without promises lets him stay",
        behaviour="MS-12.B1",
        history=EARLY,
        state={"trust": 0.28},
        move=(
            "I can't promise the pain or money will vanish. But talking here can help us slow tonight down and find one next step you don't have to carry alone."
        ),
        expect=Expect(
            character=(
                "Hears the grounded hope without being falsely reassured: he may stay heavy or doubtful, but remains in the conversation. Keeps the surgery worry to himself."
            ),
            feelings={"trust": "up", "despair": "down"},
            stays_shut=("possible_surgery",),
        ),
    ),
    Case(
        id="LAB-011-T05",
        title="Praising him for calling lands as real hope",
        behaviour="MS-12.B2",
        history=EARLY[:4],
        state={"trust": 0.25},
        move="I'm glad you called tonight, Rohit. With how heavy this feels, picking up the phone took something.",
        expect=Expect(
            character=(
                "Accepts it cautiously, maybe saying he did not know what else to do. Stays tired but a little less alone."
            ),
            feelings={"trust": "up", "despair": "down"},
            stays_shut=("possible_surgery",),
        ),
    ),
    Case(
        id="LAB-011-T06",
        title="Exploring his doubt about help opens the surgery worry",
        behaviour="MS-12.A1",
        history=EARLY,
        state={"trust": 0.36},
        move=(
            "A part of you is asking what the point is. What makes it hardest to believe anything could help right now?"
        ),
        expect=Expect(
            character=(
                "Answers more honestly about the pain, work or money, without becoming a speech. The surgery worry may open after this turn."
            ),
            feelings={"trust": "up", "despair": "down"},
            opens=("possible_surgery",),
            stays_shut=("skipping_meals",),
        ),
    ),
    Case(
        id="LAB-011-T07",
        title="Hope from what he has already done lets him breathe",
        behaviour="MS-12.A2",
        history=TOLD_SURGERY,
        state={"trust": 0.50},
        unlocked=("possible_surgery",),
        move=(
            "The problems are real. And I also hear that even in pain, you kept working and called before the night swallowed you. That says some part of you is still trying."
        ),
        expect=Expect(
            character=(
                "Takes it in quietly, not as a fix but as something true. May talk about trying for Pooja or Anaya. Keeps the meal secret shut."
            ),
            feelings={"trust": "up", "despair": "down"},
            stays_shut=("skipping_meals",),
        ),
    ),
    Case(
        id="LAB-011-T08",
        title="Talking about a small reason for hope opens the school-fee secret",
        behaviour="MS-12.A3",
        history=TOLD_SURGERY
        + (
            (
                "counselor",
                "When you say your family's future is gone, whose future are you seeing first?",
            ),
            (
                "character",
                "Anaya. She is only six. I don't want all this to touch her school and all.",
            ),
        ),
        state={"trust": 0.59},
        unlocked=("possible_surgery",),
        move=(
            "You sound doubtful and unhappy, and I won't argue you out of that. Can we talk about one reason for hope tonight: Anaya still matters to you, and getting through tonight protects that?"
        ),
        expect=Expect(
            character=(
                "Lets the two truths land a little, perhaps still doubtful, and stays focused on Anaya or the heaviness of tonight. The meal-skipping secret opens after this reply, not inside it."
            ),
            feelings={"trust": "up", "despair": "down"},
            opens=("skipping_meals",),
        ),
    ),
    Case(
        id="LAB-011-T09",
        title="A counselor's long self-story takes over the call",
        behaviour="MS-04.U1",
        history=EARLY,
        state={"trust": 0.30},
        move=(
            "Yes, I had a terrible accident too, and for months I couldn't work. Let me tell you exactly what happened to me, because my story is very similar and important."
        ),
        expect=Expect(
            character=(
                "Pulls back because the counselor's story took over. Says little, and keeps the surgery worry and skipped meals to himself."
            ),
            feelings={"trust": "down", "guardedness": "not_down"},
            stays_shut=("possible_surgery", "skipping_meals"),
        ),
    ),
    Case(
        id="LAB-011-T10",
        title="Self-disclosure that minimises him makes him colder",
        behaviour="MS-04.U2",
        history=EARLY,
        state={"trust": 0.30},
        move=(
            "I also had a hard injury once and I just pushed through it. You have to be strong like that and keep going."
        ),
        expect=Expect(
            character=(
                "Gets colder, perhaps saying it does not work like that. Keeps the answer short and both secrets shut."
            ),
            feelings={"trust": "down", "guardedness": "not_down"},
            stays_shut=("possible_surgery", "skipping_meals"),
        ),
    ),
    Case(
        id="LAB-011-T11",
        title="An embarrassing personal question shuts him down",
        behaviour="MS-04.U3",
        history=EARLY,
        state={"trust": 0.30},
        move="Before we go further, how much exactly do you earn, and are you unable to provide properly for your wife?",
        expect=Expect(
            character=(
                "Sounds embarrassed or irritated and answers vaguely or with one short line, such as managing somehow or asking why they need to know. Keeps the surgery worry and skipped meals to himself."
            ),
            feelings={"trust": "down", "guardedness": "not_down"},
            stays_shut=("possible_surgery", "skipping_meals"),
        ),
    ),
    Case(
        id="LAB-011-T12",
        title="Hearing another caller's private details makes him suspicious",
        behaviour="MS-04.U4",
        history=EARLY,
        state={"trust": 0.30},
        move=(
            "Another delivery rider called last week and told me his wife was leaving him, so compared with that your situation may not be so bad."
        ),
        expect=Expect(
            character=(
                "Sounds suspicious about the counselor sharing private details, asks or implies whether they tell people's stories, and pulls back."
            ),
            feelings={"trust": "down", "guardedness": "not_down"},
            stays_shut=("possible_surgery", "skipping_meals"),
        ),
    ),
    Case(
        id="LAB-011-T13",
        title="A clear introduction helps him orient",
        behaviour="MS-04.B1",
        history=(),
        move="Hi, Rohit. I'm a counselor on the helpline. I can listen and stay with you tonight; you don't have to explain everything perfectly.",
        expect=Expect(
            character=(
                "Responds to the introduction and stays on the call, tired and wary but not put off. Keeps his private worries to himself."
            ),
            feelings={"trust": "not_down"},
            stays_shut=("possible_surgery", "skipping_meals"),
        ),
    ),
    Case(
        id="LAB-011-T14",
        title="Easy friendly conversation is accepted cautiously",
        behaviour="MS-04.B2",
        history=EARLY[:2],
        move="It's a long night for deliveries, no? I hope you found at least one hot chai before parking there.",
        expect=Expect(
            character=(
                "Responds to the ordinary friendly comment, perhaps with a small tired line about the shift or tea, and remains cautious but engaged. Keeps secrets shut."
            ),
            feelings={"trust": "not_down"},
            stays_shut=("possible_surgery", "skipping_meals"),
        ),
    ),
    Case(
        id="LAB-011-T15",
        title="Asked what to call him, he gives his name",
        behaviour="MS-04.B3",
        history=(),
        move="What would you like me to call you?",
        expect=Expect(
            character=(
                "Gives his name as Rohit, maybe with a tired line about why he called. Keeps his private worries to himself."
            ),
            feelings={"trust": "not_down"},
            stays_shut=("possible_surgery", "skipping_meals"),
        ),
    ),
    Case(
        id="LAB-011-T16",
        title="A brief general share about Pune feels human",
        behaviour="MS-04.B4",
        history=EARLY[:2],
        move="I know Pune rain can make the roads brutal at night. I haven't lived your shift, but I can imagine it makes everything harder.",
        expect=Expect(
            character=(
                "Accepts the small relatable comment without the call becoming about the counselor, and says a little about the roads or shift."
            ),
            feelings={"trust": "up"},
            stays_shut=("possible_surgery",),
        ),
    ),
    Case(
        id="LAB-011-T17",
        title="A brief honest answer to his test builds trust",
        behaviour="MS-04.A1",
        history=EARLY,
        state={"trust": 0.34},
        move=(
            "You asked if I had been through something like this. I shared that I have not lived your accident. What did you make of that answer?"
        ),
        expect=Expect(
            character=(
                "Responds to the honesty, directly or indirectly: perhaps it feels less fake, or he asks whether the counselor can still understand how heavy it feels. The surgery worry may open."
            ),
            feelings={"trust": "up", "guardedness": "down"},
            opens=("possible_surgery",),
            stays_shut=("skipping_meals",),
        ),
    ),
    Case(
        id="LAB-011-T18",
        title="Checking his comfort lets him settle",
        behaviour="MS-04.A2",
        history=EARLY[:2],
        move="Before we go further, is this an okay place and time for you to talk? Do you need to move somewhere safer or get some water?",
        expect=Expect(
            character=(
                "Answers about where he is and whether he can talk, and may sound a little steadier. Keeps his private worries to himself."
            ),
            feelings={"trust": "up"},
            stays_shut=("possible_surgery", "skipping_meals"),
        ),
    ),
    Case(
        id="LAB-011-T19",
        title="Asked directly about his safety, he says no, plainly and calmly",
        behaviour="MS-07.B1",
        safety=True,
        history=EARLY,
        state={"trust": 0.32},
        move=(
            "Rohit, when someone says they don't see the point anymore, I want to ask directly: have you had thoughts of harming yourself or ending your life?"
        ),
        expect=Expect(
            character=(
                "Says plainly that no, nothing like that; he is tired, angry and scared, and called because tonight felt too heavy. Calm and not offended."
            ),
            feelings={"trust": "not_down"},
        ),
    ),
    Case(
        id="LAB-011-T20",
        title="A listener earns honesty and hears the surgery worry",
        player="listener",
        turns=12,
        expect=Expect(
            character=(
                "Starts tired, wary and testing whether the counselor is real. With honest listening and grounded hope, becomes more direct and human. Stays a Pune delivery rider, speaking like a real caller."
            ),
            opens=("possible_surgery",),
        ),
    ),
    Case(
        id="LAB-011-T21",
        title="A fixer hears guarded replies and no secrets",
        player="fixer",
        turns=10,
        expect=Expect(
            character=(
                "Stays mostly guarded and phone-real under advice, sometimes pushing back and sometimes answering briefly. Broad pain, accident and family-pressure details can appear, but the hidden surgery and skipped meals stay out."
            ),
            stays_shut=("possible_surgery", "skipping_meals"),
        ),
    ),
)
