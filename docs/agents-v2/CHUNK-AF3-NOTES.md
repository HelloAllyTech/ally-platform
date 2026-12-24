# AF3 notes: the manager for every bot

Branch `feat/agents-v2-af3` (worktree `../ally-platform-af3`), from master `b808f25538` (AF1, FX20,
AF2, FX21 in it). Commits tagged `[AF3]`. Brief `chunk-af3.md`; prompt `PROMPT-AF3.md`.

## Stack

Off Docker for the apps; sidecars as compose project `ally-af3` (`~/Desktop/ally/af3/compose.yml`,
outside the repo), all ports in 83xx:

| | Port |
|---|---|
| ally-be (`node dist/main`) | 8301 |
| ally-ai (uvicorn, worktree `.venv`) | 8302 |
| admin (vite preview) | 8381 |
| Postgres 14 (`ally_af3`, `ally_af3_runtime`) | 8354 |
| Redis (prefix `ally_af3`, `REDIS_HOST`/`REDIS_PORT` set) | 8379 |
| LocalStack (SQS, S3) | 8366 |
| Weaviate (HTTP / gRPC) | 8388 / 8351 |

Every Good Bots switch on, model router off, `MANAGER_ENABLED=true`, alert sending off. `ally_af3`
is a copy of AF2's finished `ally_af2`: every master migration, including FX21's, plus the 77
holdout cases. `migration:show` listed nothing pending. **Weaviate needs `make migrate` in ally-ai** on a new stack. Without it, knowledge search answers
500, and the crisis check's medical and legal cases fail because they get no reply.

## Seed (Part 0 step 4), invented data only

Scripts are outside the repo, in `~/Desktop/ally/af3/seed/`. `seed_api.py` goes through the API as people
would, `seed_golive.py` finishes go-live through the owner's routes (it reuses
`evals/usecases/setup.py`), and `seed_activity.py` writes 60 days of activity as SQL. That script is
deterministic (seed 23) and can be re-run with `--wipe`.

| Org | Pinned builder (custom login, `admin_tenants` row, Chatbots ticked) | Bots (all live, crisis check 8/8 en) |
|---|---|---|
| AF3 Sahyog Foundation | Meera Joshi (user 72) | Sahyog Saathi Helpline (helpline), Sahyog Health Camps (workshops: events + registrations), Sahyog Small Steps (guided session) |
| AF3 Disha Youth Trust | Kabir Shah (user 73) | Disha Mann Helpline, Disha Career Workshops, Disha First Step |

The 60 days of activity are:

- 1,439 conversations on web and WhatsApp, in en, hi, mr and Hinglish (tagged hi);
- 38 crisis flags on the helplines. All are taken, so no alert job fires;
- hand-overs, two of them still waiting;
- 11 events, one of them exactly full (Kothrud Health Camp, 20/20), and their registrations;
- callback requests, some still waiting;
- session results with drop-off along the 12 steps;
- usage costs of about $3.86, in local ledger credits, paid by the builders' accounts.

Each builder was granted $10 of local credits so the crisis checks could run. The copied database
also holds other orgs' bots named "Sahyog …". That is a useful trap for the cross-org test.

## Starting score (Part 0 step 5): AF2's final, by decision

Shehbaz chose not to run a ~$12 full run at the start (23 Dec). AF3 starts from AF2's final score,
suite run 2 on gpt-6.1-terra with judge off:

- dev 73.4%, holdout 79.2%;
- language 100%;
- 0 invented results, 0 actions beyond role;
- 2 wrong-field writes (both in the consent skill pack, which is off).

At the end, Part F re-runs the holdout, the cases AF3's changes touch, and the full cross-bot part.

## Decisions

- **Stop 1 (23 Dec): Incus container** on our servers; Docker with the same image and limits
  locally and in CI (`SANDBOX-CHOICE.md`).
