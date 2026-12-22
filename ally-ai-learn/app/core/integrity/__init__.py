"""Live learner-integrity monitoring: flags sessions where the learner may be relaying
another AI's words. Flag-for-review only; nothing changes for the learner."""

from app.core.integrity.detector import (
    LEVEL_CLEAR,
    LEVEL_FLAGGED,
    LEVEL_WATCH,
    IntegrityAssessment,
    IntegrityDetector,
    IntegrityThresholds,
)

__all__ = [
    "LEVEL_CLEAR",
    "LEVEL_FLAGGED",
    "LEVEL_WATCH",
    "IntegrityAssessment",
    "IntegrityDetector",
    "IntegrityThresholds",
]
