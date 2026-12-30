# Chunk 10l: Bugs in the Hub, and reporting a bug from the Hub

**Owner's decision:** a bug skips the idea interview and goes straight to Bug Hunter. The Hub never
makes an idea out of something broken.

**Design:** the design console boards `HubBugs` (Part A) and `HubReportBug` (Part B). The boards
live with the owner, not in this repo.

## Part A: Bugs, inside the Hub (built)

Bug Hunter's bugs move into the Hub's left panel. The data, its rules and its labels stay Bug
Hunter's: the Hub reads the compat API (`GET /v1/bug-hunter-approvals/compat/findings[/:id]`) and
decides through it (`POST …/findings/:id/{approve,reject,fix-session,merge,release}`), with the same
request Bug Hunter's own table makes (`{status: "all", limit: 100}`), so the three screens share one
cache entry. No Hub table, no migration, no ally-be change for Part A.

Who sees it: whoever could open the old Roadmap's Bugs tab (`view:admin:product-roadmap` and the
`product_roadmap` toggle), inside the Hub (`PRODUCT_HUB`). Nobody else sends the request.

- **Left panel:** New idea · Needs you · Interviews · **Bugs**. Updates and Manual come from other
  chunks. Bugs carries a grey count of the bugs waiting on a decision (the Needs you bucket), only
  for people who may decide (`BUG_HUNTER_V2_VERDICTS`): nobody else is waited on. On its pages the
  panel's middle is the bugs list.
- **The list:** "Bugs" and **Report a bug** (opens the sidebar's own `ReportBugModal`, which posts
  `POST /v1/product-roadmap/bug-reports`; that mutation already refreshes Bug Hunter's list, so the
  new report appears once Bug Hunter has it). The picker is the bucket (Needs you, Failed, In
  progress, Backlog, Done, each with its count; Needs you first when it has anything, else In
  progress, Bug Hunter's own default) and typing in it searches. The filter button carries a count
  of filters on and holds severity, repo, source, age, duplicates only and Clear. Rows: the title
  (wraps to three lines, never an ellipsis), severity and status chips, a ×N chip for bugs that look
  the same, and source · reporter · age. A red dot marks a bug waiting on a decider.
- **A bug's page** (`/product-hub/bugs/:id`), a page, not a drawer: code · Bug · repo; the title as
  an H1 that wraps; chips; "Reported by … · when · where" (or "Found by Bug Hunter"). Then "In
  <first name>'s words" (the report's words without the labelled lines ally-be appends; "What Bug
  Hunter found" for a finding), Evidence, "How Bug Hunter plans the fix" (the study's cause and
  approach, with how sure), and Bug Hunter's work log. The right column: Status steps (Received →
  Investigating → Waiting for approval → Fixing → PR → Released; a bug closed without a fix says
  "Closed: …" instead), Details (severity, repo, source, screen, duplicates), Pull request, and a link
  to the bug on Bug Hunter's page.
- **Decisions:** Approve fix, Reject… (Bug Hunter's decline reasons and note), Start fix (Try the
  fix again after a failure), Merge, Release, each asking first. They follow Bug Hunter's drawer's
  rules for when each is offered, never on old history, and render **only** with
  `BUG_HUNTER_V2_VERDICTS`: hidden, not disabled, for everyone else, who get a read-only page.
  ally-be refuses each call without the toggle anyway.
- **Reporter and code:** v2's compat list carries no reporter (`report` is null). A reported bug's
  page reads its report through the old Roadmap's API (`GET /v1/product-roadmap/opportunities/:id`,
  by `reportedBugId`) for its code, who filed it and when. The list's meta line shows a reporter only
  when the list has one (old history).
- **Phone:** `/product-hub/bugs` is the list with a full-width Report a bug; a bug's page stacks in
  one column.

Only for `PRODUCT_HUB` holders who pass the old tab's gate (everyone else sees no change, with tests):

- The old Roadmap's Bugs tab (`RoadmapTopNav.tsx`) and the phone bar's Bugs link
  (`RoadmapBottomBar.tsx`) go.
