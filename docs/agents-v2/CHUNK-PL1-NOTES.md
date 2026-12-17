# Chunk PL1 notes: the parts layout (in progress)

Brief: `chunk-pl1.md`. Branch `feat/agents-v2-pl1`, stacked on `feat/agents-v2-mesh4`. Tag `[PL1]`.
Status: mockups (Stop 1) and `TEXTS-PL1.md` (Stop 2) approved by Shehbaz on 17 Dec ("go ahead approved"), with the open questions on my defaults (People below).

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

**People (decided 17 Dec, my default under Shehbaz's approval):** hand-over (Actions) and who may use the bot (Channels' access) together. Was the question: The brief lists it as a part; today its fields are hand-over (Actions) and who may use the bot (Channels access). The table puts both under People. Say if it should be one or the other.

## The slot contract (to fill as it is built)

`<OpenPart part content aiAndCost copilot />`: one component, three named slots, used for every part.
- `content`: today's section screen for the part, unchanged.
- `ai-and-cost`: MESH3's `AiAndCostPart` for the part's model parts, with MESH4's "Undo to last published" in its header; Safety's is the locked block; none for parts without a model.
- `copilot`: the Copilot, docked, told the open part through `context.screen` (MESH4 resolves it to `part=` in `<where>`).

## The switch

`PL1_PARTS_LAYOUT_ENABLED` (ally-be, `OPT_IN_SWITCHES.pl1PartsLayout`), off by default. The server puts it on the Copilot thread the page already loads (`GET v1/chatbots/:id/copilot` → `partsLayout`), not on the parts map, so with it off the page makes no new request and every existing test and screen is today's. On: the bot page's left menu (`HomeMenu`) draws `PartsMenu` in place of the setup navigator; on a phone the list sits, folded under its count, above the page picker (which then lists Go live and the other pages only). Staging and production switch-on are Shehbaz's.

## Checklist items → places (`ITEM_PLACE`, `partList.ts`)

"N left to do" is the home checklist's count (`GET …/checklist`, the header pill's). Every item has one place, so the marks add up to the count (a spec walks every id):

| Place | Items |
|---|---|
| Knowledge | answers, sources, learned, common_questions |
| Lists | lists |
| Safety | safety, safety_test |
| People | who |
| Channels | share, first_chat |
| Settings button | name, turn_on |
| Preview button | try_it |

Instructions, Sessions and Languages have no checklist item today, so they show no mark.

## Where each row opens today (`PART_TARGET`)

Knowledge → screen `knowledge`; Instructions → `answers`; Lists → What it knows › Lists; Sessions → `conversations`; Safety → `safety_privacy`; Languages → `about` (its language fields are there; a Languages-only screen is a follow-up); Channels → `channels`; People → `actions`; Settings → `running`; Preview → Try it (editors only: no Preview row otherwise).

## Where the list shows

- **Edit (the split):** a fixed left column (`WorkspaceSlots.parts`, `ally-ws__col-split--parts`, 220px), then Preview, then the form and Copilot. Picking a part opens its screen in the form beside the Copilot.
- **Other pages:** the page's left menu (`HomeMenu`) draws the list in place of the setup navigator.
- **Phone:** the list folds under its count, above the page picker; the picker keeps the open part so it never reads blank.

## Browser check (17 Dec, compiled build, switch on, MT Annapurna)

| Width | List | Count | Open part marked | Safety opens `safety_privacy` | Sideways scroll | Console errors |
|---|---|---|---|---|---|---|
| 1440 | yes | 12 left to do (= header pill) | Knowledge | yes | none | none |
| 1024 | yes | 12 left to do | Knowledge | yes | none | none |
| 390 | yes, folded | 12 left to do | Knowledge | yes | none | none |

Screenshots: kept out of the repo.

## Code map

| What | Where |
|---|---|
| The map, all parts | ally-be `assistant-copilot/models/part-screens.ts` (`PL1_PARTS`, list order), `GET v1/chatbots/:id/copilot-models/parts` |
| The switch | `PL1_PARTS_LAYOUT_ENABLED` (`OPT_IN_SWITCHES.pl1PartsLayout`), on `GET v1/chatbots/:id/copilot` as `partsLayout` |
| Rows, marks, targets | web `components/assistant-workspace/parts/partList.ts` (`partRows`, `ITEM_PLACE`, `placeMark`, `leftToDo`, `PART_TARGET`, `rowOfScreen`) |
| The list | `parts/PartListView.tsx` (`PartList`), `parts/parts.css`, copy `parts/copy.ts` |
| The open part's slots | `parts/OpenPart.tsx` (content, ai-and-cost, copilot) |
| On the page | `pages/AssistantHome/ui/PartsMenu.tsx`, `HomeMenu.tsx`, `AssistantHome.tsx` (`partsNode`), `AssistantWorkspace.tsx` (the split's left column) |

## How to test

1. `PL1_PARTS_LAYOUT_ENABLED=true` in your own ally-be `.env`; build and run (`nest build && node dist/main`).
2. Open a good bot → Edit. The left column lists Knowledge … People, then Settings and Preview, with "N left to do" equal to the header's pill.
3. Click each part: it opens its screen beside the Copilot. Preview opens Try it (editors only).
4. At 390 the list folds under its count; tap the count to open it.
5. Switch off: the page is today's (the shell tests pass unchanged).
6. Tests: `pl1Parts.test.tsx`, `pl1PartList.test.tsx`, `partsMenu.pl1.test.tsx`; ally-be `pl1-part-list.spec.ts`.

## Not done yet (follow-ups)

- **Preview as a panel, two columns at most.** On Edit the split is still part list | Preview | form and Copilot; the brief wants Preview as a panel so it's two columns. Next step.
- **`OpenPart` on the page:** the component and its slot contract are built and tested; the page still shows today's screens in the form. Mounting each part in `OpenPart` (with MESH4's AI and cost block in its slot) comes with the panel change.
- **Languages** opens the About screen, where its fields are; a Languages-only screen is a follow-up.
- **Saved cards' "Open in {part}" links** (P-C2) and the Playwright donors run before and after.

## Earlier to-do list (kept for the record)

- Build: the map extension (ally-be), `OpenPart` and its slot tests, the part list with ✓ / ! and the "N left to do" count merged in, Settings slimmed, Preview as a panel, the phone stack.
- Playwright donors run at 1440, 1024 and 390, before and after.
- Vitest, lint, typecheck, the colour-literal check.
