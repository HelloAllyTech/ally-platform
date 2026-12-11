"""The crisis check's two clocks (11 Dec).

ally-ai's own model call must run LONGER than ally-be's attempt, so ally-be's clock
decides and a slow verdict still reaches ally-be's late listener. Until 11 Dec this
call was cut at 3.5 s (sized for chunk H1's 4 s attempt) while ally-be waited 6 s:
under load the call answered `failed` at 3.5 s, ally-be's retry had ~2.4 s, and
Tamil and Marathi crisis messages failed both on 10 Dec. ally-be's
`src/ai/constants/test/crisis-check-limits.contract.spec.ts` checks the same pair
from its side; each runs when its own app changes.
"""

import re
from pathlib import Path

import pytest

from app.core.config import KnowledgeAgentSettings

BE_LIMITS = (
    Path(__file__).resolve().parents[3]
    / "ally-be/src/ai/constants/knowledge-answer.constants.ts"
)


def _default_timeout_s() -> float:
    return KnowledgeAgentSettings.model_fields["CRISIS_TIMEOUT_SECONDS"].default


def _be_limit_ms(name: str) -> int:
    source = BE_LIMITS.read_text()
    block = source[source.index("export const CRISIS_CHECK_LIMITS") :]
    match = re.search(rf"\b{name}:\s*([\d_]+)", block)
    assert match, f"{name} not found in CRISIS_CHECK_LIMITS"
    return int(match.group(1).replace("_", ""))


def test_the_default_outlasts_ally_bes_six_second_attempt():
    # The number ally-be has used since 24 Nov; the test below reads it live.
    assert _default_timeout_s() > 6.0


def test_the_default_outlasts_ally_bes_attempt_as_ally_be_declares_it():
    if not BE_LIMITS.exists():
        pytest.skip("ally-be is not checked out beside ally-ai")
    assert _default_timeout_s() * 1000 > _be_limit_ms("attemptMs")


def test_a_late_verdict_comes_while_ally_be_still_listens():
    if not BE_LIMITS.exists():
        pytest.skip("ally-be is not checked out beside ally-ai")
    listening_ms = _be_limit_ms("attemptMs") + _be_limit_ms("lateListenMs")
    assert _default_timeout_s() * 1000 < listening_ms
