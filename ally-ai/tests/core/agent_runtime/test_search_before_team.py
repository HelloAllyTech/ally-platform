"""FX1 C4 (b5a-f10): a price answered from a list entry alone that says "ask the
team", while the website gives the price, is sent back once to search."""

from tests.core.agent_runtime.test_agent_check import review

PRICE_LIST = {
    "chunk_id": "",
    "document_id": "",
    "document_title": "Price list",
    "record_id": "r-1",
    "text": (
        "id: r-1\nService: Day pass, hot desk, dedicated desk, private cabin, meeting "
        "room by the hour. Ask the team for each hub's price."
    ),
    "similarity": 0.9,
}
QUESTION = "Nehru Place mein dedicated desk ka rate kya hai?"


def run(answer):
    return review(
        answer=answer,
        citations=[1],
        passages=[PRICE_LIST],
        question=QUESTION,
        searched=False,
        looked_up=True,
    )


def test_a_list_entry_sending_them_to_the_team_is_not_a_search():
    _, rejection = run(
        "Nehru Place ke liye dedicated desk ka hub-wise rate mere paas nahi hai; "
        "price list kehta hai: Ask the team for each hub's price."
    )
    assert rejection == "search_first"


def test_hindi_too():
    _, rejection = run(
        "डे पास की कीमत हर हब के हिसाब से अलग होती है; हर हब की कीमत जानने के लिए "
        "टीम से पूछें।"
    )
    assert rejection == "search_first"


def test_a_list_answer_that_answers_is_left_alone():
    _, rejection = run("A dedicated desk is one of our services, at every hub.")
    assert rejection is None


def test_after_a_search_it_is_left_alone():
    _, rejection = review(
        answer="Ask the team for each hub's price.",
        citations=[1],
        passages=[PRICE_LIST],
        question=QUESTION,
        searched=True,
        looked_up=True,
    )
    assert rejection is None
