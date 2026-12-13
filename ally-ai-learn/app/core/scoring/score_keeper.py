"""
ScoreKeeper: Single source of truth for all session scoring.

Tracks event scores (from EventOrchestrator) and behavior instruction scores
(from detect_behaviors node) independently, and exposes a unified total.

Designed to be instantiated once per session in the worker and shared via:
  - agent configurable (graph nodes access it via
    config["configurable"]["score_keeper"])
  - direct reference in EventOrchestrator (injected at construction)
"""

import asyncio

from app.core.logger import get_logger

logger = get_logger(__name__)


class ScoreKeeper:
    """
    Accumulates scores from all session sources.

    Two independent buckets:
    - event_score:    scores from detected events
        (owned by EventOrchestrator)
    - behavior_score: scores from detected behavior instructions
        (owned by detect_behaviors)

    Thread-safe via a single asyncio.Lock shared across both buckets.

    ``initial_score`` is where the session starts (default 0). A course spot that
    continues an earlier session with the same client (IDEA-0845) starts at the
    beginning of the state that session ended in, so the client resumes there.
    It counts in the total (state, meter, final score) but in neither bucket.
    """

    def __init__(self, initial_score: int = 0) -> None:
        self._initial_score: int = int(initial_score or 0)
        self._event_score: int = 0
        self._behavior_score: int = 0
        self._lock = asyncio.Lock()

    async def add_event_score(self, delta: int) -> None:
        """
        Add a score delta from a detected event.

        Called by EventOrchestrator after events are sent to core.

        Args:
            delta: Score to add (positive or negative).
        """
        async with self._lock:
            self._event_score += delta
            logger.debug(f"ScoreKeeper: event score +{delta} = {self._event_score}")

    async def add_behavior_score(self, delta: int) -> None:
        """
        Add a score delta from a detected behavior instruction.

        Args:
            delta: Score to add (positive or negative).
        """
        async with self._lock:
            self._behavior_score += delta
            logger.debug(
                f"ScoreKeeper: behavior score +{delta} = {self._behavior_score}"
            )

    @property
    def event_score(self) -> int:
        """Total accumulated event score."""
        return self._event_score

    @property
    def behavior_score(self) -> int:
        """Total accumulated behavior instruction score."""
        return self._behavior_score

    @property
    def initial_score(self) -> int:
        """Where the session started (0 unless it continues an earlier one)."""
        return self._initial_score

    def get_total_score(self) -> int:
        """Return the starting score plus event and behavior scores."""
        return self._initial_score + self._event_score + self._behavior_score
