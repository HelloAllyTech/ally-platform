# Chunk WA-C notes: WhatsApp campaigns, and phone invites signed in by WhatsApp

Branch `feat/agents-v2-wa-c` from master `e1d6ec4cd` (after WA-A, WA-B and UX3). Brief: `chunk-wa-c.md`.

Approvals:
- The §4 security rules, 2 Dec: `SECURITY-WA-C.md`.
- Every new fixed text, 2 Dec, with nine changes: `TEXTS-WA-C.md`.

Built in its own worktree (`~/Desktop/ally/ally-platform-wac`) while Shehbaz tested on the main checkout.

## Result

| Done when | State |
|---|---|
| Campaigns: audience, template, preview with skips and cost, test send, now or scheduled | Built (§1) |
| Results, re-send to non-readers, auto-pause | Built (§2) |
| Replies answered with the campaign as context; crisis first; STOP | Built (§3) |
| Phone invites back, with sign-in by WhatsApp (security rules approved) | Built (§4) |
| Texts approved; notes, PR, the Progress row | Done |

Nothing has run against Meta, the live Docker stack or production. Every Meta payload in the tests is recorded from Meta's documentation, with made-up ids. Sends outside 24 hours fail at Meta until the payment method is in and Marketing templates are approved.

## Rules while building, and what they meant

**No Docker start, stop or rebuild, and no `ally_local`.** Postgres specs ran on `ally_wac`. It was made as a copy of WA-B's scratch database (`CREATE DATABASE ally_wac TEMPLATE ally_wab`, through `docker exec` into the running Postgres). That reads only `ally_wab` and starts or stops nothing. It was already at master's latest migration; WA-C's one migration was then run with `DB_DATABASE=ally_wac`.

**One slip, no effect.** Early on, one read-only `select 1` was sent to `ally_local` while checking how to reach Postgres. Nothing was written, and nothing else used it.

**The worktree's `.env`** names `ally_wac` for the database and the Redis prefix (checked with `grep`, unlike WA-B's `sed` slip).

**No live Meta calls.**

## How it works

### §1 Building a campaign (`ally-be/src/whatsapp/campaigns/`)

**Tables** (raw SQL, as WA-A and WA-B; migration `1992300000000-CreateWaCampaigns`):
- `wa_campaigns`: name, status, audience (a WA-B `Segment`), template, details, scheduled time, pause reason, the preview the owner saw, the campaign it re-sends, and the "describe it" words.
- `wa_campaign_recipients`: who it covers, written once when it starts, unique per campaign and contact, with each send's id.
- An index on `wa_outbound_sends.campaign_id`, which WA-B had left without one.

**One status set:** draft, scheduled, sending, paused, done, cancelled.

**Audience.**
- A tag, a list's entries (by status and "With an entry on this date"), or "Who wrote in the last N days".
- Always only people opted in for `campaign` and not opted out.
- A re-send's audience is the earlier campaign's recipients who were sent it and haven't read it.

