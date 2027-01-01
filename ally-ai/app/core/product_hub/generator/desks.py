"""The research desks of a session (12-31): the Analytics Agent, the Product Manual,
the developer wiki, the code and the internet, one agent each.

A desk is a run of the shared answer graph with only its own tool and its own skill
(`research_skills.SKILLS`). What code holds: a fact is kept only when its ref came back
from the desk's tool in this run, and only in the tool's own words (rule 5); an
answer without a fact counts as not found. Facts are what we looked up, never proof that
someone has the problem, so they are `uncounted`.
"""

from __future__ import annotations

import time
from datetime import datetime, timezone
from functools import lru_cache
from typing import Any, Dict, List

from app.core.agent_parts.researcher import SubmitSpec
from app.core.product_hub.generator.research_skills import SKILLS, Skill
from app.core.product_hub.generator.runtime import HubRun
from app.core.product_hub.generator.signals import (
    LIBRARY_TOOL,
    LOOKUP_TOOL,
    own_words,
    quote_in,
)
from app.core.product_hub.generator.todays_number import ASK_TOOL
from app.core.product_hub.hub_agent import AnswerJob, build_hub_agent_graph, tool_specs

FACTS_PER_ANSWER = 4
QUOTE_CHARS = 600
#: A desk asks several slow questions (up to 45 s each to the Analytics Agent).
DESK_TIMEOUT_S = 420.0
#: Lessons about writing code: right for a builder, noise in a proposal.
CODE_LESSON = "context:BN-"
SOURCE_OF = {
    LOOKUP_TOOL: "codebase",
    LIBRARY_TOOL: "context_library",
    "hub_gen_web_search": "web",
}

_TEXT = {"type": "string"}

SUBMIT = SubmitSpec(
    name="submit_answers",
    description="Submit once: an answer to each question, with the facts behind it.",
    input_schema={
        "type": "object",
        "properties": {
            "answers": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "question": {
                            "type": "integer",
                            "description": "Its number in the list.",
                        },
                        "found": {"type": "string", "enum": ["yes", "partly", "no"]},
                        "answer": _TEXT,
                        "facts": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "properties": {"ref": _TEXT, "quote": _TEXT},
                                "required": ["ref", "quote"],
                            },
                        },
                    },
                    "required": ["question", "found", "answer", "facts"],
                },
            }
        },
        "required": ["answers"],
    },
)


@lru_cache(maxsize=1)
def desk_graph():
    """The shared answer graph, with the time a desk's slow questions need."""
    return build_hub_agent_graph(DESK_TIMEOUT_S)


def desks_of(run: HubRun) -> Dict[str, Skill]:
    """The desks this run can ask: those whose tool, and place in it, ally-be sent."""
    tools = {t.name: t for t in run.request.tools}
    out: Dict[str, Skill] = {}
    for name, skill in SKILLS.items():
        if not any(t in tools for t in skill.tools):
            continue
        if skill.places:
            asked = (tools[skill.tools[0]].input_schema or {}).get("properties") or {}
            offered = (asked.get("where") or {}).get("enum")
            # An older ally-be has no manual to look in.
            if offered is not None and not set(skill.places) & set(offered):
                continue
        out[name] = skill
    return out


def _tools_of(run: HubRun, skill: Skill) -> List[Any]:
    """The desk's tools; the codebase tool offers only the desk's own places."""
    out = []
    for spec in tool_specs([t for t in run.request.tools if t.name in skill.tools]):
        props = spec.input_schema.get("properties") or {}
        if skill.places and "where" in props:
            offered = props["where"].get("enum") or list(skill.places)
            here = [p for p in skill.places if p in offered]
            spec.input_schema = {
                **spec.input_schema,
                "properties": {**props, "where": {**props["where"], "enum": here}},
            }
        out.append(spec)
    return out


