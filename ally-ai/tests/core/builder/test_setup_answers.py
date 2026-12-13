"""UX2: setup questions answered from what was read; only the gaps asked."""

from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.builder import tasks
from app.schemas.builder import SetupAnswersRequest
from tests.core.builder.fakes import TASKS, FakeLLM

REQUEST = SetupAnswersRequest(
    business="Ghar Ki Roti Food Bank",
    questions=[
        {"key": "where", "ask": "Where are you?", "kind": "text"},
        {"key": "shifts", "ask": "When can volunteers help?", "kind": "long_text"},
        {"key": "tax", "ask": "Are gifts tax-deductible?", "kind": "yes_no"},
        {
            "key": "roles",
            "ask": "What can volunteers do?",
            "kind": "choices",
            "choices": ["Desk", "Kitchen", "Pickup"],
        },
        {"key": "helpline", "ask": "Your helpline number", "kind": "phone"},
    ],
    facts=[
        {"id": "f1", "text": "Ghar Ki Roti is at Kothrud, Pune."},
        {"id": "f2", "text": "Money gifts get 80G tax exemption."},
        {"id": "f3", "text": "Volunteers help at the desk and in the kitchen."},
        {"id": "f4", "text": "Call the desk on 98000 11223."},
    ],
)


def _run(output):
    fake = FakeLLM(SetupAnswersOut=[output])
    with patch(f"{TASKS}.generate_structured", fake):
        import asyncio

        return asyncio.run(tasks.setup_answers(REQUEST)), fake


def test_keeps_cited_answers_in_their_question_shape():
    result, fake = _run(
        {
            "answers": [
                {"key": "where", "answer": "Kothrud,  Pune", "fact_ids": ["f1"]},
                {"key": "tax", "answer": "Yes.", "fact_ids": ["f2"]},
                {"key": "roles", "answer": "desk | Kitchen", "fact_ids": ["f3"]},
                {"key": "helpline", "answer": "98000 11223", "fact_ids": ["f4"]},
            ]
        }
    )
    got = {a.key: (a.answer, a.fact_ids) for a in result.answers}
    assert got == {
        "where": ("Kothrud, Pune", ["f1"]),
        "tax": ("yes", ["f2"]),
        "roles": (["Desk", "Kitchen"], ["f3"]),
        "helpline": ("98000 11223", ["f4"]),
    }
    assert result.dropped == 0
    # The model sees each question's kind and choices, and each detail's id.
    prompt = fake.prompts()[0]
    assert (
        "roles (choices): What can volunteers do? choices: Desk | Kitchen | Pickup"
        in (prompt)
    )
    assert "[f4] Call the desk on 98000 11223." in prompt


def test_an_answer_without_a_known_detail_or_out_of_shape_is_left_for_the_owner():
    result, _ = _run(
        {
            "answers": [
                # No detail: a guess, so the owner is asked.
                {"key": "shifts", "answer": "Weekends", "fact_ids": []},
                # A detail we never sent.
                {"key": "where", "answer": "Pune", "fact_ids": ["f99"]},
                # Not a yes or a no.
                {"key": "tax", "answer": "Partly", "fact_ids": ["f2"]},
                # None of the offered choices.
                {"key": "roles", "answer": "Driving", "fact_ids": ["f3"]},
                # Not a phone number.
                {"key": "helpline", "answer": "the desk", "fact_ids": ["f4"]},
                # A question that wasn't asked.
                {"key": "price", "answer": "Free", "fact_ids": ["f1"]},
            ]
        }
    )
    assert result.answers == []
    assert result.dropped == 6


def test_an_answer_that_says_it_is_missing_is_left_for_the_owner():
    # RX1 H8 (TE1 #18): "The handbook doesn't say who to ask" was offered as
    # found, and the owner typed into it. Saying it is missing is not an answer.
    result, _ = _run(
        {
            "answers": [
                {
                    "key": "shifts",
                    "answer": "The details don't say when volunteers can help.",
                    "fact_ids": ["f3"],
                },
                {"key": "where", "answer": "Not mentioned.", "fact_ids": ["f1"]},
                {"key": "tax", "answer": "yes", "fact_ids": ["f2"]},
            ]
        }
    )
    assert [a.key for a in result.answers] == ["tax"]
    assert result.dropped == 2


def test_the_prompt_says_to_leave_a_missing_answer_out():
    from app.prompts.resolver import load_and_format

    rendered = load_and_format(
        "builder/setup_answers", business="B", facts="F", questions="Q"
    )
    assert "never write that the details don't say it" in rendered


def test_nothing_read_means_no_call():
    async def boom(**_):
        raise AssertionError("no call expected")

    with patch(f"{TASKS}.generate_structured", boom):
        import asyncio

        result = asyncio.run(
            tasks.setup_answers(REQUEST.model_copy(update={"facts": []}))
        )
    assert result.answers == []


def test_contract_matches_the_default_prompt():
    from app.prompts.resolver import load_and_format

    rendered = load_and_format(
        "builder/setup_answers", business="B", facts="F", questions="Q"
    )
    assert rendered and "{" not in rendered.replace("{{", "")


def test_the_endpoint_answers():
    from app.core.config import settings
    from app.main import app

    fake = FakeLLM(
        SetupAnswersOut=[
            {"answers": [{"key": "where", "answer": "Kothrud", "fact_ids": ["f1"]}]}
        ]
    )
    client = TestClient(app)
    client.headers.update({"x-api-key": settings.API.X_API_KEY})
    with patch(f"{TASKS}.generate_structured", fake):
        res = client.post("/api/v1/builder/setup-answers", json=REQUEST.model_dump())
    assert res.status_code == 200, res.text
    assert res.json()["answers"][0]["key"] == "where"
