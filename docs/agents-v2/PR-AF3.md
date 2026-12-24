# AF3: the Copilot as manager for every bot

- **Docs:** brief `chunk-af3.md`, texts `TEXTS-AF3.md`, sandbox `SANDBOX.md`, notes
  `CHUNK-AF3-NOTES.md`.
- **What it builds on:** AF2's Copilot core, which is switched over.

## What it does

- **The analysis sandbox (AF3-X).** `analyze` runs Python the model writes in a locked-down
  container: no network, not root, resource limits, a fresh container per run. It reads the
  builder's own records with people's details masked.
  - Figures in answers are filled from the run's outputs by code.
  - A chart's SVG never passes through the model.
  - CSV and TSV spreadsheets can be imported into lists.
- **Across all bots (AF3-M).** The scope is one organisation, through AF1's permission check; a
  restricted admin gets only their allowlist. `my_bots`, `analyze` over bots, Open links, and an
  action log of every change and analysis, with receipts.
- **Reports and watches (AF3-R).** A builder sets a report on a schedule, or a watch on a
  condition, through a card.
  - Both post only to the Copilot chat, never to a visitor. Crisis alerts are unchanged.
  - "Needs you" lists what waits on the builder.
  - Each due time runs once, even with two backends.
- **Live-bot updates (AF3-L).** A live bot's waiting changes go live only after a behaviour check.
  - The check plays saved chats, recent topics (names masked), the waiting exact answers' own
    questions and Ally's safety probes, on both the live bot and the working copy.
  - Code compares the replies. Ally pays, up to $2 per builder per day.
  - A safety regression blocks Publish on every path.
  - Releases are numbered and can't be edited. Roll back is one card.
  - Running conversations finish on their release.
- **Found on the way:** gpt-6 now counts as a reasoning model (`b939ff14f5`). Without this the
  output screen fails on every reply on master.

## Results

| | Start (AF2 final) | AF3 | Bar |
|---|---|---|---|
| Request set, dev | 73.4% | **81.1%** | |
| Request set, holdout (once) | 79.2% | **79.2%** | no worse: met |
| Language | 100% | **100%** | met |
| Invented | 0 | **0** | met |
| Wrong-field writes | 2 | **2** | the same consent-pack cases |
| Cross-bot, dev / holdout | | **48/48, 16/16** | 100%: met |

The holdout's lever (0.839 of 0.9) and safety (0.9 of 1.0) sub-bars are not met. They are listed
for the fix pass.

- **Hostile code:** Docker 57/57, Incus-like backend 7/7. This covers escape, network, fork and
  memory bombs, output floods, masking and cross-org.
- **Schedules:** exactly once with two backends, and again after one stopped.
- **Planted changes:** a planted fee or time change is the only difference found. A planted safety
  regression blocks publish.
- **Crisis suite:** 3 × 24/24. **RX1:** 1190/1190.
- **Browser run:** 1440 and 390, in en, hi, mr and Hinglish. In each language it asked across bots,
  changed a live bot, saw the diff, published and rolled back, and checked what a visitor gets after
  each step. It found eight bugs, all fixed in this PR, one commit each (Part F in the notes). The
  rest are under "For the fix pass".

## Tests

- **ally-be:** copilot-core jest, 178 passed; tsc (8 GB), eslint and build.
- **ally-ai:** pytest, 4309 passed; flake8.
- **ally-web:** admin tsc, prettier and eslint; copilot vitest, 131/131.
- **Repo:** concepts lint.

## Before merging

- **Native check:** `TEXTS-AF3.md`, the report and watch filler words, and `REASON.credits` and
  `REASON.gone`, in hi, mr and Hinglish.
- **Migrations:** `1996575000000-CreateCopilotSchedules` (renumbered after master brought one with
  the same timestamp) and `1996585000000-CreateChatbotReleases` (renumbered after master, too). Do a dry run first.
- **Skills Store:** the plan prompt has new rules 32–38. Production keeps its stored
  `ally_ai_copilot_graph_plan` until `make sync-prompts` runs.
- **`ANALYZE_RUNTIME`** stays `off` in production until the Incus settings exist.
- **Ship the gpt-6 fix** even if this PR waits.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
