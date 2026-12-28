# FX21 cause C: go-live and access (TA-4, TA-14, TA-23, TA-24)

Source: `MANUAL-TEST-AF1-FULL-RESULTS.md` (AF1 full test, 23 Dec). Unit tests only. No server, no
database, no model calls.

## TA-4 · "Anyone with the link" never takes effect on a live bot (High)

**What was wrong**
- The intended design is in `config-fields.ts` (`isOutsideStaged`) and
  `ally-be/docs/good-bots-what-waits-for-apply.md`: every change to a live bot waits for Apply. Access
  needs a confirm first, then waits too. So `pageAccess` = `waiting` after Edit → Channels → Confirm is
  correct. Who can chat is a setting held outside the working copy (`ConfigRegistryService.hold`).
  It goes live only through `POST change-history/waiting/apply` (`applyWaiting`).
- The home header's **Publish changes** (`LiveState.tsx`) read only the working copy's pending list
  and called only the working copy's Apply. A held setting was never counted, named or published,
  so it stayed `waiting` for ever. The greeting was a working-copy field, so it was the only change
  offered. The workspace's own "Waiting to go live (n)" panel could apply it, but the header never did.
- Share → Who can use it (`WhoMayChat.tsx`) hid "Public" unless the page was public already. It
  never read `publicAllowed`.
- The toast's state clause was "Waiting to go live." A waiting row only exists on a live bot, so the
  toast read as if the bot weren't live.

**Fix**
- ally-be: the waiting list (`GET change-history/waiting`) now marks each row `held: true` when it is
  held outside the working copy (`detail.held === 'outside_working_copy'`).
- ally-web `LiveState`: it also reads the waiting list. It counts and names the held rows, and
  Publish applies the working copy as before, then the held rows by id through
  `applyAssistantWaitingChanges`. The reasons for anything not applied are shown as before. The
  apply mutation now also refreshes the home and the page (`:home`, `:page` tags), so Share and the
  page show the new access.
- ally-web `WhoMayChat`: when the platform allows public pages (`page.publicAllowed`), it offers
  "Anyone with the link". Picking it asks first (an inline confirm). Then it saves the page's
  access at once through the home field, as "Only people I add" already does there. The server
  still refuses public when the platform turns it off. The current choice is shown checked. With
  public off, nothing changes (the existing UX2 test still passes).