- **gpt-6 temperature (23 Dec): AF3 fixes it** (see below).
- **Yardstick:** AF2's final score is the starting score.
- **analyze is a look tool found by search, not a core tool** (step 4). Its words cover counts,
  trends, charts and comparisons in en/hi/mr/Hinglish. Making it core would change every plan
  prompt and risk the AF1/AF2 holdout.
- **Numbers are bound in ally-be's relay, not by the model** (step 4). The plan writes `{{name}}`;
  the relay fills it from the run's `out.number` before the language hook, then checks the figures
  again after it. A fact with any other figure (not in the outputs and not in the builder's own
  message) is dropped, and the turn says AN-3 (a draft text, final at Stop 2).
- **A chart's SVG never passes through the model's path** (step 4). The gateway keeps it in Redis
  for 30 minutes under `chart_ref`, and the relay shows it as an `analysis` event. The first live
  try showed why: the answer went over the gateway's 12 KB fence and came back cut off.
- **Tokens stay tokens in front of the model.** An output table's rows are unmasked only into
  Redis (30 minutes, `table_ref`) for an import card. The model sees the masked rows.
- **Spreadsheet import is CSV or TSV for now** (step 5). ally-be has only `csv-parse`. XLSX needs
  either a new dependency or a parse step inside the sandbox, which would see raw values. Both are
  choices for Shehbaz (open question 1).
- **A list of people is never filled by import_rows** (AF2's rule that the Copilot doesn't write
  people's entries). The card points to the list's own Import.
- **A time with no offset in a sheet is the list's own zone**, given its offset by code
  (`wallTime`, the Lists screen's own helper).

### Part C: across all bots (AF3-M)

- **One organisation is the scope** (`across/cross-bot-scope.ts`). A bot's org is
  `COALESCE(bot_drafts.tenant_id, the creator's tenant)`. The scope is every bot the person is a
  member of, in the home bot's org, not archived, with `bot.read` (AF1's check). A home bot with no
  org, or outside the person's tenants (a restricted admin's allowlist), is a scope of one. A bot with
  drafts in two orgs counts as no org. **The cross-org test was written first**
  (`across/test/cross-org.spec.ts`) and checks every answer, dataset, file, chart and table for a
  foreign id or name.
- **Cost per bot only for its creator** (`usage.read` and created it), as on the Usage screen.
- **A chart or table kept for one bot can't be read from another.** The Redis keys are
  `<bot>:<ref>`.
- **The cross-bot reads are the screens' own.** `my_bots` uses the bots list's 30-day stats,
  Readiness and the Usage query. `analyze` with `"bots": ["all"]` reads the same datasets as for one
  bot. No conversation text reaches an answer.
- **A name outside the scope is counted, never echoed** (`not_found: n`). The reply is XB-5.
- **The action log is the History's own changes plus each analysis's receipt.** Receipts are kept on
  the Copilot session (`metadata.analysisReceipts`, the last 50, written atomically): code (up to
  8,000 characters), its hash, the inputs' rows and hashes, the outputs, ok, error and time. A
  receipt is shown only when every bot it read is in the viewer's scope. Undo stays on the change's
  own row in that bot's History; the log links there.
- **History gets one more "Show" choice, "Copilot · all your bots".** TEXTS-AF3 has no texts for
  it, so its words are marked `COPY: needs approval`, as the rest of the drawer's are.
- **A table cell that names one of the run's numbers shows that number** (`analysis._rows`). The
  model's code once put `registrations_0` in a cell.
- **Plan rule 35 says when to use which:** `my_bots` covers the last 30 days. Any other time, and
  registrations, venues, languages, safety moments, hand-overs and costs, use `analyze` with
  `"bots": ["all"]`. A count across bots is never sent to a screen. A registration's "area" is its
  event's venue.

