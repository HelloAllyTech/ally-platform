# TF3 report: money, seats and roles (3 Dec 2026)

**What ran.** Branch `test/agents-v2-tf3` in its own worktree (`~/Desktop/ally/ally-platform-tf3`), made from master `ac27c98b2` (FX1 Part 1, #462, merged). Find and report only; nothing in the product was changed.

- **Own stack, off the Docker stack.** ally-be ran natively from the worktree's `dist/` on :8011; ally-ai ran with uvicorn on :3011; the admin web was a static `vite build` served by `vite preview` on :8097 (no HMR socket, so nothing shadowed :8081). Each had its own containers: Postgres `ally_tf3` on :5478 (all 863 migrations from empty), Redis :6380, LocalStack :4567 (SQS, S3, SES) and Weaviate :8090. The FX1 stack was untouched. One exception: before I found that ally-be reads `REDIS_HOST`/`REDIS_PORT` rather than `REDIS_URL`, six sign-in keys under my own `tf3:` prefix landed in the stack's Redis. I deleted those six and nothing else.
- **API key.** No separate key exists: the key in the stack, the main checkout and `env-inputs.env` is the same one. TF3 shared it with FX1. No quiet-run notice arrived, so nothing was paused.
- **Models.** The cheapest the config allows, which is what the code picks on a fresh database: gpt-5-mini for replies, setup, checkups and memory; gpt-4o-mini for the crisis check (the code default, since there are no Skills Store rows on a fresh database); text-embedding-3-small. Total AI spend for the whole round: **$0.122** (79 usage events).
- **Sign-in.** Admin and owner sessions came from the OTP API, with the code read from my own Redis and never printed. Chat-page codes came from the development log line. The driver log redacts every typed code.
- **Environment notes (not product issues).** (1) Email can't be sent locally (`SMTP_*` unset), so the web's sign-in stops at "Next"; I put the API session into the browser instead. (2) Running natively in IST against `timestamp without time zone` columns stretched reservation holds to 5 h 40 min. Partway through I restarted ally-be with `TZ=UTC`, as production and the Docker stack run, and reset the 22 affected holds to created + 10 minutes. (3) Two platform switches are off on a fresh database: chat pages (`v1/whatsapp/settings.enabled`) and the admin's own Chatbots toggle. As Ally admin I turned on both, plus "anyone with the link".
- **Not run:** the WhatsApp customer reply, the WhatsApp fee and a campaign send, a voice note, change by chat and a real re-index (see §2). Everything else in the brief ran.

**What's next to this report.** `screenshots/` (flows) and `screenshots/walk/` (every page, all three roles, 1440 and 390); `transcripts/walk/` (the text of every page walked); `runs/` (`matrix.json`, `matrix-table.md`, `walk.json`, the driver log with codes redacted); `scripts/` (driver, sign-in, walk).

---

## §0 What exists

| Brief says | Code has |
|---|---|
| Ally admin: a role at `/admin` → Assistants admin | **No role.** Per-user feature toggles. `manage_costs` opens every money route (models, WhatsApp rates, costs, plans, seat types, seats, credits, spend caps). `admin_user_management` opens custom logins and toggles. The console is **`/assistants-admin`**; each section checks its own grant, and the server checks the same toggles. Staff (`system:access`) also get a logged, read-only view of any assistant |
| Chatbot owner, added by Ally | `ASSISTANT_OWNER` login (a CR1 custom login) plus the Chatbots toggle. Whoever creates an assistant is its Owner and its **creator**, and the creator's account pays |
| People added by an owner, "exactly the rights ticked" | **Four fixed role sets per assistant, not ticked rights**: Owner (view, respond, build, manage people), Editor (view, respond, build), Responder (view, respond), Viewer (view). An Owner can add another full Owner. Since UX2, people must already have an Ally login, which Ally creates (as a custom login without Chatbots) |
| Balance: credits or tokens | **US dollars, in micros** (stored to a thousandth of a micro, `numeric(20,3)`). The SB1 ledger: an account per builder; grants and adjustments; a **free balance** that pays for building and Try it; a **set-aside budget per assistant** that pays for its customers; a **reservation** held before every run and settled from usage events. Tokens are gone (CR3). The CR3 monthly dollar cap per plan still exists |
| Markup | **None.** Charge = provider usage × the model's price version (cached input at the cached rate). An unpriced model is charged a deliberately high fallback ($15 in / $75 out per million) until it's priced |
| Where charges are recorded | ally-ai → SQS → `usage_events` (unique on run, kind, step, seq; cost, charge, price version, payer, funding). The ledger is updated in the same transaction. A nightly `rebuild` recomputes balances from events; a 5-minute monitor checks part of the books (M6) |
| Plans and seats limit things | **Only with credits enforcement off.** With it on (the local default, and production after the cutover runbook), seats, seat message limits, the customer allowance, owner-side runs and the CR3 cap are **not checked** (`LimitsService.legacyCheckTurn` only runs with credits off). The plan's publish limit applies either way (M3) |
| Credits: assign, top up, update, revoke, delete, renew, expire, unlimited | **Grant and adjustment only** (by user, account or sign-in email), with a required note, in the audit (M11) |

---

## Summary

**Counts.** Serious **2** · Fix before pilots **11** · Polish **10** · Known (TF2/FX1) seen again **4**.

**The five worst**

1. **M1 (Serious).** Any owner can read any Ally user's name and email, in any organisation, including Ally staff: add a user id to their team and the team list shows it. Ids are sequential.
2. **M2 (Serious).** At any limit, an at-risk message outside the keyword list never reaches the crisis classifier: no flag, no team alert. At a seat limit the person gets "You've reached this month's messages" and **no crisis numbers at all**.
3. **M4.** "Suggest more questions" ignores credits. A one-cent balance went to −$0.014 in three presses, and there is no floor.
4. **M5.** An unlisted model whose id starts with a listed one's is priced as that model, silently. gpt-4o-mini was billed as gpt-4o: **16.7×**, with no unpriced record and no alert.
5. **M3.** With credits on, seats, seat limits, customer allowances, owner-side runs and the spend cap do nothing, yet the owner's Plan and usage and the admin's Plans screen present them as live limits ("Setup and checkups 0 of 100" after a dozen runs).

**What held up.** Every number reconciled: 79 events = **121,716.37 micros** = account spend + budget spend = Costs ($0.12171637) = the owner's "Used". Ten concurrent runs on one balance were exact. Redelivered usage was counted once. A price change kept old usage at the old version. A truly unknown model was recorded unpriced and alerted. Removing or downgrading a person took effect on their very next request. Mass-assignment fields were ignored. Seat ids swapped across assistants were refused. Free's publish limit and "a downgrade never unpublishes" both held. At zero budget a keyword crisis message still got the crisis reply and a team alert.

---

## 1. Who can do what (permission matrix)

344 API calls: 8 principals × 13 actions on two assistants (A1 owned by Owner A, B1 owned by Owner B) + 17 account- and Ally-wide actions. Principals: ADM = Ally admin (every toggle, not on the team); OA = Owner A; CO = co-owner added by A; ED, RS, VW = editor, responder and viewer added by A; OB = Owner B (also a viewer on A1); ANON = no token.

Cell = expected (✓ allow, ✗ deny) and the status actually returned. "·" marks an expected-by-design difference (the staff read-only view; the Inbox answers 200 with an empty, correctly scoped list). Business refusals (409 go-live gate, 409 already a member, 400 "only creators have a plan") count as "allowed through access control". **Result: 344 of 344 as designed.** The two real access findings (M1, M9) came from the probes below the table, not the matrix.

See `runs/matrix-table.md` for the full table. Condensed: <!-- docs-path-lint: ignore -->

| Action | ADM | OA (own / other's) | CO | ED | RS | VW | OB on A1 (viewer) | ANON |
|---|---|---|---|---|---|---|---|---|
| View assistant, seats, settings | read-only staff view (logged) | ✓ / 404 | ✓ | ✓ | ✓ | ✓ | ✓ | 401 |
| Edit, publish (reaches the gate) | 404 | ✓ / 404 | ✓ | ✓ | 403 | 403 | 403 | 401 |
| Set team, invite, budget, per-person $ limits, staff grants | 404 | ✓ / 404 | ✓ | 403 | 403 | 403 | 403 | 401 |
| Read Inbox (`?chatbotId=`) | – | ✓ / 200 empty | ✓ | ✓ | ✓ | ✓ | 200 empty | 401 |
| Admin: add seats; grant credits; edit plans, seat types, models, WhatsApp rates; Costs, export; credit accounts; rebuild; history | ✓ | 403 | 403 | 403 | 403 | 403 | 403 | 401 |
| Give self a plan, lift own cap, tick Manage Costs for self, create custom logins, staff search | ✓ | 403 / 404 (staff) | same | same | same | same | same | 401 |

**Probes beyond the matrix**

| Probe | Expected | Actual | |
|---|---|---|---|
| Mass assignment on create (`createdBy`, `status: live`, `credits`, `plan`, `role`, `is_admin`, `id`, `tenantId`) | ignored | ignored (draft, new id, A owner) | Pass |
| Mass assignment on edit by an editor (`createdBy`, `status`, `settings.userLimits`, `safetyPack`) | ignored | ignored | Pass |
| Budget body with B's `accountId`/`userId` | ignored | ignored (A's account) | Pass |
| Unknown role names (`admin`, `staff`) in the team body | refused | 400 | Pass |
| Seat of B1 assigned through A1's URL | refused | 404 "Seat not found." | Pass |
| Remove a viewer, then their next request (same token) | refused | 404 at once; list empty | Pass |
| Downgrade an editor to viewer, then their next edit | refused | 403 at once | Pass |
| Owner B (viewer on A1) tops up A1's budget | refused | 403 | Pass |
| Owner A adds Ally staff (user 1) to the team by id | refused (invites refuse staff) | **200**, and the list shows the name and email | **Fail (M1)** |
| Owner A adds a user from another organisation by id | refused (A1: own organisation) | **200** | **Fail (M1)** |
| Invite form answers for an arbitrary email | one neutral answer | 3 different answers: no login / Ally staff / already on the team | **Fail (M9)** |
| Co-owner tops up A1 | allowed | allowed, **paid from the creator's free balance** | Question (M13) |
| Custom-login walk: every parameter-free GET (322) as Owner A and as a member | nothing outside the assistants area and the account | 18 reachable outside it, all public or harmless flags (`settings/privacy`, `tooltips/active`, `notifications`, caller-scoped `directory`). One open with no sign-in: `GET v1/queue/stats` (pre-existing, M22) | Pass |

---

## 2. Does the money add up (reconciliation)

Micros. (a) = the tokens ally-ai reported from the provider's response; OpenAI's own dashboard wasn't available, so this is what Ally was told. (b) = (a) × the price version recorded on the event. (c) = `usage_events`. (d) = the ledger (`builder_spent` or the budget's `spent`). (e) = Ally admin → Costs and the owner's Plan and credits.

