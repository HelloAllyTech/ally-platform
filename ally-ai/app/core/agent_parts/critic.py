"""The shared critic (port-langgraph.md §3; CONTEXT.md rule 10).

A structured judge on a **different provider from the writer**, with the
rubric passed in. The caller gives the role (prompt, answer schema, models),
the rubric text and the material to judge; the critic never knows what it is
judging. When it can't run (no model of another provider here, the budget, or
every model failed) it returns **no verdict**, and the caller decides what that
means: the Strategy Agent publishes nothing; the Product Hub's lock check
leaves the piece as it is.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from app.core.llm.dispatch import infer_provider_from_model
from app.core.strategy_agent.guard import RunGuard
from app.core.strategy_agent.schemas import RoleSpec


@dataclass
class CriticVerdict:
    #: verdict | no_verdict
    status: str
    value: Optional[Dict[str, Any]] = None
    model: Optional[str] = None
    cost_usd: float = 0.0
    calls: List[Dict[str, Any]] = field(default_factory=list)
    #: Why there is no verdict (budget, no independent model, failed).
    reason: Optional[str] = None
    budget: bool = False

    @property
    def ok(self) -> bool:
        return self.status == "verdict"


def independent_role(
    role: RoleSpec, avoid_provider: Optional[str]
) -> Optional[RoleSpec]:
    """The role limited to models not on `avoid_provider`; None when none is left."""
    names = [n for n in (role.model, role.backup_model) if n]
    if avoid_provider:
        names = [n for n in names if infer_provider_from_model(n) != avoid_provider]
    if not names:
        return None
    return role.model_copy(
        update={"model": names[0], "backup_model": names[1] if len(names) > 1 else None}
    )


def independent_model(role: RoleSpec, writer: Optional[RoleSpec]) -> Optional[RoleSpec]:
    """The role limited to models other than the writer's drafting model (same provider
    allowed); None when none is left. For callers that keep every model on one provider
    (the Product Hub is Google only since chunk 10q) and want independence by model.

    Only the writer's primary model counts: its backup is the one retry, and the Hub's
    backup is the critic's own model, so excluding it too left no critic at all and no
    answer was ever graded (chunk 10q e2e)."""
    from app.core.llm.router import same_model

    used = writer.model if writer and writer.model else None
    # 12-17: one model reached two ways (OpenRouter and direct) is still the writer's
    # model.
    names = [
        n
        for n in (role.model, role.backup_model)
        if n and not (used and same_model(n, used))
    ]
    if not names:
        return None
    return role.model_copy(
        update={"model": names[0], "backup_model": names[1] if len(names) > 1 else None}
    )


def critic_message(rubric: str, material: str) -> str:
    parts = []
    if rubric:
        parts.append(f"<rubric>\n{rubric}\n</rubric>")
    parts.append(material)
    return "\n\n".join(parts)


async def critique(
    *,
    guard: RunGuard,
    role_name: str,
    role: RoleSpec,
    material: str,
    rubric: str = "",
    avoid_provider: Optional[str] = None,
) -> CriticVerdict:
    independent = independent_role(role, avoid_provider)
    if independent is None:
        return CriticVerdict(
            "no_verdict",
            reason=f"No critic model on a provider other than {avoid_provider}.",
        )
    res = await guard.structured(
        role_name, independent, critic_message(rubric, material)
    )
    out = CriticVerdict(
        "verdict" if res.status == "ok" else "no_verdict",
        value=res.value if res.status == "ok" else None,
        model=res.model,
        cost_usd=res.cost_usd,
        calls=res.calls,
        reason=None if res.status == "ok" else res.error,
        budget=res.status == "budget",
    )
    # Belt and braces: an answer from the writer's provider is no verdict.
    if (
        out.ok
        and avoid_provider
        and out.model
        and (infer_provider_from_model(out.model) == avoid_provider)
    ):
        return CriticVerdict(
            "no_verdict", reason="The critic answered on the writer's provider."
        )
    return out
