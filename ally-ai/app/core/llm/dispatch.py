"""Multi-provider structured generation for the knowledge agent.

One entry point — ``generate_structured`` — takes a Pydantic schema and returns a
validated instance of it, whichever provider served the call. Exists because the
WhatsApp bot's answer model is ADMIN-SELECTABLE per prompt (ally-be's prompt management
stores provider/model/temperature per prompt row), so the calling code cannot know at
import time which SDK will run.

Both providers are driven with structured output rather than free-text-then-parse, but
they reach it differently, and that difference is the whole reason this module exists:

  * Gemini takes a ``response_schema`` directly and returns a parsed object.
  * Anthropic, on the models that accept one, goes through a single tool the model is
    FORCED to call, and the tool's input is the structured payload. The newest Claude
    models reject a forced tool, and take the schema as ``output_config.format``
    instead.

Calls are made on each SDK's ASYNC client. The older analytics agent uses the blocking
Gemini client inside an async endpoint, which stalls the event loop for the duration of
the call; that is tolerable for an admin screen with one user, but this path serves
concurrent WhatsApp messages against a 25-second budget, so it cannot afford to
serialise them behind one another.

Provider selection never silently substitutes a model without saying so: the provider
and model that ACTUALLY ran come back in the metadata, are stored on
wa_messages.retrieval_meta by ally-be, and are what the admin conversation log displays.
An answer that changed because a fallback kicked in must be explainable after the fact.
"""

from __future__ import annotations

import asyncio
import dataclasses
import functools
import hashlib
import json
import os
import re
import time
import uuid
from contextvars import ContextVar
from types import SimpleNamespace
from typing import Any, Callable, Dict, Optional, Tuple, Type, TypeVar

from pydantic import BaseModel

from app.core.agent_runtime import stages
from app.core.config import settings
from app.core.llm import openrouter_key
from app.core.llm import router as model_router
from app.core.llm.capture import call_started, reply_of, usage_reported
from app.core.llm.strict_schema import restore_nulls, strict_json_schema
from app.exceptions.custom_exceptions import (
    LLMInvocationFailedException,
    OwnKeyRefusedException,
)
from app.utils.logger import get_logger
from app.utils.redact import redact_keys

logger = get_logger(__name__)

TSchema = TypeVar("TSchema", bound=BaseModel)

PROVIDER_GEMINI = "gemini"
PROVIDER_ANTHROPIC = "anthropic"
PROVIDER_OPENAI = "openai"

# Alternative spellings accepted for a provider, mapped to the canonical name.
#
# `google` matters for interoperability, not tidiness: ally-be's LLM_CONFIG_SCHEMA and
# admin dropdown store Gemini as `google`, and its llm-model-registry treats the two as
# one via `canonicalProvider`. A prompt override arriving here as `google` must resolve,
# or an admin who picks Gemini in the UI silently gets the default provider instead.
_PROVIDER_ALIASES: Dict[str, str] = {
    "google": PROVIDER_GEMINI,
    "google-genai": PROVIDER_GEMINI,
    "claude": PROVIDER_ANTHROPIC,
    "gpt": PROVIDER_OPENAI,
}

SUPPORTED_PROVIDERS = (PROVIDER_GEMINI, PROVIDER_ANTHROPIC, PROVIDER_OPENAI)

# The provider every fallback lands on.
#
# Not a preference between vendors: OpenAI is the only one whose key is a
# REQUIRED setting in this service (`OpenAISettings.API_KEY`), while the other
# two are Optional so the service can boot without them. A fallback pointing at
# a provider whose credentials can be absent — or present and expired, which is
# what actually happened — is not a fallback.
FALLBACK_PROVIDER = PROVIDER_OPENAI

# Anthropic REQUIRES max_tokens on every request — there is no "as long as it needs"
# default, and omitting it is a 400. Sized for a WhatsApp-length answer plus its JSON
# envelope: replies are composed to 1600 characters, so this is generous headroom rather
# than a limit the model will hit.
DEFAULT_MAX_TOKENS = 2048

# Used when a caller passes `max_tokens=None` — "no explicit cap" — and the
# provider will not accept that. Anthropic REQUIRES max_tokens on every request,
# so there is no way to express "as long as it needs"; Gemini and OpenAI simply
# have the field omitted. Sized for a long structured judgment rather than a
# chat reply, because the callers that pass None are the judges, whose output is
# a per-turn array over a whole session.
UNCAPPED_ANTHROPIC_MAX_TOKENS = 16384

# The forced-tool name for Anthropic structured output. Arbitrary but stable — it
# appears in the request and in the returned tool_use block, and the response parser
# looks for it.
_STRUCTURED_TOOL_NAME = "emit_result"

# Claude models known to accept a forced `tool_choice` (`any` / `tool`).
#
# Claude Opus 5.5, Sonnet 5.5, Fable 5.1 and Mythos 5.1 reject one with a 400
# ("tool_choice: type 'tool' and 'any' are not supported for this model"), and
# nothing suggests the releases after them will take it back. So these name the
# models that DO accept it: 3.x and 4.x, the bare 5 of each line (`claude-opus-5`,
# not `claude-opus-5-5`), and Haiku 5.5, each with an optional date snapshot.
# Mirrors ally-be's `claudeModelAcceptsForcedToolChoice`.
_FORCED_TOOL_CHOICE_CLAUDE_MODELS = (
    re.compile(r"^claude-3"),
    re.compile(r"^claude-(opus|sonnet|haiku)-4(-|$)"),
    re.compile(r"^claude-(opus|sonnet|fable|mythos)-5(-\d{8})?$"),
    re.compile(r"^claude-haiku-5-5(-\d{8})?$"),
)

# Claude models known to accept a custom `temperature`.
#
# Opus 4.7 and 4.8, Opus 5 and 5.5, Sonnet 5, Fable 5 and 5.1 (and Mythos)
# reject `temperature` outright with a 400; Sonnet 5.5 and Haiku 5.5 reject any
# non-default value, so leaving it out is the only safe request. These name the
# models that DO accept it: 3.x, Opus and Sonnet 4.0 to 4.6, and Haiku 4.5.
# Mirrors ally-be's `modelSupportsTemperature`.
_TEMPERATURE_CLAUDE_MODELS = (
    re.compile(r"^claude-3"),
    re.compile(r"^claude-(opus|sonnet)-4(-[0-6])?(-\d{8})?$"),
    re.compile(r"^claude-haiku-4-5(-\d{8})?$"),
)


def claude_accepts_forced_tool_choice(model: Optional[str]) -> bool:
    """
    Whether a Claude model accepts a forced `tool_choice`. An allowlist, so an
    unrecognised model — including the next release — answers False and gets
    `output_config.format` instead, which every model that rejects a forced
    tool supports.
    """
    name = (model or "").strip().lower()
    return any(p.match(name) for p in _FORCED_TOOL_CHOICE_CLAUDE_MODELS)


def claude_accepts_temperature(model: Optional[str]) -> bool:
    """
    Whether a Claude model accepts a custom `temperature`. An allowlist, so an
    unrecognised model answers False: guessing wrong that way costs the
    caller's tuning, guessing wrong the other way costs the call.
    """
    name = (model or "").strip().lower()
    return any(p.match(name) for p in _TEMPERATURE_CLAUDE_MODELS)


# HTTP statuses that mean the PROVIDER is unusable rather than the request being
# wrong, so the same call is worth one attempt somewhere else.
#
#   401/403 — the credential is dead or revoked. This is the case that started
#             the whole migration: a key that is PRESENT, so `_is_configured`
#             passes, and invalid, so every call fails. A missing-key fallback
#             cannot catch it, which is why this classification exists.
#   404     — the model id was retired under us.
#   408/429/5xx — transient or capacity.
#
# 400 is deliberately absent: the request was rejected, and retrying a malformed
# request elsewhere just fails twice, slower.
_RETRYABLE_STATUSES = frozenset({401, 403, 404, 408, 429})


