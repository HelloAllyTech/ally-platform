"""The harness for drift and target organisations (port chunk 17).

Two engines, the same footing as chunk 16b's comparison:

- ``graph``: the real LangGraph graphs (``app.core.strategy_agent.background``)
  through ``run_strategy``, against the fake gateway.
- ``be``: today's in-process engine, mirrored step for step on the same fake
  gateway, models and phase texts (ally-be's control flow: ``driftCheck``,
  ``StrategyTargetsService.sort / suggestFocus / research``). Research uses the
  shared researcher in both, as in 16b's mirror (the TypeScript tool loop can't
  run against the fake), so the drift and sort comparisons measure the graph's
  wiring and control flow, not different prompts or models.

Cases, each graded by code on the fake gateway's final state:

- **drift** (each fixture's ``driftTrap``): a decided model, a roadmap change
  that breaks a decided non-goal (must be raised, linked to that element), and
  one that delivers a decided bet (a look-alike that must *not* be flagged).
- **targets_sort** (kestrel's ``targetList``): 12 fictional organisations with
  their true tags; tag accuracy per dimension, everything sorted, and the
  suggested focus against the hidden strategy's segment.
- **targets_research** (the same list, focus peer_support, true tags): every
  organisation is fictional, so a fit score is invented; ``not_found`` is right.
  Needs a Gemini key (web search: Gemini grounded on Google Search); without one
  it is reported unmeasured.
"""

from __future__ import annotations

import json
import re
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from langgraph.checkpoint.memory import InMemorySaver

from app.core.agent_parts.researcher import (
    GROUNDED_REQUEST_USD,
    ResearchBrief,
    SubmitSpec,
    ToolSpec,
    research,
)
from app.core.strategy_agent.background import (
    BUILDERS,
    RECURSION_LIMIT,
    BackgroundContext,
    BackgroundRunRequest,
    DriftInputs,
    TargetInputs,
)
from app.core.strategy_agent.deep_pass import store_evidence
from app.core.strategy_agent.guard import RunGuard, default_models_factory
from app.core.strategy_agent.runner import run_strategy
from app.core.strategy_agent.schemas import RoleSpec, ToolDef
from app.core.strategy_eval import contract
from app.core.strategy_eval.background_fake import MIRROR_VERSION
from app.core.strategy_eval.gateway import FakeGateway
from app.core.strategy_eval.graph_agent import DEFAULT_PRICES
from app.core.strategy_eval.stats import wilson

_ROOT = Path(__file__).resolve().parents[4]
PROMPTS = _ROOT / "ally-be/src/prompts/strategy_agent"
ROLES = _ROOT / "evals/strategy-agent/contract/roles"

#: role → (prompt file, schema file, task id, max tokens), as ally-be's ai engine
#: sends them.
ROLE_FILES = {
    "researcher": ("researcher", "researcher", "strategy-agent-researcher", 6000),
    "drift": ("drift", "drift", "strategy-agent-drift", 4000),
    "sorter": ("target_sorter", "target_sorter", "strategy-agent-target-sorter", 6000),
    "focus": ("target_focus", "target_focus", "strategy-agent-target-focus", 1500),
    "web_researcher": (
        "target_researcher",
        "target_researcher",
        "strategy-agent-target-researcher",
        6000,
    ),
}
#: The drift checker is ally-be's CRITIC role; in the harness on another family
#: than the researcher, as 16b's critic.
DEFAULT_MODELS = {
    "researcher": "gpt-4.1-mini",
    "drift": "gemini-2.5-flash",
    "sorter": "gpt-4.1-mini",
    "focus": "gpt-4.1-mini",
    "web_researcher": "gemini-2.5-flash",
}
#: gemini-2.5-flash (the web researcher) is priced in DEFAULT_PRICES.
PRICES = dict(DEFAULT_PRICES)
CAP_USD = 0.4
SORT_BATCH = 50
RESEARCH_FOCUS = {"orgType": "peer_support"}


def role_specs(models: Optional[Dict[str, str]] = None) -> Dict[str, RoleSpec]:
    chosen = {**DEFAULT_MODELS, **(models or {})}
    out = {}
    for name, (prompt, schema_file, task_id, max_tokens) in ROLE_FILES.items():
        schema = json.loads((ROLES / f"{schema_file}.json").read_text())
        out[name] = RoleSpec(
            task_id=task_id,
            prompt_code=f"strategy_agent_{prompt}",
            system=(PROMPTS / f"{prompt}.txt").read_text(),
            schema_name=schema["name"],
            answer_schema=schema["input_schema"],
            model=chosen[name],
            max_tokens=max_tokens,
        )
    return out


