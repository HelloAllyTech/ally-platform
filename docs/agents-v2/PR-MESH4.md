# MESH4: model and cost tools in the Copilot

Builders can ask the Copilot what their bot costs, see cheaper or better models for a part, try a change on chats from the last 30 days before applying it, compare two choices, and roll back. Everything ships **off** behind `MESH_COPILOT_MODELS_ENABLED`, which also needs `MESH_RECIPE_ENABLED` and `MESH_WALLET_ENABLED`.

## What changes

- **One tool registry** (`assistant-copilot/config/tool-registry.ts`): every Copilot tool listed once, with its plain name, level, change sentence, undo and AI task. A spec checks it both ways. The two existing write tools are registered, not duplicated.
- **Model and cost tools** (`assistant-copilot/models/`): model options, cost now and per month (`WalletService.costEstimate`, with its basis), cost preview, a test on past chats, head-to-head compare, roll back. A test's cost decides what happens: under $0.05 it runs, $0.05 to $1 it asks first, over $1 it's refused. The sample is 10 chats by default and 20 at most. Creator only.
- **One section → part map** (`models/part-screens.ts`), served to the web and used to tell the Copilot the open part in `<where part="…">`.
- **Web**: model, cost and test cards in the Copilot, and "Undo to last published" in each part's AI and cost header.
- **With the router off**, a model test is refused before it runs, with the server's reason. Limit tests run.

## Checks

- Unit tests: ally-be assistant-copilot, llm and billing; web Copilot and AssistantHome.
- Browser check on the compiled build at 1440, 1024 and 390.
- Request set: 42 cases in English, Hindi and Hinglish. 26 of 42 pass on the router-off recording. The misses and the fix are in `CHUNK-MESH4-NOTES.md`.
- Crisis suite and RX1 risk set: see `CHUNK-RO1-NOTES.md` (no worse than master).

## Not in this PR

- Router-on model tests (after the OpenRouter top-up; listed in the notes).
- The parts layout (PL1, stacked on this branch).
- Per-part cost before RO1 H's column: the card groups answering parts until then.

Notes `CHUNK-MESH4-NOTES.md`, texts `TEXTS-MESH4.md`.

Manual: to propose once the Product Manual MCP connects (it failed to connect this session).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