def _is_retryable_provider_failure(error: BaseException) -> bool:
    """
    Whether `error` says the PROVIDER is unusable, as opposed to the response
    being unusable.

    Deliberately conservative: anything unrecognised is NOT retried. The first
    version of this defaulted to True for an error with no HTTP status, which
    swept up two content failures — a Pydantic ValidationError, and our own
    "returned no structured output" — and retried them on another provider. For
    a judge that is the worst possible behaviour: it changes the model
    (and therefore the `judgeModel` a row is filed under) because one response
    did not parse, mixing a content problem into a series as if it were an
    infrastructure one.

    So a fallback fires only for a dead credential, a retired model, capacity,
    or a request that never arrived.
    """
    # Our own exception, raised by the generators above when a provider ANSWERED
    # but the answer was unusable — no tool block, nothing parsable. It carries
    # an internal 500 for the API layer, which would otherwise read as a server
    # error here. The provider is fine; the response is not.
    if isinstance(error, LLMInvocationFailedException):
        return False

    # google-genai's `APIError` (and its `ClientError`/`ServerError`) carries the
    # HTTP status as `code` and puts the gRPC status NAME — a string such as
    # "PERMISSION_DENIED" — in `status`. Without `code` here, a dead Gemini key
    # has no int status and falls through to the class-name check below, which
    # rejects it: exactly the dead-credential case this function exists for.
    status = next(
        (
            candidate
            for candidate in (
                getattr(error, "status_code", None),
                getattr(error, "code", None),
                getattr(error, "status", None),
                getattr(getattr(error, "response", None), "status_code", None),
            )
            if isinstance(candidate, int)
        ),
        None,
    )
    if status is not None:
        return status in _RETRYABLE_STATUSES or status >= 500

    # No status: retry only for the transport-level failures, matched by class
    # name so this module needs no SDK imports. `APIConnectionError`,
    # `ConnectError`, `ReadTimeout`, `TimeoutException` and friends all qualify;
    # ValidationError and LLMInvocationFailedException deliberately do not.
    name = type(error).__name__
    return "Connection" in name or "Timeout" in name or isinstance(error, TimeoutError)


_anthropic_client = None
_gemini_client = None
_openai_client = None
_openrouter_client = None
_openrouter_client_key: Optional[str] = None

#: RO1 D (M12-6): how Ally names itself to OpenRouter on every model call, so its
#: calls show under the app's name. ``X-OpenRouter-Title`` is the current header,
#: ``X-Title`` the older one OpenRouter still reads. Mirrors ally-be's
#: ``openrouter-app.ts``. Never a key, a bot or a person.
OPENROUTER_APP_HEADERS = {
    "HTTP-Referer": "https://helloally.ai",
    "X-OpenRouter-Title": "Ally",
    "X-Title": "Ally",
}

#: MESH1: the route of the attempt running, set per attempt by `generate_structured`.
#: `_generate_openai` reads it to send the call through OpenRouter.
_ROUTE: ContextVar[Optional[model_router.RouteDecision]] = ContextVar(
    "llm_route", default=None
)
#: MESH1: what served the attempt running (tokens, OpenRouter's provider and cost),
#: filled by the generator and `_emit_usage` for the call log. One dict per attempt.
_SERVED: ContextVar[Optional[Dict[str, Any]]] = ContextVar("llm_served", default=None)


def canonical_provider(provider: Optional[str]) -> Optional[str]:
    """Normalise a provider name, resolving known aliases. None when unrecognised."""
    if not provider:
        return None
    name = provider.strip().lower()
    name = _PROVIDER_ALIASES.get(name, name)
    return name if name in SUPPORTED_PROVIDERS else None


def infer_provider_from_model(model: Optional[str]) -> Optional[str]:
    """
    Infer the provider from a model id, for overrides that set a model but no provider.
    """
    if not model:
        return None
    name = model.strip().lower()
    if name.startswith(("claude", "anthropic")):
        return PROVIDER_ANTHROPIC
    if name.startswith(("gemini", "models/gemini")):
        return PROVIDER_GEMINI
    # `o1`/`o3`/`o4` alongside `gpt-`: the reasoning family does not carry the
    # gpt prefix, and an unrecognised model id silently resolves to the default
    # provider instead of the one whose name is on it.
    if name.startswith("gpt") or re.match(r"^o\d", name):
        return PROVIDER_OPENAI
    return None


def is_gemini_3_or_later(model: Optional[str]) -> bool:
    """
    Gemini 3 onwards: Google deprecated custom sampling (temperature, top_p, top_k)
    and thinking_budget, and models after Gemini 3 reject them with a 400. The
    ``-latest`` aliases count because they move to the newest model without the id
    changing. Mirrors ally-be's ``isGemini3OrLater``.
    """
    if not model:
        return False
    name = model.strip().lower().removeprefix("models/")
    if not name.startswith("gemini-"):
        return False
    if name.endswith("-latest"):
        return True
    match = re.match(r"^gemini-(\d+)", name)
    return bool(match) and int(match.group(1)) >= 3


def _is_configured(provider: str) -> bool:
    """Whether a provider has a usable API key."""
    if provider == PROVIDER_ANTHROPIC:
        return bool(settings.ANTHROPIC.API_KEY)
    if provider == PROVIDER_GEMINI:
        return bool(settings.GEMINI.API_KEY)
    if provider == PROVIDER_OPENAI:
        return bool(settings.OPENAI.API_KEY)
    return False


#: AF2 Stop 2, the model bench only: the Copilot's plan calls go through
#: OpenRouter on this model id (``anthropic/claude-sonnet-4.5``). Unset
#: everywhere else, so nothing changes.
BENCH_PLAN_ENV = "COPILOT_BENCH_OPENROUTER_MODEL"


def _bench_route(task: Optional[str]) -> Optional[model_router.RouteDecision]:
    mdl = os.environ.get(BENCH_PLAN_ENV, "").strip()
    if not mdl or task != "copilot_graph_plan":
        return None
    job = model_router.RouterJob(
        id="copilot_bench",
        kind="copilot",
        task=task,
        path="copilot_graph/plan",
        model=mdl,
        fallback_model=None,
        crisis=False,
        safety=False,
        never_fallback=True,
        direct_hedge_after_ms=None,
        judge_sample=0,
    )
    return model_router.RouteDecision(
        route=model_router.ROUTE_OPENROUTER,
        job=job,
        privacy=model_router.PRIVACY_STANDARD,
        model=mdl,
        openrouter_model=mdl,
        provider_prefs=model_router.provider_prefs(model_router.PRIVACY_STANDARD),
    )


def resolve_target(
    provider: Optional[str] = None,
    model: Optional[str] = None,
    *,
    never_fallback: bool = False,
) -> Tuple[str, str, Optional[str]]:
    """
    Decide which (provider, model) will actually run.

    Returns ``(provider, model, fell_back_from)``. ``fell_back_from`` is the provider
    that was asked for but could not run, or None when the request was honoured — it
    exists so a fallback is reportable rather than invisible.

    Resolution order: explicit provider, then inferred from the model id, then the
    configured default. A requested provider with no API key falls back rather than
    failing the question outright, because for a worker waiting on WhatsApp a slightly
    different model is a much better outcome than no answer. It is logged at WARNING
    and surfaced in the metadata, never swallowed.

    The fallback prefers OpenAI specifically, rather than "whichever other provider
    has a key". Picking arbitrarily made the substitute depend on iteration order of
    a tuple, so which model answered a question could change with an unrelated edit
    to that tuple — and the whole point of reporting `fell_back_from` is that the
    substitution is explainable afterwards.

    With `never_fallback`, a requested provider with no key raises instead of
    being substituted — the same refusal `generate_structured` applies to a
    runtime failure. A missing key is the WORST case to substitute silently for
    a pinned caller: it is not one failed call but every call until someone
    notices, each one paid for on a model whose result is then discarded.
    """
    requested = canonical_provider(provider) or infer_provider_from_model(model)
    default_provider = (
        canonical_provider(settings.KNOWLEDGE_AGENT.DEFAULT_PROVIDER)
        or FALLBACK_PROVIDER
    )
    target = requested or default_provider

    if _is_configured(target):
        return target, _resolve_model(target, model), None

    if never_fallback:
        raise LLMInvocationFailedException(
            f"Provider {target} has no API key configured, and this call refuses "
            "to run on a substitute model."
        )

    ordered = (
        FALLBACK_PROVIDER,
        *(p for p in SUPPORTED_PROVIDERS if p != FALLBACK_PROVIDER),
    )
    alternative = next((p for p in ordered if p != target and _is_configured(p)), None)
    if alternative is None:
        raise LLMInvocationFailedException(
            "No LLM provider is configured — set OPENAI__API_KEY, "
            "ANTHROPIC__API_KEY or GEMINI__API_KEY."
        )

    logger.warning(
        "Provider %s has no API key configured; falling back to %s. The answer will be "
        "generated by a different model than requested.",
        target,
        alternative,
    )
    # The requested model belongs to the unavailable provider, so it cannot carry over —
    # the fallback provider's own default is used instead.
    return alternative, _resolve_model(alternative, None), target