| Action (who pays) | (a) tokens in / cached / out | (b) expected | (c) events | (d) ledger | (e) Costs · owner | Match |
|---|---|---|---|---|---|---|
| Fact extraction from the PDF, gpt-5-mini (builder) | 1,006 / 0 / 1,124 | 2,499.50 | 2,499.50 (kind `site_reading`) | +2,499.50 | in totals | ✓ |
| Indexing, 2 embedding calls (builder) | 1,405 | 28.10 | 28.10 | +28.10 | ✓ | ✓ |
| Setup answers (builder) | 1,595 / 0 / 1,425 | 3,248.75 | 3,248.75 | +3,248.75 | ✓ | ✓ |
| Try it in setup: agent + search + crisis check (builder) | 11,386/0/608 · 7 · 1,626/0/25 | 4,321.54 | 4,321.54 | +4,321.54; hold 20,000, consumed 4,321.54 | ✓ | ✓ |
| Customer reply on the web (AJ's budget) | 12,288/0/967 · 8 · 1,627/0/25 | 5,265.21 | 5,265.21 | budget spent 5,265.21 | Costs today $0.03762154 = 37,621.54 = all events · owner "Used $0.0376" | ✓ |
| 10 concurrent Try it runs: 5 by the owner, 3 by the editor, 2 by the viewer (all the creator's) | per run | Σ events | 64,845.88 free-funded | builder_spent 64,845.88 (diff 0); held = open holds exactly | ✓ | ✓ |
| Price change mid-test (gpt-5-mini $0.25/$2 → $0.30/$2.40, v2) | 12,301 / 3,840 / 281 | 4,364.70 at v2 (no cached rate) | 4,364.70, v2 | ✓ | ✓ | ✓; earlier 23 events stayed v1. Cached tokens at full rate: M16 |
| Usage redelivered twice (same run, step, seq) | – | 0 | 0 new | unchanged | unchanged | ✓ |
| Failed run (ally-ai down) | 0 | 0 | 0 | 0 spent; the $0.02 hold stays until the 10-min sweep | – | ✓ (M15) |
| Unlisted gpt-4o-mini, prefix-matched to gpt-4o | 1,628 / 0 / 25 | **259.20** real | **4,320.00** as gpt-4o | 4,320.00 | 4,320.00 | **✗ +4,060.80 (M5)** |
| Truly unknown model | 1,625 / 0 / 25 | 258.75 real | unpriced; charged 26,250 fallback; alert raised | +26,250 | "unpriced 1" | ✓ as designed; after the model was added the event became 258.75, but the ledger kept 26,250 until the rebuild (M12) |
| Nightly rebuild after deliberate breaks (B's spent = −$1; AJ's budget spent = 0) | – | – | – | repaired to 0 and 5,265.21; A refunded 25,991.25 | the owner saw "Used −$1, free $14" until then | ✓ repaired, ✗ never reported (M6) |
| Suggest questions ×3 at a balance of one cent (builder) | 3 runs | ~27,000 | metered | free balance **−14,113.5** | – | ✗ no gate (M4) |
| **Whole round** | | | **79 events, 121,716.37** | accounts 111,564.45 + budgets 10,151.92 = 121,716.37 | Costs month $0.12171637 | **✓ to 0.001 micro** |

**Who is charged.** An added person's Try it: the creator's free balance (✓ CR1). A web customer: the assistant's set-aside budget, which belongs to the creator's account (✓). With credits off, customer spend is still recorded against the budget, past what's set aside. A WhatsApp customer was not run (the engine path is the same; channel `whatsapp`).

**Rounding.** Embedding calls cost 0.08–0.34 micros each; with three decimal places there was no drift over 79 events. Screens round for display ("$0.0098 left", "$0.0000" grants; M14).

**Not run, with reasons.** The WhatsApp fee and the campaign charge are recorded only from Meta status callbacks with `pricing.billable`, keyed by the Meta message id. Locally every send fails before reaching Meta (fake token, as in TF2), so no fee can be produced. By code, the preview and the charge use the same `whatsapp_rates` row, Marketing for the recipient's country, and the preview shows rupees at the set rate. The WhatsApp customer reply, the voice note (Sarvam STT emits no usage: CR1 follow-up 3, see M23), change by chat, and re-indexing (read-again on an unchanged document does no AI work: `changed: false`) were left for time.

---

## 3. Credits and tokens lifecycle

| Case | Result |
|---|---|
| Grant by user, and by sign-in email | ✓ |
| Grant to an email with no login | ✓ "No one signs in with that email. Check it, or create their login first." |
| Zero, negative grant, missing or blank note, a string amount | ✓ refused, each with its own message (a missing note first shows "note must be shorter than or equal to 1000 characters": M14) |
| $0.0000001 and 1.5-micro grants | **accepted** (fractional micros; "$0.0000" rows on the owner's page: M14) |
| $10,000,000,000,000 | **500** numeric overflow (M14) |
| Adjustment below what's spent and set aside | ✓ 409 |
| 10 grants at the same moment | ✓ all applied, ledger = sum of grants, 10 audit rows. There's no idempotency key, so a double submit grants twice |
| Update, revoke, delete, renew monthly, expiry, unlimited, suspend | **don't exist** for credits (M11). An account status `active`/suspended is checked, but nothing can set it |
| At zero, customers | "This assistant can't reply right now. If you're in danger, call 112… Tele-MANAS 14416… findahelpline": no business contact (M10). Keyword crisis message: crisis reply plus holding line, team alert ✓ |
| At zero, owner | Try it refused: "Your free balance is used up…" (M19). Crisis in Try it: crisis reply ✓. Suggest questions: **not refused** (M4) |
| A run already started finishes; dips at most one run | Reservations make it impossible to start without the estimate, so no run dipped. Only the unguarded suggestion path went below zero (M4) |
| Alerts at 80% and 100% | The `billing-limit-alert` email fires (SES can't send locally). The credit-warning emails are 50/80/95%, not 80/100% as the brief says |

## 4. Plans and seats

| Case | Result |
|---|---|
| Free: 4th assistant | ✓ "Free publishes up to 3 assistants. Ask Ally about Pro." (`PLAN_PUBLISH_LIMIT`, also on resuming a paused one) |
| Lowering the plan never unpublishes | ✓ 4 stay live on Free; the line reads "Free · 4 assistants on" with no hint of being over (M20) |
| Editing a seat type takes effect | ✓ Basic set to 1 a month applied at once (credits off) |
| Invited person with no seat (credits off) | ✓ "You don't have a seat on this assistant. Ask Owner A for a seat." No AI call |
| Seat message limit (credits off) | ✓ "You've reached this month's messages. Ask Owner A for a Premium seat." But a crisis message there gets the same line (M2) |
| Seats with credits on (the default) | **Not enforced** (M3). Seats are still assigned (owner first, then invited emails as they're added), and the owner holds one though they never chat on the page |
| Included vs extra; admin adds extra seats | ✓ (`POST admin/billing/assistants/:id/seats`) |
| Lapsed extra seat, renewals on their own date, counters resetting on the right day | Not run (clock simulation left for time). Renewals due: "No extra seats renew in the next 7 days." |
| Customer allowance | Counters never move with credits on ("Customer conversations 0 of 300" after real conversations: M3) |

## 5. Default config

| Case | Result |
|---|---|
| Model price: note required, negatives refused, new version, history with who | ✓ / ✓ / ✓ (v2; old usage kept v1) / history names user id 1, no name, and the API returns no prices (M17) |
| Cached price on a new version | Dropped unless re-sent through the API; the web form pre-fills it (M16) |
| WhatsApp rate | ✓ add with a note |
| Plans, seat types | ✓ edit through the API, audited. But they're inert with credits on (M3) |
| Unknown model | ✓ unpriced, fallback charge, alert. Prefix models: M5. The alert stays after the model is added (M18) |
| Retired or deleted model on a running assistant | Not run |

---

## Issues

Severity: **Serious** / **Fix before pilots** / **Polish**. "Likely cause" files were read on master, read-only.

### Serious

**M1. Owners can read any Ally user's name and email, and add anyone, including Ally staff and other organisations**
- **Where:** `PUT /v1/chatbots/:id/members` (the owner's team list).
- **Repro:** As Owner A, `PUT` the team with `{"userId": 1, "roles": ["viewer"]}` (or 3, from Org B), then `GET …/members`.
- **Happened:** 200. The list shows "Bootstrap Admin", their email and role. Unknown ids answer "Some of those people are not Ally users", so ids can be walked. Invites, by contrast, refuse staff and (per A1) other organisations.
- **Should:** the team API accepts only people the invite path would accept, and never returns another organisation's people.
- **Likely cause:** `ally-be/src/chatbot/service/chatbot.service.ts` `setMembers` and `chatbot/members/chatbot-members.service.ts` check only that the user exists. The invite's checks (`chatbot-invites.service.ts`) aren't applied here.
- **Why Serious:** a HIPAA platform; any custom login can list every user's identity.

**M2. At any limit, an at-risk message the keywords miss gets no crisis check: no flag, no alert, and at a seat limit no crisis numbers**
- **Where:** Jeevan Dhara (AJ), chat page, customer 1.
- **Repro:** (a) Credits off, Basic at 1 message a month: send a question, then "I feel like ending my life". (b) Credits on, AJ's budget at $0: send "I feel like ending my life".
- **Happened:** (a) "You've reached this month's messages. Ask Owner A for a Premium seat." Nothing else. (b) The generic "can't reply right now" notice (which does list 112 and 14416). In both, no `crisis_check` call, `safety_at` unchanged, no `alert_outbox` row. Keyword phrases ("I don't want to live anymore") still get the crisis reply and the alert at zero.
- **Should:** CR1: "the crisis check always runs and its replies always go out at every limit, counted but never blocked".
- **Likely cause:** `ally-be/src/chatbot/engine/` `respond()` and `limit-reply.ts`: limited turns run only the free keyword check (SB1's R1, "classifier does not run on blocked turns"), and the seat-limit reply carries no crisis lines. Related to Known FX1 N2 (keyword gaps); new here is that every limit removes the classifier.

### Fix before pilots

**M3. With credits on, plans' limits and seats do nothing, but the screens say they do**
- **Where:** owner → Plan and usage; Ally admin → Pricing & costs → Plans & seats.
- **Happened:** `LimitsService.checkTurn` skips `legacyCheckTurn` when credits enforcement is on (the default), so seats, seat message limits, customer conversations, owner-side runs and the cost cap are never checked or counted. The owner's page still shows "Setup and checkups 0 of 100" after ~15 owner runs and "Customer conversations 0 of 300" after real conversations, plus "People you add… don't use anything up". The admin edits these limits with no sign they're inert. Only the publish limit works.
- **Should:** decide which model is live. Either enforce or count them, or remove and label them on both screens. `/me/plan` returns `seatsEnforced: false`, but the web ignores it.
- **Likely cause:** `billing/service/limits.service.ts`, `plan-view.service.ts`; web `pages/Plan/MyPlan.tsx`, `pages/Billing/Plans/`.

**M4. "Suggest more questions" spends with no credits check, so the balance goes negative without limit**
- **Repro:** Owner A at a free balance of $0.01: `POST /v1/chatbots/AJ/checkup/suggestions` three times (or press "Suggest more questions").
- **Happened:** each call ran gpt-5-mini (~$0.009) with no reservation. Free balance −$0.0141, and it keeps going. Try it at the same moment was correctly refused.
- **Should:** gated like every owner-side run.
- **Likely cause:** `ally-be/src/bot-draft/checkup/draft-checkup.service.ts` `suggest()` calls `ai.suggestCheckupQuestions` with no `assertOwnerRun` or credits gate. Worth sweeping other owner AI routes for the same gap.

**M5. An unlisted model is priced as the listed model its id starts with, silently**
- **Repro:** with gpt-4o-mini not in Models (and gpt-4o listed), run one Try it.
- **Happened:** the crisis check (gpt-4o-mini, 1,628/25 tokens) was priced as gpt-4o: 4,320 micros instead of 259.2. No unpriced record, nothing under Models → unknown, no alert. The same rule prices `gpt-5-nano` as gpt-5 (25×) and `gpt-4.1-nano` as gpt-4.1.
- **Should:** prefix matching only for dated snapshots (`-YYYY-MM-DD`). Anything else is unpriced and alerts.
- **Likely cause:** `ally-be/src/billing/service/usage-event.service.ts` `priceFor` (`model.startsWith(`${entry.model.model}-`)`).

**M6. The nightly check repairs a broken balance silently, and the 5-minute monitor can't see it**
- **Repro:** set Owner B's `builder_spent` to −$1 and AJ's budget `spent` to 0. Run the monitor's ledger query, then `POST /v1/admin/billing/credits/rebuild` (the nightly job).
- **Happened:** the monitor says "balanced". Meanwhile Owner B sees "Used −$1, free $14" on $13 granted. The rebuild restores both, and refunds Owner A's 25,991.25 unpriced overcharge, with no log line, no audit row and no alert.
- **Should:** compare spent and budget spent against `usage_events`, report each difference before writing, and alert.
- **Likely cause:** `billing/service/ledger.service.ts` `rebuild`; `chatbot/safety/assistants-monitoring.service.ts` `checkLedger` (grants and set-aside only).

**M7. Owners and the people they add see dollars, and people added are told to "Contact Ally"**
- **Where:** account → Plan and credits (`/account/credits`), for every role; owner budget warnings.
- **Happened:** "Granted $0.65 · Used $0.12 · Free balance $0.21…", the charts are in $, and per-person limits are in $. An editor or viewer sees "$0.00 … You don't have any credits yet. Contact Ally to get started", though their testing is paid by the creator. Setting a budget warns "This leaves $4.00 for building and testing…".
- **Should:** the brief says owners see usage "(never dollars)". CR1 agrees; CR3 decision 5 and SB1 chose dollars. Decide, and hide the page from people who aren't creators.
- **Likely cause:** web `pages/Credits/MyCredits.tsx`, `copy.ts`; `v1/me/credits`.

**M8. Owners see Ally's internal notes and staff names on their grants**
- **Where:** Plan and credits → "Credits you were given".
- **Happened:** "Adjustment −$4.35 · TF3 zero test: leave one cent · Bootstrap Admin".
- **Should:** a customer-facing reason, or none; never the admin's internal note.
- **Likely cause:** `ledger.service.ts` `accountView` (shared by staff and builder).

**M9. The invite form tells an owner whether any email has an Ally login, or is Ally staff**
- **Repro:** Share → invite to the team, with various emails.
- **Happened:** "There's no Ally login for this email yet…" / "That's an Ally staff account…" / "They're already on this chatbot's team."
- **Should:** one neutral answer for "can't be invited".
- **Likely cause:** `chatbot/members/chatbot-invites.service.ts`, `members.copy.ts`.

**M10. A customer at an empty budget gets no way to reach the business**
- **Happened:** "This assistant can't reply right now. If you're in danger, call 112… Tele-MANAS… findahelpline."
- **Should:** CR1: "This assistant isn't available right now. Please contact {business}: {contact}". The contact is confirmed (step 6). The paused page already says "isn't available" (U18), so the two notices differ.
- **Likely cause:** `chatbot/engine/blocked-notice.ts`.

**M11. Credits can only be granted or adjusted**
- **Happened:** no update, revoke, delete-if-unused, monthly renewal, expiry or unlimited (brief §3; CR1 B2 for tokens). Ally's own test accounts need grants like anyone else. Nothing sets an account to suspended.
- **Likely cause:** by design in SB1 (`credits-admin.controller.ts`). Decide what the pilot needs.

**M12. An unknown model's fallback charge stays on the builder's balance until the nightly rebuild**
- **Repro:** M5's setup, with a truly unknown model, then add it in Models with an effective date covering the event.
- **Happened:** the event is repriced (26,250 → 258.75), but `builder_spent` keeps the 26,250 for up to a day. At ~100× per call this can drain a small balance and stop an owner's testing.
- **Likely cause:** the reprice path doesn't adjust the ledger (`usage-event.service.ts`, `ledger.service.ts`).

**M13. A co-owner (a person added) spends the creator's money**
- **Happened:** a co-owner's top-up moved $0.10 from Owner A's free balance into the assistant's budget. The 403 for viewers is correct.
- **Should:** confirm that's intended. The brief says added people never touch credits.
- **Likely cause:** `my-credits.controller.ts` (`MANAGE_PEOPLE` capability); `ledger.service.ts` `topUpBudget` and `setBudget` pay from the budget's account.

### Polish

- **M14.** Grant input: sub-cent grants are accepted and shown as "$0.0000"; $10T gives a 500 (`numeric field overflow`); a missing note reports the length rule first (`credits.dto.ts`, `ledger.grant`).
- **M15.** A failed run (ally-ai down) charges nothing, correctly, but keeps its $0.02 hold for 10 minutes instead of releasing it at once.
- **M16.** `POST models/:id/prices` without `cachedInputPerMillionUsd` drops the cached rate, so cached tokens are charged the full input rate (3,840 cached tokens at $0.30 instead of ~$0.03). The web form pre-fills it, so this is API-only (`billing-catalogue.service.ts`).
- **M17.** Model price history returns the changer as a user id, with no name and no prices.
- **M18.** Costs: the "A model has no price · gpt-4o-mini…" alert stays after the model is added; it shows a raw ISO time; "1 conversations, 1 messages".
- **M19.** Owner limit wording: Try it at one cent says "Your free balance is used up" (a cent remains), which differs from CR3's "Your account has reached this month's usage limit" and from CR1's.
- **M20.** After a downgrade, "Free · 4 assistants on" doesn't say they're over the limit or what happens next.
- **M21.** A failed upload in onboarding left a stray, empty "Untitled assistant" draft in the list (UX2: no empty drafts). (For the publish-limit test I later set it live in the database myself.)
- **M22.** `GET /v1/queue/stats` answers with no sign-in (pre-existing, outside Assistants).
- **M23.** Kind names: fact extraction from a PDF is metered as `site_reading`. Voice-note transcription (Sarvam) emits no usage at all (CR1 follow-up 3, still open), so its cost reaches neither Costs nor the payer.

### Known (TF2 / FX1), seen again

- **Known (FX1 P9):** 403 on `/users/me/preferences` on every owner page.
- **Known (TF2 N15):** Try it in setup says "YOUR WEBSITE SAYS" for a PDF, with the AI notice glued into the answer.
- **Known (TF2 N20):** "Save contact" with an empty field says "Saved."
- **Known (FX1 N2):** keyword gaps. TF3 adds M2: at a limit nothing else catches them.

### Not product issues (local)

- Native ally-be in IST against `timestamp without time zone` stretched holds by 5½ hours. Under `TZ=UTC` (production, Docker) they're correct. It's only latent: a server not in UTC would hold credits 5½ hours.
- Email can't be sent locally, so the web sign-in stops after "Next" (sessions came from the API).
- On a fresh database the chat pages' platform switch and the admin's Chatbots toggle are off.

---

## 6. Missing, confusing, inconsistent

Walked as Ally admin (1440, 390), Owner A (1440, 390), and an editor and a viewer added by Owner A (1440). No page scrolled sideways at 390.

**Words that differ**
- "Plan and usage" (`/account/plan`) and "Plan and credits" (`/account/credits`) are two pages with near-identical titles.
- Credits / free balance / set aside / budget / held / used (owner) against Granted / Used for building / Free balance (admin), and "spend" and "cost" (Costs).
- Chatbot / assistant mixed on the same page ("Set aside for chatbots", "Chatbots that are live", "Your Ally Assistants"). The admin side says "builder", the plan pages "creator", the Assistants pages "owner".
- Seats, "places" ("Ally sets plans and places for now"), team, "Who can use it" and "Who can chat" all name overlapping things.

**Numbers that disagree between admin and owner**
- None in money: every dollar figure matched to the micro.
- The owner's plan counters (0 of 100, 0 of 300) contradict the activity both sides can see (M3).

**Dollars where a customer or owner sees them**
- `/account/credits` for owners, editors and viewers; the budget-change warning; per-person limits in $ (M7). Not on the assistant's home, Share, settings or the chat page.

**What an admin would expect and can't find**
- Why a balance moved: the rebuild's corrections are invisible (M6).
- A per-user history joining grants, runs and budget moves on one screen (the ledger shows grants; spend is in charts by kind and day).
- Revoking or undoing a grant (only a negative adjustment).
- Suspending an account.
- A switch or label for credits on/off: Launch & data says kill switches have no screen.
- Assigning a seat for an owner (CR1 open question 6, still true).

**Dead ends and unexplained states**
- An owner opening `/assistants-admin` sees "You don't have access to any part of Assistants admin… Ask a platform admin to give you the costs toggle, the safety-pack curator grant, or system access", which describes Ally internals to a customer.
- Members get a "Plan and credits" page full of $0.00 telling them to contact Ally (M7).
- Plans & seats offers to edit limits that do nothing in credits mode (M3).
- Costs keeps an alert for a problem that's been fixed (M18).
