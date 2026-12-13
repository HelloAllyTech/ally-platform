"""Chunk H1 Part C: search before the first call, and the reply streamed as written."""

from unittest.mock import patch

import pytest

from app.core.agent_runtime import trace
from app.core.config import settings
from app.core.llm.dispatch import AnswerStream
from tests.core.agent_runtime.steps import CONVERSATION, FakeLLM, chat, nodes, reply
from tests.core.knowledge_agent.test_agent import CHUNK_A, passage


@pytest.fixture
def presearch_on(monkeypatch):
    monkeypatch.setattr(settings.AGENT_RUNTIME, "PRESEARCH", True)


@pytest.fixture
def agent_run(run):
    async def _run(question, llm, **bot):
        with patch(f"{CONVERSATION}.generate_structured", llm):
            return await run(question, **bot)

    return _run


@pytest.mark.asyncio
async def test_a_plain_question_is_answered_in_one_model_call(
    presearch_on, agent_run, chunk_service
):
    chunk_service.search.return_value = [passage(CHUNK_A, 0.7)]
    llm = FakeLLM(reply(citations=[1]))
    state = await agent_run("What is Ally?", llm)

    assert chunk_service.search.call_args.kwargs["query"] == "What is Ally?"
    assert len(llm.calls) == 1
    assert nodes(state) == ["tool", "agent", "check"]
    assert state["result"]["intent"] == "answer"
    assert state["result"]["retrieval"]["hit_count"] == 1


@pytest.mark.asyncio
async def test_a_plain_yes_is_not_searched(presearch_on, agent_run, chunk_service):
    llm = FakeLLM(chat(turn_type="smalltalk"))
    await agent_run("Yes, book it.", llm)
    chunk_service.search.assert_not_called()


@pytest.mark.asyncio
async def test_a_greeting_or_introduction_is_not_searched(
    presearch_on, agent_run, chunk_service
):
    """TF1 round 2 (Saathi B-1): "Hi, I'm Asha" was searched, and the passages it
    found made the check decline the greeting."""
    llm = FakeLLM(chat(turn_type="smalltalk"))
    await agent_run("Hi, I'm Asha", llm)
    chunk_service.search.assert_not_called()


@pytest.mark.asyncio
async def test_a_question_after_a_greeting_is_searched(
    presearch_on, agent_run, chunk_service
):
    chunk_service.search.return_value = [passage(CHUNK_A, 0.7)]
    # A second step for the check's one rewrite (the fake reply cites nothing).
    llm = FakeLLM(chat(turn_type="question"), chat(turn_type="question"))
    await agent_run("Hi, I'm Asha, are you open now?", llm)
    chunk_service.search.assert_called()


def queries(chunk_service):
    return [c.kwargs["query"] for c in chunk_service.search.call_args_list]


@pytest.fixture
def translations(service, monkeypatch):
    """The translate step: each call recorded, its answer set per test."""
    calls = []
    answer = {"english": "How many days does delivery take?", "error": None}

    async def prepare_query(question, *, prompts=None):
        calls.append(question)
        if answer["error"] is not None:
            raise answer["error"]
        english = answer["english"]
        return english or question, "hi", english, english is None

    monkeypatch.setattr(service, "prepare_query", prepare_query)
    return calls, answer


@pytest.mark.asyncio
async def test_a_message_in_another_script_is_searched_first_in_english(
    presearch_on, agent_run, chunk_service, translations
):
    # RX1 B4 (reverses Q4's skip, approved): searched as written, a Hindi question
    # found nothing in English pages, so presearch skipped it and the agent had to
    # write an English query itself. Now the message is translated once and
    # searched in English (and as written) before the first call.
    calls, _ = translations
    chunk_service.search.return_value = [passage(CHUNK_A, 0.7)]
    llm = FakeLLM(reply(citations=[1]))
    state = await agent_run("डिलीवरी में कितने दिन लगते हैं?", llm)

    assert calls == ["डिलीवरी में कितने दिन लगते हैं?"]
    assert sorted(queries(chunk_service)) == sorted(
        ["How many days does delivery take?", "डिलीवरी में कितने दिन लगते हैं?"]
    )
    assert len(llm.calls) == 1
    assert nodes(state) == ["tool", "agent", "check"]


@pytest.mark.asyncio
async def test_a_hinglish_message_is_searched_first_in_english(
    presearch_on, agent_run, chunk_service, translations
):
    calls, answer = translations
    answer["english"] = "Is there parking near the clinic?"
    chunk_service.search.return_value = [passage(CHUNK_A, 0.7)]
    llm = FakeLLM(reply(citations=[1]))
    await agent_run("parking hai kya clinic ke paas?", llm)

    assert calls == ["parking hai kya clinic ke paas?"]
    assert "Is there parking near the clinic?" in queries(chunk_service)
    assert len(llm.calls) == 1


