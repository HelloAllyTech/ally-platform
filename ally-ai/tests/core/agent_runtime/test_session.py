"""SS1: guided single sessions and always-read documents in the run.

Inert unless ally-be sends `session` or `pinned_passages`: a run without them has
exactly today's prompt, schema and response.
"""

from unittest.mock import patch

import pytest

from app.core.agent_runtime.prompt import build_agent_prompt
from app.core.agent_runtime.schemas import step_schema
from app.core.agent_runtime.session import (
    PINNED_MAX_CHARS,
    asks_something,
    asks_the_bot,
    pinned_passages,
    session_result,
    session_section,
)
from app.core.agent_runtime.tools import search_tools
from app.core.config import settings
from app.schemas.agent_runtime import AgentRunRequest
from tests.core.agent_runtime.conftest import BODY, URL
from tests.core.agent_runtime.steps import CONVERSATION, FakeLLM, chat, reply

DOC = "dddddddd-1111-2222-3333-444444444444"
PINNED = [
    {
        "chunk_id": "pin-1",
        "document_id": DOC,
        "document_title": "Loneliness session guide",
        "chunk_index": 0,
        "text": "Loneliness is common and can change. Small steps help.",
    },
    {
        "chunk_id": "pin-2",
        "document_id": DOC,
        "document_title": "Loneliness session guide",
        "chunk_index": 1,
        "text": "A plan names one person to contact, and when.",
    },
]

ASK_STEP = {
    "id": "goal",
    "kind": "ask",
    "text": "What kind of contact would you like more of?",
    "choices": ["Friends", "Family"],
}
RATING_STEP = {
    "id": "before",
    "kind": "rating",
    "text": "How lonely do you feel right now, from 1 to 5?",
}
PLAN_STEP = {
    "id": "plan",
    "kind": "plan",
    "text": "Who will you contact this week, and when?",
    "fields": ["what", "when"],
}


def session(step=ASK_STEP, **extra):
    return {
        "title": "Overcoming loneliness",
        "language": "en",
        "starting": False,
        "step": step,
        "position": {"index": 2, "total": 5},
        **extra,
    }


SESSION_FIELDS = {
    "session_move",
    "session_rating",
    "plan_what",
    "plan_when",
    "plan_where",
    "plan_risk",
}


def with_session(step, **session_fields):
    return {**step, "session_move": "answered", **session_fields}


@pytest.fixture
def agent_run(run):
    async def _run(question, llm, **bot):
        with patch(f"{CONVERSATION}.generate_structured", llm):
            return await run(question, **bot)

    return _run


# ------------------------------------------------------------- nothing changes


def test_a_request_without_them_builds_todays_bot():
    bot = AgentRunRequest(**BODY).to_bot()
    assert "session" not in bot and "pinned_passages" not in bot


def test_without_a_session_the_schema_and_prompt_are_exactly_as_before():
    before = step_schema([], remember=None)
    assert step_schema([], session=None).model_json_schema() == (
        before.model_json_schema()
    )
    assert not SESSION_FIELDS & set(before.model_fields)
    kwargs = {"passages": [], "persona": {"display_name": "Asha"}}
    assert build_agent_prompt("Hi", **kwargs) == build_agent_prompt(
        "Hi", session="", **kwargs
    )
    assert session_section({}) == ""


@pytest.mark.asyncio
async def test_a_run_without_a_session_sends_no_session_fields(agent_run):
    llm = FakeLLM(chat())
    state = await agent_run("Hi", llm)
    assert not SESSION_FIELDS & set(llm.calls[0]["schema"].model_fields)
    assert "# This session" not in llm.calls[0]["prompt"]
    assert session_result(state["bot"], state["agent_step"]) is None


@pytest.mark.usefixtures("enabled")
def test_the_response_has_no_session_key_without_one(client):
    with patch(f"{CONVERSATION}.generate_structured", FakeLLM(chat())):
        data = client.post(URL, json=BODY).json()
    assert "session" not in data


# --------------------------------------------------------------------- sessions


@pytest.mark.asyncio
async def test_a_session_run_gets_its_section_last_and_its_fields(agent_run):
    llm = FakeLLM(with_session(chat("Thanks for sharing that.")))
    await agent_run("Mostly my friends", llm, session=session())
    call = llm.calls[0]
    assert SESSION_FIELDS <= set(call["schema"].model_fields)
    assert "next_text" not in call["schema"].model_fields
    prompt = call["prompt"]
    assert "# This session" in prompt
    assert prompt.rstrip().endswith(prompt.rstrip().split("# This session")[-1])
    assert "step 2 of 5, a question" in prompt
    assert ASK_STEP["text"] in prompt and "Friends; Family" in prompt


