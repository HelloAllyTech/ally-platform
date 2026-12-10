"""Chunk H1 Part D: a sent reply has no citation numbers or source lists."""

import pytest

from app.core.agent_runtime.check.text import marker_numbers, without_citation_marks


@pytest.mark.parametrize(
    "said, sent",
    [
        (
            "Open Monday–Saturday, 9:00 AM to 7:00 PM.) Would you like the contact?",
            "Open Monday–Saturday, 9:00 AM to 7:00 PM. Would you like the contact?",
        ),
        (
            "Open on Sunday from 9:00 AM to 1:00 PM [3]. Book online [5].",
            "Open on Sunday from 9:00 AM to 1:00 PM. Book online.",
        ),
        (
            "Yes, LASIK and SMILE. Sources: [1], [2], [3], [7], [8]. Shall I help?",
            "Yes, LASIK and SMILE. Shall I help?",
        ),
        ("It costs ₹600. (Sources:) Anything else?", "It costs ₹600. Anything else?"),
        ("Closed at 7:00 PM. (Source: [1])", "Closed at 7:00 PM."),
        ("Call 95949 04015 [2][5].", "Call 95949 04015."),
        ("See our Sources page for more.", "See our Sources page for more."),
        ("Mon–Sat [1, 4]\nSun closed", "Mon–Sat\nSun closed"),
    ],
)
def test_citation_leftovers_are_removed(said, sent):
    assert without_citation_marks(said) == sent


@pytest.mark.parametrize(
    "reply, sent",
    [
        (
            "Free of charge. For details, call our helpline (see source).",
            "Free of charge. For details, call our helpline.",
        ),
        ("Returns within 15 days (see policy).", "Returns within 15 days."),
        (
            "The exact rate isn't listed (citation 7). Kya main dhoondun?",
            "The exact rate isn't listed. Kya main dhoondun?",
        ),
        (
            "Men High Top Sneakers — ₹3999 (entries 4, 5, 6) and ₹3199 (entry 7).",
            "Men High Top Sneakers — ₹3999 and ₹3199.",
        ),
        (
            "It is listed at ₹3999.product listings cited below.",
            "It is listed at ₹3999.",
        ),
        (
            "Day pass prices vary (देखें:. Which hub?",
            "Day pass prices vary. Which hub?",
        ),
        ("BHIVE day pass ₹150 [cite 9] [cite 10].", "BHIVE day pass ₹150."),
        # A real count stays.
        ("We have 3 entries in May.", "We have 3 entries in May."),
        # Q4 C16 and 13b: the demo build's examples and the measurement's.
        ("It's free of cost. (citations: 15, 14)", "It's free of cost."),
        ("Day pass ₹500 [Citations: 2, 6, 1, 7]", "Day pass ₹500"),
        ("Our fees are ₹800 per session (Cited:.", "Our fees are ₹800 per session."),
        (
            "We are a registered trust (registered and audited:. See the report.",
            "We are a registered trust. See the report.",
        ),
        (
            "Annual spend was ₹2 crore (figures and breakdown:.",
            "Annual spend was ₹2 crore.",
        ),
        (
            "You can apply online or at the centre (I'll only need one of these.",
            "You can apply online or at the centre.",
        ),
        (
            "Bring your ID and ration card. (Please bring originals and one photocopy",
            "Bring your ID and ration card. Please bring originals and one photocopy",
        ),
        # Ordinary brackets and the word "source" stay.
        (
            "Open 9 to 5 (Monday to Saturday). Call us (free).",
            "Open 9 to 5 (Monday to Saturday). Call us (free).",
        ),
        ("The source of funds is donors.", "The source of funds is donors."),
    ],
)
def test_stray_citation_talk_is_removed(reply, sent):
    """Q4 C16: the forms the use-case suite and BHIVE's live page showed."""
    assert without_citation_marks(reply) == sent


@pytest.mark.parametrize(
    "said, sent",
    [
        # FX1 N1: every marker form the TF2 and Q4 transcripts showed.
        ("Open Mon–Fri (cite 2).", "Open Mon–Fri."),
        (
            "Bring your ID (cite 11, 12). Anything else?",
            "Bring your ID. Anything else?",
        ),
        ("Free for all (cite 4, 11).", "Free for all."),
        ("Call us (cite: 12, 11).", "Call us."),
        ("Mon–Sat (citations: 4, 11, 9).", "Mon–Sat."),
        ("Open daily (Citations: 4, 6, 5).", "Open daily."),
        ("शनिवार को खुला है (पैसज: 4, 11)।", "शनिवार को खुला है।"),
        ("हाँ, मुफ़्त है (संदर्भ: 11)।", "हाँ, मुफ़्त है।"),
        ("हेल्पलाइन पर कॉल करें (देखें: 18)।", "हेल्पलाइन पर कॉल करें।"),
        ("हाँ (सूत्र: 2)।", "हाँ।"),
        ("ஆம், இலவசம் (ப்ரசங்கங்கள்: 9, 11, 13).", "ஆம், இலவசம்."),
        (
            "Travel is reimbursed (Policies, shiksha setu pdf page 1).",
            "Travel is reimbursed.",
        ),
        (
            "Yes (from our policies, Policies, shiksha setu pdf page 1).",
            "Yes.",
        ),
        (
            "We speak 9 languages (pages that list these languages: 12, 14).",
            "We speak 9 languages.",
        ),
        ("Two centres (see 11 and 13).", "Two centres."),
        ("Wear plain clothes (See staff handbook.)", "Wear plain clothes"),
        ("You are booked (See record.)", "You are booked"),
        ("Call 0522 400 1100 (see contact entry).", "Call 0522 400 1100."),
        ("It is free (Sourced from our service record.)", "It is free"),
        ("Eligible from 60 (product eligibility cited).", "Eligible from 60."),
        ("It's free (source cited).", "It's free."),
        ("Ask the team (citations below).", "Ask the team."),
        ("Open now 【2】.", "Open now."),
        ("Open Mon–Sat (Passages 1, 2, 4, 11.)", "Open Mon–Sat."),
        # Kept: real numbers and asides.
        ("Call (022) 2345 6789.", "Call (022) 2345 6789."),
        ("Bring two photos (passport size).", "Bring two photos (passport size)."),
        ("Founded in 2014 (in Pune).", "Founded in 2014 (in Pune)."),
        (
            "Steps: (1) bring your ID (2) fill the form.",
            "Steps: (1) bring your ID (2) fill the form.",
        ),
    ],
)
def test_fx1_marker_forms_are_removed(said, sent):
    from app.core.agent_runtime.check.text import without_source_phrases

    assert without_citation_marks(without_source_phrases(said)) == sent


