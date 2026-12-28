"""FX20 B: a call-log row never takes a usage seq.

`_build_model_call_body` took a seq for every call-log row and then dropped it, so
with the router on each call used two numbers and a run's usage rows read 1, 3, 5.
"""

from app.core.llm_usage import emitter
from app.core.llm_usage.scope import usage_attribution
from tests.core.llm_usage.test_metering_map import SCOPE, use_scope


def test_a_call_log_row_leaves_the_usage_seq_alone():
    with use_scope(**SCOPE):
        first = usage_attribution()["seq"]
        body = emitter._build_model_call_body({"job": "x", "route": "direct"})
        second = usage_attribution()["seq"]
    assert second == first + 1
    assert "seq" not in body
    assert '"run_id": "run-1"' in body
