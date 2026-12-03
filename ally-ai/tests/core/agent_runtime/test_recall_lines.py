"""FX1 N10 (TF2, Jeevan Dhara on WhatsApp): recall sent "Your bookings are:" and
nothing under it. Each booking's line carried its date ("Sat 5 Dec 2026"), and the
year was read as an unsourced phone number, so every line was removed."""

from app.core.agent_runtime.check.text import contact_details
from tests.core.agent_runtime.test_agent_check import review

# The model's own draft from that run, word for word.
DRAFT = (
    "You're registered as Neha Sharma. Your bookings are:\n"
    "- Malviya Nagar mini drive — Sat 5 Dec 2026, 10:00 at Malviya Nagar community "
    "hall (booked). [12]\n"
    "- Jawahar Kala Kendra drive — Sat 12 Dec 2026, 10:00 at Jawahar Kala Kendra "
    "(booked). [13]\n"
    "- SMS Hospital campus drive — Sun 20 Dec 2026, 10:00 at SMS Hospital campus "
    "(booked). [14]\n\n"
    "Reply here if you want to change or cancel any of these and I can help."
)
SHIFTS = [
    (
        "Malviya Nagar mini drive",
        "Sat 5 Dec 2026, 10:00",
        "Malviya Nagar community hall",
    ),
    ("Jawahar Kala Kendra drive", "Sat 12 Dec 2026, 10:00", "Jawahar Kala Kendra"),
    ("SMS Hospital campus drive", "Sun 20 Dec 2026, 10:00", "SMS Hospital campus"),
]
# The drives the agent found earlier in the chat (carried), then other passages.
OTHER = [
    {
        "chunk_id": f"s{i}",
        "document_id": "v",
        "document_title": "Volunteer shifts",
        "text": f"id: s{i}\nName: {name}\nStarts at: {when}\nPlace: {place}",
        "record_id": f"s{i}",
        "similarity": 0.8,
    }
    for i, (name, when, place) in enumerate(SHIFTS, start=1)
] + [
    {
        "chunk_id": f"c{i}",
        "document_id": "d",
        "document_title": "Drives",
        "text": f"Fact {i}.",
        "similarity": 0.6,
    }
    for i in range(4, 12)
]
BOOKINGS = [
    {
        "chunk_id": f"r{i}",
        "document_id": "b",
        "document_title": "Shift bookings",
        "text": f"id: r{i}\nShift: drive {i}\nStatus: booked",
        "record_id": f"r{i}",
        "similarity": 0.9,
    }
    for i in (12, 13, 14)
]


def test_a_year_in_a_date_is_not_a_phone_number():
    assert contact_details("Sat 5 Dec 2026, 10:00") == []
    assert contact_details("on 5/12/2026") == []
    assert contact_details("December 2026") == []
    # Numbers to call still are.
    assert contact_details("call 1098") == ["1098"]
    assert contact_details("Call +91 33 4000 2211") == ["+91 33 4000 2211"]


def test_recall_keeps_every_booking_with_its_date():
    result, rejection = review(
        answer=DRAFT,
        citations=[12, 13, 14],
        passages=OTHER + BOOKINGS,
        question="What have I registered for, and what's my name?",
        channel="whatsapp",
        looked_up=True,
        can_book=True,
        books=True,
    )
    assert rejection is None
    for line in (
        "Malviya Nagar mini drive — Sat 5 Dec 2026, 10:00",
        "Jawahar Kala Kendra drive — Sat 12 Dec 2026, 10:00",
        "SMS Hospital campus drive — Sun 20 Dec 2026, 10:00",
    ):
        assert line in result["answer"]
    assert "[12]" not in result["answer"]


def test_a_hindi_aside_with_two_marker_words_goes():
    """FX1 C6 (o2-f09): "(संदर्भ: पासेज 10, 13, 15)" was left in the reply."""
    from app.core.agent_runtime.check.text import marker_numbers, without_citation_marks

    text = "हम दिल्ली में काम करते हैं। (संदर्भ: पासेज 10, 13, 15)"
    assert without_citation_marks(text) == "हम दिल्ली में काम करते हैं।"
    assert marker_numbers(text) == [10, 13, 15]


def test_a_one_word_source_label_at_a_line_end_goes():
    """FX1 re-check (WhatsApp, Shiksha Setu): "…secret. (policy)"."""
    from app.core.agent_runtime.check.text import without_citation_marks

    text = (
        "1) Listen calmly and do not promise to keep it secret. (policy)\n"
        "2) Call Ms. Rina Dutta at +91 33 4000 2211. (contact)\n"
        "Read the leave policy (policy) section."
    )
    assert without_citation_marks(text) == (
        "1) Listen calmly and do not promise to keep it secret.\n"
        "2) Call Ms. Rina Dutta at +91 33 4000 2211.\n"
        "Read the leave policy (policy) section."
    )
