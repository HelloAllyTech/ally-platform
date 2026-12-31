# Chunk 10e: User interviews in the Hub

**Approved by the owner on 2026-12-09.** Part 1 ships in the same release as chunk 10d (Opportunity
parity). Part 2 is a later, separate release.

**Design:** the design console boards in the row "User interviews in the Hub (9 Dec)":
`HubInterviewNote`, `HubInterviewNew`, `HubInterviewPhone` (Part 1) and `HubInterviewEvidence`
(Part 2). The boards live with the owner, not in this repo.

## Part 1: the notes, inside the Hub (built)

The old Roadmap's User Interviews moves into the Hub's left panel. The notes, their API and their
rules stay exactly where they are: the Hub reads and writes `roadmap_interview_notes` through the old
Roadmap's endpoints (`GET/POST/PATCH/DELETE /v1/admin/product-roadmap/interview-notes`). No Hub table,
no migration, no ally-be change. The existing notes appear as they are.

What a `PRODUCT_HUB` holder sees:

- **Left panel:** New idea · Needs you · **Interviews**. Interviews shows for whoever could open User
  Interviews in the old Roadmap (`view:admin:product-roadmap` and the `product_roadmap` toggle). On its
  pages the panel's middle is the notes list instead of the Roadmap list.
- **The list:** "Interviews" and "+ New note" (for holders of the Roadmap's vote permission, the same
  rule as the old "New interview" button), a view field (All notes, Mine) with its count, then the
  notes newest first: who was spoken to, then the date and the author's first name.
- **A note** (`/product-hub/interviews/:id`): "Interview note · date · by name", the who as the
  heading with the reminder "a role and organisation only", the notes (paragraphs; a paragraph that is
  wholly a “quote” is set as a quote). An older note's interviewee and transcript are shown as they
  are. **Edit** and a **⋯** menu with **Delete note** (a confirmation first) show only to the author or
  a Roadmap manager, the rule ally-be already enforces.
- **New note / Edit** (`/product-hub/interviews/new`, `/:id/edit`): Who you spoke to (required; a role
  and organisation, never a name), When, Notes (required, 5,000 characters at most, the old limit),
  and a "Keep people safe" panel. Who is saved as the note's `title` and Notes as its `summary`. Editing
  sends only those two fields, so an older note's interviewee and transcript are untouched.
- **When** is the day the note is saved (`createdAt`), shown read-only. The old table has no other
  date, and this chunk adds no column. A date the person picks needs either an additive column or
  letting the old DTOs take `createdAt`; that's a decision for the owner (see Open questions).
- **Phone:** `/product-hub/interviews` is the list with a full-width "+ New note" under it; a note and
  the form stack in one column.

Only for `PRODUCT_HUB` holders (everyone else sees no change, with tests):

- User Interviews leaves the admin sidebar (`utils/navigation.ts`, in the chunk 10a menu switch).
- It leaves the old Roadmap's ⋯ menu and the phone More sheet (`RoadmapAreaNav.tsx`).
- It leaves the Hub's Tools menu (`HubHeader.tsx`); the Hub is only reachable with the toggle, so this
  one needs no check.
- `/user-interviews` redirects to `/product-hub/interviews` (`UserInterviewsRoute` in
  `RoadmapAreaPages.tsx`, inside the route's existing permission and Roadmap-role gates).

Not shown, because it isn't built (no "Coming soon"): the board's "What the Hub found", Supports,
Possible match, "Make it an idea", the "Not linked yet" and "Possible matches" views, the badges on
list rows, and the form's "On save, the Hub reads it…" line. The "Keep people safe" panel drops "the
Hub removes any it finds", since nothing removes them yet.

### Code map

| Where | What |
|---|---|
| `pages/ProductHub/interviews/useInterviewNotes.ts` | The old API's notes (one `limit: 500` read the list and pages share), the people list for author names, who may write or change a note, the view (All notes, Mine) |
| `pages/ProductHub/interviews/InterviewsList.tsx` | The panel's middle on Interviews, and the phone list |
| `pages/ProductHub/interviews/InterviewsPages.tsx` | The index, a note (with the ⋯ menu and delete), the new and edit form |
| `pages/ProductHub/interviews/copy.ts` | Every word on these pages |
| `pages/ProductHub/HubPanel.tsx`, `hubRoutes.ts`, `ProductHub.tsx`, `HubHeader.tsx` | The nav item, the addresses and routes, the phone title, Tools without User Interviews |
| `utils/navigation.ts`, `pages/Builder/roadmap/components/RoadmapAreaNav.tsx`, `pages/Roadmap/RoadmapAreaPages.tsx`, `routes/RouteLayout.tsx` | The toggle-holder-only hiding and the redirect | <!-- docs-path-lint: ignore -->

(All under `ally-web/apps/ally-admin-dashboard/src/`.)

### Tests

`pages/ProductHub/__tests__/interviews.test.tsx` (panel item and its gate, list and views, the note,
author/manager rights, delete with confirmation, create and edit payloads, redirects);
`pages/Roadmap/__tests__/userInterviewsRoute.test.tsx` (toggle off: unchanged; toggle on: redirect); <!-- docs-path-lint: ignore -->
`pages/Builder/roadmap/components/__tests__/RoadmapMoreMenu.test.tsx` (the ⋯ menu and phone sheet, with and
without the toggle); `utils/__tests__/navigation.test.ts` and `pages/ProductHub/__tests__/visibility.test.ts`
(the sidebar: unchanged without the toggle; with it, User Interviews leaves along with Roadmap).

Context Library applied: FP-3278 (required fields marked), BL-0059 (an empty Who or Notes can't be
saved), FP-1228 via the earlier chunks' rule (hide what isn't built).

Manual: proposal to be filed when the release goes out. The change is visible only to `PRODUCT_HUB`
holders (the owner), so `Manual: none — Dark, owner-only (PRODUCT_HUB)` also holds.

### Open questions

1. **A chosen interview date.** When is the day the note is saved. Picking a date needs an additive
   `interviewedOn` column (ally-be, a migration) or the old DTOs accepting `createdAt`. Owner's call.
2. **More than 500 notes.** The list reads one page of 500 (the old API's ceiling). Today there are
   42. Past 500, the list needs "Load more" as the old Roadmap list has.
3. Older notes' `interviewee` may hold a name. They are shown as they are (the brief said so); a
   one-off clean-up is the owner's call.

## Part 2: the Hub reads the notes (later, a separate release)

Not built. Each item needs a brief of its own and the owner's go:

1. **The Hub reads each note** for pains and requests, on save and once for the existing notes
   ("What the Hub found", with the date it read it). A small model call per note, with a registry row
   and a `product_hub_` label, within the Hub's caps. Names, phone numbers and emails are removed
   before anyone else reads the note (then the form's "Keep people safe" line can say so).
2. **Supports and possible matches:** a note links to the ideas and Opportunities it supports. Strong
   matches link on their own; possible ones show on the note with **Link** and **Not related**. The
   list gets its badges and the "Not linked yet" and "Possible matches" views. Needs a Hub link table
   (additive migration).
3. **Make it an idea:** a pain nothing matches becomes a Not started idea, with the note as its
   evidence.
4. **"From user interviews"** on an Opportunity, below the PRD: the linked notes with their quotes,
   and "Link a note".
5. **A Needs you match card** for the idea's owner, only when a link needs their yes ("A note may
   support your idea": Link it, Not related).
6. **The interview agent searches notes** as part of research first, so it doesn't ask what a note
   already says.
