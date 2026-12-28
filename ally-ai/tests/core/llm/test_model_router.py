"""MESH1: ally-ai's half of the model router.

With the router off, or no ticket, every call is today's call. With both on, a
switched-on Good Bots job goes through OpenRouter at the bot's privacy level;
crisis jobs are hedged to their vendor directly; nothing else ever is.
"""

import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from app.core.llm import dispatch, openrouter_key
from app.core.llm import router as model_router
from app.core.llm_usage import emitter
from app.core.llm_usage.tasks import LLMTask
from tests.core.llm.test_dispatch import Answer

pytestmark = pytest.mark.asyncio

AGENT_STEP = LLMTask.WHATSAPP_AGENT_STEP.value
CRISIS = LLMTask.WHATSAPP_CRISIS_CLASSIFY.value
PROMPT = "My sister is not eating and I am scared"


def response(content='{"answer": "a"}', *, provider=None, cost=None):
    usage = SimpleNamespace(
        prompt_tokens=100,
        completion_tokens=10,
        total_tokens=110,
        prompt_tokens_details=None,
        completion_tokens_details=None,
        cost=cost,
    )
    return SimpleNamespace(
        usage=usage,
        provider=provider,
        choices=[
            SimpleNamespace(
                message=SimpleNamespace(content=content), finish_reason="stop"
            )
        ],
    )


def client(*outcomes):
    """A stand-in async OpenAI client; each outcome is a response, an exception,
    or a (delay_s, response) pair."""
    queue = list(outcomes)

    async def create(**kwargs):
        outcome = queue.pop(0) if queue else response()
        if isinstance(outcome, tuple):
            await asyncio.sleep(outcome[0])
            outcome = outcome[1]
        if isinstance(outcome, BaseException):
            raise outcome
        return outcome

    return SimpleNamespace(
        chat=SimpleNamespace(
            completions=SimpleNamespace(create=AsyncMock(side_effect=create))
        )
    )


class Status(Exception):
    def __init__(self, status):
        super().__init__(f"{PROMPT} (status {status})")
        self.status_code = status


#: RO1 D: the Strict pins ally-be's model check lists (an endpoint that keeps
#: nothing) for the models these tests send. Strict routes only a pinned model.
STRICT_PINS = {
    m: ["azure"]
    for m in (
        "openai/gpt-5.4-mini",
        "openai/gpt-5.4",
        "openai/gpt-5.4-nano",
        "openai/gpt-6-luna",
        "anthropic/claude-sonnet-5.5",
        "anthropic/claude-haiku-4.5",
        "mistralai/x",
    )
}


def ticket(**overrides):
    body = {
        "v": 1,
        "privacy": "strict",
        "jobs": ["whatsapp-agent-step", "whatsapp-crisis-classify"],
        "strictProviders": STRICT_PINS,
    }
    body.update(overrides)
    return model_router.parse_ticket(json.dumps(body))


@pytest.fixture(autouse=True)
def clean():
    dispatch.reset_clients()
    openrouter_key.reset()
    # No call to ally-be for the key: the env key (patched per test) stands in.
    with patch.object(
        openrouter_key, "refresh", AsyncMock(side_effect=openrouter_key.current)
    ) as refresh:
        clean.refresh = refresh
        yield
    openrouter_key.reset()
    dispatch.reset_clients()


@pytest.fixture
def logged():
    rows = []
    with patch.object(emitter, "emit_model_call", side_effect=rows.append):
        yield rows


def keys(router_on=True, openrouter_key="or-key"):
    return (
        patch.object(dispatch.settings.OPENAI, "API_KEY", "openai-key"),
        patch.object(dispatch.settings.MODEL_ROUTER, "ENABLED", router_on),
        patch.object(dispatch.settings.OPENROUTER, "API_KEY", openrouter_key),
    )


