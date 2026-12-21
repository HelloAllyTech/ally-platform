"""MESH3: the recipe in ally-ai's router.

A part's model writes a call only while code says that part leads it; a bot with
no parts, or a call no part leads, is routed exactly as MESH2 routed it. Safety
models come only from Ally staff's guarded path, and only for safety jobs.
"""

import json

import pytest

from app.core.agent_runtime.recipe import Leading, leading
from app.core.llm import openrouter_key
from app.core.llm import router as model_router
from tests.core.llm.test_model_router import keys

AGENT_STEP = "whatsapp_agent_step"
CRISIS = "whatsapp_crisis_classify"
MEMORY = "chatbot_memory_check"
TRANSLATE = "whatsapp_query_translate"


def ticket(**overrides):
    body = {
        "v": 1,
        "privacy": "standard",
        "jobs": [
            "whatsapp-agent-step",
            "whatsapp-crisis-classify",
            "chatbot-memory-check",
            "whatsapp-translate-query",
        ],
    }
    body.update(overrides)
    return model_router.parse_ticket(json.dumps(body))


@pytest.fixture(autouse=True)
def router_on():
    openrouter_key.reset()
    a, b, c = keys(True)
    with a, b, c:
        yield
    openrouter_key.reset()


def decide(task, the_ticket, lead=None):
    with model_router.use_ticket(the_ticket), leading(lead):
        return model_router.decide(task, "gpt-5.4-mini", explicit=True)


PARTS = {
    "tables:volunteer_shifts": {"model": "anthropic/claude-sonnet-5.5"},
    "procedures:session": {"model": "openai/gpt-5.4", "when": "hard"},
    "bot": {"model": "openai/gpt-5.4-nano"},
    "memory": {"model": "google/gemini-3-flash"},
    "settings:translation": {"model": "mistralai/mistral-large"},
}


class TestNoRecipe:
    def test_no_parts_is_mesh2(self):
        d = decide(AGENT_STEP, ticket(), Leading("tables:volunteer_shifts"))
        assert d.model == "gpt-5.4-mini" and not d.own_model

    def test_parts_but_no_leading_part_keeps_the_bot_default(self):
        d = decide(AGENT_STEP, ticket(parts=PARTS), None)
        assert d.model == "gpt-5.4-mini"


class TestLeadingPart:
    def test_the_leading_tables_model_writes_the_step(self):
        d = decide(AGENT_STEP, ticket(parts=PARTS), Leading("tables:volunteer_shifts"))
        assert d.model == "claude-sonnet-5-5" and d.own_model

    def test_a_part_without_a_model_falls_back_to_the_bots_part(self):
        d = decide(AGENT_STEP, ticket(parts=PARTS), Leading("tables:other"))
        assert d.model == "gpt-5.4-nano"

    def test_the_bots_part_over_its_own_model_choice(self):
        t = ticket(parts=PARTS, models={"whatsapp-agent-step": "openai/gpt-5.4"})
        assert decide(AGENT_STEP, t, Leading("bot")).model == "gpt-5.4-nano"

    def test_no_bot_part_then_the_bots_own_choice(self):
        parts = {k: v for k, v in PARTS.items() if k != "bot"}
        t = ticket(parts=parts, models={"whatsapp-agent-step": "openai/gpt-5.4"})
        assert decide(AGENT_STEP, t, Leading("knowledge")).model == "gpt-5.4"

    def test_hard_only_on_a_hard_turn(self):
        t = ticket(parts=PARTS)
        easy = decide(AGENT_STEP, t, Leading("procedures:session", hard=False))
        hard = decide(AGENT_STEP, t, Leading("procedures:session", hard=True))
        assert easy.model == "gpt-5.4-nano"  # the bot's part
        assert hard.model == "gpt-5.4"

    def test_asked_only_when_asked(self):
        parts = {"tables:shifts": {"model": "openai/gpt-5.4", "when": "asked"}}
        t = ticket(parts=parts)
        assert decide(AGENT_STEP, t, Leading("tables:shifts")).model == "gpt-5.4-mini"
        assert (
            decide(AGENT_STEP, t, Leading("tables:shifts", asked=True)).model
            == "gpt-5.4"
        )

    def test_memory_and_translation_use_their_parts(self):
        t = ticket(parts=PARTS)
        assert decide(MEMORY, t).model == "gemini-3-flash"
        assert decide(TRANSLATE, t).model == "mistral-large"

    def test_an_expired_part_model_is_never_sent(self):
        t = ticket(parts=PARTS, expired=["anthropic/claude-sonnet-5.5"])
        d = decide(AGENT_STEP, t, Leading("tables:volunteer_shifts"))
        assert d.model == "gpt-5.4-mini"

    def test_openrouter_auto_can_never_be_a_part(self):
        t = ticket(parts={"bot": {"model": "openrouter/auto"}})
        assert t.parts == {}

    def test_a_bench_ticket_carries_no_parts(self):
        t = ticket(parts=PARTS, bench=True, benchRun="run-1")
        assert t.parts == {} and t.safety == {}


class TestSafety:
    def test_a_part_never_reaches_a_crisis_job(self):
        lead = Leading("bot", hard=True, asked=True)
        parts = {"bot": {"model": "openai/gpt-5.4-nano"}}
        d = decide(CRISIS, ticket(parts=parts), lead)
        assert d.model != "gpt-5.4-nano"

    def test_staffs_safety_model_replaces_the_standard_one(self):
        t = ticket(safety={"whatsapp-crisis-classify": "openai/gpt-5.4"})
        d = decide(CRISIS, t)
        assert d.model == "gpt-5.4" and not d.own_model

    def test_a_safety_model_for_a_builder_job_is_ignored(self):
        t = ticket(safety={"whatsapp-agent-step": "openai/gpt-5.4"})
        assert decide(AGENT_STEP, t, Leading("bot")).model == "gpt-5.4-mini"