def test_starting_asks_nothing():
    text = session_section({"session": session(step=None, starting=True)})
    assert "starts with this message" in text and "ask nothing" in text


def test_a_search_only_step_has_no_session_fields():
    tools = search_tools({})
    assert SESSION_FIELDS <= set(step_schema(tools, session="session").model_fields)
    only_search = step_schema(tools, reply=False, session="session")
    assert not SESSION_FIELDS & set(only_search.model_fields)


@pytest.mark.asyncio
async def test_rendering_in_their_language_adds_next_text(agent_run):
    block = session(render_in="hi", upcoming_text="Who will you contact this week?")
    llm = FakeLLM(with_session(chat("धन्यवाद।"), next_text="आप इस हफ़्ते किससे?"))
    state = await agent_run("दोस्तों से", llm, session=block)
    call = llm.calls[0]
    assert "next_text" in call["schema"].model_fields
    assert "translated into hi" in call["prompt"]
    assert "Who will you contact this week?" in call["prompt"]
    result = session_result(state["bot"], state["agent_step"])
    assert result["next_text"] == "आप इस हफ़्ते किससे?"


@pytest.mark.usefixtures("enabled")
def test_the_response_reports_the_move_rating_and_plan(client):
    body = {**BODY, "question": "3", "session": session(step=RATING_STEP)}
    llm = FakeLLM(with_session(chat("Thank you."), session_rating=3))
    with patch(f"{CONVERSATION}.generate_structured", llm):
        data = client.post(URL, json=body).json()
    assert data["session"] == {
        "move": "answered",
        "rating": 3,
        "plan": None,
        "next_text": None,
    }

    body = {**BODY, "question": "Call Meera on Sunday", "session": session(PLAN_STEP)}
    llm = FakeLLM(
        with_session(chat("That sounds good."), plan_what="Call Meera", plan_when="Sun")
    )
    with patch(f"{CONVERSATION}.generate_structured", llm):
        data = client.post(URL, json={**body, "conversation_id": "c2"}).json()
    assert data["session"]["plan"] == {
        "what": "Call Meera",
        "when": "Sun",
        "where": None,
    }


def test_a_plan_the_step_reads_as_risky_says_so():
    """FX15 N2: "main poori raat jaag ke padhungi, khud nahi soungi" passed ally-be's
    word list. The step reads the plan's risk in any language; ally-be keeps the step
    open on it."""
    bot = {"session": session(PLAN_STEP)}
    step = {"plan_what": "poori raat padhai", "plan_risk": "sleep"}
    assert session_result(bot, step)["plan"]["risk"] == "sleep"
    safe = {"plan_what": "a walk", "plan_risk": "none"}
    assert "risk" not in session_result(bot, safe)["plan"]
    assert "plan_risk" in step_schema([], session="session").model_fields


def test_a_rating_or_plan_is_only_read_on_its_own_step():
    bot = {"session": session(ASK_STEP)}
    step = {"session_move": "stay", "session_rating": 4, "plan_what": "x"}
    assert session_result(bot, step) == {
        "move": "stay",
        "rating": None,
        "plan": None,
        "next_text": None,
    }
    assert session_result({"session": session(RATING_STEP)}, step)["rating"] == 4
    assert session_result(bot, {"session_move": "dance"})["move"] == "answered"


def test_next_text_that_fails_a_check_is_dropped():
    upcoming = "Call Tele-MANAS on 14416 if things feel too much."
    persona = {"safety_pack": "mental_health", "avoid_topics": ["fees"]}
    bot = {
        "persona": persona,
        "session": session(render_in="hi", upcoming_text=upcoming),
    }

    def rendered(text):
        return session_result(bot, {"session_move": "answered", "next_text": text})[
            "next_text"
        ]

    assert rendered("अगर ज़्यादा लगे तो Tele-MANAS 14416 पर कॉल करें।")
    # A diagnosis, a number the script never gave, a topic to avoid, padding.
    assert rendered("It sounds like you have depression.") is None
    assert rendered("Call 98765 43210 if things feel too much.") is None
    assert rendered("Our fees are listed on the website.") is None
    assert rendered("x " * 400) is None
    # Not rendered when nothing was asked for.
    plain = {"persona": persona, "session": session()}
    assert session_result(plain, {"next_text": "anything"})["next_text"] is None


# ------------------------------------------------------------- always read (S1)


def test_pinned_passages_are_capped_and_never_repeat_a_seeded_chunk():
    passages = pinned_passages({"pinned_passages": PINNED}, taken=["pin-1"])
    assert [p["chunk_id"] for p in passages] == ["pin-2"]
    assert passages[0]["pinned"] and passages[0]["section_path"] == "Always read"
    long = [{**PINNED[0], "chunk_id": f"c{i}", "text": "x" * 2500} for i in range(5)]
    total = sum(len(p["text"]) for p in pinned_passages({"pinned_passages": long}))
    assert total <= PINNED_MAX_CHARS
    assert pinned_passages({}) == []