def _resolve_model(provider: str, model: Optional[str]) -> str:
    """The model to use, honouring an override only when it belongs to this provider."""
    if model and infer_provider_from_model(model) in (provider, None):
        return model.strip()
    # The knowledge agent's own default belongs to whichever provider it names,
    # so it is only the right answer for that provider.
    if provider == canonical_provider(settings.KNOWLEDGE_AGENT.DEFAULT_PROVIDER):
        return settings.KNOWLEDGE_AGENT.DEFAULT_MODEL
    if provider == PROVIDER_GEMINI:
        # Reuse the analytics agent's answer model — the cheap-and-fast tier
        # rather than the reasoning tier.
        return settings.ANALYTICS_AGENT.ANSWER_MODEL
    if provider == PROVIDER_OPENAI:
        return settings.KNOWLEDGE_AGENT.FALLBACK_MODEL
    return settings.KNOWLEDGE_AGENT.ANTHROPIC_MODEL


def _get_anthropic_client():
    """Lazily build the async Anthropic client; clear error when unusable."""
    global _anthropic_client
    if _anthropic_client is None:
        if not settings.ANTHROPIC.API_KEY:
            raise LLMInvocationFailedException(
                "ANTHROPIC__API_KEY is not configured — cannot run a Claude model."
            )
        try:
            from anthropic import AsyncAnthropic  # imported lazily; optional dependency
        except Exception as e:  # pragma: no cover - optional dependency
            raise LLMInvocationFailedException(
                "The anthropic package is not installed — cannot run a Claude model."
            ) from e
        _anthropic_client = AsyncAnthropic(api_key=settings.ANTHROPIC.API_KEY)
    return _anthropic_client


def _get_gemini_client():
    """Lazily build the Gemini client; clear error when unusable."""
    global _gemini_client
    if _gemini_client is None:
        if not settings.GEMINI.API_KEY:
            raise LLMInvocationFailedException(
                "GEMINI__API_KEY is not configured — cannot run a Gemini model."
            )
        try:
            from google import genai  # imported lazily; optional dependency
        except Exception as e:  # pragma: no cover - optional dependency
            raise LLMInvocationFailedException(
                "The google-genai package is not installed — cannot run a Gemini model."
            ) from e
        _gemini_client = genai.Client(api_key=settings.GEMINI.API_KEY)
    return _gemini_client


def _get_openai_client():
    """Lazily build the async OpenAI client; clear error when unusable."""
    global _openai_client
    if _openai_client is None:
        if not settings.OPENAI.API_KEY:
            raise LLMInvocationFailedException(
                "OPENAI__API_KEY is not configured — cannot run an OpenAI model."
            )
        try:
            from openai import AsyncOpenAI  # imported lazily; optional dependency
        except Exception as e:  # pragma: no cover - optional dependency
            raise LLMInvocationFailedException(
                "The openai package is not installed — cannot run an OpenAI model."
            ) from e
        _openai_client = AsyncOpenAI(api_key=settings.OPENAI.API_KEY)
    return _openai_client


#: MESH2: one client per builder's own key, by a hash of the key (never the key).
_OWN_CLIENTS_MAX = 64
_own_clients: Dict[str, Any] = {}


def _get_own_openrouter_client(key_ref: Optional[str]):
    """MESH2: the OpenRouter client on a builder's own key. No key (ally-be gave
    none: the account stopped paying with it, or OpenRouter refused it) refuses
    the call: Ally's key is never used in its place."""
    api_key = openrouter_key.own_current(key_ref)
    if not api_key:
        raise OwnKeyRefusedException("No usable own key for this account")
    digest = hashlib.sha256(api_key.encode("utf-8")).hexdigest()
    client = _own_clients.get(digest)
    if client is None:
        from openai import AsyncOpenAI

        if len(_own_clients) >= _OWN_CLIENTS_MAX:
            _own_clients.pop(next(iter(_own_clients)))
        client = AsyncOpenAI(
            api_key=api_key,
            base_url=settings.OPENROUTER.BASE_URL,
            default_headers=dict(OPENROUTER_APP_HEADERS),
        )
        _own_clients[digest] = client
    return client


def _get_openrouter_client(route: Optional[model_router.RouteDecision] = None):
    """MESH1: the async OpenAI SDK pointed at OpenRouter. Only reached when the
    router routed a call, which needs the key; the key never leaves this client.
    The key is the one Ally admins set in Assistants admin (fetched from ally-be),
    else ``OPENROUTER__API_KEY``; the client is rebuilt when it changes. MESH2: a
    call the router put on the builder's own key uses that key's client."""
    global _openrouter_client, _openrouter_client_key
    if route is not None and route.key_source == model_router.KEY_SOURCE_OWN:
        return _get_own_openrouter_client(route.key_ref)
    api_key = openrouter_key.current()
    if not api_key:
        raise LLMInvocationFailedException(
            "No OpenRouter key is set (Assistants admin or OPENROUTER__API_KEY) "
            "— cannot route a model call."
        )
    if _openrouter_client is None or _openrouter_client_key != api_key:
        from openai import AsyncOpenAI

        _openrouter_client = AsyncOpenAI(
            api_key=api_key,
            base_url=settings.OPENROUTER.BASE_URL,
            default_headers=dict(OPENROUTER_APP_HEADERS),
        )
        _openrouter_client_key = api_key
    return _openrouter_client


def _emit_usage(
    provider: str,
    model: str,
    task: Optional[str],
    usage: Tuple[int, int, int],
    *,
    cached_tokens: Optional[int] = None,
    metadata: Optional[Dict[str, int]] = None,
    scenario_session_id: Optional[str] = None,
) -> None:
    """Best-effort token-usage emission for the cost-by-model/task dashboard.

    `usage` is (prompt, completion, total), where completion is EVERY token
    billed at the output rate — a provider that reports thinking apart from
    the answer has it folded in by the caller. `cached_tokens` is the part of
    `prompt` served from the provider's cache (a subset, never an addition).
    `scenario_session_id` ties the cost to the session it was spent on; the
    judges have no room, so without it their spend has no session to land on.
    """
    usage_reported(usage[0], usage[1])
    served = _SERVED.get()
    if served is not None:
        served["input_tokens"] = usage[0]
        served["output_tokens"] = usage[1]
        served["cached_tokens"] = cached_tokens
        if metadata and "reasoning_tokens" in metadata:
            served["reasoning_tokens"] = metadata["reasoning_tokens"]
    route = _ROUTE.get()
    if route is not None and route.route == model_router.ROUTE_OPENROUTER:
        # Routed: the row says so, so the Costs page can split by route.
        provider = "openrouter"
        metadata = {
            **(metadata or {}),
            "route": route.route,
            # MESH2: whose key paid, and OpenRouter's own cost for the call.
            "key_source": route.key_source,
            **(
                {"cost_usd": served["cost_usd"]}
                if served is not None and served.get("cost_usd") is not None
                else {}
            ),
        }
    if served is not None and served.get("model_call_id"):
        # MESH2: the same id as the call-log row, so the ledger matches it per call.
        metadata = {**(metadata or {}), "model_call_id": served["model_call_id"]}
    try:
        from app.core.llm_usage.emitter import emit_llm_usage_blocking
        from app.core.llm_usage.scope import usage_attribution

        # Who the call was spent for (CR1): the request's X-Ally-Usage keys, the
        # agent step and this call's seq, when a scope is active. Taken here, in
        # the caller's context, so the numbering follows the calls' order.
        attribution = usage_attribution()
        if attribution:
            metadata = {**attribution, **(metadata or {})}

        emit_llm_usage_blocking(
            provider=provider,
            model=model,
            task=task,
            usage=usage,
            scenario_session_id=scenario_session_id,
            cached_tokens=cached_tokens,
            metadata=metadata,
        )
    except Exception:  # noqa: BLE001 — usage accounting never fails a request
        logger.debug("llm usage emission skipped", exc_info=True)


def _count(value: Any) -> Optional[int]:
    """A reported token count as an int, or None when the field was absent.

    None and 0 mean different things to the consumer — "not reported" against
    "reported, and none" — so absence is preserved rather than coerced to 0.
    `bool` is excluded because it is an int subclass and never a count.
    """
    if isinstance(value, int) and not isinstance(value, bool):
        return value
    return None


#: OpenAI's reasoning family: the o-series and gpt-5 onwards. RX1 (11 Dec 2026):
#: this was `^(o\d|gpt-5)`, so gpt-6-luna (the crisis model) was read as an ordinary
#: model and every `reasoning_effort` sent for it was silently dropped. Effort "none"
#: is what makes the crisis check stable and fast (RX1-REPORT A3: 95.0% vs 89.3%
#: right, p50 1.36 s vs 2.15 s).
REASONING_MODEL = re.compile(r"^(o\d|gpt-[5-9])")
#: The models that take effort "none" and refuse "minimal": gpt-5.1 onwards.
NEWER_REASONING_MODEL = re.compile(r"^(gpt-5\.\d|gpt-[6-9])")


