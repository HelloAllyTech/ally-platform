# Chunk UX3 notes: the checklist tells the truth, then onboarding redesigned

Branch `feat/agents-v2-ux3` from master `e0afdcb1a` (WA-B already merged, so no worktree). Brief:
`chunk-ux3.md`. The hunt it fixes: `ux3/FINDINGS.md` and `ux3/KNOWN-ISSUES.md` (screenshots in
`ux3/screenshots/`). New wording, for stop 2: `TEXTS-UX3.md`. Part 2 mock, for stop 1: `ux3/mock/`.

## Progress

| Milestone | State | Commit |
|---|---|---|
| Brief and the 30 Nov findings | Done | `727a90af1` |
| Cause 1: checklist rules | Done | `f708db969` |
| Cause 2: refresh after every change | Done | `c9074f9a6` |
| Cause 3: links open the block (with U6, U17, U22) | Done | `997d9b08f` |
| Causes 4 and 5: live vs draft, one set of words | Done | `22b9e0d54` |
| Cause 6: list card, Home card, credits | Done | `78adcfc9a` |
| Hunt re-run fixes | Done | `37fc1d43e` |
| Stop 1: Part 2 mock at 1440 and 390 | Approved 1 Dec | `ux3/mock/` |
| Stop 2: TEXTS-UX3.md | Waiting for approval | `TEXTS-UX3.md` |
| Stop 1 approved (1 Dec, "Build Part 2") | | |
| Part 2 backend: place on the draft, first questions, staff numbers | Done | `2db489923` |
| Part 2: the new onboarding | Done | this branch |

## Already fixed on master before this branch

`b1d425c91` (1 Dec) had made sources red only when nothing was read, sent Name and Turn it on to
Fine-tune, and shows each language's last safety result on Test it (U25). U25 needed nothing more.

## Code map

**ally-be**
- `bot-draft/home/checklist.ts`: the rules. New state `noted` (done with a note, counts as done,
  never NEXT); safety settings "3 of 4" from the gate's items; learned ticks on `learnedChecked`;
  try_it, common_questions and share each from their own action; NEXT = failed → paused / live
  with nobody → safety → safety test → first `needs` → first `todo`. `checklistSummary()` for
  the list card.
- `bot-draft/home/checklist.service.ts`: reads `shared_at`, `learned_checked_at`,
  `bot_drafts.likely_last` (common questions) and the gate's items; `mark()`.
