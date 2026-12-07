"""The Strategy Agent eval harness (docs/strategy-agent/chunks/chunk-13.md).

Runs an agent against fictional organisations whose true strategy is known, through a
fake gateway that serves fixture data, and reports the spec §14 numbers. Offline: it
never calls ally-be. Fixtures, the gateway contract and committed reports live under
``evals/strategy-agent/`` at the monorepo root; the CLI is
``scripts/strategy_agent_eval.py``.
"""