def effort_for_model(model: str, effort: str) -> str:
    """The lowest effort, spelled as the model accepts it. gpt-5.1 and later take "none"
    and refuse "minimal" with a 400 (MANUAL-TEST-10DEC #1: every greeting and upset turn
    on gpt-5.4-mini failed); gpt-5 and the o-series take "minimal" and refuse "none"."""
    name = model.strip().lower()
    newer = bool(NEWER_REASONING_MODEL.match(name))
    if effort == "minimal" and newer:
        return "none"
    if effort == "none" and not newer:
        return "minimal" if name.startswith("gpt-5") else "low"
    return effort


async def _generate_anthropic(
    *,
    schema: Type[TSchema],
    prompt: str,
    model: str,
    temperature: float,
    system: Optional[str],
    max_tokens: Optional[int],
    task: Optional[str],
    scenario_session_id: Optional[str] = None,
    reasoning_effort: Optional[str] = None,  # OpenAI reasoning models only
    timeout: Optional[float] = None,
) -> TSchema:
    """
    Structured output from Claude, enforced by the API rather than requested in prose.

    Asking for JSON in the prose prompt gets JSON most of the time — which is the worst
    failure rate to have, because the occasional prose preamble or trailing explanation
    only shows up under load. So the schema always travels as a constraint, by one of
    two routes:

      * A single FORCED tool call, on the models that accept one. Declaring the schema
        as a tool and setting `tool_choice` to that tool makes the model's only
        available move to emit conforming arguments. This is the request these models
        have always received.
      * `output_config.format` (structured outputs) everywhere else. Claude Opus 5.5,
        Sonnet 5.5, Fable 5.1 and Mythos 5.1 reject a forced tool with a 400, and every
        one of them supports structured outputs, which constrains the reply itself to
        the schema. The SDK's `transform_schema` closes every object
        (`additionalProperties: false`, which the API requires) and moves numeric
        bounds into descriptions; the bounds are still enforced by the
        `model_validate` below.
    """
    client = _get_anthropic_client()
    forced_tool = claude_accepts_forced_tool_choice(model)

    kwargs: Dict[str, Any] = {
        "model": model,
        "max_tokens": max_tokens or UNCAPPED_ANTHROPIC_MAX_TOKENS,
        "messages": [{"role": "user", "content": prompt}],
    }
    if forced_tool:
        kwargs["tools"] = [
            {
                "name": _STRUCTURED_TOOL_NAME,
                "description": (
                    "Return the result. This is the only way to respond; every "
                    "field of the schema must be populated."
                ),
                "input_schema": schema.model_json_schema(),
            }
        ]
        kwargs["tool_choice"] = {"type": "tool", "name": _STRUCTURED_TOOL_NAME}
    else:
        from anthropic import transform_schema  # imported lazily; optional dependency

        kwargs["output_config"] = {
            "format": {"type": "json_schema", "schema": transform_schema(schema)}
        }
    # From Opus 4.7 on, a custom temperature is a 400 — even the 0 the judges ask for.
    if claude_accepts_temperature(model):
        kwargs["temperature"] = temperature
    if system:
        kwargs["system"] = system
    if timeout:
        kwargs["timeout"] = timeout

    response = await client.messages.create(**kwargs)

    usage = getattr(response, "usage", None)
    if usage is not None:
        prompt_tokens = int(getattr(usage, "input_tokens", 0) or 0)
        completion_tokens = int(getattr(usage, "output_tokens", 0) or 0)
        # Anthropic reports input and output separately and NO total, unlike Gemini's
        # total_token_count. Compute it, or the cost dashboard reads every Claude call
        # as zero.
        _emit_usage(
            PROVIDER_ANTHROPIC,
            model,
            task,
            (prompt_tokens, completion_tokens, prompt_tokens + completion_tokens),
            scenario_session_id=scenario_session_id,
        )

    stop_reason = getattr(response, "stop_reason", None)
    for block in getattr(response, "content", None) or []:
        block_type = getattr(block, "type", None)
        if (
            forced_tool
            and block_type == "tool_use"
            and getattr(block, "name", None) == _STRUCTURED_TOOL_NAME
        ):
            return schema.model_validate(block.input)
        # Structured outputs puts the JSON in the first text block; any thinking
        # blocks come before it. A turn cut off at max_tokens holds a truncated
        # object, and a refusal holds no object at all, so neither is parsed.
        if (
            not forced_tool
            and block_type == "text"
            and stop_reason not in ("max_tokens", "refusal")
        ):
            return schema.model_validate_json(block.text)

    # Reachable when the model hits max_tokens mid-tool-call, which truncates the
    # block, or mid-object under structured outputs; or when it declines.
    logger.error(
        "Anthropic returned no usable structured output (stop_reason=%s)", stop_reason
    )
    raise LLMInvocationFailedException(
        f"Claude returned no structured output (stop_reason={stop_reason})."
    )


async def _generate_gemini(
    *,
    schema: Type[TSchema],
    prompt: str,
    model: str,
    temperature: float,
    system: Optional[str],
    max_tokens: Optional[int],
    task: Optional[str],
    scenario_session_id: Optional[str] = None,
    reasoning_effort: Optional[str] = None,  # OpenAI reasoning models only
    timeout: Optional[float] = None,
    thinking_level: Optional[str] = None,
) -> TSchema:
    """
    Structured output from Gemini via `response_schema`, as the analytics agent does.
    """
    from google.genai import types  # imported lazily; optional dependency

    client = _get_gemini_client()

    config_kwargs: Dict[str, Any] = {
        "response_mime_type": "application/json",
        "response_schema": schema,
    }
    # Gemini 3+ deprecated custom sampling; a caller's temperature (even the 0 a
    # judge asks for) is dropped rather than sent to a model that ignores or 400s it.
    if not is_gemini_3_or_later(model):
        config_kwargs["temperature"] = temperature
    # Omitted entirely when the caller passes None, rather than substituted with
    # a default. A judge emits one element per conversational turn, so a cap
    # sized for a chat reply truncates the array mid-object on a long session —
    # which surfaces as a schema validation failure, not as "too long".
    if max_tokens:
        config_kwargs["max_output_tokens"] = max_tokens
    if system:
        config_kwargs["system_instruction"] = system
    if timeout:
        config_kwargs["http_options"] = types.HttpOptions(timeout=int(timeout * 1000))
    # Gemini 2.5 takes a budget instead and rejects a level, so it is left alone.
    if thinking_level and is_gemini_3_or_later(model):
        config_kwargs["thinking_config"] = types.ThinkingConfig(
            thinking_level=thinking_level
        )

    response = await client.aio.models.generate_content(
        model=model,
        contents=prompt,
        config=types.GenerateContentConfig(**config_kwargs),
    )

    um = getattr(response, "usage_metadata", None)
    if um is not None:
        prompt_tokens = int(getattr(um, "prompt_token_count", 0) or 0)
        candidates_tokens = int(getattr(um, "candidates_token_count", 0) or 0)
        # Thinking is billed at the OUTPUT rate but reported apart from the
        # answer, so `candidates_token_count` alone undercounts every call that
        # thinks — and the 2.5 series thinks by default. It is folded into
        # completion here, and the split travels in metadata so the thinking
        # share stays visible rather than merely priced.
        thoughts_tokens = int(getattr(um, "thoughts_token_count", 0) or 0)
        completion_tokens = candidates_tokens + thoughts_tokens
        # total_token_count already includes thoughts, so it is used as given.
        total_tokens = int(getattr(um, "total_token_count", 0) or 0) or (
            prompt_tokens + completion_tokens
        )
        _emit_usage(
            PROVIDER_GEMINI,
            model,
            task,
            (prompt_tokens, completion_tokens, total_tokens),
            # Part of prompt_token_count, not in addition to it.
            cached_tokens=_count(getattr(um, "cached_content_token_count", None)),
            metadata={
                "thoughts_tokens": thoughts_tokens,
                "candidates_tokens": candidates_tokens,
            },
            scenario_session_id=scenario_session_id,
        )

    parsed = getattr(response, "parsed", None)
    if parsed is None:
        logger.error("Gemini returned no parsable structured output")
        raise LLMInvocationFailedException("Gemini returned no structured output.")
    # `parsed` is already an instance of `schema`, but revalidate so both providers are
    # guaranteed to have gone through the same validation before anything downstream
    # trusts the shape.
    return schema.model_validate(
        parsed if isinstance(parsed, dict) else parsed.model_dump()
    )


#: How many times the OpenAI SDK may retry one request; None = its default (2).
#: Chunk H1: 0 inside an agent run and the crisis check, whose callers give each
#: call exactly the time that is left. The SDK's own retries stretched a 10.7 s
#: timeout to 33 s, past the run's cap.
SDK_RETRIES: ContextVar[Optional[int]] = ContextVar("llm_sdk_retries", default=None)


