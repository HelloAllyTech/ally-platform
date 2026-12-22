"""What the graph needs from ally-be's Copilot gateway (AF1-LOOP-DESIGN.md §5a).

The real client (slice 2) calls `/v1/internal/copilot/propose/:name` and
`/v1/internal/copilot/tools/:name`. It rides in the LangGraph runtime context, never
in state, so its run token is never checkpointed.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Dict, Optional, Protocol

if TYPE_CHECKING:  # understand imports this module
    from app.core.copilot_graph.understand import Planner


class StaleCard(Exception):
    """The target changed since the card was built (ally-be answered 409 `stale`)."""


class Refused(Exception):
    """ally-be refused the card or the write.

    `reason` is a plain sentence for P-8. `code` is the permission check's own code when
    the refusal is about who is asking (`role`, `creator_only`, `locked`): then `who`
    names the person who can, and `action` what they can do. `propose` and `act` call
    the same permission function, so a card Confirm would refuse is refused at
    propose and never shown.
    """

    def __init__(
        self,
        reason: str,
        *,
        code: str = "refused",
        who: str = "",
        action: str = "",
    ):
        super().__init__(reason)
        self.reason = reason
        self.code = code
        self.who = who
        self.action = action


class CopilotGateway(Protocol):
    async def context(self) -> Dict[str, Any]:
        """Who is asking, about which bot, the tools they may use, cards waiting."""

    async def look(self, tool: str, args: Dict[str, Any]) -> Dict[str, Any]:
        """A look tool's answer (refusals are answers)."""

    async def propose(
        self, tool: str, args: Dict[str, Any], *, step_id: str
    ) -> Dict[str, Any]:
        """Build a card without writing.

        Returns `confirmation_id`, `before_hash`, `label`, `before` and `after`.
        """

    async def act(
        self,
        tool: str,
        args: Dict[str, Any],
        *,
        call_id: str,
        before_hash: str,
        confirmation_id: str,
    ) -> Dict[str, Any]:
        """Write once per `call_id` (a replay returns the first answer).

        Returns the receipt.
        """


@dataclass
class CopilotRunContext:
    """LangGraph runtime context: per run, never checkpointed."""

    gateway: CopilotGateway
    #: The model side of `understand` (`planner.ModelPlanner`); None plans nothing.
    planner: Optional[Planner] = None