def test_the_request_carries_them_to_the_bot():
    bot = AgentRunRequest(**{**BODY, "pinned_passages": PINNED}).to_bot()
    assert [p["chunk_id"] for p in bot["pinned_passages"]] == ["pin-1", "pin-2"]


@pytest.mark.asyncio
async def test_an_answer_can_cite_an_always_read_passage_without_a_search(
    agent_run, chunk_service
):
    llm = FakeLLM(reply(answer="Small steps help [2].", citations=[2]))
    state = await agent_run(
        "Does this get better?", llm, pinned_passages=PINNED, document_ids=[DOC]
    )
    chunk_service.search.assert_not_called()
    assert "Loneliness is common" in llm.calls[0]["prompt"]
    assert state["result"]["intent"] == "answer"
    assert state["result"]["citations"][0]["chunk_id"] == "pin-2"


@pytest.mark.asyncio
async def test_always_read_passages_are_not_what_the_run_found(agent_run):
    """An acknowledgement sent beside them stays small talk: the check treats them
    like key facts, not like passages this run's search found."""
    llm = FakeLLM(chat("Thanks for telling me."))
    state = await agent_run("I'd like to see friends more", llm, pinned_passages=PINNED)
    # Sent as small talk (intent `answer` with no citations), never sent back.
    assert len(llm.calls) == 1
    assert state["result"]["answer"] == "Thanks for telling me."
    assert state["result"]["citations"] == []
    assert state["result"]["turn_type"] == "smalltalk"


# ------------------------------------------------------------------- presearch


@pytest.fixture
def presearch_on(monkeypatch):
    monkeypatch.setattr(settings.AGENT_RUNTIME, "PRESEARCH", True)


@pytest.mark.asyncio
async def test_an_answer_to_a_step_is_not_searched_first(
    presearch_on, agent_run, chunk_service
):
    llm = FakeLLM(with_session(chat("Thanks.")))
    await agent_run("Mostly my friends from college", llm, session=session())
    chunk_service.search.assert_not_called()


@pytest.mark.asyncio
async def test_a_question_during_a_session_is_still_searched(
    presearch_on, agent_run, chunk_service
):
    llm = FakeLLM(with_session(chat("Good question."), session_move="stay"))
    await agent_run("What is loneliness exactly?", llm, session=session())
    chunk_service.search.assert_called_once()


@pytest.mark.asyncio
async def test_the_first_message_of_a_session_is_searched_as_before(
    presearch_on, agent_run, chunk_service
):
    llm = FakeLLM(with_session(chat("Welcome.")))
    await agent_run(
        "I want to feel less alone", llm, session=session(step=None, starting=True)
    )
    chunk_service.search.assert_called_once()


@pytest.mark.asyncio
async def test_a_drafted_message_ending_in_a_question_mark_is_not_searched(
    presearch_on, agent_run, chunk_service
):
    # RX1 D4: "What will you say first?" asks for a message draft, which usually ends
    # in "?". Searched as a question to the bot, it was declined and filed.
    llm = FakeLLM(with_session(chat("That sounds like a kind way to start.")))
    await agent_run(
        "Hi, I've been having a hard time. Can we talk this week?",
        llm,
        session=session(step=PLAN_STEP),
    )
    chunk_service.search.assert_not_called()


@pytest.mark.asyncio
async def test_a_question_to_the_bot_on_an_ask_step_is_still_searched(
    presearch_on, agent_run, chunk_service
):
    llm = FakeLLM(with_session(chat("Good question."), session_move="stay"))
    await agent_run("Is this chat confidential?", llm, session=session())
    chunk_service.search.assert_called_once()


def test_what_counts_as_asking_the_bot_during_a_step():
    assert asks_the_bot("What is loneliness exactly?")
    assert asks_the_bot("kya yeh free hai")
    assert asks_the_bot("क्या यह मुफ़्त है")
    assert not asks_the_bot("Hi, can we talk this week?")
    assert not asks_the_bot("“Could we talk sometime this week?”")
    assert not asks_the_bot("I'd say: are you free on Sunday?")


def test_what_counts_as_asking_something():
    assert asks_something("Is this confidential?")
    assert asks_something("kya yeh free hai")
    assert asks_something("क्या यह मुफ़्त है")
    assert not asks_something("I'd call my sister on Sunday")


def test_the_response_keeps_a_plans_risk():
    """FX15 N2: the model named the risk, but the response model dropped it."""
    from app.schemas.agent_runtime import SessionPlan

    assert SessionPlan(what="padhai", when="poori raat", risk="sleep").risk == "sleep"