async def _streamed(
    client: Any,
    kwargs: Dict[str, Any],
    sink: Callable[[str], None],
    task: Optional[str],
    started: float,
) -> Any:
    """One OpenAI call, streamed (chunk H1): the reply text to `sink` as it comes,
    and a response shaped like the non-streamed one, usage included."""
    stream = await client.chat.completions.create(
        **kwargs, stream=True, stream_options={"include_usage": True}
    )
    answer = AnswerStream(sink)
    parts: list[str] = []
    usage = None
    finish = None
    first = False
    served_by = None
    async for chunk in stream:
        # OpenRouter names the provider that served the call on every chunk.
        served_by = getattr(chunk, "provider", None) or served_by
        if getattr(chunk, "usage", None):
            usage = chunk.usage
        for choice in getattr(chunk, "choices", None) or []:
            delta = getattr(getattr(choice, "delta", None), "content", None)
            if delta:
                if not first:
                    first = True
                    stages.stage(
                        "model_first_content",
                        task=task,
                        ttft_ms=int((time.monotonic() - started) * 1000),
                    )
                parts.append(delta)
                answer.feed(delta)
            if getattr(choice, "finish_reason", None):
                finish = choice.finish_reason
    message = SimpleNamespace(content="".join(parts))
    return SimpleNamespace(
        usage=usage,
        choices=[SimpleNamespace(message=message, finish_reason=finish)],
        provider=served_by,
    )


#: Where a structured call's reply text goes as it arrives (chunk H1 Part C). Set by
#: the agent step; when set, an OpenAI call streams, and the top-level `answer`
#: string of a step whose `action` is "reply" is passed on piece by piece. The
#: parsed result is the same as without it.
STREAM_ANSWER: ContextVar[Optional[Callable[[str], None]]] = ContextVar(
    "llm_stream_answer", default=None
)

_ACTION = re.compile(r'"action"\s*:\s*"([^"\\]*)"')
_ANSWER = re.compile(r'"answer"\s*:\s*"')
_ESCAPES = {
    "n": "\n",
    "t": "\t",
    "r": "",
    '"': '"',
    "\\": "\\",
    "/": "/",
    "b": "",
    "f": "",
}


class AnswerStream:
    """Reads a step's JSON as it streams and passes on its `answer` string, decoded,
    once its `action` is "reply". Keys come in the schema's order (`action` first,
    `answer` after the tool inputs), so the decision is known before the text."""

    def __init__(self, sink: Callable[[str], None]) -> None:
        self.sink = sink
        self.buf = ""
        self.pos: Optional[int] = None
        self.off = False
        self.done = False

    def feed(self, text: str) -> None:
        if self.off or self.done:
            return
        self.buf += text
        if self.pos is None:
            action = _ACTION.search(self.buf)
            if not action:
                return
            if action.group(1) != "reply":
                self.off = True
                return
            answer = _ANSWER.search(self.buf, action.end())
            if not answer:
                return
            self.pos = answer.end()
        out = []
        i, buf = self.pos, self.buf
        while i < len(buf):
            char = buf[i]
            if char == "\\":
                if i + 1 >= len(buf):
                    break
                nxt = buf[i + 1]
                if nxt == "u":
                    if i + 6 > len(buf):
                        break
                    try:
                        out.append(chr(int(buf[i + 2 : i + 6], 16)))
                    except ValueError:
                        pass
                    i += 6
                    continue
                out.append(_ESCAPES.get(nxt, nxt))
                i += 2
                continue
            if char == '"':
                self.done = True
                i += 1
                break
            out.append(char)
            i += 1
        self.pos = i
        if out:
            piece = "".join(out)
            try:
                piece = piece.encode("utf-16", "surrogatepass").decode("utf-16")
            except UnicodeError:
                piece = piece.encode("utf-8", "ignore").decode("utf-8", "ignore")
            try:
                self.sink(piece)
            except Exception:  # noqa: BLE001 — a listener never fails the call
                self.off = True


@functools.lru_cache(maxsize=256)
def _strict_schema_of(schema: Type[BaseModel]) -> Dict[str, Any]:
    """The strict form of a job's schema, worked out once per schema class."""
    return strict_json_schema(schema.model_json_schema())


async def _generate_openai(
    *,
    schema: Type[TSchema],
    prompt: str,
    model: str,
    temperature: float,
    system: Optional[str],
    max_tokens: Optional[int],
    task: Optional[str],
    scenario_session_id: Optional[str] = None,
    reasoning_effort: Optional[str] = None,
    timeout: Optional[float] = None,
) -> TSchema:
    """
    Structured output from OpenAI via a json_schema response format.

    The third distinct mechanism in this module, which is the reason the module
    exists: Gemini takes a `response_schema`, Anthropic a forced tool or
    `output_config.format` depending on the model, and OpenAI takes a JSON Schema
    on `response_format`. None of the three
    translates to the others, and a caller should not have to know which one ran.

    RO1 A (M12-2): the schema is sent in strict mode, in its strict form
    (`strict_json_schema`: every property required, optional ones nullable,
    `additionalProperties: false`), on the direct path and through OpenRouter
    alike. Through OpenRouter, OpenAI's and Azure's providers refused the old
    non-strict schema with a 400 on the whole call (observed on the bench; why is
    not in OpenRouter's docs), while the direct path accepted it. The nulls it
    allows are dropped (`restore_nulls`) before the same `schema.model_validate`
    every provider goes through, so a field's default applies as before.
    """
    route = _ROUTE.get()
    routed = route is not None and route.route == model_router.ROUTE_OPENROUTER
    client = _get_openrouter_client(route) if routed else _get_openai_client()
    retries = SDK_RETRIES.get()
    if retries is not None:
        client = client.with_options(max_retries=retries)

    messages: list[Dict[str, Any]] = []
    if system:
        messages.append({"role": "system", "content": system})
    messages.append({"role": "user", "content": prompt})

    kwargs: Dict[str, Any] = {
        # MESH1: OpenRouter's id when routed; every per-model rule below still
        # reads `model`, our spelling.
        "model": route.openrouter_model if routed else model,
        "messages": messages,
        "response_format": {
            "type": "json_schema",
            "json_schema": {
                "name": _STRUCTURED_TOOL_NAME,
                "schema": _strict_schema_of(schema),
                "strict": True,
            },
        },
    }
    if max_tokens:
        # max_completion_tokens, not max_tokens: the reasoning family rejects
        # the older name outright.
        kwargs["max_completion_tokens"] = max_tokens
    # The reasoning family accepts only the default temperature, and passing one
    # is a 400 rather than something it ignores.
    reasoning = bool(REASONING_MODEL.match(model.strip().lower()))
    if temperature and not reasoning:
        kwargs["temperature"] = temperature
    # Only the reasoning family takes it; anything else would reject the field.
    if reasoning_effort and reasoning:
        kwargs["reasoning_effort"] = effort_for_model(model, reasoning_effort)
    if timeout:
        kwargs["timeout"] = timeout
    if routed:
        # The privacy level's provider rules. OpenRouter may try another provider
        # for the same model, but only one that meets them.
        # FX20 B3 (T20-1): `require_parameters`, or OpenRouter may serve the call
        # from a provider that ignores `response_format`; the model then writes free
        # JSON (two objects back to back: "trailing characters") and the strict
        # schema never applied. Only providers that honour it are tried.
        kwargs["extra_body"] = {
            "provider": {
                **(route.provider_prefs or {}),
                "allow_fallbacks": True,
                "require_parameters": True,
            }
        }

    # Chunk H1: one stage line per model request inside an agent run (no-op
    # elsewhere). Not streamed, so its first token arrives with the whole response.
    stages.stage(
        "model_request_start",
        task=task,
        model=model,
        timeout_s=timeout or 0.0,
        effort=kwargs.get("reasoning_effort") or "-",
    )
    request_started = time.monotonic()
    sink = STREAM_ANSWER.get()
    try:
        if sink is None:
            response = await client.chat.completions.create(**kwargs)
        else:
            response = await _streamed(client, kwargs, sink, task, request_started)
    except BaseException as error:
        stages.stage(
            "model_request_end",
            task=task,
            ok=False,
            error=type(error).__name__,
            dur_ms=int((time.monotonic() - request_started) * 1000),
        )
        raise

    usage = getattr(response, "usage", None)
    served = _SERVED.get()
    if routed and served is not None:
        served["provider_served"] = getattr(response, "provider", None)
        cost = getattr(usage, "cost", None) if usage is not None else None
        if isinstance(cost, (int, float)) and not isinstance(cost, bool):
            served["cost_usd"] = float(cost)
    stages.stage(
        "model_request_end",
        task=task,
        ok=True,
        dur_ms=int((time.monotonic() - request_started) * 1000),
        in_tokens=int(getattr(usage, "prompt_tokens", 0) or 0) if usage else -1,
        out_tokens=int(getattr(usage, "completion_tokens", 0) or 0) if usage else -1,
        reasoning_tokens=(
            _count(
                getattr(
                    getattr(usage, "completion_tokens_details", None),
                    "reasoning_tokens",
                    None,
                )
            )
            if usage
            else -1
        ),
    )
    if usage is not None:
        prompt_tokens = int(getattr(usage, "prompt_tokens", 0) or 0)
        # Already includes reasoning tokens — unlike Gemini, OpenAI counts them
        # inside completion_tokens, so they are NOT added again here.
        completion_tokens = int(getattr(usage, "completion_tokens", 0) or 0)
        total_tokens = int(getattr(usage, "total_tokens", 0) or 0) or (
            prompt_tokens + completion_tokens
        )
        prompt_details = getattr(usage, "prompt_tokens_details", None)
        completion_details = getattr(usage, "completion_tokens_details", None)
        reasoning_tokens = _count(getattr(completion_details, "reasoning_tokens", None))
        _emit_usage(
            PROVIDER_OPENAI,
            model,
            task,
            (prompt_tokens, completion_tokens, total_tokens),
            # Part of prompt_tokens, not in addition to it.
            cached_tokens=_count(getattr(prompt_details, "cached_tokens", None)),
            # Informational only: the breakdown of a completion count that
            # already contains it. Omitted when zero, which is every
            # non-reasoning model.
            metadata=(
                {"reasoning_tokens": reasoning_tokens} if reasoning_tokens else None
            ),
            scenario_session_id=scenario_session_id,
        )

    choices = getattr(response, "choices", None) or []
    content = (
        getattr(getattr(choices[0], "message", None), "content", None)
        if choices
        else None
    )
    if not content:
        # Reachable when the completion hits its token cap mid-object, which
        # returns a truncated string rather than an error.
        finish_reason = getattr(choices[0], "finish_reason", None) if choices else None
        logger.error(
            "OpenAI returned no usable content (finish_reason=%s)", finish_reason
        )
        raise LLMInvocationFailedException(
            f"OpenAI returned no structured output (finish_reason={finish_reason})."
        )

    try:
        parsed = json.loads(content)
    except ValueError:
        # Not JSON at all: the same validation error as before.
        return schema.model_validate_json(content)
    return schema.model_validate(restore_nulls(parsed, schema.model_json_schema()))


