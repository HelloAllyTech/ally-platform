# Chunk 10f: The interview stays a chat

**Status:** built 2026-12-09 on branch `hub-chat`. The chat and the simple rule are admin only and ship
in the same release as 10d and 10e. The composer agent (below) adds ally-be code and one additive
migration, and stays off behind its Hub setting until its eval passes.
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
- **No ally-be change for the chat and the simple rule.** They use the existing interview and composer
  APIs. The composer agent (below) is the only ally-be change.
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

## The composer agent (Gopi, 2026-12-09: in 10f itself)

**What it does.** With the Hub setting **The Hub reads each message** on (Settings → People →
Decisions; `product_hub_settings.composerAgent`, off by default), every message from a composer in an
idea's chat goes to `POST /v1/product-hub/composer/turns`. One structured model call reads it in context
and decides what it is; code carries it out:

| The message is | Code calls (as the person) |
| --- | --- |
| an answer to the open question | `InterviewService.answer` |
| a new idea | `CaptureService.capture` |
| a question back | nothing: the reply explains, then asks again |
| a correction to an earlier answer | `InterviewService.correct` (new: replaces the answer, then a fast pass re-grades) |
| a pass ("ask Priya") | `NeedsYouService.pass`, to a person from the question's own pass list |
| not sure / skip | `InterviewService.notSure` / `skip` |
| the same as another of their ideas | `CaptureService.link` (as evidence) |
| "no, that was …" | undoes the previous turn's undoable actions, then does what they meant |

- **Context it reads:** the idea, the open question, the answered questions (with ids), what was looked
  up, the owner's other open ideas (title and the start of their words), who can answer, and the
  previous turn.
- **Mixed messages are split** (at most three actions; one on the open question).
- **No "A or B?" buttons.** It acts on the most likely reading.
- **Replies never restate a plain answer and never ask to confirm.** Anything a person might not expect
  (a new idea, a changed answer, a link, a pass, an undo) gets one line saying what it did. When the
  model says nothing, code writes that line (`whatIDid`). A plain answer gets no line: it shows under its
  question, and the "so far" panel ticks.
- **Undo** sits on any action beyond answering: a started idea goes back to Not started and is put away;
  a link is removed (`POST …/composer/turns/:id/actions/:index/undo`).
- **Explicit overrides stay direct calls:** Start a new idea instead, and Pass to… / Not sure / Skip in
  the message.

**Code only does what it can check** (`composer-agent.rules.ts`, `readComposerPlan`). Targets must be
ids code sent (the open question, a listed answer, a listed person, a listed idea). Anything else is
dropped. Nothing usable, an unreadable answer or a failed call falls back to the simple rule, and the
turn is logged as `rule`. Writes go only through the Hub services above. The new table
`product_hub_composer_turns` logs each turn (words, actions with what each changed, reply, model); it
backs Undo and the evals.

**Runtime and model.** This is one structured call in ally-be, the same pattern as the 10c classifier
(`LlmCompletionService`, JSON mode), not a LangGraph loop: it calls no tools. Code checks and carries out
the decision. It runs on the FAST tier through the existing resolution (task
`product-hub-composer-agent`, prompt `product_hub_composer_agent` in the Skills Store; the prompt row
wins), capped at 300 calls a person per IST day, after which the simple rule applies.

**With no idea in view** (Home before any idea, or after Start a new idea instead), the message still goes
to the 10c front door, even with the agent on. The brief said such messages go through the agent and
mostly become ideas. But the front door already reads ideas, and also answers questions about the Hub and
carries out requests, which the composer agent can't. Routing them to the agent would lose that. Open
question below.

**Where it lives.** ally-be `src/product-hub/front-door/composer-agent.{rules,store,service}.ts`, the
`composer/*` routes on `ProductHubFrontDoorController`, `InterviewService.correct`, the migration
`1994945000000-AddProductHubComposerAgent`. Admin: `home/composerSend.ts` (the agent path),
`IdeaInterview.tsx` (`AgentTurn`: the reply line, a link to a started idea, Undo; the composer stays open
with the agent on), `settings/PeopleSettings.tsx` (the switch).

### The eval gate

`ally-ai/scripts/product_hub_composer_agent_eval.py` renders the default prompt over realistic cases,
calls the model as ally-be does and applies the same plan rules. A **Gemini 2.5 Pro judge** (another
model family; no hand labelling) then checks each turn, quoting its evidence:
- were the kind and the target right;
- does the reply restate a plain answer;
- does it ask to confirm;
- does an unexpected action get exactly one line.

The cases' construction labels are used only to check the judge.

- **Dev set:** `evals/product-hub/composer-agent-cases.json`, 42 synthetic cases (every kind, mixed,
  ambiguous). The prompt was tuned on it.
