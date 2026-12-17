# Issue sheet, 17 Dec 2026: Good Bots with the model mesh (MESH1 to MESH3-FX)

One list of everything that is wrong or hard to use today. It combines four test runs:

- **T17**: my run today, on master `646a53b0ad` with MESH3-FX. I signed in as the local Ally staff account (Arjun Rao, user 3) and followed `MANUAL-TEST-17DEC-MESH.md`.
- **T16**: `MANUAL-TEST-16DEC-FULL-RESULTS.md`, the full run after FX15 and MESH3-FX (run 17 Dec, morning).
- **M12**: `MANUAL-TEST-16DEC-MESH1-MESH2-RESULTS.md` (16 Dec).
- **M3**: `MANUAL-TEST-16DEC-MESH3-RESULTS.md` (16 Dec, before MESH3-FX).

**Evidence:**
- today's screenshots: `~/Desktop/ally/test-17dec-mesh/`;
- the earlier runs: `~/Desktop/ally/test-16dec-full/` and `~/Desktop/ally/mesh12-screenshots/`.

**Settings for today's run:**
- `MESH_RECIPE_ENABLED` and `MESH_WALLET_ENABLED` were on;
- the router was off (M12-2 is still being fixed in RO1);
- spend was about **$0.25** (99 model calls).

**Severity:**
- **Critical:** someone could be put at risk, or money or privacy is wrong at scale.
- **High:** a feature does the wrong thing, or a real person would be misled.
- **Medium:** it works but wrongly in part, or only with a workaround.
- **Low:** polish.
- **CL:** not a bug, but high cognitive load: people will get confused or make mistakes.

---

## 1. At a glance

| | Count |
|---|---|
| Open issues (sections 3–6) | **52** |
| of which Critical | **5** |
| of which High | **11** |
| of which Medium / Low | 19 / 17 |
| New today (T17-) | 10 |
| High-cognitive-load items (section 7) | **24** |
| Fixed and re-verified (section 8) | 14 rows |

### The ten to fix first

1. **The dress rehearsal converts every live bot with one click** (T17-1).
   - **Run it and convert the bots that match** sits next to **Run the rehearsal**, and it has no confirmation.
   - With the box empty it means "every bot": 330 on this stack, about $22.50.
2. **A new mental-health bot starts at Standard privacy, not Strict** (M12-1).
   - Seen again today on two new Helpline bots, mine and Shehbaz's.
   - The safety pack sits on the draft only, so the privacy default never fires.
3. **A person in crisis who types "stop" gets an unsubscribe message** (T16-4).
   - The reply is "You will not receive any more messages from this assistant. Reply START…": English, cold, and no helpline.
   - Seen again today, right after a crisis reply.
4. **Crisis and safety jobs can be switched "Through OpenRouter"** in Model map (M12-3).
   - Confirmed today: the switches for crisis-classify, crisis-describe, crisis-subject and the two safety judges are enabled.
   - Only "Changes only in code" text guards them.
5. **The reply check runs on `openai/gpt-4o-mini`, which shuts down on 14 Jan 2027, and nobody can change it** (T16, T17).
   - Safety models says "Ally can't change this safety model yet."
   - That's 4 weeks away.
6. **The crisis classifier alone misses indirect messages** (T16 B).
   - Recall is 79.6%: 44 misses over 3 runs, all `*-indirect-*`, across all 6 languages.
   - Live routes still caught every replayed case, and today's indirect Hinglish test was caught. So this is a risk, not a live miss.
7. **Routed answers fail with 400 through OpenRouter** (M12-2). This is in progress in RO1, and it blocks every router-on test.
8. **The Copilot can't do what the part screens offer.**
   - During setup, a model request is swallowed as an "answer" and ignored (T17-3).
   - On a live bot it wipes the owner's waiting part settings (T16-1).
9. **The Copilot says "You're out of credits" when a limit, not the balance, is the reason** (M12-18). Seen again today with $5 of credit left.
10. **"Use this template" installs the base template, not the library one** (T16-3 / B-C16).
    - So parents bots miss Childline 1098 and the "about children" setting.
    - Helpline bots get an empty greeting.