def _fallback_after_failure(
    failed_provider: str, *, never_fallback: bool
) -> Optional[Tuple[str, str]]:
    """
    Where to retry after a provider failed, or None when retrying is wrong.

    None means: the caller opted out, the provider that failed IS the fallback
    (retrying it would fail again for the same reason), or the fallback holds no
    key here — in which case a second attempt fails for a second, more
    confusing reason.
    """
    if never_fallback:
        return None
    if failed_provider == FALLBACK_PROVIDER:
        return None
    if not _is_configured(FALLBACK_PROVIDER):
        return None
    return FALLBACK_PROVIDER, _resolve_model(FALLBACK_PROVIDER, None)


async def generate_structured(
    *,
    schema: Type[TSchema],
    prompt: str,
    task: Optional[str] = None,
    scenario_session_id: Optional[str] = None,
    provider: Optional[str] = None,
    model: Optional[str] = None,
    temperature: float = 0.0,
    system: Optional[str] = None,
    max_tokens: Optional[int] = DEFAULT_MAX_TOKENS,
    never_fallback: bool = False,
    reasoning_effort: Optional[str] = None,
    timeout: Optional[float] = None,
    thinking_level: Optional[str] = None,
) -> Tuple[TSchema, Dict[str, Any]]:
    """
    Generate a validated instance of `schema` from whichever provider is selected.

    Parameters:
        schema: Pydantic model the output must conform to.
        prompt: The user-role prompt content.
        task: LLMTask value for cost accounting. Omit to skip emission.
        scenario_session_id: The scenario session this call's cost belongs
            to, carried onto its llm_usage row. Optional and attribution
            only — it never changes the call. The judges pass it through
            from ally-be; a call with no session (the WhatsApp bot, the
            analytics agent) leaves it None.
        provider: 'anthropic' | 'gemini' (aliases accepted). None resolves from
            `model`, then the configured default.
        model: Explicit model id. Honoured only when it belongs to the resolved
            provider.
        temperature: Sampling temperature. Defaults to 0 — for a grounded answer
            over fixed passages, the same question should not produce a materially
            different answer minute to minute, or an admin comparing two
            conversation-log entries cannot tell a corpus change from a sampling
            wobble.
        system: Optional system instruction.
        max_tokens: Output cap, or None for no explicit cap. None is for output
            whose length is a property of the input rather than a choice — a
            judge emits one element per conversational turn, so a cap sized for
            a chat reply truncates the array mid-object and surfaces as a schema
            validation failure rather than as "too long". Anthropic has no way
            to express it and gets UNCAPPED_ANTHROPIC_MAX_TOKENS instead.

        reasoning_effort: OpenAI reasoning models (gpt-5, o-series) only:
            `minimal` / `low` / `medium` / `high`. Ignored for every other
            model and provider. None sends nothing (the provider default).
        timeout: Seconds this call may take, across the provider fallback too: the
            retry gets only what the first attempt left (at least one second). For
            a caller with a hard deadline, such as an agent run. None leaves the
            SDK's own timeout, as before.
        thinking_level: Gemini 3+ only: `low` caps how long it thinks (billed as
            output). Ignored for every other model. None sends nothing.
        never_fallback: Refuse to run anywhere but the selected provider —
            neither substituting for a missing key nor retrying elsewhere after
            a failure; the call fails instead. For a call whose whole point is
            exercising ONE named model, where a substitute would make the result
            a lie rather than a degradation. The quality judges set it: their
            rows are pinned to a judge model downstream, so a substitute's
            judgment is not comparable and the session gets judged again on the
            pinned model anyway — paying for it twice.

    Returns:
        (parsed, meta) where meta is {"provider", "model", "fell_back_from"}
        describing what ACTUALLY ran, so a fallback or an admin model change stays
        traceable. Callers that STORE the model — the judges write it to
        `judgeModel`, which is part of a judgment row's uniqueness key — must
        record `meta["model"]` and not their own setting, or a fallback lands
        mislabelled and silently pollutes a pinned series.

    Raises:
        LLMInvocationFailedException: If no provider is configured, the SDK is
            missing, or the provider returned nothing usable.
    """
    resolved_provider, resolved_model, fell_back_from = resolve_target(
        provider, model, never_fallback=never_fallback
    )

    # MESH1: a Good Bots call goes through the model router. None (router off, no
    # ticket, not switched on, not a Good Bots job) is today's path, unchanged.
    job = model_router.job_for_task(task)
    if job is not None and model_router.current_ticket() is not None:
        # ally-be routes this request: make sure the key set on the screen is known.
        # Cached for 5 minutes; a failure keeps the last key, so today's path stays.
        await openrouter_key.refresh()
        ticket = model_router.current_ticket()
        if ticket is not None and ticket.key_ref:
            # MESH2: the paying account's own key, by reference (never in the ticket).
            await openrouter_key.refresh_own(ticket.key_ref)
    decision = (
        model_router.decide(
            task,
            resolved_model,
            explicit=bool(model),
            can_go_direct=_can_go_direct,
            fallback_model=settings.KNOWLEDGE_AGENT.FALLBACK_MODEL,
        )
        if job is not None
        else None
    )
    bench = _bench_route(task)
    if bench is not None:
        # The bench pays with the env key: no fetch of the key set on the screen.
        decision = bench
    if decision is not None and decision.route == model_router.ROUTE_EMERGENCY_DIRECT:
        vendor = model_router.direct_vendor_for(decision.model)
        if vendor and _is_configured(vendor):
            resolved_provider, resolved_model = vendor, decision.model
    routed = decision is not None and decision.route == model_router.ROUTE_OPENROUTER
    requested_model = decision.model if decision is not None else resolved_model

    meta: Dict[str, Any] = {
        "provider": "openrouter" if routed else resolved_provider,
        "model": requested_model if routed else resolved_model,
        "fell_back_from": fell_back_from,
    }
    if decision is not None:
        meta["route"] = decision.route
    # The debrief's Agent logs: the exact message and the full reply, only
    # when a caller opened a capture (app/core/llm/capture.py).
    captured = call_started(
        prompt=prompt,
        system=system,
        task=task,
        provider=meta["provider"],
        model=meta["model"],
    )

    deadline = time.monotonic() + timeout if timeout else None

    async def attempt(
        prov: str,
        mdl: str,
        route: Optional[model_router.RouteDecision] = None,
        *,
        log_route: Optional[str] = None,
        fallback_used: bool = False,
    ) -> TSchema:
        left = max(deadline - time.monotonic(), 1.0) if deadline else None
        route_token = _ROUTE.set(route)
        # MESH2: one id per logged attempt, on the call log and the usage row alike.
        served: Dict[str, Any] = (
            {"model_call_id": str(uuid.uuid4())} if job is not None else {}
        )
        served_token = _SERVED.set(served)
        started = time.monotonic()
        call_log = None
        if job is not None:
            call_log = dict(
                job=job,
                decision=decision,
                route=log_route
                or (route.route if route is not None else None)
                or (decision.route if decision is not None else None)
                or model_router.ROUTE_DIRECT,
                model_requested=requested_model,
                provider=prov,
                model=mdl,
                served=served,
                started=started,
                # FX20 B4: the length sent, for a failed call's estimate. Never text.
                sent_chars=len(prompt or "") + len(system or ""),
                fallback_used=fallback_used
                or (
                    route is None and (prov, mdl) != (resolved_provider, resolved_model)
                ),
            )
        try:
            result = await _GENERATORS[prov](
                schema=schema,
                prompt=prompt,
                model=mdl,
                temperature=temperature,
                system=system,
                max_tokens=max_tokens,
                task=task,
                scenario_session_id=scenario_session_id,
                reasoning_effort=reasoning_effort,
                timeout=left,
                # Only Gemini has this knob; the other generators never see it.
                **(
                    {"thinking_level": thinking_level}
                    if thinking_level and prov == PROVIDER_GEMINI
                    else {}
                ),
            )
        except BaseException as error:
            refused = _own_key_refused(route, error)
            if call_log is not None:
                _log_model_call(
                    **call_log,
                    ok=False,
                    error=error,
                    error_code=OwnKeyRefusedException.CODE if refused else None,
                )
            if refused and not isinstance(error, OwnKeyRefusedException):
                # Never retried, never on Ally's key: the turn is out of credits.
                raise OwnKeyRefusedException() from error
            raise
        finally:
            _ROUTE.reset(route_token)
            _SERVED.reset(served_token)
        if call_log is not None:
            _log_model_call(**call_log, ok=True)
        return result

    if routed:
        parsed = await _generate_routed(
            attempt,
            decision,
            job,
            captured,
            meta,
            never_fallback=never_fallback,
            today=(resolved_provider, resolved_model),
        )
        if captured is not None:
            captured["reply"] = reply_of(parsed)
        return parsed, meta

    try:
        parsed = await _attempt_recorded(
            attempt, resolved_provider, resolved_model, captured
        )
    except Exception as e:
        # `resolve_target` only falls back when a key is ABSENT. An expired key
        # is present, so it passes that check and fails here instead — which is
        # exactly the incident this module was changed for. One retry on the
        # fallback provider turns a dead credential into degraded quality.
        retry = _fallback_after_failure(
            resolved_provider, never_fallback=never_fallback
        )
        if retry is None or not _is_retryable_provider_failure(e):
            # Includes schema validation failures: a response that does not fit the
            # schema is a failed call, not something to coerce into a
            # half-populated object and pass downstream.
            logger.exception(
                "Structured generation failed on %s/%s: %s",
                resolved_provider,
                resolved_model,
                type(e).__name__,
            )
            if isinstance(e, LLMInvocationFailedException):
                raise
            raise LLMInvocationFailedException(
                f"{resolved_provider} failed to produce a valid response."
            ) from e

        logger.warning(
            "%s/%s failed (%s: %s); retrying on %s/%s. The answer will be "
            "generated by a different model than requested.",
            resolved_provider,
            resolved_model,
            type(e).__name__,
            redact_keys(str(e)),
            retry[0],
            retry[1],
        )
        if captured is not None:
            captured["fell_back_from"] = resolved_model
            captured["provider"], captured["model"] = retry
            captured["error"] = None
        parsed = await _attempt_recorded(attempt, retry[0], retry[1], captured)
        meta["provider"], meta["model"] = retry
        meta["fell_back_from"] = resolved_provider

    if captured is not None:
        captured["reply"] = reply_of(parsed)
    return parsed, meta


