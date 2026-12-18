# MESH5 notes: shelf, four starter helpers, designer and shared model wisdom (in progress)

Brief `chunk-mesh5.md`. Session prompt `PROMPT-MESH5.md`. Plan `MODEL-MESH-PLAN.md`. Step 0 `MESH5-STEP0.md` (approved 18 Dec).
Branch `feat/agents-v2-mesh5`, worktree `../ally-platform-mesh5`, from `origin/master` @ `81dd84524a` (18 Dec 2026). Tag `[MESH5]`.
Own stack, off Docker: ally-be :8095, ally-ai :3095, admin web :8195, Postgres :5495 (`ally_mesh5`), Redis :6495, Weaviate :8495, LocalStack :4695.

Switches, all off by default: `MESH_SHELF_ENABLED`, `MESH_HELPERS_ENABLED`, `MESH_DESIGNER_ENABLED`, `MESH_WISDOM_ENABLED`.

## Decisions

### 18 Dec 2026: Step 0 approved by Shehbaz

1. **A shelf or designed part on a live bot waits in the working copy until Publish.** Try it and the before/after test see it first. On a draft bot it applies at once. Other list and rule edits keep today's behaviour.
2. **Clinician sign-off is a new staff-only permission, "Clinical sign-off for shelf parts".** The signer's name and date show as "Clinician reviewed". Nobody has it yet: clinician-needed parts stay "Awaiting review" until Shehbaz names someone.
3. **With the translator or tone polisher on, the bot streams status lines only, then the final reply.** WhatsApp is unchanged.
4. **Chat end = hand-over, or 30 minutes after the last message, whichever comes first** (for the summariser).
5. **Ally pays the designer's crisis suite.** The builder pays the draft and the test on past chats, with the cost shown first.
6. **Added:** record the person's language on each call in the call log (nullable; a migration, described to Shehbaz before it is written).
7. **Added:** the test bench can run per model, not only per route.
8. **Added:** the "+ Add from shelf" slot goes in PL1's part list, hidden until the shelf is on.
9. The small defaults listed in `MESH5-STEP0.md` §7 are approved:
   - lists that point at each other move together;
   - rows never travel;
   - a rule travels with the list it names;
   - `tell_staff` and anything that sends or calls out is refused;
   - the rolling summary is unchanged;
   - public benchmarks are entered by hand;
   - the per-message language comes from `chatbot_messages.language`;
   - the donors Playwright run is committed with a 1024 project.

   Per-model bench runs were in that list as "wait"; decision 7 overrides that default.

## Phase 2: the shelf's storage, staff side and add path (18 Dec)

- Tables (`1996210000000-MeshShelf`): `shelf_parts`, `shelf_part_versions`, `shelf_part_uses`, `shelf_suggestions`. Module `ally-be/src/shelf/`, a leaf beside the recipe module.
- Routes: builder `v1/chatbots/:chatbotId/shelf` (list, card, add, take back, save, suggest); staff `v1/staff/shelf` (parts, seed, new version, retire, sign-off, suggestions). Sign-off also needs the `shelf_clinical_signoff` permission, which nobody has yet.
- A part added to a live bot waits in the working copy's staged field `pendingParts`. Publish writes it through the shelf's installer, which the shelf module registers with the working copy, so there's no module cycle. Only the server can stage it (`editField` refuses `pendingParts` from any actor but SYSTEM), so no client patch can stage a part that skipped `validatePart`.
- Try it and the before/after test read the waiting parts. Their rules go in beside the live ones (`ChatbotTestOverride.previewRules` → `ChatTurn.previewRules` → `SteeringService.before`, where a live key wins). A waiting session goes into the test's `settings.session`. A waiting list adds nothing to a test: it starts empty and the bot can't write to it until Publish.
- Exact-answer parts go into the working copy's own `exactAnswers`, with that field's crisis check, which runs before any row is written. An official exact answer must have its answer written first (`[[Write your answer]]`).
- Default: adding a waiting part records no History line yet. The shelf will say it in builder words (TEXTS-MESH5) instead of the raw field name.
- Clinical sign-off checks its permission inside the route (`FeatureToggleService.hasToggle`), not with the route guard. That way every staff assistant route stays reachable with Chatbots alone (the A1 walk test), and this one action needs its own permission besides.
- `pendingParts` is staged but isn't in `EDITABLE_FIELDS`: neither the copilot nor a hand edit can reach it.

## Phase 3: the shelf on the web (18 Dec)

- **Builder:** "+ Add from shelf" sits in PL1's part list, under the parts. It shows only with the shelf switch on and for someone offered Preview (an editor). The panel (`pages/AssistantHome/ui/ShelfPanel.tsx`) lists parts by kind with their labels (Ally official, Clinician reviewed by name and date, Your part, Last tested), what waits for Publish (with Take back), and updates. The change card shows what a part adds and every clash, each with a choice: add under another name, replace the session, or skip an answer. An official exact answer asks for the builder's answer first. Helpers don't appear here; they get their own card in phase 4.
- **Staff:** Assistants admin → Defaults & library gains "Shelf" (seed, sign off, take off the shelf) and "Shelf suggestions" (accept, accept needing a clinician, decline with a note). Both are listed only with the shelf switch on.
- **Texts:** `docs/agents-v2/TEXTS-MESH5.md` (Stop 3). Web decks: `copy/mesh5.ts` (builder) and `AssistantsAdmin/copy.ts` → `shelf` (staff).
- **Not yet:** "Save this part" and "Suggest to Ally" have routes and API hooks but no button. They'll go on the open part's header when PL1's `OpenPart` is mounted, or on each list or rule screen. Default: they wait for Stop 3's answers on the wording.