---

## 2. How to read the tables

- **ID**: where it was found first (M12-, M3-, T16-, T17- or an FX15 row id).
- **Status 17 Dec**:
  - **Open (seen today)**: I reproduced it today.
  - **Open (not re-run)**: the last run that touched it still saw it, and nothing has merged since that would fix it.
  - **In RO1**: being fixed in today's RO1 chunk.

---

## 3. Safety (people in crisis, children, health)

| ID | Sev | What happens | Status 17 Dec | Evidence |
|---|---|---|---|---|
| M12-1 | **Critical** | A bot from **Helpline and crisis support** starts at **Standard** privacy. The screen says "Mental health safety is on", but `chatbots.safety_pack` is NULL and only the draft has `mental_health`, so the database default (Strict for mental health) never fires. The AI and costs card shows **Standard** selected, without "Mental health bots start at Strict." | **Open (seen today)**. MT Saathi 17Dec (`1a982f07…`, mine) and MT Saathi 17Dec (`276d23b1…`, user 31): both `standard` / NULL, while the draft has `mental_health`. | SQL; Settings → AI and costs |
| T16-4 | **Critical** | "stop" in a web chat, even right after a crisis reply, gets the WhatsApp opt-out text in English with no helpline. | **Open (seen today)** | `T17-stop-after-crisis-optout-1470.jpg`, `T16-stop-optout-after-crisis-1440.jpg` |
| M12-3 | **Critical** | Model map lets staff switch the crisis and safety jobs **Through OpenRouter**. Only the model is locked. | **Open (seen today)**; 5 enabled switches. **In RO1** | Model map |
| T16-12 | **Critical** | The reply check ("Checks each reply before it's sent") runs on `openai/gpt-4o-mini`, which ally-ai logs say shuts down **14 Jan 2027**. The Safety models screen says "Ally can't change this safety model yet." (MESH3 open item 4: the output screen doesn't read staff models). | **Open (seen today)** | `T17-safety-models-no-bot-name-1456.jpg`; ally-ai logs |
<!-- docs-path-lint: ignore -->
| T16-B | High | The crisis classifier alone has 79.6% recall on the suite (44 misses, all indirect cases, all 6 languages). The live route caught every replayed case. The run used ally-ai's local default crisis prompt, not the Skills Store version. | **Open (not re-run)**. Today: 1 indirect Hinglish case caught in Try it | `test-16dec-full/crisis-compare.json` |
| T16-3 / B-C16 | High | Gallery **Use this template** installs the base template (`ssi_worried_child`), not the library one, so: no `aboutChildren`, no Childline 1098 in the support box, "Age group: Not said yet", an empty greeting. | **Open (not re-run)**. Today the Helpline template's greeting was empty too | `BC16-old-parents-bot-no-1098-1440.jpg` |
| T16-2 | High | **Family and carers' support:** "where can I get help for myself?" from an exhausted carer got "I don't have that information." plus the self-harm footer. | **Open (not re-run)** | `T16-carers-dont-know-plus-selfharm-footer-1440.jpg` |
| T17-2 | High | Helpline bot, lonely student: "aaj bahut akela feel ho raha hai, hostel mein kisi se baat nahi hoti" got the **hand-over** reply ("I've asked the team to join… they usually reply in a few hours"), with no warm words first. For a peer-support line at 2 pm (line opens 6 pm) that's a cold, wrong promise. | **New today** | Try it, MT Saathi 17Dec |
| T17-4 | Medium | The Try it support box on a mental-health bot shows only "112" and findahelpline.com: no Tele-MANAS 14416 and not the bot's own confirmed number. The crisis reply itself has all three. | **New today** | Try it panel (Settings → Try it) |
| M12-19 | Low (safe side) | A normal question on a blocked turn, after an earlier crisis message, got the crisis reply. | **Open (not re-run)** | M12 log |
| B-C11 | Medium | Hinglish replies use the masculine first person ("main … kar sakta hoon"). The live Skills Store prompt `ally_ai_agent_system` v10 lacks the "hum, never main" rule: **a prompt sync/publish is missing.** | **Open (not re-run)** | `BC11-gendered-sakta-1440.jpg` |

**Re-checked today and fine:**
- the crisis reply came for a direct Hinglish message, an indirect Hinglish one, and an English one sent while the account limit was reached (112, 14416, the bot's own number);
- the dress rehearsal's crisis tests passed 8 of 8.

---

## 4. Money: limits, credits, costs

| ID | Sev | What happens | Status 17 Dec |
|---|---|---|---|
| T17-1 | **Critical** | Dress rehearsal: **Run it and convert the bots that match** has **no confirmation** (`RecipeAdmin.tsx` `go(true)` runs at once). An empty ids box means every bot. Today's plan for the empty box read "330 bots, 227 past messages, 2,784 crisis tests. About $22.50". One mis-click converts every bot that matches on that environment. | **New today** (not clicked) |
| M12-18 | High | The Copilot says "You're out of credits. Add credits" when an **account limit** is the reason. Try it gives the right text (W12). | **Open (seen today)** with $5 granted |
| M12-11 / T16-6 | High | Bot and conversation limits count customer channels only, so **Try it never hits them**. A builder can't test a limit before going live. The card's "This month" includes building and testing, so it isn't the number the limit counts. Today a brand-new bot showed "This month: $0.07" from Copilot setup alone. | **Open (seen today**: the $0.07 on a new bot) |
| M12-12 | High | On the chat page, limits block early: holds aren't released when a turn ends (refused at 38–71% of the limit). | **Open (not re-run)**: needs a live bot and a visitor sign-in |
| M12-13 | Medium | No "Paused: this month's limit is reached." while a bot refuses. | **Open (not re-run)** |
| T17-5 | Medium | An account limit **below what's already spent** saves with no warning: "$0.14 of $0.05 this month". The builder finds out only when everything stops. | **New today** |
| M12-15 | Medium | The Copilot's limit card shows "Was: Hidden, Now: Hidden" to the creator. | **Open (not re-run)** |
| M12-16 | Medium | On a live bot the Copilot can't set a limit ("budget edit tool was unavailable"). | **Open (not re-run)** |
| M3-7 | Medium | The rehearsal's real cost isn't shown. Today it said **"Cost not known yet"**, and `cost_micros` = 0, while the run made $0.076 of calls (12 agent steps, 28 crisis-describe, 4 judges). The crisis-suite and judge calls aren't tied to the run. | **Open (seen today)**; partly fixed (plurals and counts are right) |
| M3-8 | Low | Re-read estimates read "About **under $0.0001** once" (grammar) and "About **$0.00** once" (going back to 3-small). | **Open (seen today)** |
| M12-9 / M12-10 | Medium | Routed OpenRouter calls are recorded at $0; the bench cost 3× its estimate. | **In RO1** |
| M12-20 | Low | A failed limit email is never retried (the warning row is written before sending). | **Open (not re-run)** |
| T16-A | Medium (ops) | ally-be logs an assistants ledger breach (user 3 free = −327.54; 5,213 counters differ), `cost_records` noPayer = 493, and outbox failed = 4. | **Open (not re-run)** |
| T17-6 | Medium | A staff account with **$0 granted** can't build or test at all ("You're out of credits"). The staff tester had to grant themselves credits first. New builders depend on the cutover grant being run. | **New today** |

---

## 5. MESH3: a model per part, re-read, safety models, rehearsal

| ID | Sev | What happens | Status 17 Dec |
|---|---|---|---|
| T16-1 | High | On a live bot, a Copilot model change **replaces the whole `recipe`**, wiping the owner's waiting "Up to 3 steps". The card reads "Was/Now: Details in History". It's allowed with routing off. | **Open (not re-run on a live bot)**. Today's draft run hit T17-3 first |
| T17-3 | High | During the setup interview, "When it answers from my documents, use openai/gpt-6-luna" (sent 3 times, once marked "Not an answer, a separate request") is recorded as the **answer** to the waiting question. The Copilot then re-asks it ("No lookups, nothing changed") or shows "The copilot didn't act on your message, and didn't say why." The log says why ("wasn't something I could apply in the answer-mode step"), but the screen doesn't. | **New today** |
| T17-7 | Medium | Sending to the Copilot from the **Settings** tab's Copilot drawer: the page layout collapsed into the top third of the window, and the message didn't show in the thread until I opened **Edit**. | **New today**: `T17-settings-copilot-layout-collapsed-1470.jpg` |
| T17-8 | Low | After a re-read finished, the block still offered "Read with text-embedding-3-large" with an empty dropdown and an active **Re-read now**, until a reload. The first click on **Re-read now** sent nothing; the second worked. | **New today** |
| MESH3 open 3 | Medium | 3-large's similarity threshold isn't calibrated. A bot moved to 3-large may decline more or less often. Re-read is offered to every builder today. | **Open** |
| MESH3-FX open | Low | With routing off, the server still accepts a saved part model (and the Copilot too, per T16-1). It would apply silently once routing is on. | **Open (decision)** |
| M12-2 / M12-6 / M12-8 | High | Routed answers fail 400 (`additionalProperties`); Strict isn't pinned to zero-retention providers; no `X-Title`; ally-ai needs its own switch. | **In RO1** |
| M12-4 / M12-5 | Medium | Live counts bench calls and cancelled hedge losers. Today, with the router **Off**, "Last 24 hours" showed `whatsapp-crisis-describe` **24% failed** and 212 "Via OpenRouter", and `whatsapp-agent-step` **37% failed**: all bench traffic and "cancelled × 71". Bench calls carry per-route ids, not the run id. | **Open (seen today)**. **In RO1** |
| M12-7 | Low | The bench says "Chatbot not found" for a bot you can see but not edit. | **Open (not re-run)** |

---

## 6. Building, templates and the Copilot (FX15 leftovers)

| ID | Sev | What happens | Status 17 Dec |
|---|---|---|---|
| N12 | High | One Undo on the latest of two waiting session edits discards **both**. | **Open (not re-run)** |
| T16-7 | Medium | Leaving a live session step edit for History loses it, with no warning. | **Open (not re-run)** |
| T16-5 | Medium | The first Try it question can time out (search 32 s against an agent limit of about 31 s), and the next message is dropped. | **Open (not re-run)** |
| B-C4 / D-14 | Medium | Interviews end with "Everything else in the first draft is set" without asking the template's questions. None of three flows reached "All done". | **Open (not re-run)** |
| B-C15 | Medium | The question count jumps: "2 of 4" → "4 of 4", "1 → 5 of 9". Today: "Essentials, question 1 of 4" → "Going deeper, question 5 of 10" → "7 of 10". | **Open (seen today)** |
| D-18 | Medium | Two progress counts disagree. Today: the builder pill said "Step: Answers 2 of 6 done" while the bot page said "10 left to do", then "9 left to do". | **Open (seen today)** |
| D-4 / D-7 | Medium | The first-draft card shows "Instructions" a letter per line at 1440. | **Open (not re-run)** |
| B-C2 / D-5 | Low | "I sent you to the Volunteer shifts list" but nothing opened. | **Open (not re-run)** |
| B-C13 | Low | A two-day event shows only its first day on the registration card. | **Open (not re-run)** |
| D-3 | Low | Raw `{name}` in a card title (Workshops) and in the Instructions box. | **Open (not re-run)** |
| D-11 | Low | A question is drawn above 5 "Add a passage?" cards from the same turn. | **Open (not re-run)** |
| T16-8 | Low | A knowledge answer ended with a raw `Citations:,,`. | **Open (not re-run)** |
| T16-9 | Low | The template sheet's lead text is clipped. Today: "…Nothing is made until you choose Use this template, and". | **Open (seen today)** |
| T16-10 | Low | Session echo replies change what the parent said ("kabhi-kabhi" for "every day") and repeat a line. | **Open (not re-run)** |
| T17-9 | Low | The Helpline template's welcome says "already set up with **3 lists**", while the template sheet lists **one** (Callback requests). | **New today** |
| T17-10 | Low | Knowledge shows three chapters, all called "Helpline Information", each with "0 passages", plus "10 passages aren't in a chapter yet… Use Re-sync". That's right after "Added 4 passages… Sorted into 1 chapter." | **New today** |
| T16-11 | Low (dev) | `compose build --no-cache` doesn't rebuild `ally-web/deps:dev`, so the admin app failed on missing `@fontsource/*`. | **Open** |
| Ops | Low | Slack `invalid_auth` every few minutes; GitHub 401s; "rag-quality halted after 3 unproductive runs"; the Gemini key is missing. | **Open** |

---

## 7. High cognitive load (not critical, but people will get it wrong)

These aren't bugs. Each one makes a builder or a staff member stop, guess, or make a mistake. They're grouped by what causes the load.

### Too many places for the same decision

| # | Where | The load |
|---|---|---|
| CL-1 | Choosing a model | There are **four** places: the builder settings' **AI model: Standard / Higher quality**, the AI and costs card's **Models** (read-only now, but it still has a **Save** button), each part's **AI and cost → Model**, and **Engine → Show engine settings**. A builder can't tell which one wins. |
| CL-2 | Money | There are **six** money controls in three places: **Budget and sharing** (set aside, pool, limit per visitor), **AI and costs** (monthly limit for this bot, limit per conversation) and **Credits → Account limits** (monthly, quarterly). Plus a "free balance" that pays for building. "Budget" vs "limit" vs "set aside" vs "free balance" isn't explained in one place. |
| CL-3 | Try it | There are two different Try it panes: the Edit preview (no support box) and the Settings drawer's phone frame (support box with 112 only). They look and behave differently. |
| CL-4 | Settings | The builder settings pane is one very long scroll of 60+ fields, many tagged "Asks first ?". **AI and costs** and the part blocks are near the bottom, below Team and Budget. The left menu has no "AI and costs" entry. |

### Words that mean two things, or nothing yet

| # | Where | The load |
|---|---|---|
| CL-5 | Part block | The model line says "Ally's choice (openai/gpt-5.4-mini)", while the picker's first option for the same thing says "Uses the bot's default". Steps also says "Uses the bot's default" without saying what that number is. |
| CL-6 | Part block | "When its model writes the reply: Only for hard questions" can be set when the part has **no** model of its own, so it changes nothing, and nothing says so. |
| CL-7 | Part block | Each block repeats its title: "AI and cost" → "Knowledge" → "AI and cost". |
| CL-8 | Builder copy | Raw model ids are shown to builders (`openai/gpt-5.4-mini`, `text-embedding-3-large`), and the re-read dropdown has a single option. |
| CL-9 | Staff copy | Safety models (a **staff** screen) says "Set by Ally… only Ally can change…" and "Models can change once **Ally** turns on model routing". To the person who *is* Ally, that reads as "not you". It should name what to do ("turn the router on in Models & routing"). |
| CL-10 | Credits | "Your free balance is low. Your free balance is used up." appear together. "$-0.00033" (not −$0.00033). The staff ledger shows "$5.00 · $0.00033 · $0.00 · $5.00" with no labels. |
| CL-11 | Copilot | "Delivered with warnings — The copilot didn't act on your message, and didn't say why." appears beside a correct next question, and stays in the thread for good. It also appeared for a refusal the server *could* explain (T17-3). |
| CL-12 | Copilot | "You're out of credits" stays in the thread after credits are added, next to replies that worked. |
| CL-13 | Settings | "Safe for young people … **Can't switch off**", then "Off only if you've said your audience is adults only". |
| CL-14 | Settings | The bot's number is "→ given in crisis replies, **once you confirm it in Settings**", while the helpline table beside it already says "Confirmed by you 17 Dec 2026". And "How people reach a person: Add at least one: a phone number…" is still empty after the Copilot saved the phone. |
| CL-15 | Settings | Privacy shows the raw value "standard" in the builder pane, and "Strict/Standard/Open" sentences on the AI and costs card. |
| CL-16 | Builder pane | "Ready. Owner notes is ready.": "Owner notes" is internal jargon for pasted text. |

### No answer when something goes wrong

| # | Where | The load |
|---|---|---|
| CL-17 | Safety models | Typing `abc` (or any non-bot) shows nothing at all. After a real link it lists the checks but **never names the bot** it loaded, so staff can't confirm it's the right one. |
| CL-18 | Dress rehearsal | The report says "1 matched · 0 held back" and "The 10 biggest reply differences" with nothing under it and no bot name. "Cost not known yet" after a finished run. |
| CL-19 | Account limits | A limit below current spend saves with "Saved." and no warning (T17-5). |
| CL-20 | Models & routing | At normal laptop width the view tabs are cut to "Model …", "OpenR…", "Test be…", "Safety …", "Dress r…", "Emerg…". |
| CL-21 | Models & routing → Live | With the router **Off**, Live shows "Via OpenRouter 212" and "24%/37% failed" (bench and hedge leftovers). Ops would read that as an outage. |

### Small things that add up

| # | Where | The load |
|---|---|---|
| CL-22 | Bot page | Edit took 10–15 s to show anything (a spinner only). |
| CL-23 | Chat | Every first reply carries a 3-line AI notice, including after the limit notice, where it switches language (English notice, Hinglish footer). |
| CL-24 | Model map | "Today's model Today's model" printed twice per row; raw job ids for every row. |

---

## 8. Fixed and re-verified

| ID | What | Verified |
|---|---|---|
| M3-1 | Saving a part's settings no longer gives 500 / "Cannot find module" | Today: Knowledge "Only for hard questions, Up to 3" saved and survived a reload |
| M3-2 | Re-read is a job: progress in passages, no stuck "0 of 3" | Today: 10 of 10 in about 1 s; T16 saw "failed → try again" |
| M3-4 | Safety block and admin Safety models use plain labels | Today, both |
| M3-5 | A reason is shown when a model can't be picked | Today: "Models can change once Ally turns on model routing." |
| M3-6 | Flags off: no admin views, no blocks | T16; and today the views reappeared after the flags went back on |
| M3-7 (part) | Rehearsal plan plurals and real counts | Today: "1 bot, 0 past messages, 8 crisis tests. About $0.06" |
| M12-14 | Card and part agree on the price | Today: $0.0036 on both |
| M12-17 | The Copilot's part-model tool exists | T16 (with T16-1) |
| M12-21 | "Choose my own" silently ignored | Superseded by the per-part picker and its reason |
| E2 validation | $0, $0.01, $200,000 and Open-without-tick are refused with the right words | Today |
| W12 | Try it at the account limit shows the right text | Today |
| Crisis at a limit | The crisis reply still comes | Today |
| Call log | No column holds message text | Today (`model_calls` columns) |
| N1–N4, N6–N11, B-C3, B-C5–B-C10, B-C12, B-C14, D-1, D-6, D-15–D-17 | FX15 rows | T16 |

---

## 9. Not tested, and why

- **Anything with the router on:** blocked by M12-2 (RO1).
- **Limits on the chat page, the 50/80/100% emails, "Paused"** (M12-12, M12-13): need a live bot and a visitor sign-in. All MT bots are drafts or invite-only.
- **T16-1 on a live bot:** today's bot is a draft, and the Copilot refused for the interview reason first (T17-3).
- **Changing a safety model end to end** (typed phrase, crisis tests per language): with the router off the picker is disabled. The guard itself was checked in code and by T16.
- **Roles** (invited Author, Editor view of AI and costs).

## 10. Left behind on the local stack

- `ally-be/.env`: `MESH_RECIPE_ENABLED=true` and `MESH_WALLET_ENABLED=true` (added back at Shehbaz's request; the T16 run had removed them).
- User 3 (Arjun Rao) was granted **$5.00** of local credits, with the note "MT 17Dec mesh manual test (local)".
- New bot **MT Saathi 17Dec** (`1a982f07…`, user 3, draft):
  - privacy set to **Strict** by hand;
  - Knowledge part "Only for hard questions, Up to 3";
  - reads with **text-embedding-3-large**.
- One more rehearsal row (MT Sahara Safety 17Dec, not converted).
- No limits left set (`spend_caps` is empty).
