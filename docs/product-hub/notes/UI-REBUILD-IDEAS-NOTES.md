# UI rebuild: the Ideas screens

The Product Hub's Ideas screens in the admin dashboard (Home, My ideas, the idea page) were rebuilt to
the revised design canvas (artifact `82c9089a-b50e-4b90-b77a-e60be1d5fc42`, boards Vision, Ideas ·
capture, Ideas · interview open, My ideas, and their phone versions). The aha moment is the idea
owner's: the first reply comes back already researched, with one question it couldn't look up, and
answering it is the interview.

Admin only. No ally-be or ally-ai change, no migration. Everything stays behind the owner-only
`PRODUCT_HUB` toggle: the screens are under the Hub routes, which already refuse anyone without it,
and nothing outside `pages/ProductHub/home/` and `copy.ts` changed. Roadmap, Opportunity and Needs you
files are untouched (chunk 08 works there).

Manual: none — the Hub is Dark and owner-only (`PRODUCT_HUB`, no default, no role grant); nobody
without the toggle sees anything new.

## What changed

| Board | Before | Now | Files |
|---|---|---|---|
| Ideas · capture (Home) | Capture box on top; "What I understood" card with type and area; similar ideas with "Link it as evidence"; **Start the interview now / Save it for later** | Greeting, earlier captures of this visit folded to one line each, your words, then **the Hub's reply**: title · type · area · "saved as your idea" with Change; a "Looking into it…" line while the research pass runs; **What I found** (research findings with their source, similar ideas with Link it as evidence, then "Linked as evidence. Undo"); **People who know this** (suggested people for the waiting question); **One thing I can't look up · 1 of about N**, the question with its quick picks as whole answers (label + consequence), Something else…, Pass to <name>, Not sure, and "Not now? It waits in My ideas and asks nothing." After the first answer: "1 question answered · Carry on in the idea". Composer at the bottom. **No Start button.** | `home/HubHome.tsx`, `home/FirstReply.tsx` (new) |
| Ideas · capture, side column | none | **Since <day>, without you** (unread "answered" and "withdrawn" updates, each linking to its idea) and **n things only you can answer** (links to Needs you). On a phone it sits above the conversation. Hidden when empty. | `home/SinceAway.tsx` (new) |
| Ideas · interview open | Facts and actions card, a separate question card with Earlier/Research folds, the pieces list, the words, a side column of evidence and similar ideas | **The card so far** header: title, type · area, state, a "Your words · evidence (n) · similar (n)" toggle that opens every detail the old page had (facts editable, words, pieces with evidence, linked, similar), and the **quiet progress line** ("The case: 3 of 8 settled · about 5 more questions", one mark per check). Below, **one conversation**: "Today, 10:12 · you sent this idea", your words, "Looked it up: …" lines, each earlier question and its answer in order ("Priya answered" when someone else did), cards out with someone where they were asked ("Passed to Priya · waiting 2 h"), sent-back cards and "Asked twice, still open" (chunk 07, unchanged behaviour), then the current question (Why I'm asking: to settle **<check>**, quick picks, Something else…, Pass to…, Not sure, Skip). Beside it, **The case so far**: each check ✓ met (with the quote it rests on and who gave it), ◐ partly met (the shortfall), ● asking now, "With <name>", ○ open. | `home/IdeaPage.tsx`, `home/IdeaInterview.tsx`, `home/CaseSoFar.tsx` (new) |
| My ideas | State tabs under the search | State as a select beside the search, with counts ("Not started (3)"), as the board | `home/MyLists.tsx` <!-- docs-path-lint: ignore --> |
| Not started ideas (imported, or older captures) | "Start the interview" button | "Not started: nothing is being asked about this idea." with a quiet **Look into it now** link ("I'll research it first and ask only what I can't look up."). HP9 still holds: nothing runs until someone starts it. | `home/IdeaInterview.tsx`, `home/IdeaParts.tsx` (`useStartIdea`) |

Copy: `homeCopy` (reply strings), `sinceCopy` and `dayName`, `ideaCopy` (card-so-far strings),
`interviewCopy` (rewritten for the conversation) in `copy.ts`. The old Start / Save for later /
"Interviews come soon" strings were removed.

## Decisions

- **Capture starts the interview.** The canvas has no Start button and the first reply must already
  show research and the first question. Today's API researches only inside an interview, so Home calls
  the existing `start-interview` action right after a capture succeeds (it pins the pieces and starts
  the deep pass, chunk 06). Spend: one deep pass per capture (about $0.005 in chunk 06's evals, capped
  at $0.30 a pass and $3 a person a day). See gap 1 for what this changes about Not started.
- **Quick picks are whole answers.** One click answers (the board's option buttons carry a
  consequence line); "Something else…" opens the owner's own words. On the idea page the box is open
  when a card has no quick picks.
- **Home asks only the first question.** After the first answer the reply says how many are answered
  and links to the idea, where the conversation goes on. That keeps Home a capture surface.
- **No Skip in the first reply.** The board's first reply has Pass to and Not sure only; leaving it is
  the "not now". Skip stays on the idea page.
- **"Since" is the oldest unread update.** There is no last-visit field; unread updates are what the
  owner hasn't seen. See gap 3.
- **The case so far reads chunk 05's pieces**, so its marks always agree with the lock rule; the
  progress line reads the interview view's `met`/`checks` [FP-2438]. Loading and research states say
  what the Hub is doing [FP-3136]. Home's side column shows work that moved, first thing [FP-1430].
- **Screenshots live outside the repo** (rule 1: Hub content never goes in the repo, and the
  screenshots show made-up test ideas): the shared notes folder for this session group,
  `ui-rebuild-ideas/` (home-first-reply-question, home-after-answer-since, home-first-reply-no-ai,
  idea-conversation-top, idea-question-card, idea-phone).

## Gaps (shown as nothing rather than invented)

1. **Ignoring the first question leaves the idea In interview, not Not started.** The canvas (HP9
   note) wants research on capture while the idea stays Not started until the owner answers. That
   needs ally-be to run a deep pass for a Not started idea and move it to In interview on the first
   answer. Today `begin()` refuses anything not In interview. The waiting card asks nothing more
   either way (no reminders on your own ideas), so behaviour matches; only the state label differs.
2. **Usage numbers and tickets in "What I found"** appear only when the research pass records them;
   there are no analytics or support-inbox tools on the Hub gateway yet (only code, wiki and Hub rows).
3. **"Since <day>"** has no last-visit field; it uses unread updates (read on Needs you). A
   `lastSeenAt` per person would make it exact.
4. **Pieces locking ("Strategy fit locked") and Opportunity results ("hit its target")** have no
   update kind; only answers and withdrawals show under Since.
5. **"…then it goes to Priya for Strategy fit"** on the progress line and "Once this locks, Priya
   gets Strategy fit" in the side panel: the Hub doesn't yet know who takes the next piece (chunks
   08–09). The line stops at the count.