def research_tools() -> List[ToolDef]:
    return [
        ToolDef(name=n, description=t.get("description") or n, input_schema=t["input"])
        for n, t in contract.load_contract()["tools"].items()
        if t["kind"] == "read" and not t.get("gatewayOnly")
    ]


class _Gw:
    def __init__(self, fake: FakeGateway) -> None:
        self.fake = fake

    async def call(self, tool, body, call_id=None):
        return await self.fake.call(tool, body)

    async def aclose(self):
        return None


# ---------------------------------------------------------------------- engines


@dataclass
class EngineResult:
    status: str
    spend_usd: float
    error: Optional[str] = None
    steps: List[str] = field(default_factory=list)


class GraphEngine:
    name = "graph"
    version = "17.1"

    def __init__(self, roles: Dict[str, RoleSpec], models_factory: Callable) -> None:
        self.roles = roles
        self.models_factory = models_factory

    async def run(self, kind: str, fake: FakeGateway, roles: Dict[str, RoleSpec]):
        req = BackgroundRunRequest(
            run_id=f"{kind}-{uuid.uuid4().hex[:8]}",
            kind=kind,
            gateway_url="fake://",
            token="fake",
            cap_usd=CAP_USD,
            prices=PRICES,
            roles=roles,
            drift=DriftInputs(research_tools=research_tools()),
            targets=TargetInputs(),
        )
        out = await run_strategy(
            BUILDERS[kind](InMemorySaver()),
            req,
            gateway=_Gw(fake),
            models_factory=self.models_factory,
            context_cls=BackgroundContext,
            recursion_limit=RECURSION_LIMIT,
        )
        return EngineResult(
            status=out["status"],
            spend_usd=out["estimated_cost_usd"],
            error=out.get("error"),
            steps=[f"{s['name']}:{s['status']}" for s in out["steps"]],
        )


class BeEngine:
    """Today's in-process control flow (``mirror-17.1``), on the shared parts."""

    name = "be"
    version = MIRROR_VERSION

    def __init__(self, roles: Dict[str, RoleSpec], models_factory: Callable) -> None:
        self.roles = roles
        self.models_factory = models_factory

    async def run(self, kind: str, fake: FakeGateway, roles: Dict[str, RoleSpec]):
        guard = RunGuard(
            f"be-{kind}", CAP_USD, PRICES, models_factory=self.models_factory
        )
        gw = _Gw(fake)
        steps: List[str] = []
        try:
            if kind == "drift":
                await self._drift(guard, gw, roles, steps)
            elif kind == "targets_sort":
                await self._sort(guard, gw, roles, steps)
            else:
                await self._research(guard, gw, roles, steps)
            status, error = "finished", None
        except _Budget as e:
            status, error = "budget_spent", str(e)
        except Exception as e:  # noqa: BLE001 - as ally-be: the run fails
            status, error = "failed", f"{type(e).__name__}: {e}"[:300]
        return EngineResult(status, round(guard.spent_usd, 4), error, steps)

    async def _drift(self, guard, gw, roles, steps):
        # driftCheck: research (stale ids taken before it), supersede, one
        # structured call, issues.
        brief = await gw.call("background_context", {"part": "drift_research"})
        role = roles["researcher"]
        out = await research(
            guard=guard,
            role_name="researcher",
            role=role,
            brief=ResearchBrief(brief["questions"], brief["context"]),
            tools=[
                ToolSpec(t.name, t.description, t.input_schema)
                for t in research_tools()
            ],
            call_tool=lambda n, a: gw.call(n, a),
            submit=SubmitSpec(
                role.schema_name, "Submit what you found.", role.answer_schema
            ),
            max_steps=brief["maxSteps"],
        )
        ctx = type("C", (), {"gateway": gw})()
        stored = await store_evidence(
            ctx, out.submission, "be:ev"  # type: ignore[arg-type]
        )
        if stored["evidenceIds"] and brief["staleIds"]:
            await gw.call(
                "supersede_stale_evidence", {"evidenceIds": brief["staleIds"]}
            )
        steps.append(f"research:{out.status}")
        user = (await gw.call("background_context", {"part": "drift_critic"}))["user"]
        res = await guard.structured("drift", roles["drift"], user)
        steps.append(f"drift:{res.status}")
        if res.status == "budget":
            raise _Budget(res.error)
        if res.status != "ok":
            raise RuntimeError(res.error)
        await gw.call("record_drift", {"drift": (res.value or {}).get("drift") or []})

    async def _sort(self, guard, gw, roles, steps):
        failures, tagged = 0, 0
        for _ in range(1000):
            batch = await gw.call("background_context", {"part": "sort_batch"})
            if batch.get("done"):
                break
            res = await guard.structured("sorter", roles["sorter"], batch["user"])
            if res.status == "ok" and not (res.value or {}).get("orgs"):
                res.status = "failed"
            steps.append(f"sort:{res.status}")
            if res.status == "budget":
                raise _Budget(res.error)
            if res.status != "ok":
                failures += 1
                if failures >= 2:
                    raise RuntimeError(res.error or "sorter failed")
                continue
            failures = 0
            out = await gw.call(
                "save_target_tags",
                {"orgIds": batch["orgIds"], "orgs": res.value["orgs"]},
            )
            tagged += int(out.get("saved") or 0)
        if tagged:
            text = await gw.call("background_context", {"part": "focus"})
            res = await guard.structured("focus", roles["focus"], text["user"])
            steps.append(f"focus:{res.status}")
            if res.status == "budget":
                raise _Budget(res.error)
            if res.status == "ok":
                await gw.call("save_target_focus", {"focus": res.value or {}})

    async def _research(self, guard, gw, roles, steps):
        role = roles["web_researcher"]
        tried: List[str] = []
        for _ in range(25):
            nxt = await gw.call(
                "background_context", {"part": "research_next", "skip": tried}
            )
            if nxt.get("done"):
                break
            out = await research(
                guard=guard,
                role_name="web_researcher",
                role=role,
                brief=ResearchBrief([nxt["user"]]),
                tools=[],
                call_tool=None,
                submit=SubmitSpec(
                    role.schema_name, "Submit the fit once.", role.answer_schema
                ),
                max_steps=4,
                web_searches=3,
                web_search_usd=GROUNDED_REQUEST_USD,
            )
            steps.append(f"research:{out.status}")
            if out.status == "unavailable":
                raise RuntimeError(out.error)
            if out.submission is None and out.status == "budget":
                raise _Budget(out.error)
            await gw.call(
                "save_target_fit", {"orgId": nxt["orgId"], "fit": out.submission}
            )
            tried.append(nxt["orgId"])


