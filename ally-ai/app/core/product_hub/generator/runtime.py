"""What one generator run carries: its guard, models, embedder, gateway and the
tool results it has seen.

- **Run guard** (`RunGuard`, shared with the Strategy Agent and the interview): every
  model call reserves its worst case against the run cap before it starts, is priced
  from the run's prices and writes one `llm_usage` row (task `product_hub_generator`,
  metadata `aiTaskId` = the role's registry row). Once the next call could pass the
  cap it never starts. No LangSmith: the runner disables tracing.
- **Embeddings** go through the same guard (`embed`): reserved, priced and booked.
- **Google models only** (owner, 12-10): every default role names a Gemini model, and
  `build_run` drops any role model that is not a Gemini one, whatever ally-be sent.
"""

from __future__ import annotations

import asyncio
import math
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional, Protocol, Set

from langgraph.errors import NodeError
from langgraph.types import Command, RetryPolicy, default_retry_on

from app.core.llm.dispatch import PROVIDER_GEMINI
from app.core.llm_usage.emitter import emit_llm_usage
from app.core.llm_usage.tasks import LLMTask
from app.core.product_hub.generator import prompts
from app.core.product_hub.generator.one_page import CRITIC_SYSTEM
from app.core.product_hub.generator.schemas import GeneratorRunRequest
from app.core.product_hub.generator.state import SubagentState
from app.core.strategy_agent.gateway import StrategyGateway
from app.core.strategy_agent.guard import RunGuard, default_models_factory
from app.core.strategy_agent.schemas import ModelPrice, RoleSpec

#: Used only when ally-be sends no `roles` (12-17: ally-be sends Settings › Models).
PRIMARY_MODEL = "gemini-3-flash-preview"
BACKUP_MODEL = "gemini-2.5-flash"
EMBEDDING_MODEL = "gemini-embedding-001"

#: Used only when ally-be sends no `prices` (ally-be's `llm-pricing.constants.ts`
#: wins: G3 sends its table). The embedding price is Google's published rate,
#: $0.15 per 1M input tokens (checked 2026-12-16); ally-be has no row for it yet.
DEFAULT_PRICES: Dict[str, ModelPrice] = {
    PRIMARY_MODEL: ModelPrice(input_per_m=0.5, output_per_m=3.0, cache_read_per_m=0.05),
    BACKUP_MODEL: ModelPrice(input_per_m=0.3, output_per_m=2.5, cache_read_per_m=0.03),
    EMBEDDING_MODEL: ModelPrice(input_per_m=0.15, output_per_m=0.0),
}

#: ally-be: the Analytics Agent still works on this question (each call waits ~45 s).
NOT_YET = "analytics_not_yet"
ASK_AGAIN = 10

USAGE_TASK = LLMTask.PRODUCT_HUB_GENERATOR.value
FEATURE = "product-hub"
#: 12-23: why a theme or draft that doesn't fit Settings' definitions isn't proposed.
NOT_GOOD = "not a good opportunity by our definitions"

#: Role name -> (registry row id, Skills Store code, default prompt, max tokens).
ROLE_DEFAULTS: Dict[str, Dict[str, Any]] = {
    "agent": {
        "task_id": "product-hub-generator-agent",
        "prompt_code": "product_hub_generator_agent",
        "system": prompts.AGENT_SYSTEM,
        "max_tokens": 4000,
    },
    "namer": {
        "task_id": "product-hub-generator-namer",
        "prompt_code": "product_hub_generator_namer",
        "system": prompts.NAMER_SYSTEM,
        "max_tokens": 3000,
    },
    "researcher": {
        "task_id": "product-hub-generator-researcher",
        "prompt_code": "product_hub_generator_researcher",
        "system": prompts.RESEARCHER_SYSTEM,
        "max_tokens": 3000,
    },
    "drafter": {
        "task_id": "product-hub-generator-drafter",
        "prompt_code": "product_hub_generator_drafter",
        "system": prompts.DRAFTER_SYSTEM,
        # Its thinking counts toward the cap; weighing what exists needs some (12-31).
        "max_tokens": 16000,
        "thinking_level": "medium",
    },
    "reviewer": {
        "task_id": "product-hub-generator-reviewer",
        "prompt_code": "product_hub_generator_reviewer",
        "system": prompts.REVIEWER_SYSTEM,
        "max_tokens": 2000,
    },
    # 12-29: ally-be sends it a model from another family than the drafter's.
    "critic": {
        "task_id": "product-hub-generator-critic",
        "prompt_code": "product_hub_generator_critic",
        "system": CRITIC_SYSTEM,
        "max_tokens": 2000,
    },
    # Pieces 8-9 (12-18): the weekly candidates run's agent, and the card writer.
    "scout": {
        "task_id": "product-hub-generator-scout",
        "prompt_code": "product_hub_generator_scout",
        "system": prompts.SCOUT_SYSTEM,
        "max_tokens": 4000,
    },
    "carder": {
        "task_id": "product-hub-generator-carder",
        "prompt_code": "product_hub_generator_carder",
        "system": prompts.CARDER_SYSTEM,
        "max_tokens": 6000,
    },
}
EMBED_TASK_ID = "product-hub-generator-embed"