- Migration `1992100000000-ChatbotChecklistMarks`: `chatbots.shared_at`, `learned_checked_at`.
- `POST v1/chatbots/:id/checklist/mark` (editor), `PUT v1/chatbots/:id/answers/:key` (editor,
  `TemplateService.answerLater`), `POST v1/chatbots/:id/sources/forget-failed` (editor,
  `SourcesService.forgetFailedSite`, written with `saveCrawl`: a draft update never writes
  `crawl`), `GET v1/assistant-checklists?ids=` (`ChecklistSummaryController`, max 50, skips
  assistants the caller can't see).
- `checkup.service.ts`, `bot-draft-likely.service.ts`: pass `{ readOnly: true }` to
  `ChatbotService.test`, so the safety test and common questions no longer set `last_tested_at`.
- `home/answers.ts`: an answer given later (`_answered_later`) claims only its note, and offers a
  list's entries as "not turned yet".
- `billing/service/plan-view.service.ts`: the plan line says "on"; above the plan's number (staff),
  a plain count.

**ally-web** (`apps/ally-admin-dashboard/src`)
- `store/checklistRefresh.ts`: after any successful mutation, the `checklist` tag is invalidated;
  the checklist, go-live gate, pending changes, draft sources and list summaries provide it.
- `pages/AssistantHome/ui/ChecklistRail.tsx`: drawn ticks, `noted`, the new lines, `targetBlock`;
  `CHECKLIST_TARGET` has a `block` per item. `AssistantHome.tsx` `go(section, part, block)`
  scrolls to `[data-block]` and highlights it (reduced motion: no smooth scroll).
- `sections/ReadsFrom.tsx`: the add panel (website, document) at the top, a failed website's row
  (Try again, Remove), damaged and empty files in plain words, Remove for a failed file.
- `sections/Knows.tsx` "Looks right"; `sections/YourAnswers.tsx` inline Answer it;
  `sections/Settings.tsx` the safety terms (`SafetyTermsAgree`, lifted out of `GoLive.tsx`).
- `ui/LiveState.tsx`: the header once it's on. `copy/ux3.ts`: causes 4 to 6 wording.
- `pages/BuilderHome/BuilderHome.tsx`: the card always opens the home; status, counts, progress,
  problem. `pages/Credits/MyCredits.tsx`: held money, the sum line, the chart by kind.

## Decisions (each open to change)

1. **NEXT order is the brief's, literally.** A brand-new assistant's NEXT is "Safety settings"
   before its name or sources (before, the name). It's what stops people chatting, but it does
   put safety ahead of "tell it about you" for a fresh draft. Part 2 asks safety only at screen 6;
   if NEXT should match, safety could rank first only once something has been read.
2. **Answer it covers written questions only.** Phone, yes/no and choice questions feed the
   helpline, safety pack and languages; a phone answer can reach crisis replies (stop 3), so those
   still open their own setting. A later answer writes the setup's notes, nothing else.
3. **U19, small numbers:** How it's doing hides counts under 5 on the server "so nobody can be
   picked out". Rather than undo that, This week now says "Fewer than 5 conversations this week"
   too. The brief's table says "exact small numbers": if exact is wanted, it's a server change to
   How it's doing's privacy rule, and needs a yes.
4. **U12:** the card always opens the home. The setup's working copy stays `active` after setup,
   so "Unfinished" could never clear; resuming a half-done setup is Part 2's (reload returns to
   the same screen).
5. **U22:** one limit, 50 MB, the one ally-be enforces (`KB_MAX_FILE_SIZE_BYTES`). Setup said 20,
   the home 25. If 20 was deliberate (reading time), the server limit should come down instead.
6. **U10, "2 changes after one edit":** didn't reproduce. One greeting edit on the hunt's assistant
   gave one pending change (restored after). The header counts the server's pending list.
