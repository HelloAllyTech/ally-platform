# Chunk 04 notes: Ideas, notes and capture

Hub Home is now usable day to day. The toggle holder types or speaks what's getting in their way, the
Hub saves it as an idea straight away and shows what it understood (a title, the type, the area, and
earlier Hub notes that look similar), and they keep it as an idea or a note. My ideas and My notes
list what they captured; each opens its own page. "Start the interview" only marks the idea ready and
says interviews come soon: the interview agent arrives with chunks 05–06, on the Strategy Agent
port's chunks 15–16.

Landed on `master` in small commits (no PR; the coordinating session cuts releases):

- `0da0e9cec`: the brief (docs only).
- `e6f95f9f7`: ally-be. **Has a migration**: `1994540000000-CreateProductHubIdeas`.
- The admin dashboard commit after it (no migration), with this file and the concept card.

Manual: none — the Hub is Dark and owner-only (`PRODUCT_HUB`, no default, no role grant); nobody
without the toggle sees anything new. The Roadmap's own mic is unchanged (pinned by a test). Propose a
Manual page for the Hub at cut-over (chunk 10).

## Ideas only (HP10, 2026-12-08)

Notes are gone (`plan.md` HP10): every capture is an idea with a state, saved Not started. "Keep as a
note" became "Save it for later", "Make it an idea" went, similar notes are similar ideas, and My
notes merged into My ideas with a state filter. `kind` and `status` below are kept on the table but
no longer read; `state` replaced them. What changed, the migration and the compatibility shapes:
`CHUNK-05-NOTES.md` "Ideas only (HP10)". The rest of this file describes chunk 04 as it landed.

## With the toggle off, nothing changes (the owner's rule)

- **Every new route is behind `PRODUCT_HUB`** (class-level `@RequireFeatureToggle` on
  `ProductHubIdeasController`). `product-hub-toggle-off.spec.ts` now sweeps all three Hub
  controllers: every route refuses platform, super, super-duper and multi-tenant admins without their
  own `PRODUCT_HUB` row. Capture and the Hub mic open with `PRODUCT_HUB` alone, no Roadmap role.
- **The Roadmap is untouched.** The same spec checks that the Roadmap's draft routes, its own mic
  (`dictate`) included, still open with `PRODUCT_ROADMAP` alone and not with the Hub toggle.
- **Nothing runs on its own.** No cron, interval, queue, notification or email (the spec's scan covers
  the new `capture/` folder). "Start the interview" sets a status; no agent runs and nobody is told.
- **Additive migration only.** Two new tables; FKs only to `users`, `product_hub_types` and each other.
  `down` drops both. No existing table, column, constraint, grant or seed changes.
- **Writes only to its own tables.** Every statement is in `CaptureStore`, and each writes
  `product_hub_ideas` or `product_hub_idea_links`. Reads outside them: `product_hub_types`,
  `product_hub_person_expertise` (areas) and `users` (a name), all small Hub or primary-key reads on
  Hub routes only.
- **Not the Roadmap's vector index.** Plan HP6 says similar-note search reuses the Roadmap embeddings.
  It doesn't: writing Hub notes into that shared index would change what the old Roadmap's duplicate
  check shows other people (rule 9) and put Hub content outside the Hub's tables (rule 1). Similar
  notes are scored in code over Hub rows only (below).
- **Spend:** one `product_hub_understand_capture` call per capture (FAST tier, gpt-4o-mini by default),
  capped at 60 a person per IST day in code; one `product_hub_dictation` transcription per clip (2
  minutes and 10 MB at most, as the Roadmap mic).

**Shared code touched (admin):** `useDictation` and `DictationButton` take an optional `transport`
(where the clip goes). Without it they call the Roadmap's route exactly as before, and the existing
Roadmap screens pass none. `Roadmap/__tests__/dictationTransport.test.tsx` pins both paths. Plus <!-- docs-path-lint: ignore -->
`ApiEndpoints.PRODUCT_HUB` and `TAG_TYPES` entries appended and one tag type in `baseApi.ts`.

**Shared code touched (ally-be):** two `LlmTask` values, two registry rows and one prompt contract
appended. `ProductHubModule` provides its own instance of `SpeechToTextService` (stateless;
needs only `AppConfigService`) rather than importing the Roadmap module, and imports `LlmUsageModule`.

## Code map