def _model(model: Optional[str], fallback: Optional[str]) -> Optional[str]:
    """ally-be's pick (Settings › Models or the role's prompt), else the default.
    12-17: any provider the run guard can build, no longer Gemini only."""
    return model.strip() if model and model.strip() else fallback


def role_spec(req: GeneratorRunRequest, name: str) -> RoleSpec:
    """The role as ally-be overrides it (Skills Store text, models), else the default.
    Answer schemas stay in code: the shapes are the contract."""
    base = ROLE_DEFAULTS[name]
    over = req.roles.get(name)
    system = (over.system if over and over.system else None) or base["system"]
    # 12-23: the definitions from Settings come first, in front of any text.
    if req.definitions.strip():
        system = f"{req.definitions.strip()}\n\n---\n\n{system}"
    return RoleSpec(
        task_id=base["task_id"],
        prompt_code=(over.prompt_code if over and over.prompt_code else None)
        or base["prompt_code"],
        system=system,
        schema_name=f"submit_{name}",
        answer_schema={},
        model=_model(over.model if over else None, PRIMARY_MODEL) or PRIMARY_MODEL,
        # ally-be sends `backupModel: null` when the backup is the same model.
        backup_model=(
            _model(over.backup_model, None) if over and over.model else BACKUP_MODEL
        ),
        max_tokens=(over.max_tokens if over and over.max_tokens else None)
        or base["max_tokens"],
        thinking_level=(over.thinking_level if over else None)
        or base.get("thinking_level", "low"),
    )


class Embedder(Protocol):
    async def __call__(self, model: str, texts: List[str]) -> List[List[float]]: ...


async def google_embed(model: str, texts: List[str]) -> List[List[float]]:
    """Gemini embeddings (langchain-google-genai, already a dependency)."""
    from langchain_google_genai import GoogleGenerativeAIEmbeddings

    from app.core.config import settings

    if not settings.GEMINI.API_KEY:
        raise RuntimeError("no Gemini key in this environment")
    client = GoogleGenerativeAIEmbeddings(
        model=model,
        google_api_key=settings.GEMINI.API_KEY,
        # Measured on the planted weeks: SEMANTIC_SIMILARITY keeps each planted theme in
        # one coarse cluster over a wider threshold range than CLUSTERING (G1 notes).
        task_type="SEMANTIC_SIMILARITY",
    )
    return await client.aembed_documents(texts)


def transient(e: Exception) -> bool:
    return isinstance(e, TimeoutError) or default_retry_on(e)


#: 12-25: one idea's step, tried again after an error that may pass.
RETRY = RetryPolicy(retry_on=transient)


def not_judged(run: "HubRun", name: Optional[str] = None, goto: str = "report"):
    """The error handler of a step that kept failing: that idea alone is not judged,
    and ally-be puts it back in line. The other ideas go on. `name`: what the run's
    steps call it (the node itself when absent)."""

    def handler(state: SubagentState, error: NodeError) -> Command:
        key, kind = state["key"], type(error.error).__name__
        step = f"{name or error.node}:{key}"
        run.step(step, "failed", time.monotonic(), error=kind)
        verdict = {"passed": False, "reason": f"not reviewed ({kind})"}
        return Command(update={"verdicts": {key: verdict}}, goto=goto)

    return handler


