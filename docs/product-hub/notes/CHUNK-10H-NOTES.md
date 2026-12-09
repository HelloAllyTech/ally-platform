# Chunk 10h: the Product Hub screen audit's fixes

Branch `hub-audit-fixes`. Fixes the ranked issues of the 12-09 screen audit, except those owned by 10d
(hub-parity) and 10f (hub-chat). Everything Hub-only stays behind PRODUCT_HUB. There are no migrations.
The one change outside the Hub is #3, in the shared admin shell.

## What changed, by issue

| # | Issue | Fix | Where |
|---|---|---|---|
| 1 | A leader choice never reaches Needs you or Home | ally-be lists and counts `leaderDecisions` by the feed's own `youChoose` rule. The admin shows them as decisions and folds a matching update into them. Home counts them. | `needs-you.service.ts`, `NeedsQueue.tsx` (`splitNeeds`), `SinceAway.tsx` |
| 2 | A missing Opportunity shows the previous one | The page reads `currentData`, not `data` | `roadmap/OpportunityPage.tsx` |
| 3 | A reload during an outage redirects to /assistants | `useAssistantOnly` decides only once permissions and switches have an answer. `PrivateLayout` treats "no data and no error" (RTK mid-retry) as still checking, never as denied. | `hooks/useAssistantOnly.ts`, `routes/PrivateLayout.tsx` |
| 4 | A network error says "isn't on the Roadmap"; a real 404 says "Try again" | A 404 shows "We couldn't find OPP-x on the Roadmap." with no retry. Any other error shows "Couldn't load this Opportunity." with Try again. | `OpportunityPage.tsx` |
| 5 | "Pick a type" with no control | Since 10f, a reply works out the type, so the no-type case is fixed on master. Left: an idea that already has a type but no pieces no longer says "I need to know what kind of idea this is". It says its pieces aren't set up and points to Details › Pieces (no button, keeping 10f's "the composer starts it"). | `home/IdeaInterview.tsx` `NotUnderWay` |
| 6 | A question stays passed after its piece locked | `afterWrite` withdraws cards out on a locked piece (holders get a "No longer needed" update) before any Opportunity. Needs you, the count, reminders and the interview's `passed` ignore cards on locked pieces, so rows already stuck clear without a data fix. | `opportunity-generator.ts`, `opportunities.store.ts`, `needs-you.store.ts`, `interview.service.ts` |
| 7 | The Decision log says "No answers recorded yet" | The log is the idea's answers plus people's quoted evidence on locked pieces, with duplicates removed (same person, one text containing the other), newest first. `answersCount` counts the same list. | `opportunities.rules.ts` `decisionLog`, `opportunities.service.ts` |
| 8 | Old Roadmap "Bring them over" before any dry run | The import panel and the bar's Bring button show only after a dry run has finished (not running or failed), or once anything was brought over | `settings/OldRoadmap.tsx` |
| 9 | Product owner "Nobody yet" gives no warning; two controls for the leader | Rows that resolve to nobody (holder and backup) are flagged. The product-owner row says how many decisions wait on it. The switch's copy and the row's "Right now" note say the switch wins while it's on. | `settings/PeopleSettings.tsx` |
| 10 | The phone title bar keeps the last idea's title | `currentData` | `HubHeader.tsx` |
| 13 | A piece has two names | Settings shows "Problem & evidence (Opportunity case)" | `copy.ts` `pieceShownName`, Pieces and Types settings |
| 15 | An empty "What I found", and no reason after a failed pass | The heading shows only when something was found. A failed pass gives a reason from `lastRun.error`, saying whether trying again can help. | `home/FirstReply.tsx`, `home/IdeaInterview.tsx` `stopReason` |
| 16 | Loading says "not started" | The side card says "Loading its checks…" while the interview or the pieces load | `home/CaseSoFar.tsx` |
| 17 | Title "Ideas" on phones | The phone title for Home is "New idea" (the panel's name), and an idea page is "Idea" while it loads. Phone search is 10d's (below). | `HubHeader.tsx` |
| 24 | Links that dead-end on someone else's idea | The PRD page's Reopen is shown only to the raiser. Linked ideas I don't own are plain text. | `roadmap/DocumentPage.tsx`, `home/IdeaPage.tsx` |
| 25 | Tools leaves the Hub silently; two "Old Roadmap"s | The Tools menu says its items open outside the Hub and marks each with ↗. The Settings tab is now "Old Roadmap import". | `HubHeader.tsx`, `copy.ts` |
| 26 | History shown twice; no times | The Opportunity page drops the Decision log's event list (Activity has the same events). Activity shows "Today 14:05" or "Yesterday 09:12". | `OpportunityPage.tsx`, `ActivityLog.tsx`, `copy.ts` `eventWhen` |
| 27 | Small items | Download confirms and revokes its URL after 1 s (Safari/Firefox). Not sure confirms with a toast. "Why you:", "Question for you" and "The idea's owner" moved into `copy.ts`. | `roadmap/Prd.tsx`, `needs-you/NeedsYouPage.tsx` |

## Left out, and why

- **Moved to 10d on 12-09 (the list picker redesign: Notes / Opportunities plus a filter):** the view switch from the old `/product-hub/roadmap` link (#12), "Closed" under Everyone (#22), phone search (#17), search beyond titles (#21), and every list tag change (#14 "pieces locked", #23 "Question for you"/"Bet decision"), since a pre-Opportunity row becomes a "Note" tag. These were built and then taken out before commit.

- **#11, #18, #19, #20:** owned by 10d or 10f, as briefed. Exact #19 spots for 10d:
  - Settings › Types at 1440: the Engineering doc column is cut at the page edge, and the selects read "Required if it has …" with no scroll cue.
  - Settings › Pieces & criteria: check descriptions are clamped with "…", and the Default expertise chip row is clipped.
  - Settings tabs at 390: "Old R…" is cut, with no scroll cue.
  - The idea page's "Problem & evidence so far": quotes are truncated (10d's CaseSoFar change already removes the 60-char cut).
- **#17's double top bar** (the admin's white bar above the Hub's black bar on phones): this is the shared admin shell. Hiding it per route changes the shell for every page. Left for a shell change.
- **#25's "Back to Product Hub" link on the old Roadmap:** that's old Roadmap code (10e's area). The Tools menu now warns before you leave.
- **#27 Copy fallback when the clipboard is blocked:** the message already points to Download. Generated titles aren't flagged as rewritten: that's the capture/composer, which is 10f's.
- **"Someone" fallbacks in `OpportunityParts.tsx` and `OpportunityPage.tsx`'s right column:** 10d rewrites those cards. The one in `IdeaInterview.tsx` sits in 10f's block.

## Product choices (simplest honest option)

- **#5:** an idea with a type but no Opportunity case piece is "pieces not set up". The button is the same one the Pieces section already has.
- **#6:** withdraw on lock (the piece is settled). The read-time filter also clears rows already stuck, with no data migration.
- **#7:** the log counts answers plus people's quoted evidence, because evidence is how most answers are recorded.
- **#9:** both controls are kept and the copy says which wins. Folding the switch into the row would change the settings model.
- **#26:** the event list was dropped rather than Activity, because Activity has every kind the log had plus times. Opportunities made before 10c's events existed have their generation event only in `o.log`, which is no longer drawn.

## Context Library

- **[FP-1301]** (never show a problem without a way to resolve it): Try again only for failures that can recover (#4), Set up pieces or the picker in place of a bare "Pick a type" (#5), the nobody-decides warning names its fix (#9), and a failed pass says whether retrying helps (#15).
- **[BL-0035]** (every open decision has an owner): #9 flags decisions that resolve to nobody.

## Rebased onto 10d, 10e and 10f (12-09)

- Kept master's later behaviour: notes open as their chat, the list is Notes/Opportunities, and imports read their old Roadmap item. Re-applied:
  - #2/#4 on 10d's `OpportunityBody` (`o && !isError`).
  - #15's reason line in 10f's "stopped" message.
  - #16's `loading` on the CaseSoFar column.
  - #24 on 10d's wrapped linked-idea list.
  - #13 on 10d's clamped piece names.
  - #17's phone titles, with 10e's Interviews title kept.
  - #1's Home count, with 10f's titles line.
- #5 changed: see its row above. The Set up pieces button and inline type picker were dropped in favour of 10f's composer.
- #26: master still drew the Opportunity's event list under the Decision log, so my removal stands. 10d's test now expects it gone.
- Tests: `parity`, `ideaChat` and `readable` mocks gained `currentData` and the ideas list hook.

## How to test

- ally-be: `npx jest src/product-hub` (new: `test/hub-audit-fixes.spec.ts`, the #1 cases in `needs-you.spec.ts`, the #6 case in `opportunities.spec.ts`).
- Admin: `npx vitest run --root apps/ally-admin-dashboard src/pages/ProductHub src/routes src/hooks/__tests__/useAssistantOnly.test.tsx`.
- #3 by hand: stop ally-be and reload any admin page. It reads "Checking your access…" and then the failure screen, never /assistants.

Manual: proposal 751ae97a-b2f0-4dc9-abdf-5b4cbdc24085