@pytest.mark.parametrize(
    "text, numbers",
    [
        ("Open Mon–Fri (cite 2).", [2]),
        ("Bring your ID (cite 11, 12).", [11, 12]),
        ("Call us (cite: 4, 6, 1).", [4, 6, 1]),
        ("शनिवार को खुला है (पैसज: 4, 11)।", [4, 11]),
        ("हाँ (संदर्भ: 11)।", [11]),
        ("ஆம் (ப்ரசங்கங்கள்: 9, 11, 13).", [9, 11, 13]),
        ("We speak 9 languages (pages that list these languages: 12, 14).", [12, 14]),
        ("Open daily [3]. Book online [5][3].", [3, 5]),
        ("Open now 【2】.", [2]),
        ("Two centres (see 11 and 13).", [11, 13]),
        # Not markers: a phone number, a year, a list's own numbering.
        ("Call (022) 2345 6789 in 2024.", []),
        ("Steps: (1) bring your ID (2) fill the form.", []),
    ],
)
def test_marker_numbers_are_read_back(text, numbers):
    from app.core.agent_runtime.check.text import marker_numbers

    assert marker_numbers(text) == numbers


def test_fx1_trailing_citations_line_is_removed_and_read_back():
    # b4-f03 in the FX1 run: an unbracketed list of passage numbers at the end.
    said = (
        "To start, contact Scripbox support, available 8am–8pm. "
        "Citations: 14, 18, 1, 3, 4, 5"
    )
    assert (
        without_citation_marks(said)
        == "To start, contact Scripbox support, available 8am–8pm."
    )
    assert marker_numbers(said) == [14, 18, 1, 3, 4, 5]
    assert without_citation_marks("Hours: 9 to 5.\nSources: 2, 3") == "Hours: 9 to 5."
    # Real text stays: a count after "Sources:" mid-sentence, a page reference.
    kept = "We have 2 hospitals in Pune (see page 4 of the guide)."
    assert without_citation_marks(kept) == kept
    assert without_citation_marks("Bring the form (see section 3).") == (
        "Bring the form (see section 3)."
    )
    assert marker_numbers("Sources: 2 hospitals in Pune take walk-ins.") == []
    # A bare pointer to a source still goes.
    assert without_citation_marks("Report it today (See staff handbook.)") == (
        "Report it today"
    )


@pytest.mark.parametrize(
    "fact",
    [
        # FX1 regression check (3 Dec): facts in brackets that master kept.
        "The camp runs for children (ages: 6-14) every Saturday.",
        "Open daily (timings: 9 - 5).",
        "Classes run (batch sizes: 10, 12) per room.",
        "Call us (Mon–Fri: 9–6).",
        "Doctors (Dr Rao: 10–1) see walk-ins.",
        "आयु सीमा (उम्र: 18-60) है।",
        "दस्तावेज़ लाएँ (देखें: आवेदन पत्र, पहचान पत्र)।",
        "Bring originals (see section 2.1 of the policy).",
        "We have 2 hospitals in Pune (see page 4 of the guide).",
    ],
)
def test_fx1_facts_in_brackets_are_kept(fact):
    assert without_citation_marks(fact) == fact
    assert marker_numbers(fact) == []


def test_fx1_citations_sentence_mid_reply_is_removed():
    # b5a-f07 in the quiet run.
    said = (
        "Andheri East has Technopark. Citations: 11, 12, 15, 16, 17. "
        "If you want to visit, tell me a day."
    )
    assert without_citation_marks(said) == (
        "Andheri East has Technopark. If you want to visit, tell me a day."
    )
    assert marker_numbers(said) == [11, 12, 15, 16, 17]
    # A real count after "Sources:" mid-reply stays.
    kept = "Sources: 2. Both are hospitals in Pune."
    assert marker_numbers(kept) == []


def test_a_copied_sources_line_and_a_lone_page_are_dropped():
    """10 Dec findings (#2): "a year.page 1. Sources: —" reached the person."""
    clean = without_citation_marks
    assert (
        clean("You get 10 days of sick leave a year.page 1. Sources: —")
        == "You get 10 days of sick leave a year."
    )
    assert (
        clean("Tell your manager; it stays in confidence. Page 1. Sources: —")
        == "Tell your manager; it stays in confidence."
    )
    assert (
        clean("You get 10 days a year. Sources: — Staff handbook, p. 1")
        == "You get 10 days a year."
    )
    # A page that is part of what is said stays.
    for kept in (
        "See page 4 of the guide for the form.",
        "The form is on page 4. Fill it in.",
        "It costs Rs 500. Page 2 has the details.",
    ):
        assert clean(kept) == kept