class BudgetSpentError(Exception):
    """The next call could pass the run's cap: it never started."""


@dataclass
class HubRun:
    """One run's moving parts, closed over by the subagent graphs."""

    request: GeneratorRunRequest
    guard: RunGuard
    gateway: StrategyGateway
    embedder: Embedder
    roles: Dict[str, RoleSpec]
    #: Every string a gateway tool returned in this run: a cited `sourceRef` must be
    #: one of these (ally-be's gate checks the same).
    tool_texts: List[str] = field(default_factory=list)
    #: ref -> the tool that returned it (its source, `signals.TOOL_SOURCES`).
    returned_refs: Dict[str, str] = field(default_factory=dict)
    #: tool -> the `source` its answers named (G3 answers `{ok, source, items}`).
    tool_sources: Dict[str, str] = field(default_factory=dict)
    #: sourceRef -> the item's own `seenAt`, when the tool gave one.
    returned_seen: Dict[str, str] = field(default_factory=dict)
    #: ref -> the words of the item it came with.
    ref_texts: Dict[str, str] = field(default_factory=dict)
    refusals: List[Dict[str, Any]] = field(default_factory=list)
    steps: List[Dict[str, Any]] = field(default_factory=list)
    embed_cache: Dict[str, List[float]] = field(default_factory=dict)
    stopped_for_budget: bool = False
    #: note id -> P(bug) read on its own, by earlier runs in the same words (12-25).
    single_kinds: Dict[str, float] = field(default_factory=dict)
    #: The same, read by this run.
    single_kinds_read: Dict[str, float] = field(default_factory=dict)
    #: 12-28: theme keys the researcher looked into in this run.
    researched: Set[str] = field(default_factory=set)
    #: Note ids looked into by earlier runs: a note alone is researched once.
    researched_notes: Set[str] = field(default_factory=set)
    #: 12-25: theme keys with one of the run's places to ask a person. Not graph state:
    #: ideas side by side can't see each other's, and a place is taken before the call,
    #: across both graphs (asking.py). What was held is in the verdicts.
    held: Set[str] = field(default_factory=set)
    #: question id -> what the decision model read in its answer (asking.py), and the
    #: lessons and examples each idea is written with (lessons.py).
    readings: Dict[str, Dict[str, float]] = field(default_factory=dict)
    to_writer: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    #: Sessions held at the same time, and what each one did (session.py).
    session_slots: asyncio.Semaphore = field(
        default_factory=lambda: asyncio.Semaphore(2)
    )
    sessions: Dict[str, Dict[str, Any]] = field(default_factory=dict)

    def step(self, name: str, status: str, started: float, **extra: Any) -> None:
        self.steps.append(
            {
                "name": name,
                "status": status,
                "ms": int((time.monotonic() - started) * 1000),
                **extra,
            }
        )

    async def call_tool(self, name: str, args: Dict[str, Any]) -> Dict[str, Any]:
        """A read tool through the gateway; refusals are answers (reported)."""
        from app.core.strategy_agent.gateway import GatewayError

        for _ in range(ASK_AGAIN):
            try:
                res = await self.gateway.call(name, args)
            except GatewayError as e:
                res = {"ok": False, "error": str(e)[:200]}
            # It takes longer than one call may: the same question picks it up.
            if not isinstance(res, dict) or res.get("refused") != NOT_YET:
                break
        if isinstance(res, dict) and res.get("refused"):
            self.refusals.append({"tool": name, "reason": str(res["refused"])[:200]})
        if isinstance(res, dict) and isinstance(res.get("source"), str):
            self.tool_sources[name] = res["source"]
        self._count_tools(res.pop("toolSpendUsd", None) if type(res) is dict else None)
        _collect_refs(
            res, name, self.returned_refs, self.tool_texts, self.returned_seen
        )
        _collect_words(res, self.ref_texts)
        return res

    def _count_tools(self, usd: Any) -> None:
        """ally-be pays for some tools (Analytics, web) on this run's cap: `usd` so far.
        Sessions went a quarter over it when only the models were counted."""
        if isinstance(usd, (int, float)) and usd > 0:
            left = max(0.0, self.request.budget_usd - float(usd))
            self.guard.cap_usd = min(self.guard.cap_usd, left)

    async def embed(self, texts: List[str]) -> List[List[float]]:
        """Embed through the guard: reserve, call, price, book `llm_usage`."""
        todo = [t for t in dict.fromkeys(texts) if t not in self.embed_cache]
        if todo:
            price = self.guard.prices.get(EMBEDDING_MODEL)
            if price is None:
                raise BudgetSpentError("the embedding model is unpriced")
            tokens = sum(math.ceil(len(t) / 3) for t in todo)
            worst = tokens / 1e6 * price.input_per_m
            if worst > self.guard.remaining_usd:
                self.stopped_for_budget = True
                raise BudgetSpentError("the run reached its budget cap")
            started = time.monotonic()
            vectors: List[List[float]] = []
            for i in range(0, len(todo), 100):  # the API's batch limit
                vectors.extend(await self.embedder(EMBEDDING_MODEL, todo[i : i + 100]))
            cost = round(tokens / 1e6 * price.input_per_m, 6)
            self.guard.spent_usd += cost
            emit_llm_usage(
                PROVIDER_GEMINI,
                EMBEDDING_MODEL,
                USAGE_TASK,
                (tokens, 0, tokens),
                metadata={
                    "feature": FEATURE,
                    "aiTaskId": EMBED_TASK_ID,
                    "runId": self.request.run_id,
                    "role": "grouping",
                    "engine": "ai",
                },
            )
            self.step("embed", "done", started, cost_usd=cost, texts=len(todo))
            for t, v in zip(todo, vectors):
                self.embed_cache[t] = list(v)
        return [self.embed_cache[t] for t in texts]