**Template.** It must be an approved **Marketing** template. A Utility one is refused with "Campaigns need a Marketing template approved by WhatsApp." Each `{{n}}` is filled with the owner's words, or with the person's name (WA-B's "there" fallback), the assistant's name or the organisation's name.

**Preview.**
- `OutboundSenderService.check()` is a new, read-only dry run: the same checks, in the same order, as a real attempt, with nothing sent or written. So the preview's skip reasons are exactly what the send will do: opted out, haven't agreed to campaigns, at risk in the last 24 hours, not on WhatsApp, blocked, no credits, and the template.
- A second contact with the same number counts as `duplicate`.
- Quiet hours count as "waiting", not skipped.
- More than 2,000 people are estimated from the first 2,000.

**Cost.**
- Meta's Marketing price for each number's country, from CR1's `whatsapp_rates`, in US-dollar micros.
- Shown as "about ₹X" at the set rate: the `global_settings` row `whatsapp_inr_per_usd` (`{"rate": 92}`), else `WHATSAPP_INR_PER_USD`. Dollars appear only when no rate is set.
- The credits are shown only as covered or not; no other amount appears anywhere.

**Daily limit.** How many go out tomorrow, from WA-B's rolling 24-hour count.

**Test send.**
- "Send a test to my number (+91 ••••1234)" goes to the owner's own account phone (`users.phone`), through every check, keyed `campaign-test:<campaign>:<n>`.
- Pressing it records the owner's opt-in for campaigns on that number, in the button's words (`TEST_SEND_STATEMENT`). An opted-out number stays opted out.
- Without an account phone, the screen says how to add one.

**Now or scheduled.**
- The owner picks a wall time. `scheduledLocal` is converted in the assistant's zone (`settings.timeZone`, Asia/Kolkata by default) with WA-B's `atLocal`.
- A time more than a minute in the past is refused.

**"Describe it."**
- One model call: a new prompt, `whatsapp_campaign_draft` (seed `ally-be/src/prompts/whatsapp/campaign_draft.txt`), with its contract and its registry row `whatsapp-campaign-draft`.
- The model is given the description, the approved Marketing templates, the tags and the lists with their statuses.
- Its JSON answer is checked in code. A template must be one of the approved ones. Tags and lists must exist, and anything made up is dropped.
- It makes a draft; nothing is sent. When no template fits, it returns a suggested body for the owner to submit.
- It is gated on the builder's credits (`CREDITS_GATE`, as the crisis suite is), and its usage row names the assistant.

### §2 Sending and watching

**The minute job** (`CampaignJobsService`, registered on `1min`; the scheduler's advisory lock runs it once across replicas):
- It starts a scheduled campaign whose time has come.
- It writes the recipients once (`ON CONFLICT DO NOTHING`).
- It hands up to 500 per campaign per minute to `OutboundSender.send`, keyed `campaign:<campaign>:<contact>`, due a second later. So WA-B's own job sends them at its pace (60 a minute per assistant, the daily limit, quiet hours), and a retried campaign never sends twice.
- It finishes a campaign when nothing is pending and none of its sends are queued.

**Auto-pause.**
- More than 10% failed, once at least 20 were tried. Failures count both WA-B's refused sends and WA-A's delivery failures.
- Or a Meta warning: `phone_number_quality_update` FLAGGED or DOWNGRADE, or `account_update` ACCOUNT_VIOLATION, ACCOUNT_RESTRICTION or DISABLED_UPDATE. It is read from the webhook beside WA-A's statuses and pauses every running campaign on that business account.
- The reason is shown with Resume.

**Held sends.** A paused or cancelled campaign's sends already queued in WA-B's engine are held. This is an additive `NOT EXISTS` in the sender's due-list and claim. Cancelling skips them as `campaign_cancelled`, a new skip reason.

**Kill switch:** `ASSISTANT_CAMPAIGNS_ENABLED`. While it's off, nothing starts and nothing new is queued.

**Results.**
- Recipients joined to `wa_outbound_sends`, and by Meta message id to `wa_message_statuses`.
- The counts: sent, delivered, read; replied (an inbound message within 7 days); opted out (a ledger opt-out covering campaigns, after the send); failed, with WA-A's plain reasons; waiting; and skipped by reason.
- Each person is shown by name and last 4 digits.

**Routes.** `v1/chatbots/:id/whatsapp/campaigns`: Viewers read, Editors change.
- The staff matrix lists the reads: the list and one campaign as setup, results and recipients as conversations, and the caller's own test number as deny.
- The route walk passes.

### §3 Replies answered with the campaign in mind

**`CampaignContextService.forReply`.** The newest campaign message this assistant sent the person in the last 7 days: the day on the assistant's clock ("Tue 1 Dec") and the **filled-in text they received** (from `wa_messages`, capped at 600 characters). Never the campaign's name, which only the owner sees.

**The WhatsApp handler** asks only for someone not opted out. A STOP that is also a crisis word still reaches the engine.

**The engine** passes it to the run only when there was no early crisis verdict and the person isn't upset. A crisis keyword or an early verdict is answered with no run at all, and a late verdict replaces the reply, as today. The line is never added to history, so the crisis classifier never sees it.

**ally-ai.**
- `AgentRunRequest.recent_campaign {sent_on, text}`.
- One code-built line ahead of the history (`history_lead`), with no Skills Store prompt changed: 'On {date} the organisation sent them this message: "{text}". They may be replying to it. Answer with it in mind; don't mention campaigns.'
- The same line goes into the reply check's personal context, so the check doesn't treat the campaign's details as made up.

**STOP** needs nothing new. WA-B's ledger records STOP for every purpose. A test shows that STOP after one campaign skips that person in the next.

### §4 Phone invites, signed in by WhatsApp

The rules are in `SECURITY-WA-C.md`. In code:

- **`WaSignInService`** (`chatbot/bot-page/wa-sign-in.service.ts`, provided in both the page module and the WhatsApp module; it holds no state).
  - A 6-character code from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, stored in Redis for 10 minutes against the browser's visitor id, with `SET NX`.
  - Taken once with the new `RedisService.take` (read and delete in one `MULTI`).
  - A new code for the same browser burns its old one.
  - Numbers appear in keys only as hashes.
- **The WhatsApp handler's first step** (`whatsapp/sign-in/wa-sign-in-inbound.service.ts`).
  - On the verification number, a message that is exactly "Verify my number · CODE" is handled here, before the bot is resolved and before dedupe. It never becomes a `wa_messages` row, contact or conversation. It never reaches the engine, the Inbox or the crisis check, and it uses no credits.
  - The checks: a provable phone (a business-scoped id alone is refused), at most 5 tries per number per 15 minutes, the code still fresh, and the phone on the assistant's access list.
  - Success links the person's WhatsApp identity, verified, to the browser's web identity, with the same `resolveVerifiedContact` email uses.
  - Every refusal gets the same reply, at most once a minute per number. A redelivered message id does nothing.
  - Any other message on that number goes on exactly as before.
- **The chat page.**
  - `POST :slug/wa/start` returns a code and the wa.me link: 20 an hour per IP, 5 per browser per 15 minutes.
  - `GET :slug/wa/status` is the page's poll every 2 seconds: 600 an hour per IP.
  - The session also collects a proven sign-in, once, re-issues the cookie verified, and answers with the person's first name from the list.
  - `recheck` accepts a verified WhatsApp identity only while that phone is still on the list, so removing them signs them out at their next message.
  - The page view says whether to offer the button: an invite page with a phone on the list, the switch on, and the display number set. It also gives a wa.me link to the assistant's own number for "Chat on WhatsApp instead".
- **The invite box** takes phones again.
  - "Rohan Mehta 98111 12222" keeps the name, and a 10-digit number is read as Indian.
  - Each phone row has Share invite on WhatsApp (the owner's own WhatsApp) and Copy link.
- **Settings:** `WHATSAPP_VERIFY_PHONE_NUMBER_ID` (default: the platform number `WHATSAPP_PHONE_NUMBER_ID`), `WHATSAPP_VERIFY_DISPLAY_NUMBER` (without it the button isn't shown), and the kill switch `ASSISTANT_WA_SIGNIN_ENABLED`.

### The dashboard (Share → Campaigns)

- A fourth part (`?section=channels&part=campaigns`) next to WhatsApp templates and contacts.
- It follows UX3's rules: one status set; a paused campaign shows its reason and Resume; the preview is the one primary step before Send; money appears only in the cost line.
- It says "Connect a WhatsApp number first" when there is none.
- All its labels are in `copy/waC.ts`. The chat page's are in `botPage/copy/en.ts` and `hi.ts`.

## Code map

ally-be (`ally-be/src/` unless marked):

| Where | What |
|---|---|
| `database/migrations/1992300000000-CreateWaCampaigns.ts` | The two tables and the index |
| `whatsapp/campaigns/campaign.types.ts` | Statuses, audience, preview, results, `AUTO_PAUSE`, `FEED_PER_TICK`, `CONTEXT_DAYS` |
| `whatsapp/campaigns/campaigns.service.ts` | Drafts, preview, test send, send, pause/resume/cancel, the minute's work, results, re-send, quality pause |
| `whatsapp/campaigns/campaign-jobs.service.ts` | The `1min` registration |
| `whatsapp/campaigns/campaign-draft.service.ts` | "Describe it" |
| `whatsapp/campaigns/campaign-context.service.ts` | §3's lookup |
| `whatsapp/campaigns/campaign-quality.ts` | The quality and account webhook parser |
| `whatsapp/campaigns/inr-rate.ts` | The rupee rate (setting, then env, cached 60 s) |
| `whatsapp/campaigns/campaigns.controller.ts` | The routes |
| `whatsapp/campaigns/wa-c-copy.ts` | The test-send statement and a re-send's name |
| `whatsapp/sign-in/` | The verify-message handler and its two replies |
| `chatbot/bot-page/wa-sign-in.service.ts` | Codes, sign-ins, limits |
| `chatbot/bot-page/bot-page-public.service.ts`, `.controller.ts` | Start, poll, collect, `recheckPhone`, the page's WhatsApp options |
| `whatsapp/outbound/send/outbound-sender.service.ts` | Additive: `check()` (the dry run, sharing `decide()` with real attempts) and the held-campaign `NOT EXISTS` |
| `whatsapp/outbound/outbound.types.ts` | Additive: `campaign_cancelled` |
| `whatsapp/outbound/contacts/contacts.service.ts` | Additive: `ensureContact` (the owner's own number) |
| `whatsapp/service/whatsapp-inbound.service.ts` | The sign-in intercept first; the campaign context before the engine |
| `whatsapp/controller/whatsapp-webhook.controller.ts` | The quality warning, beside WA-A's statuses |
| `chatbot/engine/` | `ChatTurn.campaignContext`, passed like `mood` |
| `ai/dto/knowledge.dto.ts` | `recent_campaign` |
| `redis/service/redis.service.ts` | Additive: `setIfAbsent`, `take` |
| `chatbot/safety/switches.ts` | `ASSISTANT_CAMPAIGNS_ENABLED`, `ASSISTANT_WA_SIGNIN_ENABLED` |
| `chatbot/access/staff-access-matrix.ts` | The five read routes |
| `prompts/whatsapp/campaign_draft.txt`, `prompt/contracts/prompt-contracts.ts`, `llm/constants/ai-task-registry.constants.ts`, `learn/enum/llm-task.enum.ts` | The new prompt |
| `whatsapp/test/fixtures/` | `quality-flagged`, `quality-upgrade`, `wa-sign-in-verify` |

ally-ai: `app/schemas/agent_runtime.py` (`RecentCampaign`), `app/core/agent_runtime/state.py`, `app/core/agent_runtime/memory.py` (`RECENT_CAMPAIGN_LINE`, `recent_campaign_line`).

ally-web admin (`ally-web/apps/ally-admin-dashboard/src/`):

| Where | What |
|---|---|
| `api/whatsappCampaigns.ts` | The RTK endpoints and types |
| `pages/AssistantHome/sections.ts`, `AssistantHome.tsx`, `sections/Channels.tsx` | The fourth part |
| `pages/AssistantHome/sections/whatsapp/` | `CampaignsPart`, `CampaignForm`, `CampaignPreview`, `CampaignResults`, `campaignTone` |
| `pages/AssistantHome/sections/WhoMayChat.tsx` | Phones again; `PhoneInvite` |
| `pages/AssistantHome/copy/waC.ts` | Every new dashboard label |
| `botPage/` | `api.ts` (`waStart`, `waStatus`), `types.ts`, `screens/Access.tsx` (`AccessWhatsApp`), `BotPageApp.tsx` (the `whatsapp` stage and its poll), `copy/en.ts`, `copy/hi.ts` |

## Decisions

- **Every campaign message goes through WA-B's sender, queued**, so pacing, the daily limit, quiet hours and the never-twice rule are WA-B's, unchanged. The campaign job only feeds it. Pausing works by the sender holding a paused campaign's queued rows, not by deleting them, so Resume loses nothing.
- **The preview reuses the sender's checks** (`check()`, the same `decide()` a real attempt uses). The preview and the send can't disagree about who is skipped.
- **Marketing templates only.** The brief's consent rule (opted in for `campaign`) plus Meta's category rule. Utility templates stay with WA-B's transactional messages.
- **Rupees by a set rate** (Shehbaz, 2 Dec): 92 on production. Credits stay in dollars as SB1 has them, and are shown only as covered or not.
- **The test send records the owner's own opt-in** in the button's words (Shehbaz, 2 Dec), so the ledger stays the only gate.
- **The assistant never sees the campaign's name** (Shehbaz, 2 Dec): only the day and the text received.
- **An upset person gets no campaign context either**, not only an at-risk one. The brief says the campaign must never push anything to someone in crisis, and upset is the step before.
- **The sign-in code is 6 characters** (Shehbaz, 1 Dec), pre-filled, so length costs nothing.
- **The page polls on its own route** at 600 an hour. A 2-second poll would have used up the session route's 20 an hour.
- **The verify-message intercept comes before the bot is resolved**, so it works on the platform number even when no platform chatbot is set.

## How to test

1. **Unit specs** (no database):
   ```bash
   cd ally-be && npx jest src/whatsapp/campaigns src/whatsapp/sign-in \
     src/chatbot/engine/test/campaign-context.spec.ts \
     src/whatsapp/service/test/whatsapp-inbound-chatbot.spec.ts \
     src/chatbot/bot-page src/chatbot/access/test src/app.module.spec.ts
   ```
2. **Postgres specs** on a scratch database whose name ends in `_test`, `_fresh`, `_wab` or `_wac` (the guard now allows `_wac`):
   ```bash
   TZ=UTC CHATBOT_STORE_TEST_DB=postgres://postgres:<pw>@localhost:5477/ally_wac \
     npx jest --runInBand src/whatsapp/campaigns src/whatsapp/outbound
   ```
3. **ally-ai:** `poetry run pytest tests/core/agent_runtime`.
4. **Web** (Node 22):
   ```bash
   cd ally-web && npx vitest run apps/ally-admin-dashboard/src/pages/AssistantHome \
     apps/ally-admin-dashboard/src/botPage --config apps/ally-admin-dashboard/vite.config.ts
   ```
5. **On a stack running this branch (waiting for the local stack to be free):**
   - Playwright for Share → Campaigns and the chat page's WhatsApp sign-in, at 1440 and 390, with axe.
   - POST `quality-flagged.json` signed and see a running campaign pause.
   - POST `wa-sign-in-verify.json` with a real code from the page and see the page move on.
6. **Live, after deploy** (payment method in, a Marketing template approved):
   - A 3-person campaign to the team's phones; results matching Meta's; a reply answered with the message in mind.
   - Invite a second phone by number, Share invite on WhatsApp, and sign in on the chat page in two taps.

## Deploy steps for production

- `WHATSAPP_INR_PER_USD=92` (or the `global_settings` row `whatsapp_inr_per_usd` = `{"rate": 92}`). The RBI reference rate was 92.0456 on 1 Dec 2026.
- `WHATSAPP_VERIFY_DISPLAY_NUMBER`: Ally's number's digits, for the wa.me link. Without it the "Continue with WhatsApp" button isn't shown.
- `WHATSAPP_VERIFY_PHONE_NUMBER_ID`: only if the verification number isn't the platform number.
- Meta app subscriptions: `phone_number_quality_update` and `account_update`, for the auto-pause (Stage 0 lists them).
- The migration `1992300000000-CreateWaCampaigns`, which is additive.
- The new prompt syncs to the Skills Store on start.

## Things to know

- **WA-B's sender spec flakes about 1 run in 10, on master too.** An immediate send's claim compares Postgres's `now()` (microseconds) with a JavaScript date (milliseconds), so it can miss its own row. The send then goes on the next minute's job, so nothing is lost. I ran master's file 10 times and saw the same. Not changed here: it is WA-B behaviour.
- **Two unrelated specs timed out once each under the commit hook's load** and pass alone: ally-ai's `test_metering_map` and ally-be's `rate-limited-routes` (300 s, 1.7 s alone).
- **Changed behaviour on purpose:** UX2's "for now, add their email" test in `budgetAndAccess.test.tsx` is replaced, since the brief brings phones back. "Phone · WhatsApp only" now reads "Phone · signs in with WhatsApp".
- **Hindi needs a native speaker's check:** the two WhatsApp replies and the chat page's new lines (`TEXTS-WA-C.md`, sections 1 and 6).
- **The Context Library** wasn't reachable in this session (no `context-library` MCP at the root), so no codes are cited.
- **SB1's notes** are `CHUNK-ASSISTANTS-NOTES.md` at the repo root, not in `docs/agents-v2/` as the brief says.
- **A page signed in by WhatsApp has no seat email**, so CR1's seat attribution for that person is empty (`seatEmail: null`). Seats are counted by email today.

## Open questions and later

1. **INR billing by 31 Dec 2026.** India accounts move to INR billing, after which Meta's rate card is in rupees. The cost line should then read Meta's INR prices directly, with `WHATSAPP_INR_PER_USD` only as a fallback (a follow-up in `PR-WA-C.md`).
2. **Tracked links** (the ROADMAP's "clicked") aren't built: the brief's §2 doesn't list them. A later chunk can add short links per recipient.
3. **The verification number's own assistant.** If the platform number has a chatbot, a person who sends something other than the verify message reaches it, as today. Fine for now; worth a fixed reply on a dedicated verification number later.
4. **Large audiences** are previewed from the first 2,000 people and scaled. A 20,000-person campaign's skip counts are estimates until it runs.
5. **For later chunks:** an assistant's own number as its verification number (the brief's "later"); seat attribution by phone.
