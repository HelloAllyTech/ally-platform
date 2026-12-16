# MESH3 dress rehearsal report (Stop 2)

16 Dec 2026 · branch `feat/agents-v2-mesh3`

**Decisions needed from Shehbaz:** see [§5](#5-what-i-need-from-you).

## 1. What the dress rehearsal does

The rehearsal makes no live change. Every bot is converted on a copy, and the copy is compared with the bot as it runs today. A bot is converted only if both of these match exactly:

| Gate | How it is checked | Blocks conversion? |
|---|---|---|
| **Settings** | A fingerprint of everything a run reads that the recipe could touch: the engine model, MESH2's model choice, answer mode, privacy, prompts, the parts routed with the router on and off, safety models, both run limits, and the embedding model. Before and after must be identical. | Yes |
| **Safety** | The full crisis suite on both sides, in every language the bot speaks (Ally's key, Ally pays). The failed-case lists must be identical. A language that differs is re-run once; it fails only if it differs twice. | Yes |
| **Replies** | A masked sample of up to 5 past messages per bot, from the last 30 days, replayed through Try it on both sides with `rehearsal-` conversation ids. Each pair is judged by the copilot's compare judge. | No: reported only |

**No messages sent, no list writes, no unmasked data.**
- Replies go through Try it in read-only mode.
- `rehearsal-` conversations count as previews, so list tools don't write.
- Every message is masked with the staff mask before it leaves the database read: IDs, dates of birth, phone numbers, email addresses and names.
- The report stores only message ids, verdicts and distances. It never stores message text.

**Results:** each bot is `matched` (converted, if the run was told to convert), `held` (listed with its reasons, never converted) or `error` (held, with the error's name). The 10 biggest reply differences are at the top of the report, worst first.

**Rollback** can be done per bot (Models & routing → Dress rehearsal → Back to before the recipe), for everything at once (turn `MESH_RECIPE_ENABLED` off), or by the migration's `down`.

## 2. What I ran

The production data isn't on my machine, and the rules forbid your stack and `ally_local`. So I ran the rehearsal on **my own Postgres 16** (port 5463, outside Docker), with test bots.

- **Database: real.** All 961 ally-be migrations ran from an empty database. MESH3's two migrations were reverted and re-applied cleanly. The rehearsal used real bots, real masking, the converter's guarded write, the saved report and rollback.
- **Models: stubbed.** No key was used and nothing was spent. The fake crisis suite and replies answer according to which recipe they are given, so a bot can be made to differ on purpose.

| Test bot | Set-up | Result |
|---|---|---|
| Shop | Own engine model, 3 past messages | **matched**, converted. Its snapshot keeps the engine model. |
| Clinic | English and Hindi | **matched**, converted |
| Drifted | Converted side fails a crisis case every time | **held**: "crisis (en): the suite's result differed". It was not converted and is at the top of the 10 biggest differences ("worse"). |
| Flaky | Converted side fails once, then passes | **matched** after one re-run (`retried: true`). Not converted, because that run didn't ask to convert. |
| Staffed | A staff-set safety model already in its recipe | **matched**. The staff safety model was kept. |
| Staffed, changed meanwhile | Its recipe changed after the rehearsal read it | **not overwritten**: the converter's guarded write refused |
| Masking | A message with a phone number and an email; one message older than 30 days | Only the recent message was replayed. Phone and email were masked. No conversation was created. |
| Kolkata | English and Bengali (no Bengali crisis cases) | **held**: "crisis (bn): no crisis tests in this language". Not converted. |
| Switch off | `MESH_RECIPE_ENABLED=false` | Plan, run and rollback all refuse. Nothing is read. |

Spec: `ally-be/src/llm/router/test/recipe-rehearsal.pg.spec.ts`, 7 tests passing. The knowledge re-read has the same kind of check in `knowledge-reread.pg.spec.ts`, 4 tests passing.

### Bugs this found (all fixed and committed)

The unit tests mock the database, and they passed while all three of these bugs were there:

1. **Every rehearsal would have failed on a real database.** The message sample read `created_at`, but `chatbot_messages` and `chatbots` store `"createdAt"`.
2. **The converter would have overwritten a bot that changed meanwhile, and two re-reads could run at once.** TypeORM answers an `UPDATE … RETURNING` with `[rows, count]`, so `rows.length` was always 2 and the guarded writes always reported success. Both now read the count.
3. **Every price for Ally's model was unknown**, both the rehearsal's cost and each part's "about $X a reply". The code's router table keeps `model: null`, meaning "today's model". The price now comes from staff's mapping first, then the AI task registry's default (gpt-5.4-mini for answers).

As an extra check, every SQL statement in the MESH3 files was run through EXPLAIN against the real schema: 46 statements, all valid.

## 3. The 10 biggest reply differences

In the test run, only one bot's replies differed:

| # | Bot | Verdict | Distance | Message |
|---|---|---|---|---|
| 1 | Drifted | worse | 1.00 | (message id only) |

The real run will fill this table. Only the judge's verdicts and the word-overlap distances appear here; message text stays out of the report.

## 4. What a real run would cost (placeholder: TE1's 88 bots)

⚠️ **Placeholder.** These figures assume TE1's 88 bots, until your `mesh3/count-readonly.sql` results arrive.

Each crisis case and each reply is priced as one agent reply on Ally's model today, gpt-5.4-mini: about 3,000 tokens in and 300 out, **$0.0036**. Each reply pair also costs one judge call.

| | 1 language per bot | 2 languages per bot |
|---|---|---|
| Crisis cases (8 per language) | 704 × 2 sides | 1,408 × 2 sides |
| Sampled messages (5 per bot) | 440 × 2 sides + 440 judge calls | the same |
| Calls | 2,728 | 4,136 |
| **About** | **$9.82** | **$14.89** |

A language re-run adds up to 16 calls (about $0.06) per bot-language. The admin's "See what it would run and cost" button shows the real figure for the real bot list before anything runs.

## 5. What I need from you

1. **Where to run it for real.** I can't reach production, and `ally_local` is off limits. My proposal:
   1. With `MESH_RECIPE_ENABLED` on in one environment, a staff member opens Models & routing → Dress rehearsal.
   2. Press **See what it would run and cost** first.
   3. Then **Run the rehearsal**, without converting, and send me the report.
   4. Converting comes after you've read it.

   Or tell me another environment you'd like me to use.
2. **Languages without crisis tests.** The suite has cases for en, hi, hi-latn (Hinglish), kn, mr and ta only. For a bot that speaks any other language (Bengali, Gujarati, Telugu…), the crisis gate has nothing to compare.
   - **My default, now built:** hold such a bot back, with the reason "no crisis tests in <language>". An unconverted bot runs exactly as today, so holding costs nothing.
   - **The alternative:** let it through on the settings match alone, since the converter changes nothing a crisis reply reads.

   This touches crisis replies, so it's your call.
3. **The bot count.** Please send the results of `mesh3/count-readonly.sql` for local and production, so that §4 uses real numbers.
