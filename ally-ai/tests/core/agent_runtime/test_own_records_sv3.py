"""SV3-16 (E-26): "what have I booked?" streamed a right answer from the list find,
then the check swapped it for the fixed English decline because it cited nothing.
An uncited reply whose every detail is in this run's records is kept, cited to them."""

from app.core.agent_runtime.check.organisation import Organisation
from app.core.agent_runtime.check.pipeline import answers_from_own_records
from app.core.agent_runtime.check.verdict import CheckContext

BOOKING = {
    "record_id": "r1",
    "section_path": "Career guidance bookings",
    "text": "Name: Asha. Time: 30 Dec 2026, 11:00. Status: booked.",
}


def ctx(passages, looked_up=True):
    return CheckContext(
        passages=passages,
        turn_type="question",
        general=False,
        search_gate=None,
        question="maine kya book kiya hai?",
        searched=False,
        organisation=Organisation(),
        history=[],
        looked_up=looked_up,
    )


def test_a_reply_from_the_records_is_kept_and_cited():
    said = "Aapki career guidance booking 30 Dec ko 11:00 baje hai."
    assert answers_from_own_records(said, ctx([BOOKING])) == [BOOKING]


def test_a_number_the_records_do_not_have_is_not_kept():
    said = "Aapki booking 31 Dec ko 11:00 baje hai."
    assert answers_from_own_records(said, ctx([BOOKING])) == []


def test_without_a_find_nothing_is_kept():
    said = "Aapki career guidance booking 30 Dec ko 11:00 baje hai."
    assert answers_from_own_records(said, ctx([BOOKING], looked_up=False)) == []
    assert (
        answers_from_own_records(said, ctx([{"text": "30 Dec 11:00 career guidance"}]))
        == []
    )