| Path | What it is |
|---|---|
| `ally-be/src/product-hub/capture/capture.constants.ts` | Kinds, statuses, sources, limits (the cap, the similar-notes thresholds), task ids. The migration's CHECKs repeat the enums. |
| `ally-be/src/product-hub/capture/capture.rules.ts` | Pure rules: clean the words, fallback title, check the model's answer, IST day start, content words and `rankSimilar`. |
| `ally-be/src/product-hub/capture/capture.understander.ts` | Renders the prompt and makes the one call. Behind `CAPTURE_UNDERSTANDER`, faked in tests. |
| `ally-be/src/product-hub/capture/capture.store.ts` | Every read and write capture makes. Behind `CAPTURE_STORE`, an in-memory fake in tests. |
| `ally-be/src/product-hub/capture/capture.service.ts` | Capture (save first, then understand), lists, detail, edit, keep as a note, make an idea, start the interview, link and unlink. Ownership on every call. |
| `ally-be/src/product-hub/capture/capture-dictation.service.ts` | The Hub mic: Roadmap clip limits and transcriber, `product_hub_dictation` usage. |
| `ally-be/src/product-hub/controller/product-hub-ideas.controller.ts` | `v1/product-hub/ideas/*`. |
| `ally-be/src/product-hub/entity/product-hub-idea{,-link}.entity.ts` | The two tables (`DATA_SCHEMA.md` §3.30). |
| `ally-be/src/prompts/product_hub/understand_capture.txt` | Generic seed prompt; contract `PRODUCT_HUB_UNDERSTAND_CAPTURE`. |
| `ally-be/src/product-hub/test/capture.*.spec.ts`, `capture-dictation.service.spec.ts` | Rules, service (ownership, cap, fallbacks, links), mic. |
| `ally-web/apps/ally-admin-dashboard/src/api/productHubIdeas.ts` | RTK Query slice (tag `PRODUCT_HUB_IDEAS`). |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/home/HubHome.tsx` | Home: greeting, the conversation, the input with mic and send. |
| `…/home/IdeaParts.tsx` | `IdeaFacts` (title, type, area, each saved on its own), `SimilarNotes`, `IdeaActions`, the status chip. |
| `…/home/MyLists.tsx` | My ideas and My notes. |
| `…/home/IdeaPage.tsx` | `/product-hub/ideas/:id`. |
| `…/ProductHub/copy.ts` (`homeCopy`, `ideaCopy`) | Every word Home and the idea page show. |
| `…/ProductHub/__tests__/home.test.tsx` | The capture flow, the fallback, keep as a note, start the interview, the lists. |

## API

All under `/v1/product-hub/ideas`, `PRODUCT_HUB`, the caller's own captures only (404 otherwise):

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `` | `{ words, source?: typed\|spoken }` | `{ idea, understood {called, skipped: null\|daily_cap\|failed, title, type, area}, similar[] }` |
| GET | `?kind=idea\|note` | | newest first, 100 at most |
| GET | `options` | | `{ types (current, unarchived), areas (in use) }` |
| POST | `dictation` | multipart `audio`, `durationMs` | `{ text, durationMs }`; nothing saved |
| GET | `:id` | | `{ idea, links[], similar[] }` |
| PATCH | `:id` | `{ title?, typeId?: uuid\|null, area?: string\|null }` | the idea |
| POST | `:id/keep-as-note`, `:id/make-idea`, `:id/start-interview` | | the idea |
| POST / DELETE | `:id/links`, `:id/links/:linkedId` | `{ linkedId }` | 204 |

`idea` is `{ id, kind, status, title, words, source, type {id,key,name}\|null, area, readyForInterviewAt, createdAt, updatedAt }`.
`similar[]` is `{ id, kind, title, ownerName, mine, createdAt, linked }`.

## How it works

1. **Save first.** The words are trimmed (blank is refused, 4,000 characters at most) and saved as an
   idea with status `new` and a title cut from the first sentence (12 words, `…` if cut). A failed or
   slow model call can't lose them.
2. **Understand: one cheap call**, unless the person has had 60 today (IST). The prompt gets the
   words, Settings' current types (key: name) and the areas in use. Code keeps a title (trimmed,
   120 characters), a type only if its key is a current type, and an area (80 characters). The raw
   answer and model are stored in `understanding` (rule 5's spirit: what the model said is kept). If the
   call fails or is skipped, the screen says so and asks for a type and an area.
3. **Similar notes, in code.** The newest 400 Hub captures (anyone's, not archived) are scored against
   this one: content words (stopwords out, plurals folded), Dice overlap ≥ 0.25 and at least two shared
   words, best three. Only Hub rows are read, and only toggle holders can write them.
4. **Act.** Change the title (never empty [BL-0059]), the type (a current type or none) or the area,
   each on its own [FP-1708]. Keep as a note (status cleared), make a note an idea again, or start the
   interview (`ready_for_interview`, `readyForInterviewAt`). Link a similar note as evidence (one row in
   `product_hub_idea_links`, unique), or dismiss it as not related (nothing stored).
5. **The mic** is the Roadmap's `DictationButton` and `useDictation` with the Hub's transport: one
   press starts, one stops, Esc cancels, 2 minutes at most. The words land in the box, editable, and the
   capture is sent as `spoken` only when the person presses Send.

## Decisions taken here

- **Saved as an idea at once**, as the canvas says ("I've saved it as an idea"), rather than held as a
  draft until the person chooses. Walking away loses nothing; the capture is in My ideas.
- **"Start the interview" on a note** makes it an idea and marks it ready, in one step (the canvas's
  "Interview" link on My notes). "Make it an idea" is there for a note that isn't ready.
- **One table for ideas and notes** (`kind`), since a capture moves between them and chunk 05 adds piece
  state per idea by id.
- **No attachments.** The canvas's paper clip is left out: no file storage is in this chunk's brief.
- **The conversation is per visit.** Home shows this visit's captures as a conversation; everything is
  in My ideas and My notes afterwards. A stored chat history waits for the interviews.
- **Archived types** don't show on an idea (it reads as "Pick a type"); the stored `typeId` stays.
- **A separate mic route** rather than the Roadmap's `POST /v1/roadmap/dictation`: that one needs a
  Roadmap role and charges a Roadmap plan's ledger. The Hub's needs only the Hub toggle and records
  `product_hub_dictation`.

Context Library codes applied: [FP-3138] (blank input is ignored), [BL-0059] (no empty titles),
[FP-1708] (accept or fix each suggestion on its own, not all or nothing), [BN-0311] (keep the model's
raw answer next to what code made of it).

## How to test

```bash
cd ally-be
npx jest src/product-hub                     # rules, service, mic, toggle-off sweep (plus chunks 01 and 03)
cd ../ally-web/apps/ally-admin-dashboard
npx vitest run src/pages/ProductHub src/pages/Roadmap
cd ../..   # ally-web
npx tsc --noEmit -p apps/ally-admin-dashboard/tsconfig.app.json
NODE_OPTIONS=--max-old-space-size=8192 npm run build:admin
```

Checked on 2026-12-07: the full ally-be jest suite, typecheck, lint and build; the migration up, down
and up on local Docker Postgres (`:5477`); the full admin vitest suite, typecheck and build.

## How to try it locally

1. Start Postgres, Redis and LocalStack (the local Docker stack's `ally-be-postgres-1`,
   `ally-be-redis-1` and `localstack`).
2. Run the migrations: `cd ally-be && npm run build` (the runner reads `dist/`), then
   `DB_HOST=localhost DB_PORT=5477 DB_USERNAME=postgres DB_PASSWORD=password DB_DATABASE=ally_local npm run migration:run`.
3. Start ally-be with `NODE_OPTIONS=--max-old-space-size=8192 npm run start:dev` (:8001). The `.env`
   needs `OPENAI_API_KEY` for the understanding call and the mic. Without it, capture still works and
   says it couldn't read the words.
4. Start the admin dashboard: `cd ally-web && npm run start:admin` (:8081, `VITE_API_BASE_URL=http://localhost:8001`).
5. Give your local user `PRODUCT_HUB` (Admin User Management → your user → "Product Hub", or the SQL in
   CHUNK-02-NOTES step 4). Sign out and in if the entry doesn't appear.
