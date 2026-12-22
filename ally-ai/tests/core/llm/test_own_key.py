"""MESH2: a builder's own OpenRouter key in ally-ai.

The ticket names the paying account (``keyRef``), never a key. Builder-choosable
jobs run on that account's key; crisis and safety jobs never do. A refused own
key (401, 402, 403) is never retried and never replaced by Ally's key: the call
raises ``own_key_refused``. One id per attempt reaches both the call log and the
usage row. The key never appears in a log line, the call log or a usage row.
"""

import json
import logging
from unittest.mock import AsyncMock, patch

import httpx
import openai
import pytest

from app.core.agent_runtime.runner import error_code
from app.core.llm import dispatch, openrouter_key
from app.core.llm import router as model_router
from app.core.llm_usage import emitter
from app.exceptions.custom_exceptions import OwnKeyRefusedException
from app.utils.redact import RedactingFormatter, redact_keys
from tests.core.llm.test_dispatch import Answer
from tests.core.llm.test_model_router import (
    AGENT_STEP,
    CRISIS,
    PROMPT,
    Status,
    client,
    response,
)

pytestmark = pytest.mark.asyncio

#: The real fetch, before the autouse fixture replaces it.
REAL_REFRESH_OWN = openrouter_key.refresh_own

ACCOUNT = "6f1c2b9a-1d2e-4f3a-9b8c-7d6e5f4a3b2c"
#: A fake key, never a real one. The test searches every output for it.
FAKE_KEY = "sk-or-v1-FAKEOWNKEYdoNotUse0000000000000000abcd"


def own_ticket(**overrides):
    body = {
        "v": 1,
        "privacy": "standard",
        "jobs": ["whatsapp-agent-step", "whatsapp-crisis-classify"],
        "keyRef": ACCOUNT,
        "ownJobs": ["whatsapp-agent-step"],
    }
    body.update(overrides)
    return model_router.parse_ticket(json.dumps(body))


@pytest.fixture(autouse=True)
def clean():
    dispatch.reset_clients()
    openrouter_key.reset()
    with (
        patch.object(
            openrouter_key, "refresh", AsyncMock(side_effect=openrouter_key.current)
        ),
        patch.object(openrouter_key, "refresh_own", AsyncMock()) as refresh_own,
    ):
        clean.refresh_own = refresh_own
        yield
    openrouter_key.reset()
    dispatch.reset_clients()


@pytest.fixture
def logged():
    rows = []
    with patch.object(emitter, "emit_model_call", side_effect=rows.append):
        yield rows


@pytest.fixture
def usage_rows():
    rows = []
    with patch.object(
        emitter,
        "emit_llm_usage_blocking",
        side_effect=lambda **kwargs: rows.append(kwargs),
    ):
        yield rows


def switches(*, ally_key=None):
    return (
        patch.object(dispatch.settings.OPENAI, "API_KEY", "openai-key"),
        patch.object(dispatch.settings.MODEL_ROUTER, "ENABLED", True),
        patch.object(dispatch.settings.OPENROUTER, "API_KEY", ally_key),
    )


async def call(task, the_ticket, *, own_client=None, ally_client=None, key=FAKE_KEY):
    """One call with the own key cached for ACCOUNT; OpenAI's SDK is faked, so the
    own-key client is built for real (and must take the fake key)."""
    own_client = own_client or client(response(provider="Azure", cost=0.0003))
    ally_client = ally_client or client()
    built = []

    def sdk(**kwargs):
        built.append(kwargs)
        return own_client

    if key is not None:
        openrouter_key._own[ACCOUNT] = (key, 1e12)
    a, b, c = switches()
    with (
        a,
        b,
        c,
        patch.object(openai, "AsyncOpenAI", side_effect=sdk),
        patch.object(dispatch, "_get_openai_client", return_value=ally_client),
        model_router.use_ticket(the_ticket),
    ):
        parsed, meta = await dispatch.generate_structured(
            schema=Answer, prompt=PROMPT, task=task, model="gpt-5.4-mini"
        )
    return parsed, meta, own_client, ally_client, built


class TestTicket:
    def test_reads_the_account_reference_and_its_jobs(self):
        t = own_ticket()
        assert t.key_ref == ACCOUNT
        assert t.own_jobs == frozenset({"whatsapp-agent-step"})

    def test_drops_anything_but_an_account_id(self):
        assert own_ticket(keyRef=FAKE_KEY).key_ref is None
        assert own_ticket(keyRef=FAKE_KEY).own_jobs == frozenset()

    def test_a_bench_run_never_uses_an_own_key(self):
        t = own_ticket(bench=True, benchRun="0" * 36)
        assert t.key_ref is None