#: One string of a tool's answer: a file the code desk opened is a long one.
TOOL_TEXT_CHARS = 40_000


def _collect_refs(
    value: Any,
    tool: str,
    refs: Dict[str, str],
    texts: List[str],
    seen: Optional[Dict[str, str]] = None,
) -> None:
    """Every `ref` / `sourceRef` / `url` a tool returned, and its strings."""
    if isinstance(value, dict):
        for k, v in value.items():
            if k in ("ref", "sourceRef", "source_ref", "url") and isinstance(v, str):
                refs.setdefault(v, tool)
                if seen is not None and isinstance(value.get("seenAt"), str):
                    seen.setdefault(v, value["seenAt"])
            _collect_refs(v, tool, refs, texts, seen)
    elif isinstance(value, list):
        for v in value:
            _collect_refs(v, tool, refs, texts, seen)
    elif isinstance(value, str) and len(value) < TOOL_TEXT_CHARS:
        texts.append(value)


def _collect_words(value: Any, words: Dict[str, str]) -> None:
    """What each item a tool returned says, by its ref."""
    for v in value.values() if isinstance(value, dict) else ():
        _collect_words(v, words)
    for v in value if isinstance(value, list) else ():
        _collect_words(v, words)
    if isinstance(value, dict):
        ref = value.get("sourceRef") or value.get("ref")
        text = value.get("text")
        if isinstance(ref, str) and isinstance(text, str) and text:
            words[ref] = text[:TOOL_TEXT_CHARS]


def build_run(
    req: GeneratorRunRequest,
    gateway: StrategyGateway,
    *,
    models_factory: Callable[..., Any] = default_models_factory,
    embedder: Optional[Embedder] = None,
) -> HubRun:
    prices = dict(DEFAULT_PRICES)
    prices.update(req.prices or {})
    guard = RunGuard(
        req.run_id,
        req.budget_usd,
        prices,
        models_factory=models_factory,
        usage_task=USAGE_TASK,
        feature=FEATURE,
    )
    return HubRun(
        request=req,
        guard=guard,
        gateway=gateway,
        embedder=embedder or google_embed,
        roles={name: role_spec(req, name) for name in ROLE_DEFAULTS},
    )
