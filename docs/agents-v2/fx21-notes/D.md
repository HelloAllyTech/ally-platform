# FX21 cause D: Inbox and the crisis conversation's life (TA-7, TA-11, TA-10)

Crisis detection, crisis replies and alerting are untouched. Only the conversation's lifecycle
(closing) and the Inbox's view and count changed. The crisis record (`needs_person_reason`,
`needs_person_since`, `handled_by_user_id`, `risk_state`, `safety_*` / alert times) is never written
by the new code.

## TA-7 · A crisis chat was closed by the visitor's "New chat"

**What was wrong**
- `POST /v1/public/bot/:slug/conversation/new` (`BotPagePublicService.newConversation`) called
  `closeConversation` on the visitor's open thread, whatever its state. So a chat still flagged
  `needs_person_reason = crisis` (or `asked`, or held by a team member) became `closed`.
- Inbox, one row per person: the row was picked by "unread safety first", so an old crisis chat
  hid the person's newest hand-over (`asked`).
- "Waiting for you (n)" counted people (`COUNT(DISTINCT contact)`, FIX-14DEC 9) while the finding
  asks for chats; with several waiting chats per person, the count and list didn't match chats.

**Fix**
- `ConversationService.leaveForNewChat(id)`: one `UPDATE`. A chat that waits for a person or that a
  person holds stays `open` and gets `metadata.visitorLeftAt = now()`. Any other chat is closed, as
  before. One statement, so a flag raised at the same moment is never lost.
- `openConversation` / `currentConversation` (idle-window path, i.e. the bot page and widget) skip a
  thread with `visitorLeftAt`, so the visitor's next message starts a new chat. WhatsApp (explicit
  `id` path) is unaffected.
- `HandoverService.handBack` (a person handing it back) also closes the chat if the visitor already
  left it. That is "a person closes it". `autoHandBack` (not a person) is unchanged.
- Inbox list: a person's row now picks the newest chat waiting for a person first (waiting →
  newest `needs_person_since` → unread safety → newest message). In the "Waiting for you" view
  each waiting chat is its own row (partition by chat, not person). `counts.people.needsPerson` now
  counts waiting chats, so the tab count and the list agree. The outer order still puts unread
  safety first, so in "Waiting for you" the crisis chat sits above the newer hand-over.

## TA-11 · Demos 403 toast, and 463 requests for one open chat

**What was wrong**
- `GET /v1/demos/access` sits behind the `WHATSAPP_BOT` toggle, which is `orgScopedRoutesOnly`. A
  builder held to one organisation got 403 (not org/caller-scoped). The builder header
  (`AssistantOnlyHeader`) asks it on every load, and baseApi toasted "You don't have permission".
  The controller's own doc says access should answer `allowed: false`, not an error.
- The loop: `GET thread` marks the chat read and publishes an inbox `read` event. The page's SSE
  stream (`useInboxStream`) invalidated the whole `INBOX` tag on any event, which refetched the open
  thread, which marked it read again, and so on. It was not polling: the Inbox already uses the SSE
  stream, and that stream fed the loop.

**Fix**
- `DemosController.access` is `@CallerScopedRoute()`. It reads only the caller's own email. `list`,
  `enter` and `make` stay staff/platform-wide. Removed `DemosController.access` from the reviewed
  platform-wide list in `own-org-route.parity.guard.spec.ts`.
- Frontend backstop: `/v1/demos/access` is added to `silentForbiddenReads`. A builder with no
  builder toggle at all (e.g. a responder-only member) still gets 403 from the server, but now with
  no toast, and the button just stays hidden.
- `getInbox` and `getInboxCounts` also provide `INBOX_LISTS` (`{type: INBOX, id: "LISTS"}`). A
  burst of only `read` events invalidates `INBOX_LISTS` (list and counts). Any other event
  (message, state, safety, hello) still invalidates everything. The open chat no longer refetches
  itself.

## TA-10 · "Reply yourself" showed a raw 403 before the responder agreement

**What was wrong**
- An owner or editor clicking "Reply yourself" sent `take-over` first. The server refused it (403
  `responder_agreement_required`), and only then did the dialog open, with an error line under it.

