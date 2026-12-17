# Chunk PL1 notes: the parts layout (in progress)

Brief: `chunk-pl1.md`. Branch `feat/agents-v2-pl1`, stacked on `feat/agents-v2-mesh4`. Tag `[PL1]`.
Status: mockups (Stop 1) and `TEXTS-PL1.md` (Stop 2) posted to Shehbaz, building meanwhile.

## The part list and where each part's content comes from

One list, built from MESH4's served map (`GET v1/chatbots/:id/copilot-models/parts`, `part-screens.ts`), so the part list, the Copilot's open part and the model tools can't disagree. Today that map holds only the parts with a model; PL1 adds the three without one (Safety, Channels, People) to the same map, with `hasModel: false`, rather than a second list in the web.

| PL1 part | Recipe part(s) in the map | Today's section(s) that become its `content` slot | ✓ / ! from the go-live checklist |
|---|---|---|---|
| Knowledge | `knowledge` | `knowledge` (with exact answers inside it) | `clinical_approval` |
| Instructions | `bot`, `settings:tone` | `answers` | `purpose` |
| Lists (n) | `tables:<key>`, one per list | the list's own screen (`lists:<key>`); "Lists" alone opens the first | none today |
| Sessions (n) | `procedures:session` | `conversations` | none today |
| Safety 🔒 | `safety` (locked) | `safety_privacy` | `audience_age`, `safety_terms`, `crisis_check`, `pack_checks` |
| Languages | `settings:translation` | the languages fields of `about` | none today |
| Channels | (none) | `channels`, without its access fields | `organisation_only` |
| People | (none) | `actions` (hand-over, staff contacts) and the access fields of `channels` | `human_contact` |

**Settings (bot-wide only):** `about` (name, greeting, tone), `running` (privacy level, default model, limits and budgets, the cost lock), channels admin. Each part's own AI and cost moves into that part's `ai-and-cost` slot.

**Question for Shehbaz:** People. The brief lists it as a part; today its fields are hand-over (Actions) and who may use the bot (Channels access). The table puts both under People. Say if it should be one or the other.

## The slot contract (to fill as it is built)

`<OpenPart part content aiAndCost copilot />`: one component, three named slots, used for every part.
- `content`: today's section screen for the part, unchanged.
- `ai-and-cost`: MESH3's `AiAndCostPart` for the part's model parts, with MESH4's "Undo to last published" in its header; Safety's is the locked block; none for parts without a model.
- `copilot`: the Copilot, docked, told the open part through `context.screen` (MESH4 resolves it to `part=` in `<where>`).

## Still to do

- Build: the map extension (ally-be), `OpenPart` and its slot tests, the part list with ✓ / ! and the "N left to do" count merged in, Settings slimmed, Preview as a panel, the phone stack.
- Playwright donors run at 1440, 1024 and 390, before and after.
- Vitest, lint, typecheck, the colour-literal check.