async def ask_desk(
    run: HubRun, key: str, name: str, skill: Skill, questions: List[str], frame: str
) -> List[Dict[str, Any]]:
    """One desk's answers: {desk, question, found, answer, facts}, and `whyNot` when the
    Analytics Agent said why a number can't be had."""
    started = time.monotonic()
    figures: List[Dict[str, Any]] = []
    #: What the Analytics Agent said when it could not count something.
    whys: List[str] = []

    async def call(tool: str, args: Dict[str, Any]) -> Dict[str, Any]:
        if skill.places and args.get("where") not in skill.places:
            args = {**args, "where": skill.places[0]}
        res = await run.call_tool(tool, args)
        if tool == ASK_TOOL and isinstance(res, dict) and res.get("ok"):
            figures.extend(res.get("items") or [])
        elif tool == ASK_TOOL and isinstance(res, dict) and res.get("reason"):
            asked = str(args.get("question") or "")[:160]
            whys.append(f"{asked} {str(res['reason'])[:200]}")
        return res

    job = AnswerJob(
        guard=run.guard,
        role_name="researcher",
        role=run.roles["researcher"].model_copy(update={"system": skill.system}),
        tools=_tools_of(run, skill),
        call_tool=call,
        submit=SUBMIT,
        max_steps=skill.max_steps,
        # Left free, the code desk read its files and then answered in plain words,
        # which nobody receives: 27 of 40 times in a trial (01-01).
        require_tool=True,
        clean=lambda s: s if isinstance(s, dict) else None,
    )
    try:
        out = await desk_graph().ainvoke(
            {"steps": [], "questions": questions, "frame": frame},
            {"run_name": f"product_hub_desk:{name}:{key}"},
            context=job,
        )
    except Exception as e:  # noqa: BLE001 - a desk that fails is one desk less
        out = {"outcome": "failed", "steps": [{"error": type(e).__name__}]}
    answers: List[Dict[str, Any]] = []
    cited = set()
    for a in (out.get("answer") or {}).get("answers") or []:
        a = a if isinstance(a, dict) else {}
        n = a.get("question")
        if not isinstance(n, int) or not 1 <= n <= len(questions):
            continue
        facts = []
        for f in (a.get("facts") or [])[:FACTS_PER_ANSWER]:
            f = f if isinstance(f, dict) else {}
            ref = str(f.get("ref") or "")
            if ref.startswith(CODE_LESSON):
                continue
            quote = str(f.get("quote") or "").strip()[:QUOTE_CHARS]
            if run.returned_refs.get(ref) not in skill.tools:
                continue
            if not quote_in(quote, run.tool_texts):
                # Told in its own words: kept in the source's, when it says so at all.
                quote = own_words(quote, run.ref_texts.get(ref, ""), QUOTE_CHARS)
            if quote:
                facts.append({"ref": ref, "quote": quote})
                cited.add(ref)
        # Words without a fact are the model's own: the question stays open.
        ok = bool(facts) and a.get("found") in ("yes", "partly")
        answers.append(
            {
                "desk": name,
                "question": questions[n - 1],
                "found": a["found"] if ok else "no",
                "answer": str(a.get("answer") or "").strip()[:800] if ok else "",
                "facts": facts if ok else [],
                **({"whyNot": " | ".join(whys)[:600]} if whys and not ok else {}),
            }
        )
    # A figure the Analytics Agent gave is kept with its question, whatever the desk
    # made of it: a count that was asked for and not used is still a count.
    for item in figures:
        ref, text = str(item.get("sourceRef") or ""), str(item.get("text") or "")
        if ref and text and ref not in cited:
            cited.add(ref)
            answers.append(
                {
                    "desk": name,
                    "question": str(item.get("title") or "")[:300],
                    "found": "yes",
                    "answer": "",
                    "facts": [{"ref": ref, "quote": text[:QUOTE_CHARS]}],
                }
            )
    step = (out.get("steps") or [{}])[-1]
    run.step(
        f"desk:{name}:{key}",
        out.get("outcome") or "failed",
        started,
        cost_usd=step.get("cost_usd") or 0.0,
        model=step.get("model"),
        asked=len(questions),
        kept=sum(len(a["facts"]) for a in answers),
        error=step.get("error"),
    )
    return answers


def fact_signal(run: HubRun, ref: str, quote: str) -> Dict[str, Any]:
    tool = run.returned_refs[ref]
    return {
        "ref": ref,
        "source": run.tool_sources.get(tool) or SOURCE_OF.get(tool, "analytics"),
        "sourceRef": ref,
        "noteId": None,
        "seenAt": run.returned_seen.get(ref) or datetime.now(timezone.utc).isoformat(),
        "quote": quote,
        "text": quote,
        "tool": tool,
        "uncounted": True,
    }
