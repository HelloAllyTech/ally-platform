"""RO1 H: the recipe part each model call belongs to, on its call-log row."""

import re
from pathlib import Path

import pytest

from app.core.agent_runtime.recipe import Leading, leading
from app.core.llm import router as model_router
from app.core.llm_usage.emitter import MODEL_CALL_FIELDS, _build_model_call_body


def test_agent_step_carries_the_part_that_led_the_turn():
    assert model_router.call_part("whatsapp-agent-step") is None
    with leading(Leading("tables:donors", hard=True)):
        assert model_router.call_part("whatsapp-agent-step") == "tables:donors"
    with leading(Leading("knowledge")):
        assert model_router.call_part("whatsapp-agent-step") == "knowledge"


def test_every_job_a_part_can_write_has_that_part_and_others_have_none():
    for job_id, refs in model_router._JOB_PARTS.items():
        assert model_router.call_part(job_id) == refs[0]
    # A leading part never leaks onto a job no part owns (crisis, building).
    with leading(Leading("knowledge")):
        assert model_router.call_part("crisis-check") is None
        assert model_router.call_part("assistant-copilot-turn") is None


def test_the_part_reaches_the_body_sent_to_ally_be():
    body = _build_model_call_body(
        {"job": "whatsapp-agent-step", "route": "direct", "ok": True, "part": "bot"}
    )
    assert '"part": "bot"' in body


def _ally_be_processor() -> Path:
    return (
        Path(__file__).resolve().parents[4]
        / "ally-be/src/llm/processor/model-call.processor.ts"
    )


@pytest.mark.skipif(
    not _ally_be_processor().exists(), reason="ally-be is not beside ally-ai here"
)
def test_every_field_ally_ai_sends_is_one_ally_be_reads():
    """A field sent but not read is dropped without a sound (H's class of bug):
    every call-log field must be in ally-be's message type."""
    source = _ally_be_processor().read_text()
    block = re.search(
        r"interface ModelCallMessageData \{(.*?)\n\}", source, re.S
    ).group(1)
    read = set(re.findall(r"^\s+(\w+)\?:", block, re.M))
    # From the usage scope: ally-be reads the creator from the bot instead.
    unread = MODEL_CALL_FIELDS - read - {"creator_user_id"}
    assert not unread, f"ally-ai sends fields ally-be never reads: {sorted(unread)}"
