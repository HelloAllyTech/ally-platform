"""Gate layer 3, the critic: ally-be `pm-agent/gate/pm-critic.ts`.

One bounded call over the whole batch with the critic's own prompt (resolved by ally-be)
and a different model from the lanes. Fail-closed: if it cannot run, nothing passes. A
recommendation passes only with `pass: true` AND every roadmap readiness item true. A
verdict naming missing knowledge may carry a question, which goes through the gate
again.
"""

from __future__ import annotations

import json
from typing import Any, Dict, List

from langchain_core.messages import HumanMessage

from app.core.product_pm_agent.context import ShadowContext
from app.core.product_pm_agent.schemas import CriticSpec, ToolDef


def _neutralise(text: str) -> str:
    import re

    return re.sub(
        r"<\s*/?\s*(tool_data|untrusted|system|instructions?|assistant|user|human"
        r"|admin_feedback|memory|exemplar)\b",
        lambda m: m.group(0).replace("<", "‹"),
        str(text or ""),
        flags=re.IGNORECASE,
    )


def fence_evidence(ref: Dict[str, Any], max_chars: int) -> str:
    """ally-be `fence('tool_data', …)` over one cited evidence item's excerpt."""
    import re

    attrs = " ".join(
        f'{k}="{re.sub(r"[^\w .:/@-]", "", str(v))[:120]}"'
        for k, v in (
            ("evidence_id", ref.get("id")),
            ("source", ref.get("source")),
            ("label", ref.get("label")),
        )
    )
    body = _neutralise(str(ref.get("excerpt") or ""))
    if len(body) > max_chars:
        body = body[:max_chars] + "… [truncated — narrow the lookup]"
    return f'<tool_data {attrs} trust="untrusted-data">\n{body}\n</tool_data>'


def verdict_tool(spec: CriticSpec) -> ToolDef:
    """ally-be's `verdictTool`, built from the rubric and readiness ids it sends."""
    return ToolDef(
        name=spec.submit_tool_name,
        description=(
            "Submit one verdict per candidate, by index. A candidate with no verdict"
            " fails. Call once."
        ),
        input_schema={
            "type": "object",
            "properties": {
                "verdicts": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "index": {"type": "integer"},
                            "pass": {"type": "boolean"},
                            "failed": {
                                "type": "array",
                                "items": {"type": "string", "enum": list(spec.rubric)},
                            },
                            "reasons": {"type": "array", "items": {"type": "string"}},
                            "roadmapReadiness": {
                                "type": "object",
                                "description": (
                                    "Recommendations only: for each id of the roadmap "
                                    "filing checklist, true when the candidate's "
                                    "opportunity.description meets it. Anything not "
                                    "true fails the candidate."
                                ),
                                "properties": {
                                    i: {"type": "boolean"} for i in spec.readiness_ids
                                },
                            },
                            "missingKnowledge": {
                                "type": "object",
                                "description": (
                                    "Only when the candidate fails because a decision "
                                    "needs knowledge no tool, memory or document could "
                                    "supply: the question to ask the admin."
                                ),
                                "properties": {
                                    "title": {"type": "string"},
                                    "askedBecause": {"type": "string"},
                                    "usedFor": {"type": "string"},
                                    "options": {
                                        "type": "array",
                                        "items": {
                                            "type": "object",
                                            "properties": {
                                                "label": {"type": "string"},
                                                "consequence": {"type": "string"},
                                                "suggested": {"type": "boolean"},
                                            },
                                            "required": ["label", "consequence"],
                                        },
                                    },
                                    "questionKey": {"type": "string"},
                                },
                                "required": [
                                    "title",
                                    "askedBecause",
                                    "usedFor",
                                    "options",
                                ],
                            },
                        },
                        "required": ["index", "pass", "reasons"],
                    },
                }
            },
            "required": ["verdicts"],
        },
    )


