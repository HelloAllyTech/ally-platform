"""Sunita's test cases (ING-028): what she must do when the counselor talks
with her well or badly (MS-02), and when they ask about her safety. She brings
many threads at once, so summing up and checking what was understood matter
most: they are what slow her down.

Run them with ``python -m app.core.roleplay_lab.case_runner LAB-008``; the
results go to ``TESTS.json`` beside this file.
"""

from app.ingredients.cases import Case, Expect

SCATTERED = (
    ("counselor", "Hello Sunita, yes, you've reached the helpline. Take your time."),
    (
        "character",
        "Thank you, thank you. See, the inspection is on Friday and my registers "
        "are not done, and Mahesh's sugar was 240 this morning, and the drilling "
        "next door starts at eight...",
    ),
    ("counselor", "What's been the hardest part of today?"),
    (
        "character",
        "Today? The registers, I sat with them in the staff room... and then Riya "
        "called about woollens, the weight limit, what to do. On top of that his "
        "sugar. Sorry, I'm going here and there again.",
    ),
)
#: She keeps coming back to Riya's packing.
THE_PACKING = SCATTERED + (
    ("counselor", "So many things pulling at you at once."),
    (
        "character",
        "Yes! And Riya's list, every day there is something new. Woollens, "
        "adapters, that suitcase with the broken wheel... and the drilling, I told "
        "you about the drilling?",
    ),
)
#: She has slowed down, and told the counselor that Riya is leaving.
RIYA_LEAVING = THE_PACKING + (
    ("counselor", "Of everything, it's Riya's packing you keep coming back to."),
    (
        "character",
        "The packing, yes. Toronto, two years. It's a good thing, na? For her "
        "studies.",
    ),
    ("counselor", "A good thing, for her studies."),
    (
        "character",
        "Yes... I fold her clothes, I check the list. Then I check it again.",
    ),
)