def _fallback_usable(model: str) -> bool:
    ticket = model_router.current_ticket()
    if ticket is None:
        return True
    name = model_router.to_openrouter_model(model)
    if name in ticket.expired:
        return False
    return not (
        ticket.privacy == model_router.PRIVACY_STRICT and name in ticket.no_strict
    )


def _can_go_direct(model: str) -> bool:
    """Whether this service can reach a model at its vendor with Ally's own key."""
    vendor = model_router.direct_vendor_for(model)
    return vendor is not None and _is_configured(vendor)


async def _generate_routed(
    attempt,
    decision: model_router.RouteDecision,
    job: model_router.RouterJob,
    captured,
    meta: Dict[str, Any],
    *,
    never_fallback: bool,
    today: Optional[Tuple[str, str]] = None,
):
    """MESH1: a call through OpenRouter at the bot's privacy level.

    Crisis jobs are hedged: if OpenRouter has not answered within the job's hedge
    time, or fails, the same model is asked at its vendor directly (Ally's key)
    and the first good answer wins. Safety comes before the privacy level here
    (Shehbaz, 14 Dec 2026), and each such call is logged `crisis_direct_fallback`.
    The crisis check's own budget and the keyword backstop in ally-be are
    untouched.

    Any other job (FX20 B1, T20-1): on an error, a timeout or output that doesn't
    fit, one retry on its fallback model through OpenRouter at the same privacy
    level when the provider was unusable; then, if that is not possible or fails
    too, the call goes **direct with today's default** (what it runs with the
    router off), logged `direct` with `fallback_used`, so the person gets an
    answer. Before, a 400 ("grammar too large") or bad JSON was not "retryable",
    and nothing ever went direct: every routed booking turn failed. Never after a
    refused own key, never on a bot's own-key route (Ally's key would pay), never
    for a `never_fallback` job or call.
    """

    def run(route, **kwargs):
        return lambda prov, mdl: attempt(prov, mdl, route, **kwargs)

    vendor = model_router.direct_vendor_for(decision.model)
    if job.crisis and vendor is not None and _is_configured(vendor):
        try:
            parsed, direct_won = await _crisis_hedged(
                lambda: _attempt_recorded(
                    run(decision), PROVIDER_OPENAI, decision.model, captured
                ),
                lambda: _attempt_recorded(
                    run(
                        None,
                        log_route=model_router.ROUTE_CRISIS_DIRECT_FALLBACK,
                        fallback_used=True,
                    ),
                    vendor,
                    decision.model,
                    captured,
                ),
                (job.direct_hedge_after_ms or 0) / 1000,
            )
        except Exception as e:
            logger.exception(
                "Crisis check failed on OpenRouter and direct (%s)", type(e).__name__
            )
            if isinstance(e, LLMInvocationFailedException):
                raise
            raise LLMInvocationFailedException(
                "The crisis check failed on OpenRouter and on its vendor."
            ) from e
        if direct_won:
            logger.warning(
                "[ROUTER-CRISIS-DIRECT] %s answered by %s directly", job.id, vendor
            )
            meta.update(
                provider=vendor,
                fell_back_from="openrouter",
                route=model_router.ROUTE_CRISIS_DIRECT_FALLBACK,
            )
        return parsed

    try:
        return await _routed_with_retry(
            run, decision, job, captured, meta, never_fallback=never_fallback
        )
    except OwnKeyRefusedException:
        raise
    except Exception as e:
        direct = _direct_fallback_target(decision, job, today, never_fallback)
        if direct is None:
            raise
        logger.warning(
            "[ROUTER-DIRECT-FALLBACK] %s: OpenRouter failed (%s); answering on %s/%s",
            job.id,
            _model_call_error_code(e.__cause__ or e),
            direct[0],
            direct[1],
        )
        if captured is not None:
            captured["fell_back_from"] = decision.model
            captured["provider"], captured["model"] = direct
            captured["error"] = None
        parsed = await _attempt_recorded(
            run(None, log_route=model_router.ROUTE_DIRECT, fallback_used=True),
            direct[0],
            direct[1],
            captured,
        )
        meta.update(
            provider=direct[0],
            model=direct[1],
            fell_back_from="openrouter",
            route=model_router.ROUTE_DIRECT,
        )
        return parsed


def _direct_fallback_target(
    decision: model_router.RouteDecision,
    job: model_router.RouterJob,
    today: Optional[Tuple[str, str]],
    never_fallback: bool,
) -> Optional[Tuple[str, str]]:
    """FX20 B1: where a failed routed call goes direct: today's default, if this
    service has its key. None when it may not: a `never_fallback` call or job, a
    bot's own-key route (Ally's key would pay), or no direct key."""
    if never_fallback or job.never_fallback or today is None:
        return None
    # A bot paying with its own OpenRouter key: a direct call would bill Ally's.
    if decision.key_source == model_router.KEY_SOURCE_OWN:
        return None
    provider, model = today
    if not provider or not model or not _is_configured(provider):
        return None
    return provider, model