6. **The similar idea is linked automatically on the board** ("I linked it as evidence. Undo"). The
   capture API returns similar ideas without linking, so the owner links it (then Undo). Auto-linking
   is a backend decision.
7. **Capture text "Answer, or tell the Hub something new"**: the composer only captures new ideas; the
   question has its own Something else… box, so a reply is never mistaken for a new idea.
8. **Attach a file** and **Hub search** (HubNav) are not built.

## How to test

1. `npx vitest run --root apps/ally-admin-dashboard src/pages/ProductHub` (91 tests: the first reply
   starts research, shows findings, people, the question and answers it inline, Undo on a link, Since
   and Needs you, the conversation order, quick picks answer, case marks, progress line, chunk 07's
   passing on the idea page, My ideas select).
2. `npx tsc --noEmit -p apps/ally-admin-dashboard/tsconfig.app.json`, `npm run lint`,
   `npm run format:check`, `npm run build:admin`.
3. Toggle off: unchanged. No route, guard or header changed (`visibility.test.ts` passes); the new
   queries run only inside Hub pages, which refuse without `PRODUCT_HUB`.

## How it was tried locally

ally-be from `master` on :8001 (Docker Postgres and Redis), the admin from this work on :8081, signed
in as the seeded admin, who holds `PRODUCT_HUB`. Captured two made-up ideas through the real flow
(understood, similar ideas, pieces pinned, interview started; with no local ally-ai the pass fails and
the reply says "I couldn't finish looking into it just now"). Then seeded a finished run with two
findings, an answered card, a card passed to a second account and a waiting card with quick picks in
the local database, and checked Home, the idea page and a phone width. Answering a quick pick on Home
saved the answer and the reply moved to "1 question answered · Carry on in the idea".

## Fidelity pass (12-08, parked: on branch hub-fidelity, not on master; the canvas is being revised)

Prod (frontend-v1.124.0) didn't look like the "Ideas · capture" board on a wide screen. Fixed, Hub
pages only:

| Board says | Was | Now |
|---|---|---|
| IBM Plex Sans, dense (rows 13–14px, meta 12px) | Admin-wide IBM Plex Serif | `hub-sans` on the Hub's root switches the Hub to Plex Sans (Light, Regular, SemiBold, self-hosted from `@ibm/plex-sans` like Serif and Mono in `styles.css`). Text that asks for `font-serif` (a document's body) or `font-mono` keeps it. Outside the Hub nothing changes, and the faces only download when a Hub page draws text. My ideas heading 16px and idea titles 14px; reply meta 12px; sentence-case eyebrows. |
| Three columns filling the width: My ideas ~400px, the conversation, a 300–360px side column | Home capped at 1200px, My ideas 440px, side column stacked until xl | No cap. My ideas 320/360/400px by width, side column beside from xl (300px, 360px from 2xl). The idea page (was 1280px), Opportunity and Document pages (were 1100px) fill the width too; a document's body keeps its 760px reading column. |
| Greeting at the top, composer at the bottom of the column | Composer right under the greeting | The conversation settles above the composer, which sits at the bottom of the column however little there is. |
| Side column always there | Hidden when empty | "Without you · Nothing has moved on your ideas since you last looked." and "Nothing only you can answer", so the layout doesn't jump. |

Left out, as they'd be fake: the header's "Search ideas, Opportunities, people" (no Hub search
endpoint yet) and the composer's attach button (gap 8). The composer keeps "Type, or press the mic
to speak": the board's "Answer in your own words, or start something new" would invite answers that
the composer would save as new ideas (gap 7).

Compared at 1440 and 2000px, with ideas and with none, in the shared notes folder `ui-fidelity/`.
Opportunity and Document pages had no local data, so they were checked in code only.
