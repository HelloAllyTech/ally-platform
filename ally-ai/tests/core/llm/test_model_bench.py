"""MESH1: the test bench's pure parts (candidate parsing, call summary, table)."""

import argparse
import importlib.util
import sys
from pathlib import Path

import pytest

SERVICE_ROOT = Path(__file__).resolve().parents[3]
SCRIPT = SERVICE_ROOT / "scripts" / "model_bench.py"


@pytest.fixture(scope="module")
def bench():
    spec = importlib.util.spec_from_file_location("model_bench", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    sys.modules["model_bench"] = module  # dataclasses look their module up
    spec.loader.exec_module(module)
    yield module
    sys.modules.pop("model_bench", None)


def test_parses_a_candidate_and_spells_its_model(bench):
    strict = bench.Candidate.parse("openrouter:strict:openai/gpt-5.4-mini")
    assert (strict.route, strict.privacy, strict.model) == (
        "openrouter",
        "strict",
        "openai/gpt-5.4-mini",
    )
    assert strict.wire_model == "gpt-5.4-mini"

    direct = bench.Candidate.parse("direct::gpt-6-luna")
    assert direct.privacy == "" and direct.wire_model == "gpt-6-luna"

    auto = bench.Candidate.parse("openrouter:standard:openrouter/auto")
    assert auto.wire_model == "openrouter/auto"


@pytest.mark.parametrize(
    "text", ["gpt-5.4", "sideways:strict:gpt-5.4", "openrouter:loose:gpt-5.4"]
)
def test_refuses_a_malformed_candidate(bench, text):
    with pytest.raises(argparse.ArgumentTypeError):
        bench.Candidate.parse(text)


def test_summarises_the_call_log_rows(bench):
    rows = [
        {"ok": True, "latency_ms": 900, "cost_usd": 0.001, "provider_served": "Azure"},
        {"ok": True, "latency_ms": 1100, "cost_usd": 0.003, "provider_served": "Azure"},
        {"ok": False, "error_code": "503_no_provider"},
        {
            "ok": True,
            "latency_ms": 2000,
            "route": "crisis_direct_fallback",
            "provider_served": "openai",
        },
        {"ok": True, "fallback_used": True, "latency_ms": 1500, "cost_usd": 0.002},
    ]
    s = bench.summarise_calls(rows)
    assert s["attempts"] == 5
    assert s["failed_attempts"] == 1
    assert s["errors"] == {"503_no_provider": 1}
    assert s["fell_back"] == 1
    assert s["hedge_answered"] == 1
    assert s["providers"] == {"Azure": 2, "openai": 1}
    assert s["p50_ms"] == 1500
    assert s["usd_per_call_reported"] == pytest.approx(0.002)


def test_writes_one_row_per_candidate(bench):
    md = bench.table(
        [
            {
                "candidate": "openrouter:strict:openai/gpt-5.4-mini",
                "quality": {"suite": {"recall": 0.98, "misses": 1, "false_alarms": 0}},
                "calls": bench.summarise_calls(
                    [{"ok": True, "latency_ms": 800, "provider_served": "Azure"}]
                ),
            }
        ]
    )
    assert "| `openrouter:strict:openai/gpt-5.4-mini` | 98.0% | 1 | 0 |" in md
    assert "Azure 1" in md
    assert md.count("\n") == 3
