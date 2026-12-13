# RX1 evidence (Part 1)

The report is `docs/agents-v2/RX1-REPORT.md`. This folder holds what it rests on.

- `family-*.md`: the trace reports per family (B; C and E; D, F, G and K; H, I and J).
- `riskset/`:
  - `risk-set.json`: 981 cases with labels and a dev/test split;
  - `LABEL-GUIDE.md`;
  - `review-cases.md`: the cases for the clinical reviewer;
  - `doc-sources.md`: every doc the cases came from;
  - the build scripts.
- `harness/`: measurement scripts.
  - `classify.py` runs today's real classifier.
  - `variants.py` runs the alternatives.
  - `policy.py` is the proposed policy table, in Python for scoring.
  - `score.py` gives the per-cell tables.
  - `floor.py` is the keyword floor.
  - `failmode.py` compares the failure modes.
  - `emo.js` measures `looksEmotional` coverage.
  - Set `RX1_DIR` to a working folder with `riskset/` and `runs/`, `RX1_REPO` to the repo root, and `RX1_ENV` to an env file holding `OPENAI_API_KEY`.
- `prompts/`: the describe-only classifier prompts tested (v2, v2b).
- `reading/`: Family B's chunker port and embedding experiments.
- `tools/`: Family F's raw-SQL column scan.

The engine-side harness is `ally-be/src/chatbot/safety/risk-set/risk-set-harness.spec.ts`. It is skipped unless `RISK_CASES` is set.
