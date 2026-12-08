"""Repro: build_judge_prompt crashes when fact fields have unexpected types.

The request schema accepts List[dict] for selected/passed_over, but the prompt
builder assumes `text` is a string and numeric fields are castable. A non-string
`text` triggers `.strip()` AttributeError, and non-castable numerics raise
TypeError/ValueError on float()/int(). This test shows those inputs should not
crash the builder.
"""

import pytest

from app.core.recall_quality.prompt import build_judge_prompt


@pytest.mark.parametrize(
    "case,fact",
    [
        (
            "non_string_text_dict",
            {"text": {"oops": "x"}, "score": 1.5, "cue_hits": 1, "similarity": 0.5},
        ),
        (
            "non_string_text_int",
            {"text": 123, "score": 1.5, "cue_hits": 1, "similarity": 0.5},
        ),
        (
            "non_castable_score",
            {"text": "ok", "score": {"v": 1}, "cue_hits": 1, "similarity": 0.5},
        ),
        (
            "non_castable_cue_hits",
            {"text": "ok", "score": 1.5, "cue_hits": "two", "similarity": 0.5},
        ),
        (
            "non_castable_similarity",
            {"text": "ok", "score": 1.5, "cue_hits": 1, "similarity": object()},
        ),
    ],
)
def test_prompt_builder_does_not_crash_on_untyped_fact_fields(case, fact):
    # The builder should tolerate unexpected input types without raising.
    exc = None
    try:
        _ = build_judge_prompt(
            counsellor_turn="q",
            client_reply="a",
            selected=[fact],
            passed_over=[],
        )
    except Exception as e:  # noqa: BLE001 - we want to capture any crash
        exc = e

    assert (
        exc is None
    ), f"build_judge_prompt raised {type(exc).__name__} for case {case}: {exc}"