**Fix**
- `ConversationsSection` (the assistant's Inbox, which already provides the agreement gate) reads
  `GET /v1/assistant-members/responder-agreement` (no toggle on that route). It passes
  `needed = enforced && !accepted` through `AgreementGateContext`.
- `ChatView`: when `needed`, "Reply yourself" opens the agreement dialog first and takes the chat
  over once it is accepted. No request is sent before that. When unknown (an inbox drawn alone, or
  status not read), the old path stays: the server's 403 opens the dialog.
- **For Shehbaz:** the agreement is still "Interim terms" (`RESPONDER_AGREEMENT_VERSION = 'v2-interim'`,
  `ally-be/src/chatbot/members/members.copy.ts`). The final terms are not written; they need your text.
  Bump the version when they change.

## Files changed
- ally-be/src/chatbot/service/conversation.service.ts
- ally-be/src/chatbot/bot-page/bot-page-public.service.ts
- ally-be/src/chatbot/bot-page/bot-page-public.controller.ts (Swagger summary only)
- ally-be/src/chatbot/handover/handover.service.ts
- ally-be/src/chatbot/inbox/inbox.service.ts
- ally-be/src/bot-draft/demos/demos.controller.ts
- ally-be/src/auth/test/own-org-route.parity.guard.spec.ts (removed `DemosController.access` from the platform-wide list)
- ally-be/src/chatbot/bot-page/test/bot-page-public.service.spec.ts (new-chat test now expects `leaveForNewChat`; the finding needs this)
- ally-be/src/chatbot/bot-page/test/bot-page.pg.spec.ts (new TA-7 case)
- ally-be/src/chatbot/inbox/test/inbox.pg.spec.ts (FIX-14DEC 9 "counts people" test now expects chats, as TA-7 asks; new TA-7 case)
- ally-be/src/chatbot/inbox/test/inbox-crisis-lifecycle.fx21.spec.ts (new)
- ally-be/src/bot-draft/demos/test/demos-access.fx21.spec.ts (new)
- ally-web/apps/ally-admin-dashboard/src/api/inbox.ts
- ally-web/apps/ally-admin-dashboard/src/api/baseApi.ts
- ally-web/apps/ally-admin-dashboard/src/pages/Inbox/useInboxStream.ts
- ally-web/apps/ally-admin-dashboard/src/pages/Inbox/ChatView.tsx
- ally-web/apps/ally-admin-dashboard/src/pages/Inbox/Inbox.tsx (comment only)
- ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/agreement/context.ts
- ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/sections/Conversations.tsx
- ally-web/apps/ally-admin-dashboard/src/pages/Inbox/__tests__/inbox.fx21.test.tsx (new)

## Tests
- ally-be jest: inbox-crisis-lifecycle.fx21 (new), demos-access.fx21 (new), bot-page-public.service,
  handover/test/*, inbox/test/*, own-org-route.parity.guard, assistant-route-walk, bot-page.pg:
  13 suites, 522 tests passed. The `*.pg.spec.ts` suites skip without `CHATBOT_STORE_TEST_DB`, so the
  new Postgres cases (TA-7 lifecycle and inbox order/count) were written but **not run** (no DB
  writes allowed). Run them once with a test DB.
- ally-be eslint --fix on the changed files: clean. tsc (ally-be and ally-web app) were still running
  after ~50 min (about 20 tsc processes from other causes on the machine) when this note was written:
  ally-be log `/private/tmp/claude-501/s/673703727807/scratchpad/fx21-D-tsc.log` (ends `exit=N`).
  The vitest/jest runs compile the touched files.
- ally-web vitest: inbox.fx21 (5 new), inbox.test (29), conversationsGate, baseApi, staffConversations:
  pass. eslint/prettier on the changed files: clean.
- **Not mine, failing now:** `AssistantHome.test.tsx`, `readOnly.test.tsx` and one `shell.test.tsx`
  case fail with "could not find react-redux context" from `AssistantHome/ui/LiveState.tsx:38`.
  Another cause modified that file in this tree.

## Texts
No new or changed user-visible text. The Swagger summary for `conversation/new` changed (API docs
only).

## For the next fix pass
- A team reply in a chat the visitor left with New chat goes to the old thread (`publishVisitor` on
  its id). The visitor, now in the new chat, won't see it live. The Inbox already shows "replies
  belong to their newer chat" (`newerChatId`). Should the hand-over follow the person to their new
  chat? That needs a product decision near crisis handling, so it's not done here.
- `autoHandBack` clears the flag on a left chat but leaves it `open` (never reused, since
  `visitorLeftAt` is set). Harmless, but it could close it too if wanted.
- A person row under "All" shows `safety` for the picked chat only. A person whose older crisis is
  read but whose newest chat is a plain hand-over has no safety badge on the row.
- The standalone Inbox (DevInbox route) has no agreement gate provider. There the old 403 path still
  shows only the error line.

## Open questions
- TA-7: should "Waiting for you" stay one row per chat (as now, matching the count) or go back to
  one row per person with an "n waiting" badge?