@pytest.mark.asyncio
async def test_an_english_message_costs_no_translation(
    presearch_on, agent_run, chunk_service, translations
):
    calls, _ = translations
    chunk_service.search.return_value = [passage(CHUNK_A, 0.7)]
    await agent_run("What is Ally?", FakeLLM(reply(citations=[1])))
    assert calls == []
    assert queries(chunk_service) == ["What is Ally?"]


@pytest.mark.asyncio
async def test_a_failed_translation_skips_presearch_as_before(
    presearch_on, agent_run, chunk_service, translations
):
    calls, answer = translations
    answer["error"] = RuntimeError("down")
    llm = FakeLLM(chat(turn_type="smalltalk"))
    await agent_run("डिलीवरी में कितने दिन लगते हैं?", llm)
    assert len(calls) == 1
    chunk_service.search.assert_not_called()


@pytest.mark.asyncio
async def test_a_translation_with_no_english_skips_presearch(
    presearch_on, agent_run, chunk_service, translations
):
    _, answer = translations
    answer["english"] = None
    smalltalk = FakeLLM(chat(turn_type="smalltalk"))
    await agent_run("डिलीवरी में कितने दिन लगते हैं?", smalltalk)
    chunk_service.search.assert_not_called()


@pytest.mark.asyncio
async def test_an_introduction_in_hindi_is_not_searched(
    presearch_on, agent_run, chunk_service, translations
):
    """The greeting rule (TF1 round 2, Saathi B-1) holds for a translated message."""
    _, answer = translations
    answer["english"] = "Hi, I'm Asha"
    await agent_run("हाय, मैं आशा हूँ", FakeLLM(chat(turn_type="smalltalk")))
    chunk_service.search.assert_not_called()


@pytest.mark.asyncio
async def test_a_slow_translation_skips_presearch(
    presearch_on, agent_run, chunk_service, service, monkeypatch
):
    import asyncio

    from app.core.agent_runtime.nodes import presearch

    monkeypatch.setattr(presearch, "TRANSLATE_TIMEOUT_S", 0.01)

    async def prepare_query(question, *, prompts=None):
        await asyncio.sleep(1)
        return "late", "hi", "late", False

    monkeypatch.setattr(service, "prepare_query", prepare_query)
    smalltalk = FakeLLM(chat(turn_type="smalltalk"))
    await agent_run("डिलीवरी में कितने दिन लगते हैं?", smalltalk)
    chunk_service.search.assert_not_called()


def test_only_a_mostly_non_latin_message_counts_as_another_script():
    from app.core.agent_runtime.nodes.presearch import mostly_non_latin

    assert mostly_non_latin("डिलीवरी में कितने दिन लगते हैं?")
    assert mostly_non_latin("என் உணவகம் சென்னையில் உள்ளது")
    assert mostly_non_latin("আপনারা কি টাকা দান নেন?")
    assert not mostly_non_latin("Delhi wale centre ka time kya hai?")
    assert not mostly_non_latin("How much is a day pass at BKC?")
    assert not mostly_non_latin("Café opening hours?")
    assert not mostly_non_latin("12345")


@pytest.mark.asyncio
async def test_off_the_agent_decides_as_before(agent_run, chunk_service):
    chunk_service.search.return_value = [passage(CHUNK_A, 0.7)]
    llm = FakeLLM(chat(turn_type="smalltalk"))
    await agent_run("hello", llm)
    chunk_service.search.assert_not_called()


def test_the_answer_streams_once_the_step_replies():
    out = []
    stream = AnswerStream(out.append)
    body = (
        '{"action":"reply","turn_type":"question","intent":"answer",'
        '"answer":"Mon\\u2013Sat, 9 AM \\"to\\" 7 PM.\\nCall us","citations":[1]}'
    )
    for i in range(0, len(body), 3):
        stream.feed(body[i : i + 3])
    assert "".join(out) == 'Mon–Sat, 9 AM "to" 7 PM.\nCall us'


def test_a_tool_step_streams_nothing():
    out = []
    stream = AnswerStream(out.append)
    for char in '{"action":"find_slots","find_slots":{"answer":"x"},"answer":"no"}':
        stream.feed(char)
    assert out == []


def test_streamed_tokens_drop_citation_markers(monkeypatch):
    sent = []
    monkeypatch.setattr(trace, "emit", lambda event, data: sent.append(data["text"]))
    flag = {"any": False}
    token = trace.STREAMED.set(flag)
    try:
        tokens = trace.ReplyTokens()
        for piece in ["Open 9 to 7 ", "[", "1]", "[2] and ", "Sunday 9 to 1 [3", "]."]:
            tokens(piece)
    finally:
        trace.STREAMED.reset(token)
    assert "".join(sent) == "Open 9 to 7 and Sunday 9 to 1."
    assert flag["any"] is True


def test_hinglish_is_told_from_english():
    from app.core.agent_runtime.nodes.presearch import looks_hinglish

    assert looks_hinglish("Delhi wale centre ka time kya hai? Visit karna hai")
    assert looks_hinglish("paise donate kar sakte hain? 80G milega?")
    assert not looks_hinglish("Is it free to talk to a counsellor?")
    assert not looks_hinglish("Main road toh closed?")