- ally-be `change-sentence.ts`: the state clause for a waiting row is now "Not published yet." (the
  header's own words). `STATE_TAIL` still recognises the old clause, so stored summaries strip the
  same way.

**Files**
- `ally-be/src/assistant-copilot/controller/assistant-copilot.controller.ts`
- `ally-be/src/assistant-copilot/history/change-sentence.ts`
- `ally-be/src/assistant-copilot/history/test/change-sentence.spec.ts` (updated: new clause; why: TA-4)
- `ally-be/src/assistant-copilot/test/change-event.view.spec.ts` (updated: new clause; why: TA-4)
- `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/ui/LiveState.tsx`
- `ally-web/apps/ally-admin-dashboard/src/types/assistantWorkspace.ts`
- `ally-web/apps/ally-admin-dashboard/src/api/assistantWorkspace.ts`
- `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/sections/WhoMayChat.tsx`
- `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/copy/tf1.ts`
- Tests: `…/AssistantHome/__tests__/fx21LiveStateHeld.test.tsx` (new),
  `…/AssistantHome/__tests__/fx21PublicChoice.test.tsx` (new). Mocks for the two new hooks were added to
  `ux3Header.test.tsx`, `AssistantHome.test.tsx`, `readOnly.test.tsx` and `shell.test.tsx`. Those tests
  mock `@api` hook by hook, so they would otherwise fail with "no Provider".

## TA-14 · The checklist ignores the purpose saved through the Copilot (Medium)

**What was wrong**
- AF1's readiness function (`bot-draft/home/readiness/readiness.ts`, `ReadinessService`) is already a
  thin adapter over `GoLiveGateService.checklist`. So are the home checklist (`checklist.service.ts`),
  the gate and the Copilot's tools. There is one function; it was wrong in one place.
- The gate's purpose item counted only the purpose id (`purpose`: answer, enquiries …). The
  Copilot's interview saves "What it is for, in your words" (`purposeNote`). So the item stayed open
  until the form's radio set an id. A bot with a note and no id runs fine: the note goes into its
  instructions (`knowledge-request.ts`), and a null purpose "runs exactly as before"
  (`chatbot.entity.ts`).

**Fix**
- `go-live-gate.ts` (purpose item only, kept small because cause B edits this file): the item is done
  with a purpose id **or** non-blank own words.
- `go-live-gate.service.ts`: it reads `purpose_note`. It takes `purposeNote` as an override. The
  checklist passes the working copy's note (`noteOf`). TR-18's "publish first" message also covers a
  note that is only in the working copy.
- `go-live.ts` and `bot-draft-publish.service.ts`: publish passes the note it is about to write, so
  go-live agrees with the checklist.

**Files**
- `ally-be/src/chatbot/safety/go-live-gate.ts`
- `ally-be/src/chatbot/safety/go-live-gate.service.ts`
- `ally-be/src/chatbot/service/go-live.ts`
- `ally-be/src/bot-draft/service/bot-draft-publish.service.ts`
- `ally-be/src/bot-draft/test/bot-draft-publish.service.spec.ts` (updated: the gate call now carries
  `purposeNote: null`; why: TA-14)
- Test: `ally-be/src/chatbot/safety/test/go-live-purpose-note.fx21.spec.ts` (new). It covers the gate,
  the checklist and `ReadinessService` together.

## TA-23 · "Knowledge: Needs something" with an indexed brochure and 31 facts (Medium)

**What was wrong**
- The Parts list (`components/assistant-workspace/parts/partList.ts`) marks a row "!" while any
  checklist item placed there is not done. Knowledge held four items: `answers`, `sources`, `learned`
  and `common_questions`.
- `learned` is `todo` until the owner presses "Looks right" (UX3 U16, deliberate, with its own test).
  The workspace's Knowledge part shows the knowledge book when the book is on, and the book has no
  "Looks right" button. So the row couldn't be cleared from there.
- `common_questions` (run the ten common questions) is a test, in the checklist's "practise" stage
  beside Try it. It is not something Knowledge lacks.

**Fix** (web only; the checklist and its count are unchanged)
- `common_questions` is placed on **Preview** (where Try it is).
- `learned` never decides a row's mark (`NEVER_NEEDS`). It still counts in the row's `left` and in
  "N left to do", and Home's rail still says "31 facts to check". Knowledge's ✓ / ! now comes from its
  sources (and the template's answers).

**Files**
- `ally-web/apps/ally-admin-dashboard/src/components/assistant-workspace/parts/partList.ts`
- `…/assistant-workspace/__tests__/pl1Parts.test.tsx` (updated: the "!" case now uses a source still to
  add; why: common questions moved to Preview)
- `…/assistant-workspace/__tests__/pl1PartList.test.tsx` (updated: Preview's ✓ case now has the common
  questions run; why: same)
- Test: `…/assistant-workspace/__tests__/fx21PartsKnowledge.test.tsx` (new)

## TA-24 · Greeting keeps the old name; the footer names the bot as the organisation (Low)

**What was wrong**
- Template greetings are filled once at install ("Hello, I'm the bot for {name}. …",
  `library-template.service.ts`), and the starter greeting is filled the same way (`starter-bot.ts`). A
  rename changed only `name`.
- The page notice ("The AI and people at {organisation} may read this chat") used
  `branding.title || chatbot.name`, and the page title is the bot's name.

**Fix**
- `bot-draft/greeting-name.ts` (new): `greetingAfterRename(greeting, old, new)` returns the greeting
  with the new name only when the greeting is exactly a generated one (any library template's
  greeting, or the starter greeting old and new) filled with the old name. Builder-written or
  edited text returns null and is never touched.
- `WorkingCopyService.editField('name')`: such a greeting is replaced in the same patch. On a live
  bot it waits for Apply with the name. It gets its own History row (form edits; a Copilot rename
  records only the name row through the registry, but the greeting still follows).
- `BotPageService.findAvailable`: it adds `organisation`, the name of the working copy's tenant (the
  builder's organisation when the bot was made). It is null when there is none or the read fails.
  `bot-page-public.service.ts` uses `organisation || branding.title || chatbot.name` in the notice, so a
  bot without an organisation reads as before.

**Files**
- `ally-be/src/bot-draft/greeting-name.ts` (new)
- `ally-be/src/bot-draft/working-copy/working-copy.service.ts`
- `ally-be/src/bot-draft/test/working-copy.service.spec.ts` (2 tests added)
- `ally-be/src/chatbot/bot-page/bot-page.service.ts`
- `ally-be/src/chatbot/bot-page/bot-page-public.service.ts`
- Tests: `ally-be/src/bot-draft/test/greeting-name.fx21.spec.ts` (new),
  `ally-be/src/chatbot/bot-page/test/bot-page-organisation.fx21.spec.ts` (new)

## Tests run

- ally-be jest: the 4 new specs plus go-live-gate, working-copy.service, change-sentence,
  change-event.view, readiness, checklist, bot-page.service, config-registry.service,
  confirm-knowledge, copilot-memory, bot-draft-publish.service, publish-go-live-gate,
  bot-page-public.service and controller, widget-public.controller, what-waits-for-apply and
  readiness.fx20.guard. **20 suites, 705 tests, all pass** (one existing assertion updated, see TA-14).
- ally-be eslint on every changed file: see the final report. `tsc --noEmit` (8 GB): see the final report.
- ally-web vitest: the 3 new files plus ux3Header, publicChoice, pl1Parts, pl1PartList,
  budgetAndAccess, AssistantHome, readOnly, shell, BuildScreen, whatsappChats, GoLive,
  partListNames.fx21 and shelf.mesh5. **16 files, all pass.** eslint: 0 errors. prettier: clean.
  tsc (app): see the final report.

## Texts (new or changed; all need approval)

| id | Where | English |
|---|---|---|
| C-1 | ally-be `change-sentence.ts` `W.waiting`: the state clause on a waiting change (toast, History, change cards) | "Not published yet." (was "Waiting to go live.") |
| C-2 | ally-web `copy/tf1.ts` `access.publicOpen`: the public choice in Share → Who can use it | "Anyone with the link" |
| C-3 | `access.publicOpenHint` | "Anyone who has the link can chat, with no sign-in." |
| C-4 | `access.publicConfirm`: the confirm before opening the page | "Let anyone with the link chat? They won't need to sign in." |
| C-5 | `access.publicConfirmYes` | "Yes, open it" |
| C-6 | `access.publicConfirmNo` | "Cancel" |

There is no Hindi or Hinglish for these: the admin screens are English only. A refreshed greeting
(TA-24) reuses the template's or starter's existing text, with the new name.

## For the next fix pass

- Two ways to change who can chat behave differently on a live bot. The workspace (Edit → Channels,
  the registry) waits for Publish. Share → Who can use it (the home field) applies at once, as it
  did for "Only people I add" before. Under phase 2's rule both should wait, or Share should say it
  applies at once. Not changed here.
- The workspace's panel and the History headings still say "Waiting to go live (n)" for the list of
  unpublished changes, and the header says "Publish changes". These could be one name.
- `ally-be/docs/good-bots-what-waits-for-apply.md` says "listed under Waiting to go live". That is
  still true of the panel; update it if the panel is renamed.
- The hand-over notice (`personJoinedNotice`, handover.service.ts), the first-reply notice when
  `SHOWS_NOTICE_ABOVE_CHAT` is off, and the run-failed and caring-decline lines still use the bot's
  name for `{organisation}`. The same `organisation` read could serve them.
- The home's own name field (`home-fields.ts` `name`, legacy home form) doesn't carry the greeting;
  only the working-copy path (form and Copilot) does.
- A Copilot rename doesn't add a History row for the greeting it carries; the registry's rename row
  only names the name.

## Open questions

- TA-23: should "Check what it learned" be closable from the book's Knowledge screen ("Looks right"
  there too)? For now it no longer marks Knowledge "Needs something", but it still counts in "N left
  to do".
- TA-24: is the working copy's tenant the right "organisation" for a bot an Ally staff member built
  for a customer? If staff build in Ally's own tenant, the notice would name Ally. An explicit
  organisation on the bot would be clearer.
- TA-4: is it right that Share applies public access at once, after its confirm, rather than waiting
  for Publish?
