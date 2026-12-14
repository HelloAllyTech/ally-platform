"""Behaviours that count per state (IDEA-0930).

A roleplay's authored state (``promptData.states``) may carry
``countedBehaviorIds``: ids from ally-be's behaviour library. While the learner
is in that state, a detected behaviour instruction adds its points only when at
least one of its behaviours is on the list. Any other detection is kept, with
0 points and ``scored_in_state=False``, so ally-be can record it and reports can
show it as "not scored in this state". An empty or missing list means every
behaviour counts, which is how every roleplay behaved before.

The state is the one the learner is in when the detection is applied, resolved
from the running total exactly as the prompt does, so the score that decides
the state and the state that decides the score never disagree.
"""

from dataclasses import replace
from typing import Any, Dict, Iterable, List, Optional, Set

from app.core.logger import get_logger

logger = get_logger(__name__)


def counted_behavior_ids(state: Optional[Dict[str, Any]]) -> Optional[Set[str]]:
    """The state's counted behaviour ids, or None when every behaviour counts."""
    if not isinstance(state, dict):
        return None
    raw = state.get("countedBehaviorIds")
    if not isinstance(raw, list):
        return None
    ids = {str(i) for i in raw if isinstance(i, str) and i.strip()}
    return ids or None


def apply_state_counting(
    feedback: List[Any],
    instructions: Optional[Iterable[Any]],
    states: Optional[List[Dict[str, Any]]],
    current_score: Optional[int],
) -> List[Any]:
    """Zero the points of detections the current state does not count.

    ``feedback`` items are ``BehaviorInstructionFeedbackData``; returned items
    are copies, so callers can use the result in place of the input. Never
    raises: a failure here must not cost the learner their score, so it logs
    and returns the input unchanged.
    """
    if not feedback or not states:
        return feedback
    try:
        # Imported here: graph.prompt imports heavily, and this module is
        # loaded from the scoring package.
        from app.core.graph.prompt import _resolve_simulation_state_by_score

        state = _resolve_simulation_state_by_score(states, current_score)
        counted = counted_behavior_ids(state)
        if counted is None:
            return feedback

        behaviors_by_instruction: Dict[str, Set[str]] = {}
        for instruction in instructions or []:
            instruction_id = getattr(instruction, "behavior_instruction_id", None)
            if instruction_id:
                behaviors_by_instruction[instruction_id] = set(
                    getattr(instruction, "behavior_ids", None) or []
                )

        result = []
        for item in feedback:
            behavior_ids = behaviors_by_instruction.get(
                item.behavior_instruction_id, set()
            )
            if behavior_ids & counted:
                result.append(item)
            else:
                result.append(replace(item, score=0, scored_in_state=False))
        skipped = sum(1 for item in result if not item.scored_in_state)
        if skipped:
            logger.info(
                "[state_behaviors] state %r counts %d behaviour(s); "
                "%d detection(s) not scored in this state",
                state.get("name") if isinstance(state, dict) else None,
                len(counted),
                skipped,
            )
        return result
    except Exception:  # noqa: BLE001 — scoring must survive a bad state config
        logger.exception("[state_behaviors] could not apply state counting")
        return feedback


def scored_only(feedback: Optional[List[Any]]) -> List[Any]:
    """Detections that moved the score: what the learner's score meter shows."""
    return [item for item in (feedback or []) if getattr(item, "scored_in_state", True)]
