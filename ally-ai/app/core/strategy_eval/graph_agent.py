"""The LangGraph engine as the harness drives it (chunk 15: the fast pass).

Discovery and the deep pass are still the stub's (chunk 16 ports them), so a
report of this agent measures what the fast pass changes: how well it turns the
owner's answers into the strategy, against the stub's verbatim copy.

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

from app.core.strategy_agent.fast_pass import build_fast_pass_graph
from app.core.strategy_agent.guard import default_models_factory
from app.core.strategy_agent.runner import run_strategy
from app.core.strategy_agent.schemas import (
    FastPassInputs,
    ModelPrice,
    RoleSpec,
    StrategyRunRequest,
)
from app.core.strategy_eval.agent import Gateway, RunRequest, RunResult
from app.core.strategy_eval.fixtures import SECTION_KEYS
from app.core.strategy_eval.formats import describe_choice
from app.core.strategy_eval.stub_agent import StubAgent

_ROOT = Path(__file__).resolve().parents[4]
INTERPRETER_PROMPT = _ROOT / "ally-be/src/prompts/strategy_agent/interpreter.txt"
INTERPRETER_SCHEMA = _ROOT / "evals/strategy-agent/contract/roles/interpreter.json"

#: ally-be's interpreter default (REASONING tier is not used for a fast pass in
#: the harness: cheap and the same family as prod's fast tier).
DEFAULT_MODEL = "gpt-4.1-mini"
DEFAULT_PRICES = {
    "gpt-4.1-mini": ModelPrice(input_per_m=0.4, output_per_m=1.6, cache_read_per_m=0.1)
}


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
    version = "15.1"

    def __init__(
        self,
        fixture: Dict[str, Any],
        model: str = DEFAULT_MODEL,
        prices: Optional[Dict[str, ModelPrice]] = None,
        models_factory: Callable = default_models_factory,
    ) -> None:
        self.stub = StubAgent(fixture)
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
            return await self.stub.run(request, gateway)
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