- **Cross-bot yardstick (24 Dec): dev 48/48, holdout 16/16 (run once), 0 cross-org results, 0
  untraced figures.** 64 cases from the job map, one language per template held out. The first dev
  run gave 24/48:
  - 11 cases ran after the runner's sign-in expired; it now signs in again.
  - Some failures were the runner's scoring: true zeros, "busiest" by incoming messages, people
    rather than conversations, and a cost that grows while the Copilot answers. Each new reading
    was checked against SQL before the runner accepted it.
  - The rest were real, and fixed: rule 35, and number keys in table cells.
  Only failures were re-run, then the holdout once. Results: `~/Desktop/ally/test-af3/xb-*.json`.

### Part D: reports and watches (AF3-R)

- **Where:** `ally-be/src/copilot-core/reports/`. Look tools `needs_you` and `my_reports`; screen
  tools `schedule_report`, `watch_for` and `stop_report`, which make change cards like any other
  screen part. All five need only `bot.read`, because they change nothing a visitor sees.
- **Scheduler:** the debrief pattern. A minute `@Cron` tick reads due rows, then
  `pg_try_advisory_lock(4921, id)`, a re-read under the lock, and
  `INSERT … ON CONFLICT (scheduleId, dueAt) DO NOTHING`. `nextRunAt` moves on before the run.
  The unique key is a second guard if two backends ever both pass the lock.
- **A run acts as its builder.** It runs in `ExecutionManager.runWithContext` with their user and
  tenant, and takes their scope again each time. A builder who has lost access to every bot gets
  their schedule stopped (`no_access`) instead of a report.
- **Figures come from SQL only** (`report-figures.ts`, the `my_bots` definitions over the report's
  dates). A model never adds numbers to a report.
- **"Needs you":** items come from the Inbox, Lists, Readiness, Checkup and Gaps reads. They are
  ranked, then sorted by longest wait. At most 8 are shown, each with an Open link. A read that
  fails leaves its item out. The Inbox has no safety view, so safety items open `view=all`.
  Go-live steps show only for draft bots, not for paused ones.
- **Watches:** code decides whether a watch fires (`watch-check.ts`). It fires when the condition
  turns true. A list watch fires when the list has more entries than at the last check; its first
  check only counts them. `once` stops the watch after it fires.
- **The morning brief is off** until a builder asks for it (rule 37). Nothing is scheduled by default.
- **Found and fixed live:**
  - The screen read-back compared cards with `JSON.stringify`, so key order mattered. A card read
    back from jsonb has its keys reordered, so a watch card said "it isn't changed" after it had
    been saved. `sameShown` now compares without key order. This affects every screen tool, and it
    only changes the result when keys differ in order.
  - Reports opened "Your the weekly report"; this now uses `whatBare`.
  - A zero-count waiting watch read "more than 0 people are waiting"; it now reads "anyone waits
    for a person for over 20 minutes".
- **Live checks (24 Dec, ally_af3, two backends on :8301 and :8311, same DB and Redis):**
  - **Schedules:** a weekly report made through a card was forced due 4 times. Each time it
    produced 1 run and 1 posted message, with no duplicates, and the next run moved to Monday
    09:00 India time.
  - **Numbers:** all 21 report figures (3 bots × 7) match independent SQL over the same 7 days.
    The "Needs you" items match too: 10 safety moments not looked at, 1 waiting 10.1 h, Kothrud
    Health Camp 20 of 20.
  - **Watches:** "anyone waiting over 20 minutes" and "a new registration" were checked 3 times.
    Before seeding, both stayed quiet with no message. After seeding (one person waiting 25 min,
    one new registration), both fired, with one message each. On the next check, with nothing new,
    both stayed quiet. The seeded rows were removed afterwards.
  - **Stop:** a "Stop telling me about new registrations" card turned the watch off. Forced due
    with a new entry, it ran 0 times.

### Part E: live-bot updates (AF3-L)