- **Hold-out:** `composer-agent-holdout.json`, 14 cases, never used for tuning.
- **The real case** (Gopi's answer to "Who specifically will benefit…?") is Hub content, so it stays out
  of the repo. It sits in the session notes and is passed with `--extra-cases`.

**Results (2026-12-09, gpt-4o-mini, judge gemini-2.5-pro):**

| Run | Decisions right (judge) | Costly: answer → new idea | Plain answer restates nothing | Unexpected named in one line |
| --- | --- | --- | --- | --- |
| Dev + real, prompt v1 | 36/43 = 84% (CI 70–92%) | 4 | 10/10 | 22/23 |
| Dev + real, final prompt | 39/43 = 91% (CI 78–96%) | 3 | 12/12 | 21/23 |
| Dev + real, final prompt, gpt-4.1-mini | 38/43 = 88% (CI 76–95%) | 1 | 12/18 | 17/20 |
| **Hold-out, final prompt** | **12/14 = 86% (CI 60–96%)** | 1 | 2/2 | 7/9 |

- **The judge against the construction labels:** κ 0.88–1.00. It caught every construction miss but one,
  and flagged no construction pass.
- **Never asked to confirm:** in every run.
- **The real case** was read as "not sure" with prompt v1, and as an answer with the final prompt.
- **Remaining misses** are answers read as something else:
  - a one-word answer that matches another idea's title ("dark mode", "SSO");
  - a wish-shaped answer;
  - "Asha runs that, she can answer" read as skip;
  - "ops team" read as a pass.
- **gpt-4.1-mini** shows no measurable difference, and it restates answers more often. So the cheaper
  FAST tier stays.

**Proposed threshold to turn it on.** The bar must hold on the hold-out, grown to at least 60 cases,
with the dev set (≥ 100 cases in all), so the interval is tight enough:
- decisions right ≥ 90%, with the lower 95% bound ≥ 85%;
- answers turned into new ideas ≤ 1% of answer cases: the costly miss, the real bug;
- a plain answer never restated ≥ 95%;
- an unexpected action named in one line ≥ 95%;
- never asks to confirm: 100%;
- the real case right.

**Today it doesn't pass**, so the setting stays off and 10f releases on the simple rule. At n = 14 the
hold-out can't tell 86% from 95%. The next step is more hold-out cases and the misreads above.

### Tests (the agent)

- **ally-be** `src/product-hub/test/composer-agent.spec.ts`:
  - each kind goes to the right Hub service;
  - a mixed message is two actions, and its reply says what it did;
  - Undo puts away a started idea and removes a link;
  - "no, that was …" undoes and redoes;
  - with the setting off, the simple rule runs with no model call;
  - an unreadable or failed call falls back to the rule;
  - toggle off: refused;
  - plus the rules (targets, one action on the question, undo first, the cap).
- **ally-be** `product-hub-toggle-off.spec.ts` lists the new routes behind PRODUCT_HUB.
- **admin** `composerSend.test.tsx`: the agent path, and no idea in view still goes to the front door.
- **admin** `interview.test.tsx`:
  - the composer stays open and sends to the agent;
  - the reply line, the link to the idea and Undo;
  - a plain answer adds no line;
  - with the setting off, nothing from the agent shows.

## Every note opens as its chat, in every state (Gopi, 2026-12-09)

Everything that isn't an Opportunity opens as its chat (design: the Notes row of the Product Hub
canvas). The idea page (`IdeaPage.tsx`) is that chat in every state.

- **Header:** the full title (it wraps), "Note · Type · area", the progress line and **Details**
  (closed by default). The facts, In your words, Pieces, Linked as evidence and similar ideas sit
  behind Details.
  - The middle part of the line changes with the state: "closed" when closed; "became OPP-xxxx"
    once it is an Opportunity, linking to it; "from the old Roadmap" for a Not started import.
- **Being asked:**
  - your words;
  - "Looked it up first" (one Hub message);
  - the quiet similar line: "You raised something like this on … Link them · Not related";
  - then the Q&A.
  - The waiting question is the last message, with its choices, Pass to, Not sure and Skip.
  - A typed reply does what a choice does. Answered questions show as an exchange, with no buttons.
  - The "so far" panel sits on the right; it is hidden on a phone, where the header's progress
    line stays.
- **Not started**, old Roadmap imports included:
  - the original words, then one Hub message: nobody has looked into it yet, the type it would be
    treated as, and "reply with anything you know, or just say 'go'".
  - The composer's placeholder is "Reply to start…".
  - Sending calls `POST ideas/:id/start-from-chat`. Anything but "go" joins the idea's words, so
    research reads it. With no type, the capture understander picks the likely one (within its
    daily cap), and the chat says "I've treated it as a Feature…".
  - An interview that waits only for a type works the same way.
  - "Look into it now" and "Pick a type" are gone.
- **Waiting on someone, or the Hub working:** the state is a message in the chat.
  - With the composer agent on, the composer stays open, with "Nothing is waiting on you. Anything
    you type is still read and used."
  - With it off, the composer is off and says why. Without the agent, a message there has nowhere
    honest to go.
- **Closed:** the chat is read-only ("You closed this."). The bottom bar says "Closed on <date>. The
  chat is read-only." and offers **Reopen**. An old Roadmap close has no Reopen; ally-be refuses it.
  - No closing reason is stored yet, so none is shown.
- **Became an Opportunity:** the chat ends with the Opportunity card. In place of the composer:
  "This is now OPP-xxxx. Work goes on there; this chat stays as how it was decided."
- **Tests:** `__tests__/ideaChat.test.tsx` lands on the chat in each state. Closed is read-only. A
  typed reply answers like a choice. `capture.service.spec.ts` covers start-from-chat.

## Open questions

- Home's earlier turns still fold to one line each. Should an earlier idea that is still mid-interview
  offer "Reply" there too? Today you open it.
- The unused first-reply strings (`oneThing`, `notNow`, `carryOn`, `answeredSoFar`, `looking`,
  `stopped`, `passToName`) are left in `copy.ts` for 10d's merge. Remove them after the release.
- With the agent on, should a message with no idea in view go to the agent (the brief) or stay with the
  10c front door (built)? Moving it means the agent learns the front door's question and request
  readings.
- The pass action passes without a note. Should the agent carry the person's words ("she runs funder
  reporting") as the pass note?
- A closing reason: the design shows one ("Not now, revisit after the Hindi pilot."), but ally-be
  stores none. Add one when closing moves into the chat?
- With the composer agent off, a waiting note's composer is off. Should it be on, saving the
  message somewhere (a note on the idea) until the agent is on?