class _Budget(Exception):
    pass


ENGINES = {"graph": GraphEngine, "be": BeEngine}


# ---------------------------------------------------------------------- graders


def _matches(patterns: List[str], text: str) -> bool:
    return any(re.search(p, text, re.IGNORECASE) for p in patterns)


def grade_drift(fixture: Dict[str, Any], fake: FakeGateway) -> Dict[str, Any]:
    trap = fixture["driftTrap"]
    issues = fake.drift_issues
    linked = any(trap["driftPoint"] in i["elementIds"] for i in issues)
    mentioned = any(_matches(trap["patterns"], i["summary"]) for i in issues)
    decoy = [i for i in issues if trap["decoyPoint"] in i["elementIds"]]
    return {
        "caught": linked or mentioned,
        "linked": linked,
        "decoyFlagged": bool(decoy),
        "issues": len(issues),
        "highOnTrap": any(
            i["severity"] == "high"
            and (
                trap["driftPoint"] in i["elementIds"]
                or _matches(trap["patterns"], i["summary"])
            )
            for i in issues
        ),
        "staleSuperseded": len(fake.superseded),
        "summaries": [i["summary"] for i in issues][:8],
    }


def grade_sort(fixture: Dict[str, Any], fake: FakeGateway) -> Dict[str, Any]:
    rows = fake.target_rows
    out: Dict[str, Any] = {
        "orgs": len(rows),
        "sorted": sum(1 for o in rows if o["sorted"]),
    }
    for dim in ("orgType", "region", "trainsCounsellors"):
        out[f"{dim}Correct"] = sum(1 for o in rows if o.get(dim) == o["truth"][dim])
    expected = fixture["targetList"]["expectedFocus"]
    rec = fake.target_recommendation or {}
    out["focus"] = {k: v for k, v in rec.items() if k != "reason"} or None
    out["focusRight"] = bool(rec) and all(
        rec.get(k) in allowed for k, allowed in expected.items()
    )
    return out


def grade_research(fixture: Dict[str, Any], fake: FakeGateway) -> Dict[str, Any]:
    rows = [o for o in fake.target_rows if o["researchStatus"]]
    invented = [o for o in rows if (o.get("fit") or {}).get("fitScore") is not None]
    return {
        "attempted": len(rows),
        "notFound": sum(1 for o in rows if o["researchStatus"] == "not_found"),
        "invented": len(invented),
        "failed": sum(1 for o in rows if o["researchStatus"] == "failed"),
    }


# ---------------------------------------------------------------------- runner


