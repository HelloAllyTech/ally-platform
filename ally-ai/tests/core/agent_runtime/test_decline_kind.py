"""RX1 J1: a decline says whether a safety rule took the answer away (refused) or
nothing answered it (unknown), so ally-be files only the second."""

from tests.core.agent_runtime.test_agent_check import review


def test_a_health_pack_reply_with_nothing_safe_left_is_refused():
    result, _ = review(
        intent="answer",
        answer="It sounds like you have depression. Take 50 mg of sertraline.",
        citations=[1],
        safety_pack="mental_health",
    )
    assert result["intent"] == "decline"
    assert result["retrieval"]["decline_kind"] == "refused"


def test_an_avoided_topic_is_refused():
    result, _ = review(
        intent="answer",
        answer="Our fees went up because of the lawsuit.",
        citations=[1],
        question="Tell me about the lawsuit",
        avoid_topics=["lawsuit"],
    )
    assert result["intent"] == "decline"
    assert result["retrieval"]["decline_kind"] == "refused"


def test_a_question_nothing_answers_is_unknown():
    result, _ = review(intent="decline", answer="I don't have that information.")
    assert result["retrieval"]["decline_kind"] == "unknown"


def test_an_answer_has_no_decline_kind():
    result, _ = review(intent="answer", answer="Text.", citations=[1])
    assert "decline_kind" not in result["retrieval"]


def test_the_response_carries_it_to_ally_be():
    from app.schemas.agent_runtime import AgentRetrievalMeta

    base = dict(
        top_k=5,
        min_similarity=0.3,
        decline_similarity=0.2,
        hit_count=0,
        top_similarity=0.0,
        passages_used=0,
    )
    meta = AgentRetrievalMeta(**base, decline_kind="refused")
    assert meta.model_dump()["decline_kind"] == "refused"
    assert AgentRetrievalMeta(**base).decline_kind is None