6. Open <http://localhost:8081/product-hub>:
   - type an idea and press Enter (or Send); the "What I understood" card shows the title, type and area;
   - change the type or the area, or the title with "Change";
   - press the mic, speak, press it again: the words land in the box; press Send;
   - type a second idea that shares words with the first and see it offered as similar; link it;
   - **Keep as a note** on one, **Start the interview** on another;
   - find them under My ideas and My notes, and open one.
7. To see the fallback, stop ally-be, remove `OPENAI_API_KEY` from the environment it starts with, and
   capture again: it saves with a title from your words and asks for a type.

## Open questions for the owner

1. **Similar notes across people.** Earlier notes by anyone holding the toggle can appear, with their
   name. Right while the Hub is owner-only; check it once others are let in.
2. **The daily cap** is 60 understanding calls a person per IST day. Raise or lower?
3. **Areas** are still free text, suggested from Settings and earlier captures (chunk 01, open question 3).
4. **Attachments** on capture (the canvas's paper clip): which chunk?

## For later chunks

- Chunk 05: piece states per idea (`product_hub_ideas.id`); My ideas' chips ("Case 3 of 7") replace the
  status chip; pin criteria and matrix versions when an interview starts; add "an idea uses this type"
  to Settings' in-use checks if types can ever be deleted.
- Chunk 06: "Start the interview" (`ready_for_interview`) is the queue the Idea agent picks up. Linked
  evidence (`product_hub_idea_links`) is a source the researcher reads first.
- Chunk 13: notes clustering can start from `rankSimilar`'s scores or move to embeddings in a Hub-owned
  index (never the Roadmap's).
- An archive action for captures (`archivedAt` exists; no route yet).