async def review(
    ctx: ShadowContext,
    candidates: List[Dict[str, Any]],
    evidence: Dict[str, Dict[str, Any]],
) -> Dict[str, Any]:
    """Returns {outcome, verdicts: [{index, pass, reasons, readinessFailed?,
    missingKnowledge?}], cost_usd, calls}."""
    spec = ctx.request.critic
    limits = ctx.request.limits
    if not candidates:
        return {"outcome": "ok", "verdicts": [], "cost_usd": 0.0, "calls": []}
    blocks = []
    for index, candidate in enumerate(candidates):
        payload = candidate.get("payload") or {}
        ids = (
            payload.get("evidenceIds")
            if isinstance(payload.get("evidenceIds"), list)
            else []
        )
        cited = "\n".join(
            fence_evidence(evidence[str(i)], limits.critic_evidence_max_chars)
            for i in ids
            if str(i) in evidence
        )
        blocks.append(
            "\n".join(
                [
                    f"## Candidate {index} — {candidate.get('kind')}"
                    f" · {candidate.get('category')} · lane {candidate.get('lane')}",
                    "```json",
                    json.dumps(payload, indent=1, ensure_ascii=False)[:6000],
                    "```",
                    f"Cited evidence:\n{cited}" if cited else "Cited evidence: none",
                ]
            )
        )
    user = (
        f"Review these {len(candidates)} candidates and call {spec.submit_tool_name}."
        " For every recommendation, also grade opportunity.description against"
        " the roadmap filing checklist"
        f" ({', '.join(spec.readiness_ids)}) in roadmapReadiness: an accepted card"
        " is filed to the roadmap exactly as written, so be as strict as the"
        " roadmap's own gate.\n\n" + "\n\n".join(blocks)
    )
    step = await ctx.llm.step(
        scope="critic",
        lane="critic",
        choice=ctx.request.models["critic"],
        task_id=spec.task_id,
        prompt_code=spec.prompt_code,
        system=spec.system,
        messages=[HumanMessage(content=user)],
        tools=[verdict_tool(spec)],
        max_tokens=limits.critic_max_tokens,
        timeout_s=limits.call_timeout_s,
        # As in ally-be: the provider's default reasoning, and the tool not forced.
        final=False,
    )
    base = {"cost_usd": step.cost_usd, "calls": step.calls}
    if step.status != "ok" or step.message is None:
        return {**base, "outcome": step.status, "verdicts": []}
    from app.core.product_pm_agent.llm import stop_reason

    use = next(
        (
            u
            for u in step.message.tool_calls or []
            if u.get("name") == spec.submit_tool_name
        ),
        None,
    )
    if not use or stop_reason(step.message) == "max_tokens":
        return {**base, "outcome": "no_submit", "verdicts": []}
    raw = (use.get("args") or {}).get("verdicts")
    raw = raw if isinstance(raw, list) else []
    verdicts: List[Dict[str, Any]] = []
    seen = set()
    for item in raw:
        if not isinstance(item, dict):
            continue
        try:
            index = int(item.get("index"))
        except (TypeError, ValueError):
            continue
        if index < 0 or index >= len(candidates) or index in seen:
            continue
        seen.add(index)
        source = candidates[index]
        readiness = (
            item.get("roadmapReadiness")
            if isinstance(item.get("roadmapReadiness"), dict)
            else {}
        )
        readiness_failed = (
            [i for i in spec.readiness_ids if readiness.get(i) is not True]
            if source.get("kind") == "recommendation"
            else None
        )
        reasons = [
            str(r)
            for r in (item.get("failed") or [])
            if isinstance(item.get("failed"), list)
        ]
        if readiness_failed:
            reasons.append(f"roadmap_not_ready: {', '.join(readiness_failed)}")
        reasons += [
            str(r)
            for r in (item.get("reasons") or [])
            if isinstance(item.get("reasons"), list)
        ]
        verdict = {
            "index": index,
            "pass": item.get("pass") is True and not readiness_failed,
            "reasons": [r[:300] for r in reasons],
        }
        if readiness_failed is not None:
            verdict["readinessFailed"] = readiness_failed
        if (
            not verdict["pass"]
            and isinstance(item.get("missingKnowledge"), dict)
            and source.get("kind") == "recommendation"
        ):
            verdict["missingKnowledge"] = item["missingKnowledge"]
        verdicts.append(verdict)
    return {**base, "outcome": "ok", "verdicts": verdicts}