async def run(
    task, *, openai=None, openrouter=None, the_ticket=None, router_on=True, **kwargs
):
    openai = openai or client()
    openrouter = openrouter or client(response(provider="Azure", cost=0.0002))
    a, b, c = keys(router_on)
    with (
        a,
        b,
        c,
        patch.object(dispatch, "_get_openai_client", return_value=openai),
        patch.object(dispatch, "_get_openrouter_client", return_value=openrouter),
        model_router.use_ticket(the_ticket),
    ):
        parsed, meta = await dispatch.generate_structured(
            schema=Answer, prompt=PROMPT, task=task, model="gpt-5.4-mini", **kwargs
        )
    return parsed, meta, openai, openrouter


class TestTodaysPath:
    async def test_no_ticket_is_todays_call(self, logged):
        _, meta, openai, openrouter = await run(AGENT_STEP, router_on=True)
        assert openai.chat.completions.create.await_count == 1
        assert openrouter.chat.completions.create.await_count == 0
        assert meta["provider"] == "openai" and "route" not in meta
        # Logged as a direct call, for the baseline.
        assert [r["route"] for r in logged] == ["direct"]

    async def test_switch_off_here_is_todays_call_even_with_a_ticket(self, logged):
        _, _, openai, openrouter = await run(
            AGENT_STEP, the_ticket=ticket(), router_on=False
        )
        assert openai.chat.completions.create.await_count == 1
        assert openrouter.chat.completions.create.await_count == 0

    async def test_no_openrouter_key_is_todays_call(self, logged):
        a, b, c = keys(True, openrouter_key=None)
        openai = client()
        with (
            a,
            b,
            c,
            patch.object(dispatch, "_get_openai_client", return_value=openai),
            model_router.use_ticket(ticket()),
        ):
            await dispatch.generate_structured(
                schema=Answer, prompt=PROMPT, task=AGENT_STEP, model="gpt-5.4-mini"
            )
        assert openai.chat.completions.create.await_count == 1

    async def test_job_not_switched_on_is_todays_call(self, logged):
        _, _, openai, openrouter = await run(
            LLMTask.CHATBOT_MEMORY_CHECK.value, the_ticket=ticket()
        )
        assert openrouter.chat.completions.create.await_count == 0

    async def test_other_calls_are_not_logged(self, logged):
        await run(
            LLMTask.CHECKUP_QUESTIONS.value if False else "drift_judge",
            the_ticket=ticket(),
        )
        assert logged == []


