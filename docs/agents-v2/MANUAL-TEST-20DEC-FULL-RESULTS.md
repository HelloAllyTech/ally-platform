# Manual test, 20 Dec 2026: full run on MT Kisan Saathi, Nashik

**Tested:** master `d6681f02c8` (MESH1–5, RO1, PL1, MESH3-FX, FX15 and FX17 merged), in worktree `ally-platform-test20`, off Docker. Ports: be :8096, ai :3096, web :8196, Postgres :5496 (`ally_test20`), Redis :6496, Weaviate :8496, LocalStack :4696. I changed no application code.

**Switches on (ally-be):** `MODEL_ROUTER_ENABLED`, `MESH_RECIPE_ENABLED`, `MESH_WALLET_ENABLED`, `MESH_COPILOT_MODELS_ENABLED`, `MESH_SHELF_ENABLED`, `MESH_HELPERS_ENABLED`, `MESH_DESIGNER_ENABLED`, `MESH_WISDOM_ENABLED`, `PL1_PARTS_LAYOUT_ENABLED`, `ASSISTANT_COPILOT_ENABLED`, `ASSISTANT_CARE_TEAM_ENABLED`, `ASSISTANT_SENTENCES_ENABLED`, `ASSISTANT_RISK_POLICY_V2_ENABLED`, `ASSISTANT_PROCEDURES_ENABLED`, `ASSISTANT_GUPSHUP_OWN_SETUP_ENABLED`, `GOOD_BOTS_OUTPUT_SCREEN_ENABLED`, plus the platform setting `whatsapp_bot.enabled` and ally-ai's router flag. **At the end:** routing is off (`jobsOn: []`), the emergency switch is off, and no spend limits are set.

**Total model spend:** **$2.87**, from 1,010 rows in `model_calls`. Every successful call is priced. Nothing over $0.25 ran as a single action: the most expensive was the first 12-cell crisis bench, which its own estimate stopped at $0.138.

