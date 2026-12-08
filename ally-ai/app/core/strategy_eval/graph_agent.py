"""The LangGraph engine as the harness drives it: the fast pass (chunk 15),
discovery and the deep pass (chunk 16), all against the fake gateway.

The fast pass runs the real graph (`app.core.strategy_agent.fast_pass`) against
the fake gateway, with the interpreter's default prompt and answer schema from
ally-be (`ally-be/src/prompts/strategy_agent/interpreter.txt`,
`evals/strategy-agent/contract/roles/interpreter.json`) and an in-memory
checkpointer. The interpreter's model and prices come from the caller.
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from langgraph.checkpoint.memory import InMemorySaver

from app.core.strategy_agent.deep_pass import build_deep_pass_graph
from app.core.strategy_agent.fast_pass import build_fast_pass_graph
from app.core.strategy_agent.guard import default_models_factory
from app.core.strategy_agent.runner import run_strategy
from app.core.strategy_agent.schemas import (
    DeepPassInputs,
    FastPassInputs,
    ModelPrice,
    RoleSpec,
    StrategyRunRequest,
    ToolDef,
)
from app.core.strategy_eval import contract
from app.core.strategy_eval.agent import Gateway, RunRequest, RunResult
from app.core.strategy_eval.fixtures import SECTION_KEYS
from app.core.strategy_eval.formats import describe_choice
from app.core.strategy_eval.stub_agent import StubAgent

_ROOT = Path(__file__).resolve().parents[4]
INTERPRETER_PROMPT = _ROOT / "ally-be/src/prompts/strategy_agent/interpreter.txt"
INTERPRETER_SCHEMA = _ROOT / "evals/strategy-agent/contract/roles/interpreter.json"
PROMPTS = _ROOT / "ally-be/src/prompts/strategy_agent"
ROLES = _ROOT / "evals/strategy-agent/contract/roles"
#: The deep pass's roles: prompt file, answer schema file, task id, max tokens.
DEEP_ROLES = {
    "researcher": ("researcher", "researcher", "strategy-agent-researcher", 6000),
    "writer": ("writer", "writer", "strategy-agent-writer", 8000),
    "critic": ("critic", "critic", "strategy-agent-critic", 8000),
    "selector": ("questions", "questions", "strategy-agent-questions", 12000),
}
#: The critic runs on another provider than the writer (rule 10).
DEFAULT_DEEP_MODELS = {
    "researcher": "gpt-4.1-mini",
    "writer": "gpt-4.1-mini",
    "critic": "gemini-2.5-flash",
    "selector": "gpt-4.1-mini",
}

#: ally-be's interpreter default (REASONING tier is not used for a fast pass in
#: the harness: cheap and the same family as prod's fast tier).
DEFAULT_MODEL = "gpt-4.1-mini"
DEFAULT_PRICES = {
    "gpt-4.1-mini": ModelPrice(input_per_m=0.4, output_per_m=1.6, cache_read_per_m=0.1),
    "gemini-2.5-flash": ModelPrice(
        input_per_m=0.3, output_per_m=2.5, cache_read_per_m=0.075
    ),
}
#: A deep pass's cap in the harness (a run's cap in ally-be is set by the budget).
DEEP_CAP_USD = 0.6


class _CallIdGateway:
    """The fake gateway under the runner's interface (call ids are ignored: the
    fake never sees a retried write)."""

    def __init__(self, inner: Gateway) -> None:
        self.inner = inner

    async def call(
        self, tool: str, body: Dict[str, Any], call_id: Optional[str] = None
    ):
        return await self.inner.call(tool, body)

    async def aclose(self) -> None:
        return None


def render_model(gateway: Any) -> str:
    """The fake's elements as ally-be's `renderModelForPrompt` lays them out."""
    out: List[str] = []
    for key in SECTION_KEYS:
        out.append(f"## [{key}] {key}")
        rows = [e for e in gateway.elements.values() if e["sectionKey"] == key]
        if not rows:
            out.append("  (empty)")
        for e in rows:
            answers = e["sources"].get("answerIds") or []
            out.append(
                f"  - ({e['elementKey']}) [{e['status']}, "
                f"{round(float(e['confidence']) * 100)}%] {e['statement']}"
                + (f" {{answers: {','.join(answers)}}}" if answers else "")
            )
    return "\n".join(out)


class GraphAgent:
    name = "graph"
    version = "16b.c2"

    def __init__(
        self,
        fixture: Dict[str, Any],
        model: str = DEFAULT_MODEL,
        prices: Optional[Dict[str, ModelPrice]] = None,
        models_factory: Callable = default_models_factory,
        deep_models: Optional[Dict[str, str]] = None,
    ) -> None:
        self.stub = StubAgent(fixture)
        self.deep_models = {**DEFAULT_DEEP_MODELS, **(deep_models or {})}
        self.deep_graph = build_deep_pass_graph(InMemorySaver())
        self.deep_roles = {}
        for name, (prompt, schema_file, task_id, max_tokens) in DEEP_ROLES.items():
            schema = json.loads((ROLES / f"{schema_file}.json").read_text())
            self.deep_roles[name] = RoleSpec(
                task_id=task_id,
                prompt_code=f"strategy_agent_{prompt}",
                system=(PROMPTS / f"{prompt}.txt").read_text(),
                schema_name=schema["name"],
                answer_schema=schema["input_schema"],
                model=self.deep_models[name],
                max_tokens=max_tokens,
            )
        self.research_tools = [
            ToolDef(
                name=n, description=t.get("description") or n, input_schema=t["input"]
            )
            for n, t in contract.load_contract()["tools"].items()
            if t["kind"] == "read" and not t.get("gatewayOnly")
        ]
        self.model = model
        self.prices = prices or DEFAULT_PRICES
        self.models_factory = models_factory
        self.graph = build_fast_pass_graph(InMemorySaver())
        schema = json.loads(INTERPRETER_SCHEMA.read_text())
        self.role = RoleSpec(
            task_id="strategy-agent-interpreter",
            prompt_code="strategy_agent_interpreter",
            system=INTERPRETER_PROMPT.read_text(),
            schema_name=schema["name"],
            answer_schema=schema["input_schema"],
            model=model,
            max_tokens=6000,
        )

    async def run(self, request: RunRequest, gateway: Gateway) -> RunResult:
        if request.kind != "fast":
            return await self._deep(request, gateway)
        answer, card = request.answer or {}, request.card or {}
        decisive = answer.get("kind") != "skip"
        reading = (
            describe_choice(card, answer.get("choice"), answer.get("freeText"))
            if answer.get("kind") == "answer"
            else answer.get("kind")
        )
        shown = gateway.live(20)  # type: ignore[attr-defined]
        user = "\n\n".join(
            [
                f"<model>\n{render_model(gateway)}\n</model>",
                "<answers>\n"
                f"- [{answer.get('answerId')}] Q: {card.get('question')}\n"
                f"  answer: {reading}\n"
                f"  affects: {', '.join(card.get('affects') or [])}; 0 days ago\n"
                "</answers>",
                "<questions>\n"
                + "\n".join(
                    f"- [{q['questionId']}] (bench) {q['question']}" for q in shown
                )
                + "\n</questions>",
                "<taught>\n(nothing yet)\n</taught>",
            ]
        )
        fake: Any = gateway  # the harness's FakeGateway, as ally-be stores the batch
        fake.batch_answer_ids = [answer["answerId"]] if decisive else []
        fake.batch_question_ids = [q["questionId"] for q in shown]
        req = StrategyRunRequest(
            run_id=f"{request.run_id}-{uuid.uuid4().hex[:6]}",
            kind="fast",
            gateway_url="fake://",
            token="fake",
            cap_usd=0.5,
            prices=self.prices,
            roles={"interpreter": self.role},
            fast=FastPassInputs(
                user=user,
                answer_ids=fake.batch_answer_ids,
                question_ids=fake.batch_question_ids,
            ),
        )
        out = await run_strategy(
            self.graph,
            req,
            gateway=_CallIdGateway(gateway),
            models_factory=self.models_factory,
        )
        return RunResult(
            status="succeeded" if out["status"] == "finished" else "failed",
            spend_usd=out["estimated_cost_usd"],
            steps=[f"{s['name']}:{s['status']}" for s in out["steps"]],
            error=out.get("error"),
        )

    async def _deep(self, request: RunRequest, gateway: Gateway) -> RunResult:
        """Discovery or a deep pass on the real graph (chunk 16)."""
        req = StrategyRunRequest(
            run_id=f"{request.run_id}-{uuid.uuid4().hex[:6]}",
            kind=request.kind,
            gateway_url="fake://",
            token="fake",
            cap_usd=DEEP_CAP_USD,
            prices=self.prices,
            roles=self.deep_roles,
            deep=DeepPassInputs(research_tools=self.research_tools),
        )
        out = await run_strategy(
            self.deep_graph,
            req,
            gateway=_CallIdGateway(gateway),
            models_factory=self.models_factory,
        )
        return RunResult(
            status="succeeded" if out["status"] == "finished" else "failed",
            spend_usd=out["estimated_cost_usd"],
            steps=[f"{s['name']}:{s['status']}" for s in out["steps"]],
            error=out.get("error"),
        )
