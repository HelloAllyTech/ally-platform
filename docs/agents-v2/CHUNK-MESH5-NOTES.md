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
