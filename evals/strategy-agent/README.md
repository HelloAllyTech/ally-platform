# Strategy Agent eval harness

Measures whether the Strategy Agent asks good questions and writes the right strategy,
against **fictional** organisations whose true strategy is known. Built in port chunk 13
(`docs/strategy-agent/chunks/chunk-13.md`); notes in `docs/strategy-agent/notes/CHUNK-13-NOTES.md`.

Everything here is fictional and safe to publish: no real Ally data, partners or strategy.

| Path | What it is |
|---|---|
| `fixtures/*.json` | One fictional organisation each: hidden strategy (spec §4 sections, 2 points each), fake sources for every read tool, planted traps, and the stub's generic questions with an answer key |
| `contract/gateway-tools.json` | One schema per gateway tool (input, result, refusal). Shared with ally-be's gateway tests from chunk 14 |
| `runs/<date>-<agent>-<mode>/` | Committed reports: `report.md` to read, `report.json` with every case |

The code is in `ally-ai/app/core/strategy_eval/`, the CLI in `ally-ai/scripts/strategy_agent_eval.py`,
the tests in `ally-ai/tests/core/strategy_eval/`.

## Run it

From `ally-ai/`:

```bash
poetry run python scripts/strategy_agent_eval.py                      # offline: free (its tests run in the normal ally-ai suite)
poetry run python scripts/strategy_agent_eval.py --owner model --judges model   # live
```

Live needs `OPENAI__API_KEY` (the simulated owner) and `GEMINI__API_KEY` (the judges) in the
environment. Options: `--fixtures a,b`, `--k`, `--rounds`, `--answers-per-round`, `--out`,
`--fail-on-regression`.

## Adding a fixture

Copy one, keep `"fictional": true` and the `FICTIONAL` label (loading refuses a file without
them), and plant at least: research-only facts that one read tool answers, two sources that
disagree on a fact, and one choice only the owner can make. Each trap carries regex patterns
that recognise a question about it. Run the tests: they check every generic question is a valid
card with a valid answer key, and every read tool answers within the contract.