- Bugs leaves the Hub's Tools menu (`HubHeader.tsx`); the Hub is only reachable with the toggle.
- `/roadmap/bugs` redirects to `/product-hub/bugs` (`RoadmapBugsRoute` in `RoadmapAreaPages.tsx`,
  inside the route's existing permission and Roadmap-role gates).

Bug Hunter's own pages are unchanged. The sidebar has no Roadmap Bugs item, so nothing changes there.

## Part B: reporting a bug from the Hub (built, behind a setting that is off)

1. **Report a bug** in the Bugs pane opens the existing form (above).
2. **"Something's broken" from Home.** With the Hub setting **Home reports bugs** on
   (`product_hub_settings.composerReportsBugs`, default off, migration
   `1995010000000-AddProductHubComposerReportsBugs`), the front door's classifier is offered a fourth
   label, `broken`. A message read as broken is filed through the same service the sidebar uses
   (`RoadmapOpportunityService.createBugReport`, called directly through the `HubBugReports` adapter,
   with the asker's tenant), never captured as an idea. Home sends the context the sidebar's form
   collects (`collectBugReportContext`: screen, browser, OS, time) with every front-door message;
   ally-be uses it only when it files a bug.
   - The reply is one line: "That sounds like something broken, so I reported it as a bug: <code>.
     Bug Hunter is looking into it." (plus "It's saved, and reaches Bug Hunter within the hour." when
     Bug Hunter's queue didn't take it yet), then what was attached on its own.
   - **Open the bug** goes to `/product-hub/bugs/report/:reportId`, which opens the bug Bug Hunter
     made from the report, or says the report is saved until Bug Hunter has it.
   - **Add a screenshot** is left out: the bug-reports service takes words and context only, no
     attachments.
   - **It's an idea, not a bug:** no route can withdraw a bug report (the compat reject needs
     `BUG_HUNTER_V2_VERDICTS` and teaches Bug Hunter a verdict, so it isn't used). The report stays
     with Bug Hunter; the words are captured as a Not started idea (a note) that nobody is
     interviewed about, logged as a switch. Home says both.
   - **Undo:** logged (`POST /v1/product-hub/composer/decisions/:id/undo-bug`, outcome `undo`); the
     words go back in the box. The report stays with Bug Hunter, for the same reason, and Home says
     so.
   - With the setting off, the classifier is offered the three labels it had, so nothing changes;
     a `broken` answer it wasn't offered reads as a question. A refused toggle (no `PRODUCT_HUB`) is
     refused as before.
   - Prompt wording is in the Skills Store prompt the classifier already uses
     (`product_hub_composer_intent`; default `ally-be/src/prompts/product_hub/composer_intent.txt`):
     a fourth bullet for `broken`, and the answer's label list is the `{{labels}}` variable (contract
     updated: `labels` optional).
   - The composer agent (10f, the chat in an idea) is unchanged: only the front door gets the kind.
3. **Evals:** `evals/product-hub/composer-intent-broken-cases.json` (15 broken, 6 near-miss ideas,
   2 questions, 1 request); `ally-ai/scripts/product_hub_composer_eval.py --broken` runs them with the
   four labels. Three existing cases that are arguably broken accept `broken` with the setting on.
   **Not run yet.** The setting stays off until it passes.

### Code map

| Where | What |
|---|---|
| `pages/ProductHub/bugs/useHubBugs.ts` | The list (Bug Hunter's own request), who sees it and who decides, the pane's bucket, search and filters, the waiting count |
| `pages/ProductHub/bugs/BugsList.tsx` | The panel's middle on Bugs, and the phone list; Report a bug |
| `pages/ProductHub/bugs/BugsPages.tsx` | The index, a bug's page, a report's way in |
| `pages/ProductHub/bugs/BugDecisions.tsx` | Approve, Reject, Start fix, Merge, Release, each confirmed |
| `pages/ProductHub/bugs/bugModel.ts`, `copy.ts` | Who sees it, the report's words and screen, the status steps; every word |
| `pages/ProductHub/home/BugReply.tsx`, `HubHome.tsx`, `composerSend.ts` | Home's bug reply, "It's an idea", Undo, the context sent |
| `pages/ProductHub/settings/PeopleSettings.tsx` | The "Home reports bugs" switch |
| `pages/ProductHub/report-bug/bugReportContext.ts`, `ReportBugModal.tsx` | The context collector, shared |
| `pages/Builder/roadmap/components/RoadmapTopNav.tsx`, `RoadmapBottomBar.tsx`, `RoadmapAreaPages.tsx`, `routes/RouteLayout.tsx` | The toggle-holder-only hiding and the redirect |
| `ally-be/src/product-hub/front-door/hub-bug-reports.ts` | The setting read and the call into the bug-reports service |
| `ally-be/src/product-hub/front-door/front-door.service.ts`, `hub-classifier.ts`, `front-door.rules.ts` | The `broken` kind, the label list, switch and undo |

(Web paths under `ally-web/apps/ally-admin-dashboard/src/`.)

### Tests

Web: `pages/ProductHub/__tests__/bugs.test.tsx` (panel item, order, gate and count; buckets,
search, filters with the count and Clear, ×N; Report a bug opens the form; the page's sections and
right column; decisions only with `BUG_HUNTER_V2_VERDICTS`; Reject asks why; the report's way in);
`home.test.tsx` (the bug reply, context sent, It's an idea, Undo); `settings.test.tsx` (the switch,
off by default); `pages/Roadmap/__tests__/roadmapBugsRoute.test.tsx` (redirect only with the <!-- docs-path-lint: ignore -->
toggle); `RoadmapNavTabs.test.tsx` and `RoadmapBottomBarBugs.test.tsx` (the tab and the phone link,
with and without the toggle).

ally-be: `src/product-hub/test/front-door.spec.ts` ("a bug from Home": off by default, off files
nothing, on files with context and tenant, a failed setting read is off, toggle off refused, It's an
idea keeps the report, switch rules, Undo); `hub-bug-reports.spec.ts` (the adapter, the setting
read, the real prompt rendered with three or four labels); `product-hub-toggle-off.spec.ts` (the
undo route is gated).

Manual: `Manual: none — Dark, owner-only (PRODUCT_HUB)`; a proposal when the release goes out.

### Open questions

1. **Withdrawing a report.** "It's an idea" and Undo keep the report, because no route withdraws
   one. A reporter-side withdraw (ally-be, on the bug-reports service) would let both take it back.
2. **Screenshots.** The bug-reports service has no attachments; adding them is its own change.
3. **A live Skills Store version** of `product_hub_composer_intent` must carry `{{labels}}` before the
   setting is turned on; until then the live text lists the labels itself and `broken` is never
   offered (the safe side).
4. **The eval** must be run (`--broken`) and pass before the setting goes on.
5. **Migration number** `1995010000000` sits after master's newest today; a parallel chunk may need
   to renumber.