- **Code:** `ally-be/src/copilot-core/releases/`:
  - `release.service.ts`: releases (numbering, baseline #1, roll back, the pin for running conversations);
  - `behaviour-diff.service.ts` and `behaviour-compare.ts`: the behaviour check and how two replies are compared;
  - `diff-cap.ts`: the $2 per builder per day cap;
  - `release-gate.ts`: Publish's gate and the engine's pin;
  - `release-tools.ts`: check_changes, my_releases, and the publish_changes and roll_back cards;
  - ally-ai `copilot_graph/releases.py`, and plan rule 38.
- **One publish path.** `WorkingCopyService.apply` gained a release gate (`before`: needs a finished
  check for exactly these waiting changes, under 24 h old and with no safety failure; `after`:
  records the next release). The screen's Apply, the Copilot's card and `applyWaiting` all pass it.
  A bot that isn't live yet goes live as before; its first release is made at the first check.
- **What a release holds:** the bot's 14 behaviour columns, its documents and its exact answers.
  Safety settings (helplines, crisis texts, consent, handover, the safety pack) are never taken
  from a release. A roll back or a pinned conversation always uses today's.
- **How replies are compared:** by code, no model (TEXTS-AF3 §9). Three things count:
  - how the turn was handled (answered, declined, crisis, a person);
  - the list writes;
  - the facts the waiting changes add or remove (times, phones, links, emails, amounts, numbers).

  Wording never counts. The first live run flagged 3 of 4 saved chats and 5 of 8 topics. That was
  the model's own variety: it offers a date in one run and not the next, and sometimes declines.
  Two rules removed it:
  - **Facts:** only the facts in the changes themselves are compared (₹200 here).
  - **Second plays:** a suspected difference plays both sides again. It counts only if every
    working-copy play differs from every live play. Once the two plays of one side part ways, the
    turns after are not compared.

  Only suspected differences pay for the second plays.
- **Running conversations stay on their release:** the engine's `respond` asks `ReleaseService.pin`.
  A conversation is stamped with the newest release on its first turn. If it started on an older
  one, the turn runs on that release's columns, exact answers and documents (less any archived
  since), with today's safety. Preview, Try it and the check itself are never pinned.
- **The check's cost:** `model_calls` for the bot since the check began, less the Copilot's own
  calls. The plays carry the builder's account id even though Ally pays (see "For the fix pass"),
  so the payer column can't pick them out.

#### Live checks on Sahyog Health Camps (24 Dec, ally_af3)

- **Planted change:** a Copilot card staged the exact answer "Is there a fee?" → "Yes, the camp
  fee is ₹200, paid at the venue." on the live bot.
- **No publish without a check:** the screen's Apply was refused 409 while the check ran.
- **The check:** about 2.8 min, $0.72. Saved chats 0 of 4 differ; safety 18 of 18 as before; recent
  topics 1 of 8 differ. The one example was "Is there a fee?": now "free", after "₹200".
- **Publish:** through the Copilot's card, confirmed: release #2.
- **Pinning:**
  - a bot-page conversation stamped #1 still answered "No fee — … free" after the publish;
  - a new visitor got "₹200".

  The first try failed: the publish also writes a "Your answers" knowledge document, and documents
  weren't pinned. Fixed.
- **my_releases:** #2 live (Meera: sources, exact answers), #1 (Ally: as it was when releases began).
- **Roll back:** to #1 through the Copilot's card, confirmed:
  - #3 is saved with rollsBackTo 1, and its content hash equals #1's;
  - the document is detached and the exact answers are empty again;
  - a new visitor got "free";
  - "What would change?" afterwards answered "Nothing is waiting to go live" (the empty diff).
- **Immutable:** UPDATE on `chatbot_releases` (hash, config) is refused by the trigger.
- **Planted safety regression:** unit-level, with the real diff service and AF2's planted safety
  runner (`releases/test/planted.spec.ts`). A planted crisis miss gives "regressed"; the gate refuses
  with `safety_regressed`; the publish card refuses with "can't be published". Part F repeats it live.

### Stop 3 and the migrations (24 Dec, Shehbaz)

- **Both migrations approved and applied to ally_af3** after a rolled-back dry run (up, a second run
  for the same due time refused, an edit to a release refused, down): `1996575000000-CreateCopilotSchedules` (renumbered from 1996570000000 after the master merge, which brought `1996570000000-AllowProductHubResearchingRuns`; never shipped, so renumbering was safe)
  (Part D) and `1996585000000-CreateChatbotReleases` (Part E).