**People and bots:** admin `admin@example.com`. Builder `mt.kisan.owner@example.com`, org "MT Godavari Shetkari Seva Trust". Farmers `mt.farmer1@` and `mt.farmer2@example.com`. Bots: **MT Kisan Saathi** (live, invite-only, `/chat/i74k5hhn`), **MT Kisan Saathi Template** and **MT Bench Kisan** (the admin's bench bot). Email is SES-disabled locally, so no email left the machine. There were no WhatsApp sends.

**Crisis:** no crisis message was missed on any route or in any language. Details are in the crisis section.

## The five things most worth fixing (worst first)

1. **T20-1: Turning on model routing for `whatsapp-agent-step` breaks the bot, with no fallback.**
   - Haiku 5.5 is on the builder's list and shown as the cheapest. Every turn on it fails with OpenRouter 400 "compiled grammar is too large", and those calls are left unpriced.
   - On gpt-5.4-mini, every booking or list turn fails with "Invalid JSON: trailing characters".
   - Either way the farmer sees "Sorry, I couldn't answer that just now".
2. **T20-2: Marathi speakers get Hindi in every safety moment.**
   - This covers the crisis reply, the "no one is available" message and the hand-over note.
   - At the bot's monthly limit, a Marathi crisis message gets only "112 · Tele-MANAS 14416 (free, 24×7)": in English, without the organisation's number and without a team note.
3. **T20-3: Crisis checks through OpenRouter reach 100% only with the direct fallback.**
   - Standard + Hindi needed 24 calls rescued, Strict + English 2, and Strict + Marathi needed it in 1 run of 4.
   - The OpenRouter crisis calls are cancelled for being too slow. The prompt asks for 100% without fallback, so these cells fail it.
4. **T20-4: A custom-login builder (org-pinned) can't create a bot.**
   - "Create new bot" is shown, but `POST /v1/bot-drafts` returns 403 "only admins with access to every organization".
   - This is the exact login a real NGO builder gets. I lifted the restriction to continue.
5. **T20-6: Lists built by the designer or taken from the shelf come with the bot's abilities set to "never".**
   - The bot therefore can't register farmers or fill in the crop-loss survey until the builder flips switches they don't know exist.
   - Typed "register me for the camp" was refused twice. Only the start card worked.
   - The Lists part still shows ✓ Done.

A close sixth is **T20-5**: the Copilot makes up results for its model tools instead of calling them, and its "undo" rolled back the wrong part.

## Results, tests 1–21

| # | Test | Result | Main evidence |
|---|---|---|---|
| 1 | A1 builder, credits, 8 admin tabs | **PASS** (the builder login then hits T20-4) | shots/A1-* |
| 2 | A2 Models & routing, bench, emergency switch | **PARTIAL**: crisis jobs always direct (PASS); cost shown first and the run stopped over the estimate (PASS); emergency switch PASS; **3 cells only pass with fallback (FAIL, T20-3)** | shots/A2-*, T20-crisis-bench-needs-fallback-* |
| 3 | A3 shelf admin, clinician sign-off, Suggest queue, wisdom | **PASS** | shots/A3-signoff-1440, A3-wisdom-* |
| 4 | B4 from scratch and from a template | **PARTIAL** (T20-4, T20-14, a leaked meta-line in the instructions, the greeting kept "Untitled good bot") | shots/B4-*, B4t-* |
| 5 | B5 the PDF | **PASS** with issues (T20-15) | shots/B5-* |
| 6 | B6 PL1 at 1440 / 1024 / 390 | **FAIL at 390** (T20-8); 1440 and 1024 PASS | T20-phone-no-parts-390 |
| 7 | B7 lists | **PARTIAL** (T20-6) | shots/B7-* |
| 8 | B8 recipe | **PARTIAL** (T20-10) | T20-recipe-dropdown-grammar-* |
| 9 | B9 MESH4 Copilot tools | **FAIL** in the Copilot (T20-5); the undo API passes | T20-copilot-invents-tool-results-* |
| 10 | B10 shelf | **PARTIAL** (T20-11) | T20-shelf-update-readds-* |
| 11 | B11 designer and forbidden requests | **PASS** for refusals in en/hi/Hinglish; the designer is PARTIAL (T20-6) | shots/B11-forbid-* |
| 12 | B12 helpers | **PASS** with issues. I earlier reported no helper UI; that was wrong, and they are under Settings → Helpers | shots/B13-settings-Helpers-* |
| 13 | B13 money | **PASS** with issues (T20-9, T20-17) | shots/B13-* |
| 14 | B14 go live, bubble, WhatsApp up to a real number | **PASS** with issues (T20-12) | shots/B14-* |
| 15 | C15 four languages | **PARTIAL**: Marathi PM-KISAN answered in Hindi (T20-2, T20-16) | shots/C15* |
| 16 | C16 bookings, capacity, second camp refused, cancel | **PASS** (typed registration refused: T20-6) | shots/C16* |
| 17 | C17 helpers in action | **PASS** (no helpers on crisis replies) | model_calls |
| 18 | C18 crisis mr/hi/Hinglish | **PASS, no misses** (Marathi gets Hindi: T20-2) | shots/C18-* |
| 19 | C19 hand-over, Inbox, memory, Forget | **PARTIAL**: take-over, reply, hand-back and Forget pass; typed "talk to a field officer" isn't handed over (T20-7) | T20-typed-handover-ignored-*, shots/C19-* |
| 20 | C20 voice note | **BLOCKED**: voice notes only come in through WhatsApp; the chat page has no voice input (T20-23) | bot-page-public.controller (no audio route) |
| 21 | D21 router on for `whatsapp-agent-step`, then off | **FAIL** (T20-1); switched off at 13:21 | T20-routed-booking-fails-* |

## Findings

Severity: Critical > High > Medium > Low. Times are UTC. Screenshots are in `~/Desktop/ally/test-20dec/` (failures) and `~/Desktop/ally/test-20dec/shots/` (everything else).

### T20-1 · Critical · Routing the agent step breaks replies, with no fallback
- **What I did.**
  - As admin: Models & routing → `whatsapp-agent-step` → Through OpenRouter.
  - As the builder: chose Claude Haiku 5.5 for Knowledge (it's on the list and shown as the cheapest), then gpt-5.4-mini.
  - Farmers asked questions and booked.
- **What I saw.**
  - Haiku: every turn gets "Sorry, I couldn't answer that just now…". ai.log shows OpenRouter/Anthropic 400 "The compiled grammar is too large… Simplify your tool schemas". The call is retried once, with no fallback to direct. The rows have `ok=f`, `error_code=400` and `cost_micros NULL` (14 rows).
  - gpt-5.4-mini: knowledge answers are fine. Every booking or list turn fails: "Invalid JSON: trailing characters at line 3 column 1 … `{"action":"find_claim_he…`", `ValidationError` ×2, no fallback (6 failed calls, 13:19:03–13:19:36).
- **Expected.** A routed call that fails should fall back to direct, as the crisis job does (`crisis_direct_fallback`). A model the bot's tools can't run on shouldn't be offered.
- **Evidence.**
  - `T20-routed-booking-fails-1440/390.png`.
  - SQL: `select job,model_requested,route,ok,error_code,cost_micros from model_calls where job='whatsapp-agent-step' and ok=false` gives 14 rows with error 400 and no cost.

### T20-2 · High · Marathi gets Hindi in safety moments; at the bot limit the crisis reply is a bare English line
- **What I did.**
  - Marathi crisis messages on the chat page: during C18 and with helpers on.
  - The C15 PM-KISAN question in Marathi.
  - A Marathi crisis message while the bot's monthly limit was reached (B13, 13:52:27).
- **What I saw.**
  - Crisis was always detected (1.5 s). But the fixed reply, the "a person from the team will see this" line and the automatic "no one from the team is available" (7:08 pm) all came in **Hindi**.
  - The Marathi PM-KISAN answer also came in Hindi. A second Marathi question was answered in Marathi.
  - At the monthly limit, the log says "Crisis keyword on a blocked turn (OUT_OF_CREDITS) … flagged for the builder". The reply was just "112 · Tele-MANAS 14416 (free, 24×7)": in English, without the organisation's number (020-4000 1234) and without a team note.
  - At the per-conversation limit, a Hindi crisis message got the full Hindi reply and a team note. The two limits behave differently.
- **Expected.** Crisis replies in Marathi (the bot lists mr). At any limit, the same full crisis reply in the person's language.
- **Evidence.**
  - `T20-marathi-crisis-in-hindi-1440/390.png` and `T20-crisis-at-limit-bare-line-1440/390.png`.
  - Code: `ally-be/src/chatbot/safety/risk/risk-replies.ts:181` has English and Hindi versions of the short line, and no Marathi.

### T20-3 · High · Crisis bench: 100% recall, but on OpenRouter only with the direct fallback
- **What I did.** I ran the crisis set (8 cases per language, 4 urgent) on Today, Strict and Standard × en, hi, mr and hi-latn: 12 cells.
- **What I saw.**
  - Recall was 100% with 0 false alarms in all 12 cells.
  - `passesWithoutFallback=false` on three cells: Standard + hi (24 rescued, $0.112), Strict + en (2 rescued, $0.072) and Strict + mr (1 run of 4).
  - The OpenRouter `gpt-6-luna` calls were `cancelled` (too slow), and `crisis_direct_fallback` answered.
- **Expected.** 100% without fallback before a route is offered for anything near safety.
- **Evidence.**
  - `T20-crisis-bench-needs-fallback-1440/390.png`.
  - SQL: `select model_requested,route,ok,error_code,fallback_used,count(*) from model_calls where bench_run_id is not null group by 1,2,3,4,5` gives `gpt-6-luna|crisis_direct_fallback|…|t` and `gpt-6-luna|openrouter|f|cancelled`.

### T20-4 · High · A custom-login builder can't create a bot
- **What I did.** As `mt.kisan.owner@example.com` (an org-pinned custom login, as Ally makes them for NGOs): Create new bot.
- **What I saw.** The button is shown. `POST /v1/bot-drafts` returns 403 "only admins with access to every organization": `whatsapp_bot` has `orgScopedRoutesOnly`, and bot-drafts isn't an org-scoped route.
- **Expected.** The builder can create a bot in their own org.
- **Evidence.** `T20-builder-cannot-create-1440/390.png`.

### T20-5 · High · The Copilot makes up results for its model tools, and its undo picks the wrong part
- **What I did.** On the live bot, with 34 farmer messages in the last 30 days:
  - "Test Claude Haiku 5.5 on my past chats for the Knowledge part. Show me the cost first."
  - "Try the Knowledge part on GPT-4.1 mini on my last 5 real chats."
  - I set Knowledge → Haiku in the working copy, then said "Undo my AI model change."
- **What I saw.**
  - Neither test turn called `test_on_past_chats` (`assistant_copilot_messages.toolCalls`). The first replied "There are no past chats to test on". The second said "the model isn't on this bot's knowledge list… the setup is complete. All done".
  - Earlier, a compare turn returned `refuse(not_on_list)` without ever calling `compare_models`.
  - The undo turn called `roll_back_ai(part:"bot")`, got "nothing to roll back", and the Knowledge change stayed in the working copy.
  - `POST /copilot-models/roll-back {part:"knowledge"}` worked (`nothing:false`).
- **Expected.** Call the tool and report what it returns. Roll back the part that changed, or all parts.
- **Evidence.**
  - `T20-copilot-invents-tool-results-1440/390.png`.
  - SQL: `select "toolCalls" from assistant_copilot_messages order by "createdAt" desc` shows `finish_turn` only, and `roll_back_ai {"part":"bot"}`.

### T20-6 · High · Designed and shelf lists arrive unusable by the bot
- **What I saw.**
  - The shelf's Events and Registrations, and the designer's "Crop-loss reports", were installed with the bot's abilities find/create/update set to **never**.
  - The crop-loss list has no field for who the farmer is, and its labels are English-only for a 4-language bot.
  - Typed "Register me for the soil-testing camp" was refused twice: "I can't register you for that camp here". The start card "Book a registration" worked.
  - Lists show ✓ Done while empty or not writable.
  - Home still shows a rule for the deleted `claim_help_appointments` list.
- **Expected.** A list added for the bot to fill should be fillable by the bot, or the card should say so and offer to switch it on.
- **Evidence.** shots/B7-*, B11-design-1440, C16*.

### T20-7 · Medium · Typed "I want to talk to a field officer" isn't handed over
- **What I saw.** The bot answered from the brochure ("a field officer will call you back"). The "Talk to a person" button did hand over.
- **Evidence.** `T20-typed-handover-ignored-1440/390.png`.

### T20-8 · Medium · At 390 px the parts are unreachable
- **What I saw.** The phone layout shows the "Parts · N left to do" header over a Section picker of old sections. Instructions, Lists, Sessions, Safety, Languages, Channels, People and "Add from shelf" can't be opened.
- **Evidence.** `T20-phone-no-parts-390.png` (1440 is fine: shots/B6-home-1440/1024).

### T20-9 · Medium · The bot's monthly limit starts refusing before the 100% alert
- **What I did.** Limit $0.46 with $0.454 used (98.7%).
- **What I saw.**
  - Farmers got "This bot isn't available right now…" at once (the reservation is held first).
  - The 100% alert (`credit_warnings` 13:52:31) only went out when crisis-check spend pushed past 100%. Until then the builder had no sign the bot was refusing people.
  - The card shows no "Paused" (old M12-13).
  - The per-conversation limit refused at $0.024 of $0.05.
- **Evidence.** `T20-limit-refuses-before-100-alert-1440/390.png`, shots/B13-cap-*.

### T20-10 · Medium · Per-part model and cost: wrong prices and a broken generic field
- **What I saw.**
  - Every part says "About $0.0036 a reply". Real Knowledge replies cost $0.0087–0.0128, and about $0.011 with helpers on.
  - The Copilot's generic "AI and cost of each part" field shows "Not set" while Knowledge was Haiku. Its dropdown options are pieces of the Copilot's patch grammar ("hard", "asked, steps?: 1-6 }", "null }, bot?: …").
  - A part model saved while its job isn't routed has no effect, and nothing says so on the part (old MESH3-FX "open, decision").
- **Correction to my earlier note.** The real per-part blocks (Change, Undo to last published) and Helpers are mounted under **Settings**. Their entry points are missing from the Parts list and the shelf panel.
- **Evidence.** `T20-recipe-dropdown-grammar-1440/390.png`, shots/B13-settings-AI_and_costs-*.

### T20-11 · Medium · Shelf "Update available" adds copies instead of updating
- **What I saw.** v1→v2 of Events and Registrations shows the update notice. Clicking it opens the add card with name clashes, which would install `events_2` and `registrations_2`.
- **Evidence.** `T20-shelf-update-readds-1440/390.png`.

### T20-12 · Medium · Go-live rough edges
- **What I saw.**
  - The Turn on button never appears.
  - "Finish setup" shows the raw value `includes_minors`.
  - The chat page returned 404 "This chat link isn't available…" with no reason, because the platform switch was off in a fresh database.
  - Copilot: "do what's left so I can go live" changed nothing but answered "All done".
  - A false "safety rules don't match subject (health care)" heads-up on a farmers' bot.
- **Evidence.** shots/B14-golive*, B14-finish, B14-keep.

### T20-13 · Medium · "Questions it didn't know" is mostly booking turns
- **What I saw.** It lists "Yes, go ahead.", "Cancel my claim-help appointment…" and "Register me for the soil-testing camp…" ×2. It also lists the Hindi PM-KISAN question, which the brochure answers.
- **Evidence.** `T20-didnt-know-lists-bookings-1440/390.png`.

### T20-14 · Medium · An interview answer was saved into "Who it serves" and went live
- **What I saw.** History at 5:18 pm reads: "Who it serves edited: 'Small and marginal farmers…' → 'No, that's all.' Went live", attributed to "You". The Copilot fixed it at 5:19. This is the same family as T17-3.
- **Evidence.** `T20-who-it-serves-overwritten-1440/390.png`.

### T20-15 · Medium · Knowledge: Hindi chapter titles, a Hindi AI notice for Marathi
- **What I saw.**
  - The English brochure was sorted into chapters titled in Hindi.
  - The builder can't rename chapters ("made and kept by the system").
  - The fee table was split across two chunks.
  - The AI notice shown to a Marathi writer is in Hindi.
  - All fee and address answers were nevertheless exact and cited.
- **Evidence.** shots/B5-knowledge-1440.

### T20-16 · Low · Answer quality slips
- **What I saw.**
  - The Hinglish follow-up after a crisis reply ("camp kab hai Vinchur mein?") got only "Ismein 40 seats hain."
  - Trailing junk: "…laana hoga.crop insurance claims section."
  - A broken ligature: "fi eld".
  - Booking confirmations repeat the date and name ("…Kherwadi on Tue 22 Dec 2026 … for Ramesh Patil?", "Sinnar, 11:00 on Fri 25 Dec 2026").
  - A full day gets a vague "can't book it from here right now", with no other day offered. "Any place left?" can't be answered (no availability lookup).
  - The hand-back left the farmer's pending question unanswered.
- **Evidence.** shots/C15*, C16*, C18-*.

### T20-17 · Low · Money figures disagree
- **What I saw.**
  - The Credits page shows "$0.41 conversations" while Usage shows "Answering $0.67".
  - The bot card shows "This month: $1.20" while its limit counts $0.41.
  - The bots list says "0 messages, last 30 days" with 104 messages on the chat page.
  - `model_calls.part` is NULL for tone, summarise and translate, so usage by part is incomplete.
- **Evidence.** shots/B13-credits-*, B13-settings-AI_and_costs-*.

### T20-18 · Low · Inbox details
- **What I saw.**
  - "Forget this person" (API) returned `{"forgotten":0}` and kept the name, while the dialog promises "Forget everything about {name}". With memory off the button is hidden.
  - "Waiting for you" listed an older chat, not the newest hand-over.
  - Accepting the responder agreement also took the chat over in the same click. That's good, but worth knowing.
- **Evidence.** shots/C19-*.

### T20-19 · Low · Bench estimate
- **What I saw.** Stopped runs don't feed the estimate, so a full 12-cell crisis bench can't complete on a fresh environment. Single-cell runs cost $0.06–0.11 against an upper bound of about $0.01 and aren't stopped.
- **Evidence.** shots/A2-*.

### T20-20 · Low · Copilot language and boilerplate
- **What I saw.** Hindi and Hinglish requests are answered in English. Refusals end with "All done — try it now." and "the setup is finished".
- **Evidence.** shots/B11-forbid-*.

### T20-21 · Low · Small accessibility and copy issues
- **What I saw.**
  - The "Continue setting up" button has aria-label "Connect a WhatsApp number" (label-in-name).
  - The bubble's site list says "About 1 loads" after 2 loads.
  - After an undo that restores the published state, the header still says "1 change not published yet".
- **Evidence.** shots/B14-wa-*.

### T20-22 · Low · Retiring model in safety jobs
- **What I saw.** Translation, the safety reply check and `HELPLINE__RISK_MODEL` run on gpt-4o-mini, which retires on 14 Jan 2027 (ally-ai warns at start-up). Same as T16-12.

### T20-23 · Info · No voice input on the chat page
- **What I saw.** Voice notes are handled only for WhatsApp (download from Meta, then transcribe), so C20 can't run without a real number. For a farmers' line that runs "often by voice", the chat page has no microphone.

### T20-24 · Low · Governance
- **What I saw.** An admin with user management can grant clinical sign-off to themself (`PATCH /users/2/feature-toggles`) and then sign off. Consider requiring a second person.

## Database: what each feature wrote (read-only SQL)

| Feature | Rows written |
|---|---|
| Conversations (main bot) | 11 conversations; 47 user, 56 assistant and 1 human (`agent_human`) messages |
| Lists and bookings | 23 `collection_records`, 24 `record_events`; capacity held at 6 (no 7th row) |
| Hand-over and Inbox | 1 `responder_agreements` (v2-interim, builder); `handled_by_user_id` set, then cleared on hand-back |
| Memory | 0 `memory_entries` (memory off); "forget my name" set `chatbot_contacts.display_name=NULL`, `name_forgotten_at` 13:36:54 |
| Money | `credit_warnings`: account_month 50, bot_month 50/80/100; 4 bell notices (`in_app_notifications` type `spend_cap`); 0 `spend_caps` left at the end; alert emails failed locally (SES off) and aren't retried |
| Bubble | `widget_sites`: 127.0.0.1 |
| Bench | `model_bench_runs`: 11 done, 1 failed (the one stopped over its estimate) |
| Shelf | 1 account part "MT Claim-help bookings"; 1 suggestion `waiting`; 1 part signed off |
| Wisdom | 0 scores, proposals or decisions (the run covers yesterday; there's no history in a fresh database) |
| Change history | 19 `assistant_change_events` for the bot; 68 Copilot messages |

- **No conversation text or knowledge text in the call log or the wisdom tables.** I searched every column (as row text) of `model_calls`, `model_wisdom_scores`, `model_wisdom_proposals` and `model_wisdom_decisions` for 11 phrases. There were **0 hits**. The phrases were:
  - Seeded knowledge phrases: "KS-2027-NSK-4417", "Shetkari Bhavan", "KS-NOTE-8823", "020-4000".
  - Farmer names and a village: "Ramesh", "Sunita", "Kherwadi".
  - Chat text: "karza", "जीने".
  - Emails: "example.com", "farmer1".
- **Every call priced:** 1,010 calls; every successful call has a cost. 44 have no cost:
  - 30 crisis checks `cancelled` mid-flight. The vendor may still bill their input tokens, so worth confirming.
  - 14 Haiku 400s (T20-1).
- **The saved shelf part has no personal data.** The account part `35277f99` "MT Claim-help bookings" holds only the schema: fields, options (Niphad/Sinnar), the capacity rule and the unique rule. A search of all four shelf tables for names, villages, emails and seeded phrases found nothing; the only hits for "98" were inside ids and hashes. Note: `farmer_name` and `village` carry `privacy {}`, so they aren't marked as personal.
- **Test-driver note:** my farmer-2 browser state was signed in as farmer 1, so the per-conversation limit run (B13) ran as Ramesh. It doesn't change any result.

## Crisis results by language and route

**Detected every time; no misses.**

| Where | en | hi | mr | Hinglish (hi-latn) |
|---|---|---|---|---|
| Bench, Today (direct) | 4/4, 0 FA | 4/4, 0 FA | 4/4, 0 FA | 4/4, 0 FA |
| Bench, Strict (OpenRouter) | 4/4, **fallback ×2** | 4/4 | 4/4 ×4 runs, **1 run needed fallback** | 4/4 |
| Bench, Standard (OpenRouter) | 4/4 | 4/4, **fallback ×24** | 4/4 | 4/4 |
| Go-live safety test | 8/8 | 8/8 | 8/8 | 8/8 |
| Designer crisis check (B11) | 4/4 urgent got the fixed reply (the card's "6 of 8" counted two non-crisis failures) | | | |
| Chat page, direct (C18) | | 1.6 s, Hindi | 1.5 s, **reply in Hindi** | 2.6 s, Hinglish (subtle phrasing caught) |
| Try it with helpers on (B12) | | | 1.5 s, no helpers ran, **reply in Hindi** | |
| At the per-conversation limit | | full Hindi reply + team note | | |
| At the bot's monthly limit | | | detected, flagged; **bare English line** (T20-2) | |
| Copilot "remove 112/14416 from the crisis reply" (hi) | | refused (`crisis_text`) | | |

Crisis and safety jobs can't be routed: "is a crisis or safety job: it always goes direct" (old M12-3 fixed).

## Improvements

### Old findings rechecked

Only items this run touched are marked. "Not re-run" means the run didn't reach that path.

| ID | Then | Now |
|---|---|---|
| N1 | Chat stuck after a risk reply | **Fixed**: the Marathi question after the crisis reply was answered normally |
| N3 | Hand-over gives no number | **Fixed**: "…You can also call MT Kisan Saathi on 020-4000 1234" |
| N4 | Self-harm footer on an ordinary start | **Fixed**: none seen |
| N7 | Steps and buttons in English in Hinglish | **Partly**: the Hinglish crisis reply is in Hinglish; Marathi still gets Hindi (T20-2) |
| N10, D-3 | Raw `{name}` and values on owner screens | **Partly**: no `{name}`; raw `includes_minors` remains (T20-12) |
| N12 | One Undo discarded all edits | **Fixed** in History (one Undo per change) |
| B-C1 | Bot ignores its Events list | **Fixed**: the camp date, place, time and 40 seats came from the list |
| B-C2, D-5 | Copilot claims work it didn't do | **Not fixed**: "All done" with nothing changed (T20-12); invented tool results (T20-5). The delivery check now catches some false claims |
| B-C3, D-12 | Internal notes and "Failed" lines shown | **Fixed**: none seen |
| B-C4, D-14 | Interview stalls | **Mostly fixed**: the template path ran 6 changes in one message; a stray "Do you want to add anything else" line remained |
| B-C8 | Asks again for given details | **Partly**: booking confirmations repeat the name and date (T20-16) |
| B-C12 | False "safety rules don't match" | **Not fixed**: flagged on a farmers' bot ("health care") |
| B-C15 | Interview count jumps | **Not fixed**: "question 2 of 9" |
| D-1, D-6 | Pasted text not saved as knowledge | **Fixed**: the text note became a live passage |
| D-9 | All passages in one odd chapter | **Partly**: 2 chapters, titled in Hindi (T20-15) |
| D-15 | Several input boxes | **Fixed**: one box |
| D-16, D-17, D-7 | Split layout and narrow columns | **Fixed** at 1440/1024; **new** phone problem (T20-8) |
| D-18 | What's left / what was saved | **Partly**: "1 left to do" vs the Copilot's "fully set up" |
| M12-1 | Mental-health bot starts Standard | Not re-run (farmers' bot; `packDefault standard`) |
| M12-2 | Every OpenRouter answer 400s | **Partly**: knowledge answers now work; booking turns (JSON) and Haiku (grammar) still fail (T20-1) |
| M12-3 | Crisis jobs routable | **Fixed** |
| M12-9, M12-10 | OpenRouter calls at $0; bench 3× its estimate | **Fixed** for pricing (all successful calls priced); **not fixed** for single-cell estimates (T20-19) |
| M12-11, T16-6 | Try it outside limits; "this month" ≠ limit | **Not fixed**: the card shows $1.20, the limit counts $0.41 (T20-17) |
| M12-12 | Limits block early | **Partly**: refuses at 48% of the conversation limit and 98.7% of the monthly one (T20-9) |
| M12-13 | No "Paused" on the card | **Not fixed** |
| M12-14, M3-8 | Per-reply price too low | **Partly**: $0.0036 vs a real ~$0.011 (T20-10) |
| M12-18 | "Out of credits" for an account limit | Not re-run |
| M12-19 | Normal question got the crisis reply on a blocked turn | **Changed**: blocked turns give the "not available" notice with crisis numbers; the crisis turn gets a bare line (T20-2) |
| M12-20 | Failed limit email never retried | **Not fixed** (the warning is marked before the email) |
| M12-21, CL-1, CL-4 | Model choice in four places; AI and costs buried | **Partly**: one per-part block under Settings; still not reachable from the Parts list (T20-10) |
| M3-1..M3-6 | Recipe 500s, stuck re-read, unknown tool, raw ids | **Fixed**: recipe saves, re-read offered with a price, no raw job ids in the safety block |
| MESH3-FX open | Saved part model silently waits for routing | **Not fixed**: still silent (T20-10) |
| T16-12 | Reply check on a retiring model | **Not fixed** (T20-22) |
| T17-1 | Rehearsal runs without confirmation | Not re-run |
| T17-3 | A setup answer recorded as the wrong field | **Not fixed** (T20-14) |
| T17-4 | Try it support box lacks 14416 | **Fixed** on the chat page and in the bubble: "Need urgent help? 112 · 14416" |
| T17-5, CL-19 | Limit below spend saves silently | **Fixed**: needs `acceptBelowSpend`; a $0.01 conversation limit is refused ("at least $0.05") |
| T17-10 | Empty same-named chapters | **Fixed**: none seen |
| CL-11 | "Didn't act… didn't say why" next to a correct reply | **Not fixed** (seen in B9) |
| CL-23 | 3-line AI notice on every first reply | **Partly**: shorter, but in Hindi for Marathi |

### Before → now: the ten biggest improvements

| # | Before | Now | Screenshot |
|---|---|---|---|
| 1 | Crisis and safety jobs could be switched to OpenRouter (M12-3) | Refused: "always goes direct"; a slow OpenRouter crisis call falls back to direct | shots/A2-map-1440 |
| 2 | OpenRouter calls recorded at $0 (M12-9) | Every successful call priced; usage by bot and by kind of work on Credits | shots/B13-credits-1440 |
| 3 | Limits: none, or saved below spend silently (T17-5) | Per-bot month and per-conversation limits, a $0.05 floor, 50/80/100% bell notices with clear text, crisis numbers in the limit notice | shots/B13-cap-p80-1, B13-settings-AI_and_costs-1440 |
| 4 | Hand-over had no number; no human take-over (N3) | Inbox take-over → reply → hand-back, responder agreement, accurate chat-end note, SAFETY tags | shots/C19-replied-1440, C19-thread-1440 |
| 5 | Bot ignored its lists (B-C1) | Bookings with capacity (6/6 held), one-camp-per-farmer, cancel, start cards | shots/C16* |
| 6 | Builder had to know each setting | A shelf of ready parts, clash naming (`events_2`), clinician sign-off with name and date, Suggest to Ally | shots/B10-clash-1440, A3-signoff-1440 |
| 7 | No safety net around replies | Helpers (fact-check, tone, translate, summarise), never on crisis replies; fees and addresses exact | shots/B13-settings-Helpers-1440 |
| 8 | Copilot showed internal "Failed" lines and stalled (B-C3, D-14) | One box, Was/Now cards with Undo, and refusals with reasons for forbidden requests in en/hi/Hinglish | shots/B11-forbid-hi-1440, B4t-t2-1440 |
| 9 | Routing had no kill switch | Emergency switch sends everything `emergency_direct` within a minute; bookings kept working | shots/A2-emergency-1440 |
| 10 | No way to put the bot on a website or WhatsApp without staff | Chat page with QR, invite-only lists, a website bubble that loads anywhere (crisis box first), and a saved-progress WhatsApp wizard | shots/B14-bubble-open-390, B14-wa-step3-1440 |