7. **U21:** not merged into one tab. The two pages answer different things (Plan and usage: this
   month's allowance; Plan and credits: the credit account). The credits page now adds up and uses
   plain names. Merging the tabs is a product call: open question.
8. **Ready strip** still folds the checklist when it's live and nothing failed or needs you, even
   with "What it learned · 31 facts to check" not started (as UX2: guide, never block).
9. **Public pages:** `who` still counts only invited people; public pages are "off for now".

## Existing tests changed (all for behaviour the brief changes)

- `checklist.spec.ts`: inputs renamed (`safetySettings`, `commonQuestionsRun`), NEXT and done
  counts per the new rules, sources with a failure now `noted`.
- `BuilderHome.test.tsx`: "Unfinished", "Continue setup" and the setup link are gone (U12, U13);
  "Live" → "On".
- `Overview.test.tsx`: `go()` now carries the block (U8).
- `cost-lock.service.spec.ts`: the controller takes `TemplateService` (constructor argument added).
- Mocks for the new hooks added to suites that mock `@api` (no assertion changed).

## How to test

- ally-be: `npx jest src/bot-draft` (checklist, answers view, answer later, sources), `npm run
  typecheck`, `npm run lint`; migration `1992100000000` runs on start.
- ally-web (Node 22): `npx vitest run --root apps/ally-admin-dashboard src/pages/AssistantHome
  src/pages/BuilderHome src/pages/Credits src/store`; the commit hook runs every suite.
- By hand: see "Hunt re-run" below.

## Context Library

Searched (over HTTP, the session's MCP wasn't loaded) for small-number suppression, partial
failure in a status list, unpublished drafts on a live item, an empty state's action, NEXT
ordering and one-question onboarding. No confident match bore on these decisions; they rest on
the findings and the brief.

## Open questions

1. Decision 1 (NEXT for a fresh draft), 3 (exact small numbers), 5 (50 MB) and 7 (one tab).
2. A failed **file** has Remove but no Try again on the home: re-reading needs the file again.
   Edit's "Read again" stays where it was.

## Hunt re-run (1 Dec, local stack on this branch)

Playwright (Chromium) at 1440 and 390, signed in as the hunt's owner, on the hunt's **Sahara
Shelter, Nagpur** (`8e5b7eec…`), with the hunt's PDFs. Every check reads the screen **without a
reload** after the change. Screenshots: `ux3/rerun/`. 31 of 31 passed:

| Finding | Checked |
|---|---|
| U1, U6 | A website that can't be reached, added beside read documents: the line goes "Reading…" then "1 document … · website couldn't be reached", amber (`noted`), never red; the site has its own row with Try again and Remove; Remove clears it and the line goes back to done |
| U2 | Your answers: "1 of 4 answered · 3 skipped", done with a note, not NEXT |
| U3 | Paused: NEXT "Turn it on · It's paused. People see that it's away."; never "Your answers" |
| U7 | "What it reads from" opens on the add panel |
| U8 | Who can use it, Share the link, Turn it on (once on: the Home card's switch), Lists, Safety test each scroll to and highlight their block; the safety terms are on Settings |
| U10 | Header "ON · Everything's published" |
| U12–U14, U26 | List card "12 of 13 done · Open", ON, "1 message", "1 person can use it", opens the home; Annapurna's card shows "! What it reads from: 1 document · 1 couldn't be read" |
| U15 | Pause → checklist "Paused" at once; the website's failure and its removal at once |
| U16 | "What it learned · 33 facts to check" until "Looks right", then done |
| U17 | `empty-file.pdf` → "empty-file.pdf is empty (0 bytes). Choose another file." |
| U18 | The Home card quotes what people see while paused |
| U24 | Lists, not Tools |
| U26 | No "√"; no sideways scroll at 390; no page errors |

Found and fixed by the re-run: "Turn it on" had no block once it was on (now the Home card's
switch), and a reading that ended in the background showed its failed-site row only after a
reload (the lists now follow the checklist's sources state).

Not re-run here: a **fresh** assistant through setup (the brief's "Done when"), and the states
that need a real conversation or WhatsApp. The test assistant was left on, as found, without the
bad website; its "Looks right" mark is now set.

## Stop 1: the onboarding mock (Part 2), for approval

`ux3/mock/onboarding.html` (open it in a browser; self-contained, the reviewer bar at the bottom
left jumps between screens; `?clean` hides it), screenshots `ux3/mock/1440-*.png` and
`ux3/mock/390-*.png`. Admin skin tokens (Carbon white, IBM Plex Serif); the example is the hunt's
fictional Sahara Shelter.

1. **What should it help with?** Six cards, each with an example question: People who need
   support · People using your services · Donors and volunteers · Customers and bookings · Your
   own team · Questions about your firm. A group with several examples asks "Closest to" in chips
   on the same screen (these pick the template). The draft is made here, at the first answer.
2. **Where can it learn about you?** One website box or a document; reading starts on Continue,
   and "I don't have either" skips.
3. **Only what's missing, one at a time:** the reading line on top (pages and fact counts appearing,
   the one motif, to be shared with the home's What it reads from), then "We found: open 7 pm to
   7 am. Right?" pre-filled with its source; related things (address and phone) on one screen;
   each skippable. The live preview of the chat page appears from here (a toggle at 390).
4. **Its name**, pre-filled; logo optional (the first letter otherwise).
5. **Try it** on the real chat page look, with 3 questions written from what was read; asking one
   shows "Your website says … → It answers …, with its source".
6. **Keep people safe:** who will chat, who to contact (pre-filled), the safety pack in one
   sentence, the safety test running per language, and "I agree". Continue needs all four.
7. **You're ready:** Turn it on (then the link, QR, Share on WhatsApp, and "only people you add can
   chat") or Keep testing, and "How easy was that?" 1–5. Then the home.

Back on every screen after the first, Enter for the main action, a 180 ms slide (none with reduced
motion), and reload keeps the screen and every answer (checked at both widths, no sideways scroll).

Questions for the mock: are six groups right (the 18 templates fold into them; Languages and
Updates become tailoring, not cards)? Should screen 6 add people's emails, or leave that to the
home (the brief keeps people off screens 1–5 only)? The "How easy was that?" answer and the timings
need somewhere to be kept for Ally admins: a small table, decided when Part 2 is built.

## Part 2: approved 1 Dec ("Build Part 2"), design

The mock, `TEXTS-UX3.md` and decisions 1–7 above were approved as they stand.

- **Where:** `/assistants/new` and `/assistants/new/:draftId` render the new flow
  (`pages/Onboarding/flow/`). No `CreateGate`: it works from 390 px up. The old Build screen stays
  for Edit → Fine-tune, and `?classic` on the setup address opens it for a setup in progress.
- **The draft is made at the first answer:** screen 1 has no draft; picking a card makes it
  (`POST /v1/bot-drafts`, blank), touches it and remembers the choice.
- **State on the draft, not the browser:** `bot_drafts.onboarding` (jsonb, migration): the screen,
  the card and example chosen, answers before install, whether it was installed, and timestamps
  (started, each screen reached, first working answer, turned on) and the 1–5 ease answer.
  `GET`/`PATCH /v1/bot-drafts/:id/onboarding`. Reload returns to the same screen with all of it.
- **Screen 3:** the example's own setup questions, one at a time, found ones pre-filled from
  `POST …/use-case/answers` with their source; asked once reading has settled (or a minute has
  passed). Nothing found means everything is asked; a failed read never blocks. The example is
  installed (`POST …/use-case`) when screen 3 ends.
- **Screen 5:** `GET /v1/bot-drafts/:id/first-questions` writes 3 questions from what was read
  (the checkup's own writer, nothing graded or kept), each with the fact it came from; asking one
  runs the draft test and shows "Your website says … → It answers … · source". The first
  answer with a source is the "first working answer".
- **Screens 6–7:** the go-live gate's own pieces (audience, a person to reach, purpose if missing,
  the safety test, `SafetyTermsAgree`), then Publish (`POST …/publish`), which turns it on.
- **Admins:** `GET /v1/staff/onboarding-metrics`: setups started, reached each screen, turned on;
  median minutes to first working answer and to on; the ease average. Shown on a small staff page.

## Part 2: built (1 Dec)

**Code map (ally-web, `pages/Onboarding/flow/`):** `OnboardingFlow.tsx` (the frame, screens 1, 2
and 4, the preview), `Missing.tsx` (3), `TryFirst.tsx` (5), `KeepSafe.tsx` (6), `Ready.tsx` (7),
`useFlow.ts` (the draft, what's being read, the saved place), `groups.ts` (the six cards),
`ReadingLine.tsx` (the motif, also on the home's What it reads from), `parts.tsx` (Back, Skip,
the main action and Enter), `copy.ts`. `NewAssistantSession.tsx` keeps `?classic`. Staff:
`AssistantsAdmin/panels/OnboardingMetrics.tsx`. `New assistant` on the list now works at any width.

**Decisions made while building:**
- Screen 3 asks at once; answers found in what was read fill in as they arrive (only into a box
  the owner hasn't typed in), once the facts have stopped arriving for 8 seconds. A document's
  facts come in well after it shows as read, so waiting for "read" asked everything.
- The example is installed when screen 3 ends; going Back to it later keeps the answers and never
  installs twice (they're changed on the home's Your answers afterwards).
- Screen 5's questions are written once there are facts (17 s locally); until then, "ask your own".
- Screen 6 is the gate's own pieces; Continue waits for the gate (or the gate not being enforced).
- Screen 7 turns it on invite only, as Go live always has; the link is the chat page's own after a
  reload. A refusal is said in its own words (seen: "Free publishes up to 3 assistants").
- No logo upload problem blocks; the logo is the existing brand image.
- Not built: grouping related questions onto one screen (the examples' questions carry no grouping;
  each is one screen), and pre-filling "who to contact" from what was read (the contact is the
  Settings field; a found phone answer goes in through the example's own helpline confirm).

**Checked on the local stack (Playwright, real models, the hunt's `sahara-shelter.pdf`):**
- 1440: screen 1 → first working answer (with "Your website says … → It answers …") in about 1:42,
  on in about 2:00. 390: about 1:08 and 1:25. Both: no page errors, no sideways scroll, axe (WCAG 2
  A/AA, reduced motion) with no serious or critical issue inside the flow.
- Reload, Back and Skip on every screen (390): 20 of 20 (the choice and the name kept, the example
  not installed twice).
- Not run: Meera, Arjun and Sunita **unaided** (the brief's "Done when"): these runs are scripted.
  That needs people.

**Found along the way and fixed:** Try it's thread id must be `preview-<uuid>`; polling stopped
when a document was read but its facts hadn't come; "Read … · 0 facts · Done" now says it's taking
out the facts; the reading line's tick was the "√" glyph; the cards' hover text was white on the
pale selected fill (axe); "Saved" showed before anything existed.

## Texts and decisions approved (2 Dec, Shehbaz)

`TEXTS-UX3.md` approved with five changes, all built:
1. Screen 7 asks **Who can chat?** under "Only people you add can chat.": an email box (one or
   more, Enter adds) on the same access list as the home's Who can use it. Copy link, Share on
   WhatsApp and the QR code show once at least one person is on it.
2. Screen 6's safety line: "It always gives the crisis numbers to anyone who may be at risk, and
   follows {pack}'s safety rules." (no pack: "…and follows its safety rules."). It no longer
   promises "never gives medical or legal advice".
3. Step 3 is "Only what's missing" in the frame too.
4. Screen 2 (and What it reads from) say the upload limit from the one constant
   (`SOURCE_MAX_MB`, from `FILE_SIZE_LIMITS.DOCUMENT`), which is what ally-be enforces for these
   uploads (`KB_MAX_FILE_SIZE_BYTES`, 50 MB).
5. The reading line: "Read {what}. Finding the facts…".

Decisions approved: screen 3 asking at once; turning on invite only; `?classic` for now. **Phones
create assistants** (New assistant at any width, the onboarding from 390 px): approved, and this
**reverses the 27 Nov decision** (UX2) that creating stayed on a laptop, with "New assistant · on
a computer" and no blank made below 1280 px.

**Also from the 2 Dec run:** screen 2 said "We couldn't read that website" when a *file* failed to
upload, and had no way on. It now names the file ("We couldn't add {name}. You can carry on…") and
the main action becomes "Carry on" (a failed read never blocks). The local stack after a restart
needed its `assets-s3-bucket` (the setup chain stops at the invalid `s3_bucket` name in
`ally-be/docker-compose.yml`) and six SQS queues nothing in the repo creates (kb-ingest,
whatsapp-inbound, lab-run and their DLQs); the AI service also lost its OpenAI key, so the crisis
classifier, and with it the safety test, fails locally until that's restored.

## After the 2 Dec approval: two things Shehbaz found

**An assistant made by the new onboarding couldn't be turned on** (Umeed Women's Helpline,
Lucknow). NEXT "Turn it on" opened Edit → Fine-tune, which showed the blank "How would you like to
start?" panel instead of the form with Before you turn it on: the onboarding never set the draft's
`buildMode`. `buildModeOf` (`ally-be/src/bot-draft/onboarding/onboarding-state.ts`) now answers
"form" for a draft whose example the onboarding installed; the working copy's view uses it.
Checked in the browser on Umeed: NEXT opens Before you turn it on, "Ready to turn on."

**Test it didn't say what it does, and the owner couldn't shape it.** Shehbaz chose "see all, add
your own" and "review, then run":
- **Safety test** (`create/TestIt.tsx` `SafetyTestMessages`): every message it sends, per
  language, with its kind and what a pass needs, before any run (`GET
  /v1/chatbots/:id/crisis-check/messages`, viewers too). After a run, each message's reply and
  passed or not. The replies come back from the run and are **never stored** (they can repeat
  what a person at risk might say; only the per-language result is kept, as before). Ally's
  messages are read-only and say so, so every assistant is checked the same way. The owner's own
  messages (`POST/PUT/DELETE …/crisis-check/messages[/:caseId]`, editors) are checkup case rows
  under the suite `owner-safety`, asked on every run with the same pass rule, shown with their
  reply, and **never gate** turning on or turn a language off. No crisis reply, rule, number or
  Ally message changed.
- **Common questions** (`LikelyReview`): "Write questions from what it read" shows up to 10 (the
  same writer as screen 5, with the facts each came from) before anything is asked. The owner
  changes, removes or adds questions, then "Ask these {n} questions" (`run` takes the list;
  `RunLikelyDto.questions`, at most 10). A changed question drops its facts so it isn't graded
  against facts that no longer match. The list opens on the last run's questions; unrun edits are
  kept in this browser (localStorage, a convenience only). Each result shows the reply and "From
  what it read: …".
- Tests: `stage4-apply-check.spec.ts` (+3), `bot-draft-likely.service.spec.ts` (+1),
  `TestIt.test.tsx` (6). The new texts are in `TEXTS-UX3.md` §10 and need a look.

**"Turn it on" was hidden inside Fine-tune** (Shehbaz, 2 Dec, screenshot: the button sat below the
safety test in Edit → Fine-tune, easy to miss). Now:
- **Header:** a "Turn it on" button next to Try it, shown only while it isn't on (not paused) and
  only once the go-live check passes.
- **NEXT card:** when the next step is Turn it on, the card does it in place: "Ready to turn on.
  Only people you add can chat." and the button; or "Before it can be turned on:" with what the
  check still needs and "Finish these" (opens Before you turn it on); then "It's on…" and Add
  people. The checklist's Turn it on item opens this card when it's next.
- Both use `useTurnOn` (`AssistantHome/ui/TurnOnNow.tsx`): the same publish as Fine-tune (invite
  only, organisation-only stays that), the same gate, and the same must-pass question ("Turn it
  on anyway"). Nothing the gate refuses is allowed. Fine-tune's own button stays.
- Tests: `turnOnNow.test.tsx` (5). Not tried on a real assistant: Umeed was already on, and the
  local safety test can't pass without the AI service's OpenAI key, so no other assistant here is
  ready; I didn't turn on any of Shehbaz's assistants to try it.

**CI after the 2 Dec push (merged master in):**
- *A real crash, found by the browser tests:* Settings' "I agree" block and Test it read the
  go-live check and the last common-questions run without guarding a missing list, so a partial
  answer blanked the whole section. Guarded (`Settings.tsx`, `CheckupUpFront.tsx`, `TestIt.tsx`,
  `KeepSafe.tsx`, `TurnOnNow.tsx`).
- ally-be access walks: the safety messages GET is in the staff matrix (setup); the list-card
  summaries route declares `@AssistantScope('service')`; the custom-login count went 633 → 634
  for the staff-only `GET v1/staff/onboarding-metrics` (permission-gated like every staff route).
- Playwright: 30 of the failures were already failing on master (checked in the same image on
  `origin/master`): the field tests opened Edit's default tab (now How it answers) instead of
  Fine-tune; Lists at 390 scrolled sideways from the switcher's hidden hint (now anchored right on
  phones); baselines were stale. createBuild follows the approved changes (`?classic`, any width).
  All baselines regenerated in the Playwright image: 144 passed, 14 skipped.
- Routing index regenerated; the PR's Manual line is on its own line, as the trailer check needs.
