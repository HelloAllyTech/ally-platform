# Chunk 04: Ideas and capture

> **Updated 2026-12-08 for plan.md HP10 (ideas only, no notes).** This chunk built ideas and notes;
> HP10 folded notes into ideas. Every idea now has a state (Not started, In interview, Opportunity,
> Closed), a capture is saved Not started, "Keep as a note" became "Save it for later", and My notes
> merged into My ideas with a state filter. What changed and why: `CHUNK-04-NOTES.md`
> <!-- docs-path-lint: planned --> "Ideas only (HP10)".

**Read first:** `docs/product-hub/CONTEXT.md` (rules 1–3, 8 and 9 above all); `docs/product-hub/plan.md`;
`docs/product-hub/notes/CHUNK-01-NOTES.md` <!-- docs-path-lint: planned --> (types, the matrix,
Settings reads) and `CHUNK-02-NOTES.md` <!-- docs-path-lint: planned --> (the shell, `hubRoutes.ts`,
`copy.ts`); `ally-be/src/product-roadmap/draft/roadmap-dictation.service.ts` and
`ally-be/src/product-roadmap/service/roadmap-idea-transcription.service.ts` (speech to text);
`ally-web/apps/ally-admin-dashboard/src/pages/Roadmap/hooks/useDictation.ts` and
`components/DictationButton.tsx` (the mic); `ally-be/docs/adding-a-prompt.md`. Design canvas
(artifact `82c9089a-…`): boards **Home** (`Main.dc.html`) and **Home · phone** (`HomeMobile.dc.html`).

## Goal

The Hub becomes usable day to day for capture. On Home the toggle holder types or speaks what's
getting in their way, sees **what the Hub understood** (a title, the type, the area, and earlier
ideas that look similar), and saves it or starts its interview. My ideas lists what they captured,
filtered by state. Interviews come later (chunks 05–06, on the Strategy Agent port's chunks 15–16), so
"Start the interview" only moves the idea to In interview and says interviews come soon.

## Build

1. **Ideas, in ally-be.** One new table for what people capture, with:
   - `state`: Not started, In interview, Opportunity or Closed (HP10; at first this was `kind`, idea
     or note, and `status`, `new` or `ready_for_interview`);
   - the person's own words as written or transcribed, and how they came in (typed or spoken);
   - the title, type (a `product_hub_types` row) and area (free text, as in Settings) that the
     understanding step proposed, each editable by the owner;
   - the understanding call's result as it came back, for later checks;
   - the owner (`users`), timestamps and an archive time.

   Plus one table of links between captures ("link it as evidence"). Additive migration only, FKs only
   to `users`, `product_hub_types` and the new tables. `DATA_SCHEMA.md` in the same commit.
2. **The "what I understood" step.** `POST /v1/product-hub/captures` takes the words and saves them
   straight away as an **idea** (the canvas: "I've saved it as an idea"), then returns what was
   understood:
   - **One cheap model call** proposes a short title, one of Settings' current, unarchived types, and
     an area. AI task registry row `product_hub_understand_capture`, `llm_usage` label
     `product_hub_understand_capture`, FAST tier, JSON mode, a generic seed prompt
     (`ally-be/src/prompts/product_hub/understand_capture.txt`), behind an interface tests fake.
   - **Code checks the answer:** a type key that isn't a current type is dropped; the title and area
     are trimmed and capped. If the call fails, times out or is over the cap, the capture is still
     saved with a title cut from the words and no type, and the screen asks the person to pick one.
     A model never decides anything here beyond these suggestions (rule 3).
   - **Spend cap in code:** at most 60 understanding calls per person per IST day. Past it, captures
     save without the call.
   - **Similar ideas, in code:** up to three earlier Hub ideas whose words overlap, scored in
     ally-be over Hub rows only. Not the Roadmap's vector index: writing Hub content into that shared
     index would change what the old Roadmap's duplicate check shows other people (rule 9), and the
     repo-wide rule keeps Hub content in the Hub's own tables (rule 1).
3. **Act on it.** The owner can:
   - change the type, the area and the title;
   - **Save it for later** (it stays Not started and asks nothing) or **Start the interview now** (the
     idea moves to In interview and the screen says "Interviews come soon", with no agent behind it);
   - **Link it as evidence** to a similar idea, or dismiss it as not related (nothing stored);
   - start a Not started idea's interview later, from its page.
4. **Speaking.** The mic reuses the admin dashboard's existing speech to text: the Roadmap's
   `useDictation` hook and `DictationButton`, sent to a Hub route that reuses
   `RoadmapIdeaTranscriptionService` (OpenAI transcription, in memory only). No new provider. The Hub
   route records `llm_usage` under `product_hub_dictation` and needs only `PRODUCT_HUB`, not a Roadmap
   role. The words land in the box, editable, and are never sent on their own. The shared hook and
   button keep their current behaviour, pinned by their existing tests plus one for the new option.
5. **Home.** Replace chunk 02's empty Home with the canvas board: greeting, the conversation (what
   was said, then the "what I understood" card), the input with mic and send, and on the right **My
   ideas** (newest first; title, type, area, state; a state filter). On a phone the lists move
   under the conversation and the input stays at the bottom (board "Home · phone"). Each idea opens
   a simple page with its words, what was understood and the same actions.
6. **Gating.** Every new route sits on a controller behind `PRODUCT_HUB` at class level, and each
   read and write is scoped to the caller's own captures, except the similar-ideas lookup, which reads
   Hub rows only. No job, queue, notification or email. The toggle-off spec sweeps the new
   controller.

## Not in this chunk

Interviews and the Idea agent (chunks 05–06), piece states on My ideas ("Case 3 of 7"), attaching
files, linking to old Roadmap items, grouping Not started ideas (chunk 13), and anyone else's ideas.

## Done when

- The owner can, locally, type or speak an idea, see what was understood, save it or start its
  interview, and find it under My ideas.
- With the toggle off, nothing changes for anyone: the new routes refuse, the sidebar and the old
  Roadmap's dictation behave as before (tests show it).
- Jest covers the understanding rules (type check, fallbacks, the daily cap), the similar-ideas
  scoring, ownership on every route, and the toggle-off sweep. Vitest covers Home's capture flow,
  the fallback when nothing was understood, save it for later, start the interview, and My ideas
  with its state filter.
- The migration runs up, down and up on local Docker Postgres. ally-be tests, lint, typecheck and
  build pass; so do the admin dashboard's.
- `docs/product-hub/notes/CHUNK-04-NOTES.md` <!-- docs-path-lint: planned --> has the code map,
  decisions, Context Library codes applied, "How to try it locally", and the `Manual:` line.