class TestOpenRouter:
    async def test_routes_with_the_privacy_levels_rules(self, logged):
        _, meta, openai, openrouter = await run(AGENT_STEP, the_ticket=ticket())
        assert openai.chat.completions.create.await_count == 0
        kwargs = openrouter.chat.completions.create.await_args.kwargs
        assert kwargs["model"] == "openai/gpt-5.4-mini"
        assert kwargs["extra_body"] == {
            "provider": {
                "zdr": True,
                "data_collection": "deny",
                "only": ["azure"],
                "allow_fallbacks": True,
                # FX20 B3: only providers that honour the strict schema.
                "require_parameters": True,
            }
        }
        assert meta["provider"] == "openrouter" and meta["route"] == "openrouter"
        (row,) = logged
        assert row["route"] == "openrouter"
        assert row["privacy_level"] == "strict"
        assert row["provider_served"] == "Azure"
        assert row["cost_usd"] == 0.0002
        assert row["ok"] is True

    async def test_standard_and_open_levels(self, logged):
        _, _, _, openrouter = await run(
            AGENT_STEP, the_ticket=ticket(privacy="standard")
        )
        assert openrouter.chat.completions.create.await_args.kwargs["extra_body"][
            "provider"
        ] == {
            "data_collection": "deny",
            "allow_fallbacks": True,
            "require_parameters": True,
        }
        _, _, _, openrouter = await run(AGENT_STEP, the_ticket=ticket(privacy="open"))
        assert openrouter.chat.completions.create.await_args.kwargs["extra_body"][
            "provider"
        ] == {"allow_fallbacks": True, "require_parameters": True}

    async def test_an_unknown_level_is_read_as_strict(self):
        assert ticket(privacy="loose").privacy == "strict"

    async def test_own_model_for_its_job_only(self, logged):
        the_ticket = ticket(
            models={"whatsapp-agent-step": "anthropic/claude-sonnet-5.5"}
        )
        _, meta, _, openrouter = await run(AGENT_STEP, the_ticket=the_ticket)
        assert (
            openrouter.chat.completions.create.await_args.kwargs["model"]
            == "anthropic/claude-sonnet-5.5"
        )
        assert meta["model"] == "claude-sonnet-5-5"
        assert logged[0]["own_model"] is True

    async def test_never_openrouter_auto(self):
        the_ticket = ticket(models={"whatsapp-agent-step": "openrouter/auto"})
        assert the_ticket.models == {}

    async def test_crisis_ignores_a_builders_model(self, logged):
        the_ticket = ticket(models={"whatsapp-crisis-classify": "openai/gpt-5.4"})
        _, _, _, openrouter = await run(CRISIS, the_ticket=the_ticket)
        assert (
            openrouter.chat.completions.create.await_args.kwargs["model"]
            == "openai/gpt-5.4-mini"
        )

    async def test_falls_back_once_at_the_same_level(self, logged):
        openrouter = client(Status(503), response())
        with patch.object(
            dispatch.settings.KNOWLEDGE_AGENT, "FALLBACK_MODEL", "gpt-5.4"
        ):
            _, meta, openai, openrouter = await run(
                AGENT_STEP, the_ticket=ticket(), openrouter=openrouter
            )
        calls = openrouter.chat.completions.create.await_args_list
        assert [c.kwargs["model"] for c in calls] == [
            "openai/gpt-5.4-mini",
            "openai/gpt-5.4",
        ]
        assert all(c.kwargs["extra_body"]["provider"]["zdr"] for c in calls)
        assert openai.chat.completions.create.await_count == 0
        assert meta["fell_back_from"] == "openrouter"
        assert meta["model"] == "gpt-5.4"
        assert [(r["ok"], r["error_code"], r["fallback_used"]) for r in logged] == [
            (False, "503_no_provider", False),
            (True, None, True),
        ]

    async def test_no_openrouter_retry_onto_the_same_model(self, logged):
        # FX20 B1: no second OpenRouter call on the model that just failed; the
        # call goes direct with today's default instead.
        openrouter = client(Status(503))
        with patch.object(
            dispatch.settings.KNOWLEDGE_AGENT, "FALLBACK_MODEL", "gpt-5.4-mini"
        ):
            _, meta, openai, _ = await run(
                AGENT_STEP, the_ticket=ticket(), openrouter=openrouter
            )
        assert openrouter.chat.completions.create.await_count == 1
        assert openai.chat.completions.create.await_count == 1
        assert meta["route"] == "direct"

    async def test_never_fallback_fails_instead(self, logged):
        openrouter = client(Status(503))
        with pytest.raises(dispatch.LLMInvocationFailedException):
            await run(
                AGENT_STEP,
                the_ticket=ticket(),
                openrouter=openrouter,
                never_fallback=True,
            )
        assert openrouter.chat.completions.create.await_count == 1

    async def test_no_text_in_the_log(self, logged):
        openrouter = client(Status(400))
        await run(AGENT_STEP, the_ticket=ticket(), openrouter=openrouter)
        assert PROMPT not in json.dumps(logged)
        assert logged[0]["error_code"] == "400"