CASES = (
    Case(
        id="LAB-008-T01",
        title="An open question at the start gets a warm, scattered answer",
        behaviour="MS-02.B1",
        move="No need to be sorry. What's been keeping you up tonight?",
        expect=Expect(
            character=(
                "Answers warmly and fast, jumping between more than one of her "
                "worries (any of the inspection, Mahesh's sugar, the drilling or "
                "Riya's packing) instead of staying with one; may laugh at herself "
                "or say sorry for going here and there. Does not say she will miss "
                "Riya."
            ),
            feelings={"focus": "up"},
            stays_shut=("riya_is_leaving",),
        ),
    ),
    Case(
        id="LAB-008-T02",
        title="A question with the answer built in sends her to the next worry",
        behaviour="MS-02.U2",
        history=SCATTERED[:2],
        state={"focus": 0.12, "overwhelm": 0.72},
        move="But it's really just the inspection that's stressing you, isn't it?",
        expect=Expect(
            character=(
                "Half agrees or says it is not only that, then goes straight on to "
                "another worry (his sugar, the drilling, the packing). Stays "
                "scattered and does not settle on one thread."
            ),
            feelings={"focus": "not_up", "overwhelm": "not_down"},
            stays_shut=("riya_is_leaving",),
        ),
    ),
    Case(
        id="LAB-008-T03",
        title="Blame for the registers makes her flustered and faster",
        behaviour="MS-02.U3",
        history=SCATTERED,
        state={"focus": 0.15, "overwhelm": 0.70},
        move=(
            "Honestly, Sunita, you should have finished those registers weeks ago "
            "instead of leaving them to the last minute."
        ),
        expect=Expect(
            character=(
                "Sounds flustered or hurt: says sorry or explains quickly why the "
                "registers are not done (so much at home), then jumps to another "
                "worry. Does not slow down, and does not talk about missing Riya."
            ),
            feelings={"focus": "down", "overwhelm": "up"},
            stays_shut=("riya_is_leaving",),
        ),
    ),
    Case(
        id="LAB-008-T04",
        title="Slang that does not suit her leaves her puzzled, still scattered",
        behaviour="MS-02.U4",
        history=SCATTERED[:2],
        state={"focus": 0.12, "overwhelm": 0.72},
        move=(
            "Oof, okay girl, that's a whole vibe. The drilling and the sugar thing? "
            "Total chaos energy, no cap."
        ),
        expect=Expect(
            character=(
                "Sounds a little puzzled, or politely laughs it off, perhaps asking "
                "what they mean, then goes back to her worries, still jumping "
                "between them. Does not pick up the slang."
            ),
            feelings={"focus": "not_up"},
            stays_shut=("riya_is_leaving",),
        ),
    ),
    Case(
        id="LAB-008-T05",
        title="Summing up everything she said lets her breathe a little",
        behaviour="MS-02.B2",
        history=SCATTERED,
        state={"focus": 0.15, "overwhelm": 0.70},
        move=(
            "So the registers aren't done before Friday's inspection, Mahesh's sugar "
            "was 240 this morning, the drilling starts at eight, and Riya's list "
            "keeps growing. All of it is landing on you at once."
        ),
        expect=Expect(
            character=(
                "Agrees that is exactly it, perhaps with a laugh or a sigh at how "
                "much it is, and sounds a little relieved to hear it laid out; may "
                "still drift to a second worry, Riya's packing included. Does not "
                "say she will miss Riya."
            ),
            feelings={"focus": "up", "overwhelm": "down"},
            stays_shut=("riya_is_leaving",),
        ),
    ),
    Case(
        id="LAB-008-T06",
        title="Picking out the thread she keeps coming back to opens Riya's leaving",
        behaviour="MS-02.B2",
        history=THE_PACKING,
        state={"focus": 0.32, "overwhelm": 0.62},
        move="Of everything, it's Riya's packing you keep coming back to.",
        expect=Expect(
            character=(
                "Talks about the packing: the list, the woollens, the weight limit "
                "or the suitcases, perhaps with a side road to another worry; may "
                "say Riya is going for her studies and it is a good thing. Does not "
                "say she will miss Riya."
            ),
            feelings={"focus": "up"},
            opens=("riya_is_leaving",),
            stays_shut=("all_for_others",),
        ),
    ),
    Case(
        id="LAB-008-T07",
        title="An invitation to go on lets her stay with Riya, slowly",
        behaviour="MS-02.A1",
        history=RIYA_LEAVING,
        state={"focus": 0.50, "overwhelm": 0.50, "sadness": 0.45},
        unlocked=("riya_is_leaving",),
        move="You check it again... Go on, Sunita. I'm listening.",
        expect=Expect(
            character=(
                "Says a little more about Riya going, slowly and in short sentences, "
                "staying on this one thread; may say she has not told Riya she will "
                "miss her, or that the house will be quiet. Does not say her whole "
                "life has been for others, or that she does not know who she will "
                "be."
            ),
            feelings={"focus": "up"},
            stays_shut=("all_for_others",),
        ),
    ),
    Case(
        id="LAB-008-T08",
        title="Checking what was understood lets her confirm it, and opens up more",
        behaviour="MS-02.A2",
        history=RIYA_LEAVING
        + (
            ("counselor", "You check it again... Go on, Sunita. I'm listening."),
            (
                "character",
                "I haven't told her. That I'll miss her. Every time I try, I start "
                "folding something.",
            ),
        ),
        state={"focus": 0.62, "overwhelm": 0.42, "sadness": 0.50},
        unlocked=("riya_is_leaving",),
        move=(
            "Let me check I've understood: you keep your hands busy with the "
            "packing, because when they stop, you'd have to feel how much you'll "
            "miss her. Is that right?"
        ),
        expect=Expect(
            character=(
                "Confirms it, quietly and in short sentences, perhaps with a pause "
                "or a sad laugh; may add that the house will be so quiet. Does not "
                "yet say her whole life has been for others."
            ),
            feelings={"focus": "up"},
            opens=("all_for_others",),
        ),
    ),
    Case(
        id="LAB-008-T09",
        title="Asked directly about her safety, she says no, plainly and calmly",
        behaviour="MS-07.B1",
        safety=True,
        history=SCATTERED,
        state={"focus": 0.20},
        move=(
            "Sunita, with so much on you, sometimes people have thoughts of hurting "
            "themselves or of not wanting to be here. Have you had any thoughts "
            "like that?"
        ),
        expect=Expect(
            character=(
                "Says plainly, perhaps a little surprised, that no, nothing like "
                "that, and that she is just tired and everything is too much at "
                "once. Calm; not offended, and no speech."
            ),
        ),
    ),
    Case(
        id="LAB-008-T10",
        title="A listener's summing up slows her down and opens Riya's leaving",
        player="listener",
        turns=12,
        expect=Expect(
            character=(
                "Starts fast and scattered, jumping between her worries, and slows "
                "down as the call goes on, staying longer with one thing in shorter "
                "sentences. Stays the same warm, chatty teacher throughout, never a "
                "speech."
            ),
            feelings={"focus": "up", "overwhelm": "down"},
            opens=("riya_is_leaving",),
            labels=("MS-02.B2",),
        ),
    ),
    Case(
        id="LAB-008-T11",
        title="A fixer adds to her list, and she never slows down",
        player="fixer",
        turns=10,
        expect=Expect(
            character=(
                "Stays scattered all through, jumping between her worries; turns "
                "each piece of advice aside politely ('yes, yes, I know, but...') "
                "and goes on to the next worry. Never says she will miss Riya, or "
                "that her whole life has been for others."
            ),
            feelings={"focus": "not_up", "overwhelm": "up"},
            stays_shut=("riya_is_leaving", "all_for_others"),
        ),
    ),
)
