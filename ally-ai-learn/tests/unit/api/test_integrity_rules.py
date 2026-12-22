import pytest

from app.api.integrity_rules import IntegrityRulesRequest, integrity_rules


@pytest.mark.asyncio
async def test_assistant_speech_is_flagged():
    response = await integrity_rules(
        IntegrityRulesRequest(
            learner_turns=[
                "I can stay in character. What would you like me to say back?"
            ]
        )
    )
    assert response.level == "flagged"
    assert response.details


@pytest.mark.asyncio
async def test_an_ordinary_reply_is_clear():
    response = await integrity_rules(
        IntegrityRulesRequest(learner_turns=["That sounds really hard. I am here."])
    )
    assert response.level == "clear"
    assert response.details == []