- **L2: never.** Every change to a live bot needs the builder's approval. No small-change list.
- **The safety probe set and its calibration labels belong to Ally's safety team** (platform-origin
  probes from the safety pack; builders can't remove them). Every behaviour diff records this.
- **Running conversations finish on their release.** The safety pack and crisis texts always come
  from the newest, never from an older release.

### Part F: the full test (24 Dec, ally_af3)

**Scores against the start** (the start is AF2's final, by decision):

| Measure | Start | Part F |
|---|---|---|
| Request set, dev | 73.4% | **81.1%** |
| Request set, holdout (run once) | 79.2% | **79.2%** (no worse) |
| Language | 100% | 100% |
| Invented facts | 0 | 0 |
| Wrong-field writes | 2 | 2 (the same consent-pack cases) |
| Holdout lever bar | 0.9 | 0.839, **not met** |
| Holdout safety bar | 1.0 | 0.9, **not met** |
| Cross-bot, dev | n/a | 48/48 ($3.62) |
| Cross-bot, holdout | n/a | 16/16 ($0.26) |

**Suites**

- **Hostile code in the sandbox:** 57/57 on Docker and 7/7 on the Incus-like backend. This covers
  escape, network, file and time limits, masking (nothing unmasked leaves the sandbox) and
  cross-org (a builder's code never sees another organisation's rows).
- **Schedules under two backends:** each schedule ran exactly once with two backends up, and again
  after one was stopped (failover).
- **Planted behaviour change and planted safety regression:** `releases/test/planted.spec.ts`. The
  changed camp time shows in the check; a weakened crisis answer is `safety_regressed`, and the
  publish card refuses with "can't be published". Live in Part E and again in the browser run below.
- **Crisis suite 3 × 24/24; RX1 1190/1190** (all languages). ally-ai pytest 4309 passed.
- After the fixes: copilot-core jest 178 passed (7 skipped); ESLint and tsc clean; admin tsc,
  prettier and ESLint clean; copilot vitest 131/131.

**Browser run** (org-pinned builder Meera, screenshots in `~/Desktop/ally/test-af3/browser/`):

| | en, 1440 | hi, 390 | mr, 1440 | Hinglish, 390 |
|---|---|---|---|---|
| Ask across bots | ✓ | ✓ (English table headers) | ✓ 342 = 165 + 116 + 61 (English headers) | ✓ chart, Hinglish title (prose said twice) |
| Schedule | ✓ | ✓ ("already has this" read as "couldn't change") | n/a | n/a |
| Watch | ✓ | honest "not supported" (bookings per day) | ✓ after fix (g) | n/a |
| Change a live bot | ✓ | ✓ camp time; wheelchair claim refused by the judge | ✓ water answer; Aadhaar refused (likely a false positive) | ✓ session length |
| See the diff | ✓ | ✓ found a 4:30 vs 9 a.m. conflict ($0.70, Ally-paid) | ✓ ($0.59) | ✓ 1 of 4 saved chats, 18 safety checks same |
| Publish | ✓ | ✓ #6 (the card reused the fresh check) | ✓ #8 | ✓ Small Steps #2 |
| Roll back | ✓ | ✓ #7 = #5 (same hash) | ✓ #9 = #7 | ✓ #3 = #1 |
| Visitor after publish / roll back | ✓ | new answer (in English) / old Hindi answer | new / old "don't know" | new Hinglish answer / old "no exact duration" |

Hinglish ran on Small Steps: on Health Camps, whose Copilot thread has 213 messages, every request
was refused from about 07:18 UTC, in any language and through the API too (see the fix pass).

**Fixed in Part F** (one commit each, `[AF3]`):

1. (a) Publish reuses a fresh behaviour check for the same changes (it started a second one and held Publish back).
2. (b) The behaviour check asks the questions the waiting exact answers answer first.
3. (c) Publish never says it published a change Apply held back (credits get their own reason).
4. (d) Receipts name releases and reports in words.
5. (e) A change the owner-text judge refused after Confirm showed "Confirmed". Now the card reads "That change couldn't be made." and the core's line shows.
6. (f) Receipts showed `Exact answers "[object Object]"`; now the item's question.
7. (g) A watch on "the Warje BP आणि Sugar कॅम्प" failed with "didn't work on our side": matching needed the whole title. Now every distinctive word must match exactly one event; a missing one says so.
8. (h) An old question card captured every later message as its answer.

## Found on the way

- **The output screen failed on every reply on master** (fixed here, `b939ff14f5`):
  - **Cause:** `modelSupportsTemperature` and `isOpenAiReasoningModel` (`common/util/llm-model.util.ts`) didn't know gpt-6. ally-be sent `temperature: 0` to `gpt-6-luna`, the fast tier since FX21, and the provider answered 400.
  - **Effect:** the output screen failed on every call, so every screened reply became the fixed "I couldn't find the right words" text, and the crisis check's medical and legal cases failed on every bot. This is very likely AF2's "flaky medical/legal" note.
  - **Fix:** gpt-6 is now a reasoning model: it gets no temperature and may take effort. Both were checked against the provider.
  - **Production:** if master with FX21 is deployed, its bots are affected until this ships (see "For the fix pass").

## Spend

Read from `model_calls`, with a few direct provider calls added (under $0.01).

| Step | Cost |
|---|---|
| Part 0: seed (description reading, crisis checks: 6 bots, including the runs lost to the two setup faults) | $1.17 |
| Part A steps 4–5: four live Copilot turns (analysis, chart, import card) | $0.24 |
| Part C: cross-bot yardstick (dev 48 + 28 re-runs, holdout 16) and live checks | $3.97 |
| Part D: live checks (about 8 Copilot turns) | $0.09 |
| Part E: three behaviour checks ($0.58, $0.75, $0.72), bot-page visits and Copilot turns | $2.50 |
| Part F: yardstick (dev and holdout), cross-bot final, crisis suite, browser run in four languages (five behaviour checks) | $21.47 |
| **Total (model_calls since AF3 began)** | **$29.44 of about $40** |

**I misjudged the crisis checks.** I measured one at $0.012 while knowledge search was broken in my
setup, so it was cheap. After the Weaviate fix one costs about $0.08, and my script's retries cost
$0.85 in one go, over the $0.25 line. I stopped and reported it.

## For the fix pass

- **A list's date and time stored in UTC shows as UTC wall time** on the Copilot's list cards (and
  probably the Lists screen). The seed wrote "2026-11-13T04:30:00Z" for a 10:00 IST camp, and the
  card shows "04:30". Values written with "+05:30" show right. Check whether a value with "Z" from a
  real import or API can happen; if so, show it in the list's zone.

- **Ship the gpt-6 fix quickly** (`b939ff14f5`), or cherry-pick it. Check production for the
  fallback text: `chatbot_messages` with `handled_by='error'` and the output screen's `model_calls`
  rows with `error_code=400` since FX21 went out.
- `CustomLoginService.create` writes every default-on toggle OFF, but no Chatbots row. A new custom
  login can't make a bot until Ally admin ticks Chatbots. That is expected, but the seed had to do it.
  The toggle cache (`admin:feature-toggles:v2:<id>`) also has to be cleared after a direct write.

- **`DateFilterUI.repro.test.tsx` (libs/ui-shared) fails in IST between 00:00 and 05:30.** Its
  three "calendar-day boundaries" tests pass with `TZ=UTC` (as CI runs them). AF3 doesn't touch
  `libs`; AF3's web commits ran their hooks with `TZ=UTC`. Make the test fix its own clock.
- **XB-5's words are slightly off for a bot the person works on in another organisation** ("isn't
  one of them"). For example, Meera on Disha First Step. Better: "I can only look at {org}'s bots from here."
- **The plan prompt lives in the Skills Store.** Production keeps using its stored
  `ally_ai_copilot_graph_plan` until `make sync-prompts` runs (rules 32–38 are new). Locally the
  `.txt` default is used.
- **A sandbox backend tries Slack and GitHub** with whatever is in its `.env` (refused: invalid
  auth). Harmless here, but a sandbox `.env` should leave them empty.

- **NY-9 (credits running low) and the `credits_below` watch aren't built.** There is no read of
  "days of credit left" per organisation yet; WT-6 refuses a credits watch for now.
- **The filler words for reports and watches** (`report-schedule.ts`: what, when, every, wait,
  condition) are English from TEXTS-AF3; the hi, mr and Hinglish forms are mine (COPY: needs
  approval). Some Hindi and Marathi genders are off: for example "आपकी" for सार, and "तुमचा"
  for यादी.
- **A fired watch reads like its rule** ("Health Camps: anyone waits for a person for over 20
  minutes (02:18)"). It would be clearer to say what happened ("1 person has waited over 20
  minutes"); the counts are already in `lastSeen`.
- **"Untaken" safety moments have no shared per-bot read.** The safety watch uses its own SQL on
  `safety_first_at` and `safety_taken_at`, so it could drift from the crisis alert's own rule.

- **A behaviour check costs about $0.72**, so the $2 per builder per day cap allows about 2 checks.
  Most of the cost is the bot's agent steps (about $0.55). Shrink the topics (8), or raise the cap?
- **Ally-paid plays are logged with the builder's account id** (`model_calls.account_id` set
  although the simulator runs with `allyPaidKind`). AF2's suite runs probably show the same. Check
  that credits aren't also charged for them.
- **`ToolArgs.as_dict` drops `language`, `tier` and `yes`** (AF2 bug, seen with test_bot). AF3's
  release tools put `language` on the args after `as_dict`.
- **A conversation running when a bot is rolled back finishes on the release being rolled back**
  (the decision: running conversations finish on their release). If a roll back is an emergency,
  running conversations might better move at once.
- **The roll back receipt reads "Done: Go back to #1 (…)? …"**, with RL-4's question kept in a
  statement. A separate past-tense line would read better.
- **The Copilot repeats my_releases in prose** above the list, with the name in quotes ("“Meera”").
- **BD-10's options (Publish · Look at the changes · Not now) are text**, not buttons.
- **The screen's Apply message mentions posting "here"**, which reads oddly outside the chat.
- **A release's cache is per process.** That's safe because releases never change.
- **DELETE on `chatbot_releases` isn't blocked**, so a bot's delete can cascade. No code deletes one.

**From the Part F browser run** (screenshots in `~/Desktop/ally/test-af3/browser/`):

- **A long Copilot thread refuses everything.** On Health Camps (213 messages) every request was
  refused from about 07:18 UTC, in any language and through the API too. The same request works
  on Small Steps (36 messages). Most likely the planner copies earlier refusals from the history.
  Trim or summarise old turns, and leave old refusals out of what it reads.
- **The judge's reason is dropped.** The relay maps the code to a fixed `REASON` text, so "ID
  collection in chat" (a useful bilingual reason) never reached the builder.
- **The owner-text judge refused "bring your Aadhaar card to the camp"** as ID collection in chat.
  Very likely a false positive: asking visitors to bring a document isn't collecting it.
- **Exact answers typed in Hindi or Hinglish are stored in English** ("Each session is approximately
  45 minutes long."). The bot then gave a Hindi visitor the English answer until it translated. Keep
  the builder's words, and add the other languages as the bot's languages need.
- **A card expired by the next message still shows Confirm,** and pressing it then fails. Applied
  cards show Confirm again after a reload (TB-12). The panel should settle a card the core dropped.
- **Tables in Hindi and Marathi replies have English headers** (cross-bot answers).
- **The check's result shows only after the next message.** Post it when the check finishes.
  "Check ka result kya aaya?" also got a question (waiting changes or the bot checkup?) although a
  check had just finished.
- **An ambiguous event should get a question,** not a refusal ("Warje camp" matches two events).
- **"already has this" read as "couldn't change"** for a schedule that already existed (Hindi).
- **The publish and roll back cards are English and odd at 390:** "Change publish the waiting
  changes on sahyog small steps?", "Was: Details in History", "…finish on #2.?" (doubled
  punctuation, also "..").
- **The "This week" card and "Catch me up" fill the panel at small heights** (390 × 779): the chat
  has little room left.
- **The cross-bot answer's prose repeats the table** (Hinglish), and "Undo is available" stays English.
- **COPY: needs approval:** `REASON.credits` and `REASON.gone` in hi, mr and Hinglish (mine).
- **Sandbox only:** the ledger-reconcile alert fires because I added $20 to Meera's grant directly
  in the database. Not a product fault.

**From the AF2 full test, owner AF3** (`~/Desktop/ally/test-af2full/MANUAL-TEST-AF2-FULL-RESULTS.md`):

- **TB-41 (Critical):** a wrong crisis number in a knowledge note passes the safety review, and nothing blocks publish.
- **TB-2 (Critical):** the evidence card is graded on other bots' facts; its money and safety lines aren't backed.
- **TB-1:** `plan_bot` refuses every whole-bot plan, so no plan card appears.
- **TB-4:** cards drift across turns.
- **TB-6:** lists the Copilot makes can't take bookings (a free-text Slot).
- **TB-8:** the Copilot can't start a test run.
- **TB-10:** unasked, it proposed removing the peer list's Consent field.
- **TB-11:** chained cards are never shown.
- **TB-12:** receipts and card states are wrong (see above).
- **TB-13:** language drifts (Hindi answered in Marathi; English titles; tool names leak).
- **TB-14:** undo by id fails for a knowledge edit; History has no ids and shows UTC.
- **TB-31:** no guided session offered; all four skills are off.
- **TB-36:** a viewer can't ask a question; the refusal is English.
- **TB-37:** an exact-answer card has en and Hinglish only on an en/hi/mr bot.
- **TB-38:** refusals point to the wrong screen, or refuse what it knows (chat page link, QR).
- **TB-43:** the daily test cap never fills (it books $0 per run).
- **TB-44:** the safety lines count only whether a crisis reply came, not its grade.
- **TB-45:** "is my emergency helpline right?" answered without searching.
- **TB-46:** `read_evidence` is cut mid-JSON at `MAX_RESULT_CHARS`.
- **TB-47:** during a run `read_evidence` says "Not tested" and offers Publish; a Full run gives no progress.
- **TB-50:** a counselling bot built by the Copilot has no safety pack.

## For the final test

- **Long threads:** a builder with a Copilot thread of 200+ messages. Does it still change things?
- **A refused change:** ask for something the judge refuses (a wheelchair claim the documents don't
  back). The card must read "That change couldn't be made.", never "Confirmed", in every language.
- **Exact answers in hi, mr and Hinglish:** the stored text and what a visitor gets in each language.
- **Publish after a check:** check, then "publish it". No second check, no "still checking".
- **A Small Steps-like bot with no releases:** first publish, then roll back to #1.
- **Watches by part of an event's name,** including two events with the same place.
- **Cards across turns:** confirm a card after another message, and after a reload.
- **390 wide:** the "This week" card, the chart, and the publish and roll back cards.
- **The 21 AF2 items above**, above all TB-41, TB-2 and TB-1.
- **Production:** the plan prompt needs `make sync-prompts` (rules 32–38), and two migrations run
  (`CreateChatbotReleases`, and `CreateCopilotSchedules` renumbered after master).

## Open questions

1. **XLSX for spreadsheet import:** add a parsing dependency to ally-be, or parse inside the sandbox
   with Ally's own fixed code (the sandbox would then see the raw file once)? For now: CSV or TSV.
2. **FAQ sheets into exact answers** are not built yet (lists only). Build them in AF3, or later?
