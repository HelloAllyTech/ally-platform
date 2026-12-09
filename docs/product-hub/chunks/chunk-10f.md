# Chunk 10f: The interview stays a chat

**Status:** built 2026-12-09 on branch `hub-chat`, admin only. It ships in the same release as 10d and 10e.
**Design:** board `project/HubInterviewChat.dc.html` (Product Hub canvas).

## The bug it fixes

Someone typed an idea on Home. The Hub asked its first question ("Who specifically will benefit…?")
inside the first-reply card. They typed the answer into Home's bottom composer, which always captured,
so the answer became a second idea and the question stayed unanswered. When they left Home and came
back, the thread was gone, because it lived only in component state. On the idea page the waiting
question was a large stand-alone card, not part of the conversation.

## The rule

**An idea's interview is one chat until the idea becomes an Opportunity** (every needed piece locked),
across all pieces, research and pauses. Whatever waits for the owner's reply is the latest message in
that chat, and the composer under it answers it.

## What was built

1. **One chat component.** `IdeaInterview` is the chat on both Home and the idea page.
   - The waiting question is a chat message (`QuestionMessage`). It holds the question, a smaller
     "Why I'm asking" line, and the option chips (one click answers). Pass to…, Not sure and Skip sit
     inside the message. It replaces the old stand-alone `QuestionCard`. "Something else…" went away
     because the composer is where your own words go.
   - `interviewStatus()` gives the one thing the chat ends with: the question, the Hub working, waiting
     for the strategy or product owner, waiting for someone the question was passed to (new: it used to
     say "Start again"), a locked piece, a stopped pass, or the Opportunity card. Sent-back cards,
     Stuck, conflicts and piece dividers stay in the thread.
2. **One composer.** `HubComposerBox` is Home's box (type or speak, Enter sends), now shared.
   - `useInterviewReply()` sends through the same answer mutation as the chips.
   - `InterviewComposer` is the idea page's box, fixed at the bottom of the page; only the page above it
     scrolls. With nothing to answer it is off and says why in a short line ("The Hub is looking into
     it…", "the open question is with Priya", "this part is complete"…).
3. **Home.**
   - While the latest idea's interview is live (a question waits, the Hub is working, or it waits on
     someone), the composer **replies** to it. Its placeholder is "Reply to the Hub…" and it never
     saves a new idea.
   - **Start a new idea instead** sits next to it. With words in the box it sends them as something
     new through the front door. With an empty box it makes the next message new, with "Reply to the
     question instead" to go back. Starting something new is always a deliberate click.
   - The conversation goes on on Home past the first question, in the same chat, with "Continue on the
     idea's page" under it. The first-reply card keeps what was understood, found, similar ideas and
     who knows; its questions moved into the chat.
   - **Home remembers.** The thread is kept in this tab's `sessionStorage` (the last 20 turns, tagged
     with the user id), and each idea's interview is read fresh from the server when Home is back.
4. **The idea page** keeps the "Problem & evidence so far" panel and the progress line.

## Decisions

- **sessionStorage, not "rebuild from the latest idea in interview".** It is simpler and more robust.
  - It brings back exactly the thread the person left, questions and requests included; those have no
    thread on the server.
  - It never resurrects an old idea the person has moved on from. "Latest idea still in interview"
    could be days old, and would then take over Home's composer.
  - The interview itself is never stored: it is always fetched, so answers given elsewhere (the idea
    page, Needs you) show up.
  - It survives a reload in the same tab, and it is cleared with the tab. If storage is off (private
    windows), Home works as before and forgets on navigation.
- **"Start a new idea instead" goes through the front door**, like any new message, so a question typed
  there is still answered as a question and the one-click correction still works.
- **Skip is offered in every question message**, including Home's first one. The design shows it, and
  with the composer now replying, there is no "left alone it waits" card to protect.
- **No ally-be change.** Everything uses the existing interview and composer APIs.
- **Toggle off: no change.** All of this lives under the Product Hub routes, which only
  `product_hub` holders reach.

## Code map (ally-web/apps/ally-admin-dashboard/src/pages/ProductHub)

| File | What changed |
| --- | --- |
| `home/IdeaInterview.tsx` | `QuestionMessage` (was `QuestionCard`), `interviewStatus`, `noReplyReason`, `useInterviewReply`, `InterviewComposer`; `underFirstReply` for Home |
| `home/HubComposerBox.tsx` | new: the shared composer box |
| `home/HubHome.tsx` | reply mode, Start a new idea instead, the chat under the first reply, sessionStorage |
| `home/FirstReply.tsx` | the question and "carry on" moved out into the chat |
| `home/IdeaPage.tsx` | composer fixed at the bottom (`frame` takes a footer) |
| `copy.ts` | `interviewCopy.reply*`, `noReply`, `waitingPassed`; `homeCopy.replyPlaceholder`, `newIdeaInstead`, `replyInstead`, `newIdeaHint`, `continueOnPage` |

## Tests

- `__tests__/home.test.tsx` covers:
  - while a question waits, Send answers it, not capture;
  - Start a new idea instead captures, with words in the box and with an empty one;
  - the thread survives unmount and remount (leaving and coming back);
  - the chat goes on past the first question;
  - the working state turns the composer off with a reason.
- `__tests__/interview.test.tsx` covers:
  - the question as a message, answered from the composer;
  - a failed answer keeps the words;
  - the composer is off with a reason (working, passed, locked);
  - "Waiting for Priya" when the question is passed.
- `__tests__/ideaChat.test.tsx` covers the idea page: the question is the last message in the chat, there
  is no answer box inside the chat, the composer at the bottom answers, and the waiting state.

## The composer seam

Every message from a composer, on Home and on the idea page, goes through one function:
`useSendFromComposer().sendFromComposer({ ideaId, questionId, text, source })` in
`home/composerSend.ts`. Its simple rule: a question waiting means the message answers it; no
question means it goes to the front door (chunk 10c). The explicit overrides stay their own calls:
"Start a new idea instead" (straight to the front door), and Pass to…, Not sure and Skip (the
question's own mutations). The composer agent below swaps this function's body for one server call;
callers don't change.

## Open questions

- Home's earlier turns still fold to one line each. Should an earlier idea that is still mid-interview
  offer "Reply" there too? Today you open it.
- The unused first-reply strings (`oneThing`, `notNow`, `carryOn`, `answeredSoFar`, `looking`,
  `stopped`, `passToName`) are left in `copy.ts` for 10d's merge. Remove them after the release.