class TestDecision:
    def test_a_choosable_job_runs_on_the_own_key_without_allys_key(self):
        a, b, c = switches(ally_key=None)
        with a, b, c, model_router.use_ticket(own_ticket()):
            decision = model_router.decide(AGENT_STEP, "gpt-5.4-mini")
        assert decision.route == model_router.ROUTE_OPENROUTER
        assert decision.key_source == "own" and decision.key_ref == ACCOUNT

    def test_crisis_never_runs_on_the_own_key(self):
        # Listed as an own job by mistake: still never on the builder's key.
        a, b, c = switches(ally_key="ally-key")
        with (
            a,
            b,
            c,
            model_router.use_ticket(
                own_ticket(ownJobs=["whatsapp-agent-step", "whatsapp-crisis-classify"])
            ),
        ):
            decision = model_router.decide(CRISIS, "gpt-5.4-mini")
        assert decision is None or decision.key_source == "ally"

    def test_crisis_without_allys_key_is_todays_path_on_allys_vendor_key(self):
        a, b, c = switches(ally_key=None)
        with a, b, c, model_router.use_ticket(own_ticket()):
            assert model_router.decide(CRISIS, "gpt-5.4-mini") is None

    def test_switch_off_here_means_no_own_key(self):
        with (
            patch.object(dispatch.settings.MODEL_ROUTER, "ENABLED", False),
            model_router.use_ticket(own_ticket()),
        ):
            assert model_router.decide(AGENT_STEP, "gpt-5.4-mini") is None


class TestDispatch:
    async def test_runs_on_the_builders_key_and_logs_one_id_on_both_rows(
        self, logged, usage_rows
    ):
        _, meta, own_client, ally_client, built = await call(AGENT_STEP, own_ticket())
        assert own_client.chat.completions.create.await_count == 1
        assert ally_client.chat.completions.create.await_count == 0
        assert built[0]["api_key"] == FAKE_KEY
        clean.refresh_own.assert_awaited_with(ACCOUNT)
        (row,) = logged
        assert row["key_source"] == "own" and row["ok"] is True
        (usage,) = usage_rows
        assert usage["metadata"]["model_call_id"] == row["id"]
        assert usage["metadata"]["key_source"] == "own"
        assert usage["metadata"]["cost_usd"] == 0.0003
        assert meta["provider"] == "openrouter"

    @pytest.mark.parametrize("status", [401, 402, 403])
    async def test_a_refused_key_is_never_retried_or_replaced(self, logged, status):
        own_client = client(Status(status), response())
        with pytest.raises(OwnKeyRefusedException):
            await call(AGENT_STEP, own_ticket(), own_client=own_client)
        assert own_client.chat.completions.create.await_count == 1
        (row,) = logged
        assert row["error_code"] == "own_key_refused"
        assert row["key_source"] == "own"

    async def test_no_key_from_ally_be_refuses_the_call(self, logged):
        with pytest.raises(OwnKeyRefusedException):
            await call(AGENT_STEP, own_ticket(), key=None)
        (row,) = logged
        assert row["error_code"] == "own_key_refused"

    async def test_the_stream_names_the_refusal(self):
        assert error_code(OwnKeyRefusedException()) == "own_key_refused"


class TestTheKeyNeverAppears:
    async def test_not_in_logs_call_log_usage_or_the_error(
        self, logged, usage_rows, caplog
    ):
        caplog.set_level(logging.DEBUG)
        # A provider error that echoes the key back, the worst case.
        echo = Status(401)
        echo.args = (f"Invalid key {FAKE_KEY}",)
        with pytest.raises(OwnKeyRefusedException) as raised:
            await call(AGENT_STEP, own_ticket(), own_client=client(echo))
        await call(AGENT_STEP, own_ticket())
        formatter = RedactingFormatter("%(message)s")
        lines = [formatter.format(r) for r in caplog.records]
        outputs = [
            *lines,
            json.dumps(logged, default=str),
            json.dumps(usage_rows, default=str),
            str(raised.value),
        ]
        for text in outputs:
            assert FAKE_KEY not in text

    def test_log_lines_mask_keys_keeping_the_last_four(self):
        assert redact_keys(f"saw {FAKE_KEY}.") == "saw sk-…abcd."
        record = logging.LogRecord("x", logging.ERROR, "f", 1, FAKE_KEY, None, None)
        assert FAKE_KEY not in RedactingFormatter("%(message)s").format(record)


class TestKeyFetch:
    async def test_fetches_by_reference_and_caches_a_refusal(self):
        calls = []

        def handler(request: httpx.Request) -> httpx.Response:
            calls.append(request)
            return httpx.Response(200, json={"apiKey": None})

        http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        with (
            patch.object(openrouter_key.settings.ALLY_CORE, "ENDPOINT", "http://be"),
            patch.object(openrouter_key.settings.ALLY_CORE, "API_KEY", "svc"),
        ):
            assert await REAL_REFRESH_OWN(ACCOUNT, http) is None
            assert await REAL_REFRESH_OWN(ACCOUNT, http) is None
        await http.aclose()
        assert len(calls) == 1
        assert calls[0].url.params["ref"] == ACCOUNT
        assert openrouter_key.own_current(ACCOUNT) is None


class TestNoDirectFallbackOnOwnKey:
    async def test_a_failed_own_key_call_never_goes_to_allys_key(self, logged):
        """FX20 B1: the direct fallback would bill Ally's key, so an own-key route
        that fails (not a refusal) fails as before."""
        with pytest.raises(dispatch.LLMInvocationFailedException):
            await call(
                AGENT_STEP,
                own_ticket(),
                own_client=client(Status(400), Status(400)),
            )
        assert not any(r["route"] == "direct" for r in logged)