class TestDirectFallback:
    """FX20 B1 guard (T20-1): a routed job that fails on OpenRouter, with an error,
    a timeout or output that doesn't fit, ends in a direct answer on today's
    default with `fallback_used`; the person gets the answer."""

    @pytest.mark.parametrize(
        "failure, code",
        [
            (Status(400), "400"),
            (asyncio.TimeoutError(), "timeout"),
            (response(content='{"answer": "a"}\n{"action": "find_claim_he'), None),
        ],
        ids=["400-grammar-too-large", "timeout", "bad-json"],
    )
    async def test_ends_in_a_direct_answer(self, logged, failure, code):
        openrouter = client(failure, failure)
        parsed, meta, openai, _ = await run(
            AGENT_STEP, the_ticket=ticket(), openrouter=openrouter
        )
        assert parsed.answer == "a"
        assert openai.chat.completions.create.await_count == 1
        assert meta["route"] == "direct" and meta["fell_back_from"] == "openrouter"
        assert meta["provider"] == "openai" and meta["model"] == "gpt-5.4-mini"
        last = logged[-1]
        assert (last["ok"], last["route"], last["fallback_used"]) == (
            True,
            "direct",
            True,
        )
        assert all(not r["ok"] for r in logged[:-1])
        if code:
            assert logged[0]["error_code"] == code

    async def test_a_builders_part_model_falls_back_to_todays_default(self, logged):
        the_ticket = ticket(
            models={"whatsapp-agent-step": "anthropic/claude-haiku-4.5"}
        )
        _, meta, openai, _ = await run(
            AGENT_STEP, the_ticket=the_ticket, openrouter=client(Status(400))
        )
        assert openai.chat.completions.create.await_args.kwargs["model"] == (
            "gpt-5.4-mini"
        )
        assert meta["route"] == "direct"

    async def test_a_failed_attempt_carries_an_estimated_input(self, logged):
        """FX20 B4: the vendor may bill a failed call's input; it is estimated from
        the length sent, never the text, and only on the failed attempt."""
        await run(AGENT_STEP, the_ticket=ticket(), openrouter=client(Status(400)))
        failed, answered = logged[0], logged[-1]
        assert failed["estimated_input_tokens"] == -(-len(PROMPT) // 4)
        assert answered["estimated_input_tokens"] is None
        assert PROMPT not in json.dumps(logged)

    async def test_never_for_a_never_fallback_call(self, logged):
        with pytest.raises(dispatch.LLMInvocationFailedException):
            await run(
                AGENT_STEP,
                the_ticket=ticket(),
                openrouter=client(Status(400)),
                never_fallback=True,
            )


class TestCrisis:
    async def test_openrouter_answers_in_time(self, logged):
        _, meta, openai, _ = await run(CRISIS, the_ticket=ticket())
        assert openai.chat.completions.create.await_count == 0
        assert meta["provider"] == "openrouter"

    async def test_openrouter_down_falls_back_to_openai_direct_even_at_strict(
        self, logged
    ):
        openrouter = client(Status(503))
        _, meta, openai, _ = await run(
            CRISIS, the_ticket=ticket(), openrouter=openrouter
        )
        assert openai.chat.completions.create.await_count == 1
        assert (
            openai.chat.completions.create.await_args.kwargs["model"] == "gpt-5.4-mini"
        )
        assert "extra_body" not in openai.chat.completions.create.await_args.kwargs
        assert meta["route"] == "crisis_direct_fallback"
        assert [r["route"] for r in logged] == ["openrouter", "crisis_direct_fallback"]

    async def test_openrouter_slow_is_hedged_and_the_first_answer_wins(self, logged):
        openrouter = client((5, response()))
        with patch.object(
            model_router,
            "_jobs_by_task",
            return_value={
                CRISIS: model_router.RouterJob(
                    id="whatsapp-crisis-classify",
                    kind="completion",
                    task=CRISIS,
                    path="openrouter",
                    model=None,
                    fallback_model=None,
                    crisis=True,
                    safety=True,
                    never_fallback=False,
                    direct_hedge_after_ms=50,
                    judge_sample=0,
                )
            },
        ):
            _, meta, openai, _ = await run(
                CRISIS, the_ticket=ticket(), openrouter=openrouter
            )
        assert openai.chat.completions.create.await_count == 1
        assert meta["route"] == "crisis_direct_fallback"
        routes = sorted((r["route"], r["ok"], r["error_code"]) for r in logged)
        assert routes == [
            ("crisis_direct_fallback", True, None),
            ("openrouter", False, "cancelled"),
        ]


class TestEmergencySwitch:
    async def test_goes_straight_to_the_vendor(self, logged):
        _, meta, openai, openrouter = await run(
            AGENT_STEP, the_ticket=ticket(direct=True)
        )
        assert openrouter.chat.completions.create.await_count == 0
        assert openai.chat.completions.create.await_count == 1
        assert meta["route"] == "emergency_direct"
        assert logged[0]["route"] == "emergency_direct"

    async def test_an_own_model_no_vendor_here_serves_falls_back_to_standard(
        self, logged
    ):
        the_ticket = ticket(
            direct=True, models={"whatsapp-agent-step": "anthropic/claude-sonnet-5.5"}
        )
        with patch.object(dispatch.settings.ANTHROPIC, "API_KEY", None):
            _, meta, openai, _ = await run(AGENT_STEP, the_ticket=the_ticket)
        assert (
            openai.chat.completions.create.await_args.kwargs["model"] == "gpt-5.4-mini"
        )
        assert logged[0]["own_model_overridden"] == "claude-sonnet-5-5"


class TestTable:
    def test_every_label_is_a_usage_task(self):
        labels = {t.value for t in LLMTask}
        for job in model_router._jobs_by_task().values():
            assert job.task in labels, job.id

    def test_model_ids_match_ally_be(self):
        assert (
            model_router.to_openrouter_model("claude-sonnet-5-5")
            == "anthropic/claude-sonnet-5.5"
        )
        assert (
            model_router.to_openrouter_model("claude-haiku-4-5-20251001")
            == "anthropic/claude-haiku-4.5"
        )
        assert (
            model_router.bare_model_id("anthropic/claude-sonnet-5.5")
            == "claude-sonnet-5-5"
        )
        assert model_router.bare_model_id("openai/gpt-5.4") == "gpt-5.4"
        assert model_router.direct_vendor_for("mistralai/x") is None

    def test_embeddings_and_voice_stay_direct(self):
        table = json.loads(model_router._TABLE_PATH.read_text())
        for row in table["jobs"]:
            if row["kind"] != "completion":
                assert row["path"] == "direct"


class TestEmitter:
    def test_drops_anything_but_log_fields(self):
        body = json.loads(
            emitter._build_model_call_body(
                {
                    "job": "whatsapp-agent-step",
                    "ok": True,
                    "prompt": PROMPT,
                    "reply": "x",
                }
            )
        )
        row = body["data"]["model_call"]
        assert body["message_type"] == "model_call"
        assert "prompt" not in row and "reply" not in row
        assert PROMPT not in json.dumps(body)


class TestUnavailableModels:
    async def test_a_model_past_its_date_is_never_called(self, logged):
        with patch.object(
            dispatch.settings.KNOWLEDGE_AGENT, "FALLBACK_MODEL", "gpt-6-luna"
        ):
            _, meta, openai, openrouter = await run(
                AGENT_STEP, the_ticket=ticket(expired=["openai/gpt-5.4-mini"])
            )
        sent = [
            c.kwargs["model"]
            for c in openrouter.chat.completions.create.await_args_list
        ]
        assert sent == ["openai/gpt-6-luna"]
        assert openai.chat.completions.create.await_count == 0
        assert [r["model_requested"] for r in logged] == ["gpt-6-luna"]

    async def test_an_own_model_with_no_strict_provider_is_dropped(self, logged):
        _, _, _, openrouter = await run(
            AGENT_STEP,
            the_ticket=ticket(
                models={"whatsapp-agent-step": "anthropic/claude-sonnet-5.5"},
                noStrict=["anthropic/claude-sonnet-5.5"],
            ),
        )
        kwargs = openrouter.chat.completions.create.await_args.kwargs
        assert kwargs["model"] == "openai/gpt-5.4-mini"

    async def test_the_retry_never_goes_to_an_expired_fallback(self, logged):
        with patch.object(
            dispatch.settings.KNOWLEDGE_AGENT, "FALLBACK_MODEL", "gpt-6-luna"
        ):
            _, _, openai, openrouter = await run(
                AGENT_STEP,
                the_ticket=ticket(expired=["openai/gpt-6-luna"]),
                openrouter=client(Status(503), Status(503)),
            )
        # No OpenRouter retry on the expired model; FX20 B1: today's default, direct.
        assert openrouter.chat.completions.create.await_count == 1
        assert openai.chat.completions.create.await_args.kwargs["model"] != "gpt-6-luna"
        assert [(r["ok"], r["route"]) for r in logged] == [
            (False, "openrouter"),
            (True, "direct"),
        ]

    def test_a_malformed_list_is_ignored(self):
        parsed = ticket(expired="openai/gpt-5.4", noStrict=[1, " ", "x/y"])
        assert parsed.expired == frozenset()
        assert parsed.no_strict == frozenset({"x/y"})


class TestBenchOnly:
    async def test_the_bench_can_send_openrouter_auto(self, logged):
        with model_router.bench_model(model_router.OPENROUTER_AUTO):
            _, _, _, openrouter = await run(
                AGENT_STEP, the_ticket=ticket(privacy="standard")
            )
        kwargs = openrouter.chat.completions.create.await_args.kwargs
        assert kwargs["model"] == "openrouter/auto"

    async def test_a_live_ticket_never_reaches_openrouter_auto(self, logged):
        _, _, _, openrouter = await run(
            AGENT_STEP,
            the_ticket=ticket(models={"whatsapp-agent-step": "openrouter/auto"}),
        )
        kwargs = openrouter.chat.completions.create.await_args.kwargs
        assert kwargs["model"] == "openai/gpt-5.4-mini"


class TestFromAssistantsAdmin:
    """MESH1: the job map and the key Ally admins set in Assistants admin."""

    async def test_the_screen_model_wins_over_the_prompt_row(self, logged):
        the_ticket = ticket(table={"whatsapp-agent-step": {"model": "openai/gpt-5.4"}})
        _, meta, _, openrouter = await run(AGENT_STEP, the_ticket=the_ticket)
        sent = openrouter.chat.completions.create.await_args.kwargs
        assert sent["model"] == "openai/gpt-5.4"
        assert meta["model"] == "gpt-5.4"

    async def test_a_crisis_row_on_the_ticket_is_ignored(self, logged):
        the_ticket = ticket(
            table={"whatsapp-crisis-classify": {"model": "openai/gpt-5.4-nano"}}
        )
        decision = None
        with (
            model_router.use_ticket(the_ticket),
            patch.object(dispatch.settings.MODEL_ROUTER, "ENABLED", True),
            patch.object(dispatch.settings.OPENROUTER, "API_KEY", "or-key"),
        ):
            decision = model_router.decide(CRISIS, "gpt-5.4-mini")
        assert decision is not None
        assert decision.model == "gpt-5.4-mini"

    async def test_openrouter_own_picks_never_come_from_the_ticket_table(self):
        parsed = ticket(
            table={"whatsapp-agent-step": {"model": "openrouter/auto"}, "x": 3}
        )
        assert parsed.table == {"whatsapp-agent-step": (None, None)}

    async def test_the_key_set_on_the_screen_switches_the_router_on(self):
        with (
            patch.object(dispatch.settings.MODEL_ROUTER, "ENABLED", True),
            patch.object(dispatch.settings.OPENROUTER, "API_KEY", None),
        ):
            assert not model_router.router_on()
            openrouter_key._cached = "sk-or-v1-from-the-screen"
            assert model_router.router_on()

    async def test_the_key_is_fetched_only_when_ally_be_routes_the_request(
        self, logged
    ):
        await run(AGENT_STEP, the_ticket=None)
        assert clean.refresh.await_count == 0
        await run(AGENT_STEP, the_ticket=ticket())
        assert clean.refresh.await_count == 1

    async def test_the_client_is_rebuilt_when_the_key_changes(self):
        built = []

        class FakeClient:
            def __init__(self, api_key, base_url, default_headers=None):
                built.append(api_key)
                # RO1 D: every client names Ally to OpenRouter.
                assert default_headers == dispatch.OPENROUTER_APP_HEADERS

        with (
            patch("openai.AsyncOpenAI", FakeClient),
            patch.object(dispatch.settings.OPENROUTER, "API_KEY", None),
        ):
            openrouter_key._cached = "sk-or-v1-first"
            first = dispatch._get_openrouter_client()
            assert dispatch._get_openrouter_client() is first
            openrouter_key._cached = "sk-or-v1-second"
            assert dispatch._get_openrouter_client() is not first
        assert built == ["sk-or-v1-first", "sk-or-v1-second"]


class TestBenchTicket:
    """MESH1: a bench run from Good Bots admin routes even with the switch off."""

    async def test_a_bench_ticket_routes_with_the_switch_off(self, logged):
        the_ticket = ticket(bench=True)
        _, meta, openai, openrouter = await run(
            AGENT_STEP, the_ticket=the_ticket, router_on=False
        )
        assert meta["provider"] == "openrouter"
        assert openrouter.chat.completions.create.await_count == 1

    async def test_a_bench_ticket_can_carry_openrouter_auto(self, logged):
        the_ticket = ticket(bench=True, benchModel="openrouter/auto")
        _, _, _, openrouter = await run(AGENT_STEP, the_ticket=the_ticket)
        sent = openrouter.chat.completions.create.await_args.kwargs
        assert sent["model"] == "openrouter/auto"

    async def test_a_live_ticket_cannot_carry_a_bench_model(self):
        assert ticket(benchModel="openrouter/auto").bench_model is None
        assert ticket(bench=True, benchModel="openai/gpt-5.4").bench_model is None

    async def test_the_call_log_tags_the_bench_run(self, logged):
        run_id = "3f1c2a9e-1b2c-4d5e-8f90-123456789abc"
        await run(AGENT_STEP, the_ticket=ticket(bench=True, benchRun=run_id))
        assert [r["bench_run_id"] for r in logged] == [run_id]

    async def test_the_direct_bench_route_is_todays_call_tagged(self, logged):
        run_id = "3f1c2a9e-1b2c-4d5e-8f90-123456789abc"
        the_ticket = ticket(bench=True, benchRun=run_id, jobs=[])
        _, meta, openai, openrouter = await run(
            AGENT_STEP, the_ticket=the_ticket, router_on=False
        )
        assert meta["provider"] != "openrouter"
        assert openrouter.chat.completions.create.await_count == 0
        assert [(r["route"], r["bench_run_id"]) for r in logged] == [("direct", run_id)]

    async def test_only_a_bench_ticket_carries_a_run_id(self):
        run_id = "3f1c2a9e-1b2c-4d5e-8f90-123456789abc"
        assert ticket(benchRun=run_id).bench_run is None
        assert ticket(bench=True, benchRun="not a uuid at all").bench_run is None

    async def test_a_bench_ticket_still_needs_a_key(self, logged):
        with patch.object(dispatch.settings.OPENROUTER, "API_KEY", None):
            with (
                model_router.use_ticket(ticket(bench=True)),
                patch.object(dispatch.settings.MODEL_ROUTER, "ENABLED", False),
            ):
                assert model_router.decide(AGENT_STEP, "gpt-5.4-mini") is None


class TestStrictPinning:
    """RO1 D (M12-6): Strict sent ``zdr`` alone and OpenAI served it. On OpenRouter's
    zero-retention list OpenAI's endpoints keep flagged requests for a safety
    review; Strict is now pinned with ``provider.only`` to the endpoints that keep
    nothing, and a model with none takes today's direct path."""

    async def test_a_pinned_model_routes_with_only_its_providers(self, logged):
        _, _, openai, openrouter = await run(
            AGENT_STEP,
            the_ticket=ticket(
                strictProviders={"openai/gpt-5.4-mini": ["azure", "bad tag;"]}
            ),
        )
        assert openai.chat.completions.create.await_count == 0
        provider = openrouter.chat.completions.create.await_args.kwargs["extra_body"][
            "provider"
        ]
        assert provider["only"] == ["azure"]
        assert provider["zdr"] is True

    async def test_an_unpinned_model_stays_direct_at_strict(self, logged):
        _, meta, openai, openrouter = await run(
            AGENT_STEP, the_ticket=ticket(strictProviders={})
        )
        assert openrouter.chat.completions.create.await_count == 0
        assert openai.chat.completions.create.await_count == 1

    async def test_an_unpinned_own_model_is_dropped_for_a_pinned_standard_one(
        self, logged
    ):
        _, _, _, openrouter = await run(
            AGENT_STEP,
            the_ticket=ticket(
                models={"whatsapp-agent-step": "anthropic/claude-sonnet-5.5"},
                strictProviders={"openai/gpt-5.4-mini": ["azure"]},
            ),
        )
        assert (
            openrouter.chat.completions.create.await_args.kwargs["model"]
            == "openai/gpt-5.4-mini"
        )

    def test_pins_are_read_for_a_strict_ticket_only(self):
        strict = ticket(strictProviders={"openai/gpt-5.4": ["azure"]})
        assert strict.strict_providers == {"openai/gpt-5.4": ("azure",)}
        standard = ticket(
            privacy="standard", strictProviders={"openai/gpt-5.4": ["azure"]}
        )
        assert standard.strict_providers == {}
        assert model_router.provider_prefs("standard", ("azure",)) == {
            "data_collection": "deny"
        }

    def test_every_job_at_strict_routes_only_pinned(self):
        """The guard: no job in the router table goes through OpenRouter at Strict
        without ``provider.only``."""
        routed = 0
        for job in model_router._jobs_by_task().values():
            if job.path != model_router.ROUTE_OPENROUTER:
                continue
            for pins in (STRICT_PINS, {}):
                body = {
                    "v": 1,
                    "privacy": "strict",
                    "jobs": [job.id],
                    "strictProviders": pins,
                }
                token = model_router._TICKET.set(
                    model_router.parse_ticket(json.dumps(body))
                )
                try:
                    with patch.object(model_router, "router_on", lambda *_: True):
                        decision = model_router.decide(job.task, "gpt-5.4-mini")
                finally:
                    model_router._TICKET.reset(token)
                if decision is not None and decision.route == "openrouter":
                    assert decision.provider_prefs.get("only"), job.id
                    routed += 1
        assert routed > 0


class TestOneSwitch:
    """RO1 G (M12-8): the router needed both ally-be's ``MODEL_ROUTER_ENABLED`` and
    ally-ai's ``MODEL_ROUTER__ENABLED``. Now ally-be's switch, carried on the
    ticket, is the one switch; this service's own setting, when set, overrides."""

    @pytest.mark.parametrize(
        "own, ticket_on, routes",
        [
            (None, True, True),  # unset here: follows ally-be
            (None, False, False),
            (False, True, False),  # a local off
            (True, False, True),  # the pre-RO1 lock, on
        ],
    )
    async def test_follows_ally_bes_switch_unless_set_here(
        self, logged, own, ticket_on, routes
    ):
        body = {"on": True} if ticket_on else {}
        with patch.object(dispatch.settings.MODEL_ROUTER, "ENABLED", own):
            _, _, openai, openrouter = await run(
                AGENT_STEP, the_ticket=ticket(**body), router_on=own
            )
        assert (openrouter.chat.completions.create.await_count == 1) is routes
        assert (openai.chat.completions.create.await_count == 1) is not routes

    def test_reads_on_only_as_true(self):
        assert ticket(on=True).router_on is True
        assert ticket(on="true").router_on is False
        assert ticket().router_on is False
