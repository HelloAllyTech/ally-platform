# Chunk WA-B notes: the WhatsApp outbound foundation

Branch `feat/agents-v2-wa-b` from master `1a7c3dd05` (after WA-A and UX2). Brief: `chunk-wa-b.md`. New wording, approved on 30 Nov with four changes: `TEXTS-WA-B.md`. Built in its own worktree (`~/Desktop/ally/ally-platform-wab`) while Shehbaz tested master on the local Docker stack.

## Result

| Done when | State |
|---|---|
| Templates synced, created and tracked | Built (§1) |
| Contacts with tags, CSV import, opt-in ledger | Built (§2) |
| The send engine with every check | Built (§3) |
| Used by confirmations, reminders and follow-ups | Built (§4) |
| Texts approved | Approved 30 Nov, with four changes applied (`TEXTS-WA-B.md` §6) |

Nothing has run against Meta, the live Docker stack or production. That was by design (see "Rules while building"). The payment method and the six templates are still being set up, so everything Meta-facing is tested against recorded payloads built from Meta's documentation with made-up ids.

## Rules while building, and what they meant

- **No Docker, no `ally_local`.** Postgres specs ran on a separate database, `ally_wab`. Shehbaz approved how it was made (30 Nov): a schema-only dump of `ally_local` made inside the running Postgres container (`pg_dump -s`, which reads the catalogue only), plus the `migrations` ledger rows, then WA-B's three migrations. No container was started, stopped or rebuilt.
- **One slip, no effect.** Early on, the worktree's copied `ally-be/.env` still named `ally_local`, because the `sed` that changed it missed a trailing space. One `npm run migration:run` connected to `ally_local` and found nothing to run: migrations run from `dist/`, which hadn't been built yet. `ally_local` was checked afterwards: still 850 migrations, no WA-B table. The worktree's `.env` now names `ally_wab`, and every later migration ran with `DB_DATABASE=ally_wab` given explicitly.
- **No Playwright and no live-stack checks yet.** See "How to test", step 5.

## How it works

### §1 Templates