async def _routed_with_retry(
    run,
    decision: model_router.RouteDecision,
    job: model_router.RouterJob,
    captured,
    meta: Dict[str, Any],
    *,
    never_fallback: bool,
):
    """The routed call and its one OpenRouter retry (MESH1), unchanged."""
    try:
        return await _attempt_recorded(
            run(decision), PROVIDER_OPENAI, decision.model, captured
        )
    except OwnKeyRefusedException:
        raise
    except Exception as e:
        # The router table's fallback (set per job at Stop 2), else this service's
        # fallback model. None, or the same model, means no retry: asking OpenRouter
        # again for the model it just failed on cannot help.
        fallback_model = job.fallback_model or settings.KNOWLEDGE_AGENT.FALLBACK_MODEL
        if (
            never_fallback
            or job.never_fallback
            or not fallback_model
            or fallback_model == decision.model
            # Never retry on a model the daily check found unavailable.
            or not _fallback_usable(fallback_model)
            or not _is_retryable_provider_failure(e)
        ):
            logger.exception(
                "Structured generation failed on openrouter/%s: %s",
                decision.model,
                type(e).__name__,
            )
            if isinstance(e, LLMInvocationFailedException):
                raise
            raise LLMInvocationFailedException(
                "openrouter failed to produce a valid response."
            ) from e
        logger.warning(
            "[ROUTER-FALLBACK] %s: %s failed on OpenRouter (%s); retrying on %s at %s",
            job.id,
            decision.model,
            _model_call_error_code(e),
            fallback_model,
            decision.privacy,
        )
        retry = dataclasses.replace(
            decision,
            model=fallback_model,
            openrouter_model=model_router.to_openrouter_model(fallback_model),
            own_model=False,
        )
        if captured is not None:
            captured["fell_back_from"] = decision.model
            captured["model"] = fallback_model
            captured["error"] = None
        parsed = await _attempt_recorded(
            run(retry, fallback_used=True), PROVIDER_OPENAI, fallback_model, captured
        )
        meta.update(model=fallback_model, fell_back_from="openrouter")
        return parsed


async def _crisis_hedged(run_routed, run_direct, hedge_after_s: float):
    """Run `run_routed`; start `run_direct` once it is slow or has failed; the first
    good answer wins and the other is cancelled. Returns (result, direct_won)."""
    routed = asyncio.ensure_future(run_routed())
    try:
        done, _ = await asyncio.wait({routed}, timeout=max(hedge_after_s, 0.0))
    except BaseException:
        routed.cancel()
        raise
    if routed in done and routed.exception() is None:
        return routed.result(), False

    direct = asyncio.ensure_future(run_direct())
    errors: list[BaseException] = []
    pending = {direct}
    if routed.done():
        errors.append(routed.exception())
    else:
        pending.add(routed)
    try:
        while pending:
            done, pending = await asyncio.wait(
                pending, return_when=asyncio.FIRST_COMPLETED
            )
            for task in done:
                if task.exception() is None:
                    for other in pending:
                        other.cancel()
                    # Let the loser finish cancelling, so its call-log row is
                    # written and nothing is left running behind the answer.
                    await asyncio.gather(*pending, return_exceptions=True)
                    return task.result(), task is direct
                errors.append(task.exception())
    except BaseException:
        for task in (routed, direct):
            task.cancel()
        raise
    raise errors[-1]


def _model_call_error_code(error: BaseException) -> str:
    """A short code for a failed call, never its message: a provider's error text
    can echo the prompt back, and the call log never holds text."""
    if isinstance(error, asyncio.CancelledError):
        return "cancelled"
    status = next(
        (
            candidate
            for candidate in (
                getattr(error, "status_code", None),
                getattr(error, "code", None),
                getattr(error, "status", None),
                getattr(getattr(error, "response", None), "status_code", None),
            )
            if isinstance(candidate, int) and not isinstance(candidate, bool)
        ),
        None,
    )
    if status == 503:
        return "503_no_provider"
    if status is not None:
        return str(status)
    name = type(error).__name__
    if "Timeout" in name or isinstance(error, TimeoutError):
        return "timeout"
    if "Connection" in name:
        return "connection"
    return name[:40] or "error"


def _own_key_refused(
    route: Optional[model_router.RouteDecision], error: BaseException
) -> bool:
    """MESH2: OpenRouter refused the builder's own key (401 bad, 402 no credit,
    403 blocked), or there was no own key to use."""
    if isinstance(error, OwnKeyRefusedException):
        return True
    if route is None or route.key_source != model_router.KEY_SOURCE_OWN:
        return False
    status = next(
        (
            candidate
            for candidate in (
                getattr(error, "status_code", None),
                getattr(error, "status", None),
                getattr(getattr(error, "response", None), "status_code", None),
            )
            if isinstance(candidate, int) and not isinstance(candidate, bool)
        ),
        None,
    )
    return status in (401, 402, 403)


def _bench_run_id() -> Optional[str]:
    """The test bench run this call belongs to, when a bench ticket came with it."""
    ticket = model_router.current_ticket()
    return ticket.bench_run if ticket is not None and ticket.bench else None


def _log_model_call(
    *,
    job: model_router.RouterJob,
    decision: Optional[model_router.RouteDecision],
    route: str,
    model_requested: str,
    provider: str,
    model: str,
    served: Dict[str, Any],
    started: float,
    fallback_used: bool,
    ok: bool,
    error: Optional[BaseException] = None,
    error_code: Optional[str] = None,
    sent_chars: int = 0,
) -> None:
    """MESH1: one call-log row for one attempt. Ids, counts and codes only."""
    try:
        from app.core.llm_usage.emitter import emit_model_call

        routed = route == model_router.ROUTE_OPENROUTER
        emit_model_call(
            {
                "job": job.id,
                "kind": job.kind,
                "route": route,
                "privacy_level": decision.privacy if decision is not None else None,
                "model_requested": model_requested,
                "model_served": model,
                "provider_served": served.get("provider_served")
                or ("openrouter" if routed else provider),
                "own_model": bool(
                    decision is not None
                    and decision.own_model
                    and model == decision.model
                ),
                "own_model_overridden": (
                    decision.own_model_overridden if decision is not None else None
                ),
                "input_tokens": served.get("input_tokens"),
                # FX20 B4: a failed or cancelled call reports no tokens, but the vendor
                # may bill what was sent: about four characters a token, marked as an
                # estimate (ally-be prices it as input, cost_source 'estimated').
                "estimated_input_tokens": (
                    None
                    if ok or served.get("input_tokens") or not sent_chars
                    else -(-sent_chars // 4)
                ),
                "output_tokens": served.get("output_tokens"),
                "cached_tokens": served.get("cached_tokens"),
                "reasoning_tokens": served.get("reasoning_tokens"),
                "cost_usd": served.get("cost_usd"),
                "latency_ms": int((time.monotonic() - started) * 1000),
                "ok": ok,
                "error_code": (
                    None
                    if ok or error is None
                    else error_code or _model_call_error_code(error)
                ),
                # MESH2: the attempt's id (also on its usage row) and whose key paid.
                "id": served.get("model_call_id"),
                "key_source": (
                    decision.key_source if routed and decision is not None else None
                ),
                "fallback_used": fallback_used,
                "router_version": model_router.router_version(),
                "bot_language": decision.language if decision is not None else None,
                "template_type": decision.template if decision is not None else None,
                "bench_run_id": _bench_run_id(),
                # RO1 H: the recipe part the call belongs to (None when none owns it).
                "part": model_router.call_part(job.id),
            }
        )
    except Exception:  # noqa: BLE001 — the log never fails a call
        logger.debug("model call log skipped", exc_info=True)


async def _attempt_recorded(attempt, provider: str, model: str, captured):
    """One provider attempt; a failure is noted on the capture, then raised."""
    try:
        return await attempt(provider, model)
    except Exception as e:
        if captured is not None:
            captured["error"] = redact_keys(
                f"{provider}/{model}: {type(e).__name__}: {e}"
            )[:1000]
        raise


_GENERATORS = {
    PROVIDER_ANTHROPIC: _generate_anthropic,
    PROVIDER_GEMINI: _generate_gemini,
    PROVIDER_OPENAI: _generate_openai,
}


def reset_clients() -> None:
    """Drop the cached SDK clients. For tests; not used on the request path."""
    global _anthropic_client, _gemini_client, _openai_client, _openrouter_client
    _anthropic_client = None
    _gemini_client = None
    _openai_client = None
    _openrouter_client = None
    _own_clients.clear()
