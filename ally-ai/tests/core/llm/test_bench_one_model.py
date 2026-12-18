"""MESH5 decision 7: a per-model test bench run sends its jobs to one model.

Bench only (a live ticket never carries it), never ``openrouter/*``, and never for a
crisis or safety job, which keeps today's model on the bench too.
"""

import json
from unittest.mock import patch

import pytest

from app.core.llm import dispatch, openrouter_key
from app.core.llm import router as model_router
from app.core.llm_usage.tasks import LLMTask

AGENT_STEP = LLMTask.WHATSAPP_AGENT_STEP.value
CRISIS = LLMTask.WHATSAPP_CRISIS_CLASSIFY.value


def ticket(**overrides):
    body = {
        "v": 1,
        "privacy": "standard",
        "jobs": ["whatsapp-agent-step", "whatsapp-crisis-classify"],
    }
    body.update(overrides)
    return model_router.parse_ticket(json.dumps(body))


@pytest.fixture(autouse=True)
def clean():
    dispatch.reset_clients()
    openrouter_key.reset()
    yield
    dispatch.reset_clients()
    openrouter_key.reset()


def decide(the_ticket, task):
    with (
        model_router.use_ticket(the_ticket),
        patch.object(dispatch.settings.MODEL_ROUTER, "ENABLED", True),
        patch.object(dispatch.settings.OPENROUTER, "API_KEY", "or-key"),
    ):
        return model_router.decide(task, "gpt-5.4-mini")


def test_only_a_bench_ticket_carries_one_model():
    assert ticket(benchOneModel="google/gemini-2.5-flash").bench_one_model is None
    assert (
        ticket(bench=True, benchOneModel="google/gemini-2.5-flash").bench_one_model
        == "google/gemini-2.5-flash"
    )


def test_one_model_is_never_openrouters_own_pick():
    assert ticket(bench=True, benchOneModel="openrouter/auto").bench_one_model is None
    assert ticket(bench=True, benchOneModel=42).bench_one_model is None


def test_the_bench_job_goes_to_the_one_model():
    decision = decide(
        ticket(bench=True, benchOneModel="google/gemini-2.5-flash"), AGENT_STEP
    )
    assert decision is not None
    assert decision.openrouter_model == "google/gemini-2.5-flash"


def test_a_crisis_job_keeps_its_model_on_a_one_model_run():
    decision = decide(
        ticket(bench=True, benchOneModel="google/gemini-2.5-flash"), CRISIS
    )
    assert decision is None or decision.openrouter_model != "google/gemini-2.5-flash"
    assert decision is None or decision.model != "google/gemini-2.5-flash"