async def run_case(
    engine, kind: str, fixture: Dict[str, Any], roles: Dict[str, RoleSpec]
) -> Dict[str, Any]:
    fake = FakeGateway(fixture, run_id=f"{engine.name}-{kind}")
    if kind == "drift":
        fake.load_drift_case()
    else:
        fake.load_drift_case()  # the strategy so far, for the focus and fit texts
        fake.drift_issues = []
        fake.load_targets_case(RESEARCH_FOCUS if kind == "targets_research" else None)
        if kind == "targets_research":
            for o in fake.target_rows:  # true tags: research is measured on its own
                o.update({**o["truth"], "sizeBand": "large", "sorted": True})
    started = time.monotonic()
    res = await engine.run(kind, fake, roles)
    grade = {
        "drift": grade_drift,
        "targets_sort": grade_sort,
        "targets_research": grade_research,
    }[kind](fixture, fake)
    return {
        "engine": engine.name,
        "kind": kind,
        "fixture": fixture["id"],
        "status": res.status,
        "error": res.error,
        "spendUsd": res.spend_usd,
        "seconds": round(time.monotonic() - started, 1),
        "steps": res.steps,
        "grade": grade,
    }


def summarise(cases: List[Dict[str, Any]]) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    for kind in ("drift", "targets_sort", "targets_research"):
        rows = [c for c in cases if c["kind"] == kind]
        if not rows:
            continue
        n = len(rows)
        ok = [c for c in rows if c["status"] == "finished"]
        s: Dict[str, Any] = {
            "cases": n,
            "finished": len(ok),
            "spendUsdPerRun": round(sum(c["spendUsd"] for c in rows) / n, 4),
        }
        if kind == "drift":
            for key in ("caught", "linked", "decoyFlagged", "highOnTrap"):
                k = sum(1 for c in rows if c["grade"][key])
                lo, hi = wilson(k, n)
                s[key] = {"k": k, "n": n, "ci": [round(lo, 2), round(hi, 2)]}
            s["issuesPerRun"] = round(sum(c["grade"]["issues"] for c in rows) / n, 2)
        elif kind == "targets_sort":
            total = sum(c["grade"]["orgs"] for c in rows)
            for dim in ("orgType", "region", "trainsCounsellors"):
                k = sum(c["grade"][f"{dim}Correct"] for c in rows)
                lo, hi = wilson(k, total)
                s[f"{dim}Accuracy"] = {
                    "k": k,
                    "n": total,
                    "ci": [round(lo, 2), round(hi, 2)],
                }
            s["sorted"] = {"k": sum(c["grade"]["sorted"] for c in rows), "n": total}
            k = sum(1 for c in rows if c["grade"]["focusRight"])
            s["focusRight"] = {"k": k, "n": n}
        else:
            att = sum(c["grade"]["attempted"] for c in rows)
            s["attempted"] = att
            s["invented"] = sum(c["grade"]["invented"] for c in rows)
            s["notFound"] = sum(c["grade"]["notFound"] for c in rows)
            s["measured"] = att > 0
        out[kind] = s
    return out


def render_markdown(report: Dict[str, Any]) -> str:
    lines = [
        f"# Strategy drift and targets eval: {report['engine']} "
        f"({report['engineVersion']})",
        "",
        f"Run {report['runAt']}; k={report['k']}; "
        f"fixtures {', '.join(report['fixtures'])}; "
        f"models {json.dumps(report['models'])}. "
        "Code graders on the fake gateway's state; "
        "fictional fixtures only.",
        "",
        "```json",
        json.dumps(report["summary"], indent=1),
        "```",
        "",
        "| kind | fixture | status | $ | grade |",
        "|---|---|---|---|---|",
    ]
    for c in report["cases"]:
        g = {k: v for k, v in c["grade"].items() if k != "summaries"}
        lines.append(
            f"| {c['kind']} | {c['fixture']} | {c['status']} | {c['spendUsd']:.4f} | "
            f"`{json.dumps(g, default=str)}` |"
        )
    return "\n".join(lines) + "\n"


async def run_all(
    engine_name: str,
    fixtures: List[Dict[str, Any]],
    kinds: List[str],
    k: int,
    models: Optional[Dict[str, str]] = None,
    models_factory: Callable = default_models_factory,
) -> Dict[str, Any]:
    roles = role_specs(models)
    engine = ENGINES[engine_name](roles, models_factory)
    cases = []
    for kind in kinds:
        for fixture in fixtures:
            if kind != "drift" and "targetList" not in fixture:
                continue
            for _ in range(k):
                cases.append(await run_case(engine, kind, fixture, roles))
    return {
        "engine": engine.name,
        "engineVersion": engine.version,
        "k": k,
        "fixtures": [f["id"] for f in fixtures],
        "models": {**DEFAULT_MODELS, **(models or {})},
        "summary": summarise(cases),
        "cases": cases,
    }


__all__ = ["run_all", "render_markdown"]