**Table: `wa_message_templates`.**
- One row per WhatsApp Business Account, name and language (Meta's own key).
- The template's content is stored as Ally's shape: header, body with `{{n}}`, an example per detail, footer, and quick-reply buttons.
- It also holds Meta's status and rejection reason, and `variable_map`: which fact fills each `{{n}}`.

**Sync.**
- "Get from Meta" lists `/{waba}/message_templates` and follows its pages. A daily job does the same for every connected account.
- Each template is upserted by name and language. Ally's variable mapping is kept across syncs.

**Create, edit and submit.**
- `templateProblems` checks Meta's limits first: the name, language code, body and header lengths, details in order and not at either end, an example for each, and the buttons.
- A template that breaks a rule is refused with each problem by name, and never reaches Meta.
- A draft is submitted with `POST /{waba}/message_templates`.
- A template Meta already knows is edited with `POST /{template-id}` and goes back to pending.
- The name and language never change.

**Status.**
- The webhook now reads `message_template_status_update` on both POST routes, beside the existing handlers: approved, rejected (with Meta's reason), paused or disabled.
- It matches by Meta's template id, else by account, name and language.

**Variables.**
- A detail may be filled with the person's name, the assistant's or organisation's name, or the entry's date, time, place or title.
- A health assistant (medical, pharmacy or mental-health pack) may not map the title. This is checked when the mapping is saved and again when a value is filled in.
- So a reminder only ever says the time and place.

**Provider.** `MetaWhatsAppProvider` gained `sendTemplate` (with the `recipient`/`to` rule for business-scoped IDs), `listTemplates`, `createTemplate` and `editTemplate`.

### §2 Contacts and consent

**New columns on `chatbot_contacts`.**
- `tags` (GIN-indexed), `custom_fields` and `source` (chat, import, owner or form).
- The name stays in `display_name`. A name the owner sets is marked like one the person gave, so the WhatsApp profile never replaces it.
- The channel is already on `chatbot_contact_identities`.

**The ledger: `contact_consents`, append-only.**
- Each row records opt-in or opt-out, the purposes it covers (`*` for all), how (in chat, form, import, booking, STOP, START or owner), the owner's statement, and an optional entry scope.
- The latest row covering a purpose decides that purpose.
- **STOP** (`stop_keyword`, all purposes) overrides every earlier opt-in.
- **START** lifts the person-wide stop on `wa_contacts` (unchanged), but opts back in to nothing. Each purpose then needs a new opt-in: a booking, a form, or the owner's statement.

**Booking = transactional opt-in.** Shehbaz decided this on 30 Nov.
- When any first use is on, a booking records an opt-in for confirmations, reminders and follow-ups about **that entry only**.
- Campaigns always need an explicit opt-in.

**Contacts API.** Under `v1/chatbots/:id/whatsapp/contacts`:
- list (search, tags, a list's entries, last chat, opted in for a purpose);
- tags;
- one contact with its consent history;
- edit;
- record consent (an opt-in needs a statement of at least 10 characters);
- import preview and import.

**CSV import.**
- `contact-csv.ts` reads quotes, CRLF and a BOM.
- It maps the phone, name and tag columns plus any custom fields.
- Phones are normalised (a 10-digit number takes the country code, 91 by default; fewer than 10 digits or more than 15 are refused).
- It reports `missing_phone`, `bad_phone` and `duplicate` by line.
- Import requires the owner's statement and the purposes.
- Each row creates or links a `wa_contacts` row on the assistant's number, the shared contact (through `ConversationService.resolveContact`, preferring the `wa_contacts` id as usual) and an `import` opt-in.
- A number that opted out stays opted out, and no opt-in is written for it.
- The import is idempotent by number.

**Segments.** `SegmentService` covers tags (case-insensitive, all must match), a list's entries (by status, and by start day in the assistant's time zone), last chat within N days, and opted in for a purpose.

**STOP in more languages.**
- Hindi and Hinglish opt-out and opt-in phrases (`OPT_OUT_PHRASES`, `OPT_IN_PHRASES`), each matched as the whole message after normalising.
- The English words are unchanged, as is the locked STOP reply from SB1.
- STOP and START are also written to the ledger for every assistant the number chats with.
- "रोकें", "रोको" and "rok do" were dropped on review: they read as distress, not "stop messaging me".
- **The crisis check comes before STOP.** A STOP phrase that is also one of the assistant's crisis keywords still opts the person out (and their copy of the contact is marked opted out, so the reply that follows can't mark them as having agreed), but the engine then answers it, so they get the crisis reply instead of the opt-out line. This is the free crisis keyword check, not the model classifier: a STOP phrase is never sent to a model. A failed lookup sends the opt-out line, since the message is only a STOP phrase.
- **A typed "cancel"** ("cancel", "radd karo", "radd karein", "रद्द करें", "रद्द करो", whole message) cancels a booking when there is one, the way the reminder's Cancel button does: a fresh BT1 Cancel token, so the card names the booking and asks first. The booking is the one a reminder or confirmation (sent, last 48 hours) was about while it still stands, else the person's next booking still to come (`OutboundActionsService.typedCancel`). With none, the words opt out like STOP: "cancel" as before; the four Hindi and Hinglish forms are new STOP words. An opted-out number's "cancel" isn't looked up.

### §3 The send engine (`OutboundSenderService`, `OutboundSender` in `outbound.types.ts`)

**One row per idempotency key.** `wa_outbound_sends` is the queue and the record. A second request with the same key gets the first request's result.

**Claiming.** An attempt claims the row (`queued` → `sending` with a 2-minute lease) before anything else, so the one-minute job and an immediate attempt can't both send.

**Checks, in order.** Each skip is stored with its reason:
1. The entry still stands (not cancelled, done or deleted): `entry_changed`.
2. A WhatsApp contact on the assistant's number: `no_whatsapp_address`.
3. Not blocked by the owner: `blocked`.
4. Not opted out (`wa_contacts` or the ledger): `opted_out`.
5. Opted in for the purpose, with an entry-scoped booking row counting for that entry: `no_opt_in`.
6. Not flagged at risk with this assistant in the last 24 hours (`chatbot_conversations.safety_at`): `at_risk`. Crisis wins for every purpose.
7. The window, from the last inbound `chatbot_messages` row and `whatsappWindowOpen`. Free text is allowed inside it. Outside it, an **approved** template is required: `window_closed_no_template` or `template_not_approved`.
8. Quiet hours: 21:00 to 08:00 by default, in the assistant's time zone, settable. The send is **deferred** to when they end, not dropped. A confirmation to someone who wrote in the last 30 minutes is exempt.
9. Credits (`CREDITS_STATE.creditsAvailable`, customers): `no_credits`.
10. The number's daily limit, for template sends only: business-initiated conversations in a rolling 24 hours, 250 by default or `dailyLimit` in the connector's `config`. Over it, the send is deferred until the oldest counted send is 24 hours old.

**Pacing.** At most 60 sends per assistant per one-minute tick, so a batch goes out over minutes.

**Retries and failures.** `classifyFailure` decides:
- **retry**: only Meta's transient codes (130429, 131000, 131016, 131056, 1, 2) or HTTP 5xx or 429. Retries back off 1, 5, 30 and 120 minutes, then the send fails.
- **failed**: Meta refused it for good. The reason is WA-A's `failedSendReason`, so 131042 (no payment method) reads plainly.
- **uncertain**: no answer at all (a timeout, a dropped connection, an accepted send with no id). Meta may have delivered it and takes no idempotency key, so it is **never sent again**. A lease that runs out while `sending` is marked the same way by the job.

**Recording.**
- Each send is one `wa_messages` row (`handled_by: outbound`) in the contact's WhatsApp thread, opened if it has none, kept across retries, and synced to the shared store.
- So the Inbox shows it with WA-A's ticks (`wa_message_statuses`), and CR1's pricing charges its fee (it only charges messages with a `chatbot_messages` row).
- The cost estimate is Meta's rate for the template's category and country (`whatsapp_rates`). It is 0 for free text and for a utility template inside the window.

**Kill switch.** `ASSISTANT_OUTBOUND_ENABLED` (on unless set to false, 0 or off): while off, requests are recorded and wait, queued.

### §4 First uses (`FirstUsesService`)

**Switches.** `chatbots.settings.outbound` holds `{confirmations, reminders, callbackFollowUps, quietHours}`, each off when absent. It is set from Share → WhatsApp templates (`GET`/`PUT v1/chatbots/:id/whatsapp/outbound/settings`). Saving General keeps it (added to the preserved keys).

**Which entries count.**
- A booking is an entry with a person whose start comes from its own date-time field (site visits) or from the slot, class, event or shift it relates to (`EntryFactsService`).
- A callback request is an entry in `callback_requests`.

**Confirmation.**
- `ListRecordsService.create` now emits `list.entry.created` after a real write: never on a dry run, never inside an import's transaction.
- On it, the booking's opt-in is recorded and, with confirmations on, the confirmation is sent: the free text inside the window, `booking_confirmed` outside it.
- A booking the agent made in this same WhatsApp chat in the last 10 minutes is skipped as `confirmed_in_chat`, because the done card already confirmed it.

**Reminder.**
- Every 15 minutes, the job looks for live bookings starting **tomorrow in the assistant's time zone** and queues `appointment_reminder` from 10:00 local.
- The key is `reminder:<entry>:<start>`, so each goes once, and again only if the time moves. A moved booking's earlier queued reminder is dropped as `entry_changed`. A cancelled booking's queued reminder is skipped at send time.

**Reminder buttons.**
- Confirm, Change and Cancel carry payloads pointing at `outbound_actions` rows: bound to the assistant, the person and the entry, good until the entry starts, and single use.
- Their lifetime is why they live in the database: BT1's Redis tokens last 30 minutes and belong to one conversation, and a reminder is answered a day later, often in a new one.

**Taps.**
- The provider reads a template button's `payload`, but only Ally's own (`outbound:`) counts as a tap. Meta sends the button's text when there's no payload, and a "Stop" button must still opt out.
- A reminder's "Cancel" is a tap, so it is never read as STOP.
- **Confirm** marks the booking confirmed (as the person, through the list's rules) and replies with a fixed thank-you, with no model call.
- **Change** and **Cancel** become fresh BT1 tokens for Move and Cancel on that entry, then go through BT1's tap path. So the person sees the usual card, every gate a typed message passes still applies, and nothing changes until they say yes.
- A used, expired or someone else's button reads as its words.

**Callback follow-up.** Every 15 minutes, open `callback_requests` get `callback_followup` (or the free text inside the window), once, 2 hours after the end of the time of day the person asked for. Without a day, 26 hours after the request.

**Variables.** A template's details are filled from its variable mapping. A missing name becomes "there", "जी" or "ji". A detail with nothing to fill it fails the send as `variable_missing`, shown to the owner in plain words.

### §5 The dashboard (Share → WhatsApp)

The Share section (code key `channels`; master titles it "Share" since UX2) has three parts (`?section=channels&part=reach|templates|contacts`). The first, **"Link, QR and bubble"**, is everything the section showed before. It would have been "Where to find it" if master's section were still called Channels; it isn't.

**WhatsApp templates.**
- The list shows Meta's status and a rejection's reason.
- Get from Meta; New template; Edit, with an example and a fill for each `{{n}}`. Health assistants can't choose "what the booking is for".
- Save as draft, or send to Meta.
- Below it: **Automatic messages** (the three switches, off by default, and quiet hours), and **Recent automatic messages** (status, and why any wasn't sent).

**WhatsApp contacts.**
- Search and filters by tag and by what people agreed to.
- Numbers are shown by their last 4 digits only, as in the Inbox.
- A contact opens to their name, tags, other details, what they agreed to per purpose, recording an opt-in (with how, in the owner's words) or an opt-out, and the history.

**Import from a file.** File or paste, the country code, the phone, name and tag columns (the phone column is guessed from the header), what will be imported, how many are already contacts or opted out, and each bad row. Import stays disabled until the purposes are chosen and the statement is written.

**Labels.** All of them are in `copy/waB.ts`, kept out of `HOME` until they're in `ONBOARDING-COPY.md`.

## Code map

ally-be (`ally-be/src/` unless marked):

| Where | What |
|---|---|
| `whatsapp/outbound/outbound.types.ts` | The contract WA-C builds on (first commit; changed only additively since: `buttonPayloads`, `campaignId`, three skip reasons) |
| `whatsapp/outbound/wa-b-copy.ts` | Every new fixed text people see, and the STOP/START phrases |
| `whatsapp/outbound/outbound-number.service.ts` | An assistant's number, account and credentials |
| `whatsapp/outbound/templates/` | `template.types.ts`, `template-limits.ts` (Meta's rules), `meta-template.ts` (to and from Meta's shapes, the status webhook), `message-templates.service.ts`, `.controller.ts` |
| `whatsapp/outbound/contacts/` | `consent-ledger.service.ts`, `contact-csv.ts`, `contacts.service.ts`, `contacts.controller.ts`, `segment.service.ts` |
| `whatsapp/outbound/send/` | `send-rules.ts` (quiet hours, failures, backoff, limits), `outbound-sender.service.ts` |
| `whatsapp/outbound/uses/` | `entry-facts.service.ts`, `when-text.ts`, `first-uses.service.ts`, `outbound-actions.service.ts` |
| `whatsapp/outbound/outbound.controller.ts`, `outbound-jobs.service.ts` | Switches and recent sends; the 1-minute, 15-minute and daily jobs |
| `whatsapp/outbound/zone-time.ts` | Wall time in the assistant's zone (built on the lists' `wallTime`, `todayIn`) |
| `whatsapp/provider/meta-whatsapp.provider.ts` | `sendTemplate`, `listTemplates`, `createTemplate`, `editTemplate`; a template button's `outbound:` payload as `actionId` |
| `whatsapp/controller/whatsapp-webhook.controller.ts` | The template status webhook |
| `whatsapp/service/whatsapp-inbound.service.ts` | Hindi and Hinglish STOP/START; the ledger; step 6b, a reminder's button |
| `chatbot/lists/list-records.service.ts` | `list.entry.created` |
| `chatbot/safety/switches.ts`, `chatbot/type/chatbot.type.ts`, `chatbot/service/chatbot-settings.service.ts` | `ASSISTANT_OUTBOUND_ENABLED`; `settings.outbound`, kept when General is saved |
| `chatbot/chatbot.module.ts` | Exports `ActionTokenService` (Change and Cancel become BT1 taps) |
| `chatbot/access/staff-access-matrix.ts` | The new read routes: templates and settings are setup; contacts and sends are conversations |
| `whatsapp/test/fixtures/` | `template-list`, `template-status-{approved,rejected,paused}`, `template-button-{tap,stop}` |

ally-web admin (`ally-web/apps/ally-admin-dashboard/src/`):

| Where | What |
|---|---|
| `api/whatsappOutbound.ts` | The RTK endpoints and types |
| `pages/AssistantHome/sections.ts`, `AssistantHome.tsx`, `ui/Parts.tsx`, `sections/Channels.tsx` | Channels' three parts |
| `pages/AssistantHome/sections/whatsapp/` | `TemplatesPart`, `TemplateForm`, `AutomaticMessages`, `ContactsPart`, `ContactSheet`, `ImportSheet` |
| `pages/AssistantHome/copy/waB.ts` | Every new label |

Migrations: `1991000000000-CreateWaMessageTemplates`, `1991010000000-ContactTagsAndConsentLedger`, `1991020000000-CreateWaOutboundSends` (with `outbound_actions`). All three are additive.

New `handled_by` value (a string, no migration): `outbound`.

Wiki: the Assistants card in `concepts.md` names `whatsapp/outbound/` and the kill switch.

## Decisions

- **Raw SQL tables, no new TypeORM entities.** This follows WA-A's `wa_message_statuses`. No entity registration across modules, and the Postgres specs prove the queries.
- **Templates belong to the business account**, not the assistant. Assistants on one number share them, as in WhatsApp Manager.
- **The routes take the bot as `:id`** (`v1/chatbots/:id/whatsapp/...`), the route walk's rule, so every route is walked as each kind of caller.
- **A complete variable mapping is a send-time check, not a save-time one.** The six hand-made templates sync in unmapped, and the owner maps them afterwards.
- **Pacing per tick instead of limit/24 per hour.** The plan said a backlog would be spread so that about limit/24 go out each hour. With the default 250 that is about 10 an hour, which would make 50 reminders at 10 am take five hours. The daily limit itself is enforced exactly (a rolling 24 hours), and each tick sends at most 60 per assistant.
- **No credits skips; it doesn't wait.** A reminder that waits for credits could arrive after the appointment. The skip is recorded with its reason.
- **A timeout is "uncertain", never retried.** This is stricter than "retries only on transient errors": a timeout may have been delivered, and the brief's rule is that a retry never sends twice.
- **Confirmations skip bookings made in this WhatsApp chat just now** (`confirmed_in_chat`): the person already saw the done card. Bookings made from the bot page, by the owner, or in a chat more than 10 minutes old are confirmed.
- **Confirm is answered in code.** BT1 has no "confirm attendance" kind; a status update through the list's rules and a fixed thank-you needs no model.
- **Imports don't fire confirmations.** A list CSV import (`opts.manager`) emits no `list.entry.created`.

## How to test

1. **Unit specs** (no database):
   `cd ally-be && npx jest src/whatsapp/outbound src/whatsapp/service/test/whatsapp-inbound-chatbot.spec.ts src/chatbot/access/test src/app.module.spec.ts`

2. **Postgres specs** on a scratch database whose name ends in `_test`, `_fresh` or `_wab`:
   ```bash
   cd ally-be
   TZ=UTC CHATBOT_STORE_TEST_DB=postgres://postgres:<DB_PASSWORD>@localhost:5477/ally_wab npx jest src/whatsapp/outbound
   ```
   - **`TZ=UTC` is needed.** `timestamp` columns drop the offset node-pg sends, so the code (like the rest of ally-be) assumes the process runs in UTC, as the containers do. On a laptop in IST, two time comparisons go wrong without it.
   - To make the database: run `CREATE DATABASE`, then a schema-only dump of an existing local database plus its `migrations` rows, then `DB_DATABASE=<name> npm run build && npm run migration:run`. Migrations can't run from an empty database; see TF1's notes.

3. **Web:** `cd ally-web && npx vitest run apps/ally-admin-dashboard/src/pages/AssistantHome --config apps/ally-admin-dashboard/vite.config.ts` (Node 22).

4. **Recorded webhooks.** On a stack running this branch, POST them signed, as in WA-A's notes step 2:
   - `template-status-approved.json` (and `-rejected`, `-paused`) change the template's status on Templates.
   - `template-button-tap.json` is a reminder's Cancel. With a real payload from `outbound_actions` it goes on as BT1's Cancel card; with this one it reads as words. Either way it is not STOP.
   - `template-button-stop.json` is STOP.

5. **Waiting for Shehbaz to finish testing master:**
   - Playwright for the two new parts, at 1440 and 390, with axe.
   - The recorded webhooks above on the live stack.
   - One end-to-end on the stack: book on the bot page, see the confirmation (or `template_not_approved` until the templates are approved), move `starts_at` to tomorrow, run the 15-minute job, and see the reminder queue for 10:00.

6. **Waiting for the payment method and the approved templates (live, after deploy):**
   - Map `appointment_reminder`'s details on Templates.
   - Turn on reminders for one assistant.
   - Book Person B for tomorrow from a number that hasn't written in 24 hours.
   - The reminder arrives the day before, once.
   - Confirm marks it confirmed. Cancel shows BT1's card.
   - Nothing goes to an opted-out number or in quiet hours.

## Things to know

- **Hindi and Hinglish need a native speaker's check**: the confirmation, follow-up and reminder-tap lines, the name fallback, the STOP, START and cancel words, and the reminder button words (`TEXTS-WA-B.md` sections 1 to 3). Same list as BT1, TF1 and WA-A.
- **Four existing Postgres suites fail on master too** (`lists-owner`, `dashboard-parity`, `backfill-check`, `erasure`; see Results).
- **Postgres specs need `TZ=UTC`** (see How to test).
- **The early `ally_local` connection ran nothing**: 850 migrations before and after, no new tables (see Rules while building).
- **An opted-out number's crisis message is still dropped in silence**, as before WA-B (only START is read after STOP). Not changed here, since it is v1 behaviour; worth deciding whether a crisis keyword should get the crisis reply even after STOP.

## Results of the suites (30 Nov)

**After the texts' changes and the rebase on master (`921db2763`):** the full ally-be suite 1,463 suites, 21,702 tests passed, 0 failed; lint 0 errors; `nest build` clean (needs `NODE_OPTIONS=--max-old-space-size=8192` on a laptop); the WA-B specs 90 passed on `ally_wab`; the inbound chatbot spec 48; ally-web's commit hook (admin 12,109, helpline 4,350, shared 437), the Assistant home suites (1,287) and the admin typecheck. Before the changes:


- **ally-be.**
  - The WA-B specs: 86 unit and Postgres tests on `ally_wab`.
  - The inbound chatbot spec: 37, with 4 new.
  - The route walk and staff matrix: 460.
  - The AppModule dependency check.
  - Each commit hook's related tests (up to 2,169 per commit).
  - `nest build` (a full typecheck) and lint on every staged file.
  - **The full suite, as CI runs it** (`npm test -- --forceExit --detectOpenHandles`): 1,463 suites, 21,688 tests passed, 0 failed (the Postgres suites skip without a database).
  - `npm run lint`: 0 errors (3 warnings in files this branch doesn't touch). It needs `NODE_OPTIONS=--max-old-space-size=8192` on a laptop.
- **ally-web admin.** The Assistant home suites (1,277 tests, 36 files) plus the 10 new WA-B tests; the admin typecheck; ESLint on the changed files; the commit hook's full `npm test`.
- **Known failures, not from this branch.** Four existing Postgres suites fail the same way on plain master (checked in a throwaway master worktree against `ally_wab`; master fails 7, this branch 6):
  - `lists-owner.pg` ("Visitor · 4821" vs the number);
  - `dashboard-parity.pg`;
  - `backfill-check.pg` (resume after a crash);
  - `erasure.pg` (null `length`).

  They run only with a database, so CI skips them.

## Before the PR

- Texts approved (`TEXTS-WA-B.md`): done 30 Nov.
- The full ally-be suite and lint once more after the rebase: done, clean.
- The product manual proposal (`PR-WA-B.md` carries its line).
- Rebase on master: done.

## Open questions and later

1. **STOP's reply is English** for a Hindi or Hinglish STOP: it is the assistant's locked STOP reply (SB1). A reply in the person's language would be a change to the locked quick replies.
2. **Retention of imported contacts.** An imported number that never writes has `last_seen_at` set to the import time, so the WhatsApp retention sweep clears it after the retention window like any quiet contact. Should imported contacts be kept longer, or swept by the import date?
3. **The template webhook needs its subscription.** Meta sends `message_template_status_update` only when the app subscribes to that field (Stage 0 says it does). Until then, "Get from Meta" and the daily sync keep the statuses current.
4. **An uncertain send's Inbox message stays "queued".** If Meta did deliver it, no status arrives, because Ally has no message id. A later step could ask Meta for recent messages.
5. **Health reminders and `entry_title`.** It is blocked for the three health packs only. Should every assistant's reminders leave out what a booking is for, as the brief's own sentence suggests? The fixed texts already do.
6. **For WA-C.**
   - `campaignId` is on `SendRequest`, and `wa_outbound_sends` has `campaign_id`.
   - Segments are ready for an audience.
   - The quality and messaging-limit webhooks (for the auto-pause) aren't read yet.
7. **The Context Library** wasn't reachable in this session (no `context-library` MCP), so no searches were made for the labels, skip reasons or thresholds.
