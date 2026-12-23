# FX21 cause G: operations and small things

Findings: TA-21, TA-31, TA-33, TA-27, TA-30, and Redis isolation (from `MANUAL-TEST-AF1-FULL-RESULTS.md`).

## TA-21 · ally-be doesn't stop on SIGTERM

**What was wrong.** `app.enableShutdownHooks()` was already on. With it, Nest runs the destroy hooks, then `dispose()` (closes the HTTP server), then the shutdown hooks, and only then re-sends the signal so the process ends. Open handles don't keep the process alive on this path. What does is a step that never finishes:
- **`server.close()` waits for every open connection.** Express's adapter only drops open sockets when the app is created with `forceCloseConnections`, and it wasn't. Open SSE streams (bot draft events, inbox, Copilot, guide) never end by themselves, so `dispose()` waited forever. The old process kept its schedulers and SQS pollers running beside the new backend. The tester had the admin open, so this is the likely cause.
- Some destroy hooks can wait a long time: image-studio waits for active jobs, the microphone drain allows 45 s, and `scenario-report-timer` unsubscribes from a Redis that may be down.
- `RedisService`'s main client and the clients it hands out (rate limiting's has no owner that closes it) were never closed.

**Fix.**
- `main.ts`: `forceCloseConnections: true` in `NestFactory.create`.
- New `common/shutdown/shutdown-backstop.ts`: `installShutdownBackstop()` arms a 10 s timer on the first SIGTERM or SIGINT and exits with code 1 if the process is still alive. `SHUTDOWN_TIMEOUT_MS` overrides the 10 s. Its listeners are `once`, and all of them are removed on the first signal; otherwise Nest's re-sent signal would be caught and wouldn't end the process. The timer is unref'd. It's wired in `main.ts` right after `enableShutdownHooks()`.
- `RedisService` implements `onApplicationShutdown`: it disconnects every client from `createClient` and its own client. `disconnect()` is used, not `quit()`, so it never waits on a Redis that's down.

**Trade-off.** The microphone gateway gives in-flight recordings up to 45 s to drain on shutdown. The 10 s backstop now cuts that at 10 s. Docker's default stop timeout is already 10 s before SIGKILL, and no `stop_grace_period` is set in this repo, so production already had this limit. If infra sets a longer grace period, set `SHUTDOWN_TIMEOUT_MS` to match.

## TA-33 · Builder's email in Redis keyspace expiry log lines

**What was wrong.** `ScenarioReportTimerService` subscribes to `__keyevent@0__:expired` and `console.log`ged **every** expired key. That included `<prefix>:otp:<email>`, `otp_guesses:<email>`, `auth_attempt:<email>` and others.

**Fix.** It no longer logs the key text. Only scenario-report keys are acted on, and those log their report id, as before. The "notifications enabled" `console.log` became a `logger.debug`.

**Not done (deliberate): hashing the email in OTP keys.** Six key kinds in `auth.service.ts` are built from the email (`otp`, `otp_requests`, `otp_guesses`, `otp_guesses_day`, `otp_code_requests`, `auth_attempt`), and about 35 literal keys in `auth-service.spec.ts` pin that format. The log line was the only place the email left Redis. The `local-otp` skill (step 2) also finds the code by the email in the key. Hashing them is listed for the next pass.

## TA-31 · Seeded admin lacks costs toggle and safety grant; `assistant_templates` empty

**What was wrong.** `admin@example.com` is seeded as `SUPER_ADMIN` only. The Good Bots admin's **costs** gate is the `manage_costs` feature toggle (legacy grant: SUPER_DUPER_ADMIN only, see `sections.tsx` `costs:`). Its **safety** gate is the `manage:safety-packs` permission (`sections.tsx` `safety:`). Migration 1987500000000 grants that permission only to the SUPER_DUPER_ADMIN group, and PLATFORM_ADMIN never got it. Permissions only come from groups; there are no per-user grants.

**Fix.** In `seeds/fixtures.ts` the admin's roles are now `[SUPER_ADMIN, SUPER_DUPER_ADMIN]`. `seedUsers` adds the group (also on an existing database, because it upserts `user_groups`). `seedAdminAccess` then turns the legacy group into the SUPER_DUPER_ADMIN toggles, including `manage_costs`, and the group carries `manage:safety-packs`. This is the same as the seeded SUPER_DUPER_ADMIN the tester used instead. A separate seeder that added only those two grants would have been undone: on the next run `seedAdminAccess` derives every toggle from the legacy group anyway.

**`assistant_templates` empty: not a defect, left as is.** The built-in templates are served from code (`builtInTemplates()`). A row is a version staff edit in Good Bots admin → Templates, and `TemplateAdminService.list()` already merges the built-ins. Seeding published copies would mark every built-in "overridden" and freeze it at seed time, so later code changes to a template would never reach a dev database. The seed now prints a line saying this, so the next tester isn't surprised. The call to `seedAssistantsPlatform` in `run.ts` is unchanged.

## Redis isolation

**What was wrong.** The main Redis client reads `REDIS_HOST`/`REDIS_PORT` (port defaults to 6379). Nothing in ally-be reads `REDIS_URL`. A worktree `.env` with only `REDIS_URL=redis://localhost:64xx` therefore wrote into the main stack's Redis.

**Fix.** New `redis/redis-isolation.ts`:
- `findRedisIsolationProblems(env)` is a pure function that returns a list of problems.
- `assertRedisIsolation(env)` throws one clear error that lists them.
- `main.ts` calls it before `NestFactory.create`, so nothing connects first. `.env` is already loaded at that point: `ConfigModule.forRoot` assigns `process.env` synchronously when `AppModule` is imported.

The check fails when:
- `REDIS_URL`'s port (6379 if none is given) differs from the effective `REDIS_PORT`; or
- the effective port is 6379 and `REDIS_PREFIX` is anything other than `ally` or `ally_local` (the main stack's prefixes).

The check only runs when all of these hold:
- `NODE_ENV` is `development` or `local`;
- `CI` is not set (the compiled-app smoke job runs `NODE_ENV=development`, localhost:6379, prefix `smoke`);
- `REDIS_HOST` is empty, `localhost`, `127.0.0.1` or `::1` (so the Docker stack's host `redis` and deployed servers are skipped);
- `REDIS_ISOLATION_CHECK` is not `off`.

Checked against the current `.env` files: the main checkout (`REDIS_URL :6379`, prefix `ally_local`) passes, and this worktree (`:6441` everywhere, `ally_fx21`) passes. The AF1 test's setup (URL :64xx only, prefix `ally_taf`) fails with both problems.

`.env.example` gets a comment explaining the rule and `SHUTDOWN_TIMEOUT_MS`. Its placeholder prefix `your_redis_prefix_here` became `ally_local`, so a fresh copy passes the check.

## TA-27 · Parts sidebar unnamed at narrow widths; view switcher truncates

**Parts sidebar** (`PartList`, "Parts", 17 buttons). Its row buttons are the v2 `bare` button, which sets `white-space: nowrap`. In a narrow column the label (`min-width: 0`) is squeezed and only the ✓ / ! marks show. I couldn't open a browser (no servers in this pass), so this cause comes from reading the CSS, not from watching it happen.

Fix:
- `.ally-parts__row` wraps (`white-space: normal`), the label breaks anywhere, and the mark doesn't shrink.
- Every row button gets `aria-label` = label + state, built by the new `rowName()` from the existing words (e.g. "Knowledge, Needs something"), and `title` = label. Its name never depends on a span that may be clipped.

**View switcher** (Good Bots admin, `AdminHub`). Nine segments were squeezed into a 760 px row: cut at 1440, single letters at 390. The switcher now sits in its own `.hub__views-row`, which is as wide as its labels (at least `min(100%, 760px)`) and scrolls sideways when they don't fit. Segments never shrink and labels don't wrap. This works for both renderings (Carbon `ContentSwitcher` and the v2 segmented `Tabs`). The hint keeps its 760 px measure.

## TA-30 · "Parts added: 37" in a pink error box

`ShelfPartsPanel` used one `message` for both errors and the seed result, always shown as `Notice kind="error"`. Now failures still use the error notice, and a finished seed shows the v2 confirmation, the ink `Toast` (`role="status"`). `Notice` has no success kind, and the design system's confirmation is the toast. The words are unchanged.

## Files changed (all)

ally-be:
- `ally-be/src/main.ts`
- `ally-be/src/common/shutdown/shutdown-backstop.ts` (new)
- `ally-be/src/common/shutdown/test/shutdown-backstop.spec.ts` (new)
- `ally-be/src/redis/service/redis.service.ts`
- `ally-be/src/redis/service/test/redis-service.spec.ts` (one test added; existing tests unchanged)
- `ally-be/src/redis/redis-isolation.ts` (new)
- `ally-be/src/redis/test/redis-isolation.spec.ts` (new)
- `ally-be/src/scenario-report/service/scenario-report-timer.service.ts`
- `ally-be/src/scenario-report/service/test/scenario-report-timer.service.spec.ts` (new)
- `ally-be/src/database/seeds/fixtures.ts`
- `ally-be/src/database/seeds/run.ts` (one log line at the end; the `seedAssistantsPlatform` call is untouched)
- `ally-be/src/database/seeds/test/seeded-admin-access.spec.ts` (new)
- `ally-be/.env.example`

ally-web (admin dashboard):
- `ally-web/apps/ally-admin-dashboard/src/components/admin-hub/AdminHub.tsx`
- `ally-web/apps/ally-admin-dashboard/src/components/admin-hub/adminHub.css`
- `ally-web/apps/ally-admin-dashboard/src/components/admin-hub/__tests__/AdminHubViews.fx21.test.tsx` (new)
- `ally-web/apps/ally-admin-dashboard/src/components/assistant-workspace/parts/PartListView.tsx`
- `ally-web/apps/ally-admin-dashboard/src/components/assistant-workspace/parts/parts.css`
- `ally-web/apps/ally-admin-dashboard/src/components/assistant-workspace/__tests__/partListNames.fx21.test.tsx` (new)
- `ally-web/apps/ally-admin-dashboard/src/pages/AssistantsAdmin/panels/ShelfAdmin.tsx`
- `ally-web/apps/ally-admin-dashboard/src/pages/AssistantsAdmin/__tests__/shelfAdmin.fx21.test.tsx` (new)

docs:
- `docs/agents-v2/fx21-notes/G.md`

## Tests

**ally-be.** Jest, all green, 6 suites / 70 tests:
- `common/shutdown`: the backstop fires at 10 s, not before; also arms on SIGINT; honours a custom deadline; removes all its listeners on the first signal; unrefs its timer; parses `SHUTDOWN_TIMEOUT_MS`.
- `redis/service`: shutdown closes every handed-out client and its own.
- `redis/test`: 15 cases. The AF1 case fails, URL/port disagreement fails, and a sandbox prefix on 6379 fails. Worktree, main checkout and defaults pass. Production, test, staging, a non-local host, the opt-out and `CI` are skipped. NODE_ENV=local is checked. A URL without a port reads as 6379.
- `scenario-report-timer`: no email in any log line for expired OTP, guess and attempt keys; a scenario-report key still reaches the report service.
- `seeds/test`: the admin fixture holds SUPER_DUPER_ADMIN and SUPER_ADMIN, `manage_costs` is granted to SUPER_DUPER_ADMIN, and the SUPER_DUPER_ADMIN permissions include `manage:safety-packs`.

ESLint on all changed ally-be files: see the final report. tsc: see the final report.

**ally-web.** Vitest (Node 22):
- New: `shelfAdmin.fx21` (2), `partListNames.fx21` (3), `AdminHubViews.fx21` (1). All pass.
- Existing: `AdminHub`, `partsMenu.pl1`, `shelf.mesh5` and `BuildShell` pass. `adminGuard` and the Good Bots design-system guard (66 tests) pass.
- **`pl1PartList.test.tsx` has one failure that isn't mine:** "puts the name and Turn it on on Settings, and Try it on Preview" expects Preview's mark `done`, but it's `needs`. The mark comes from `parts/partList.ts`, which another FX21 agent has modified in this tree. I didn't touch it. Whoever owns that change should check it.

ESLint and Prettier pass on the changed web files.

## Texts

No new or changed visible words.
- The part rows' accessible name (`aria-label`) joins words that already exist: row label + P-L2 "Done" / P-L3 "Needs something" + P-L4 "Set by its safety pack", separated by ", ".
- "Parts added: N" is unchanged; only its style changed.
- The Redis isolation error and the seed's templates line are developer-facing (terminal), not product copy.

## For the next fix pass

- **Hash email-based Redis keys** in `auth.service.ts` (six kinds) with a legacy-key fallback on read. Update the ~35 literal keys in `auth-service.spec.ts` and the `local-otp` skill's step 2 (it greps Redis by email). Bot-page OTP keys already hash (`addressKey`).
- **Microphone drain (45 s) vs the 10 s backstop.** If production's container grace period is raised, raise `SHUTDOWN_TIMEOUT_MS` with it. Otherwise lower `SHUTDOWN_DRAIN_TIMEOUT_MS` to ~8 s so the drain finishes inside the deadline.
- **TA-27 parts sidebar:** confirm in a browser at 1440/1024/390 with the parts layout on. If labels still vanish, capture the DOM path of an unnamed button. I couldn't render the page in this pass.
- **`SHELF_CLINICAL_SIGNOFF`** stays ungranted in the seed on purpose (MESH5 decision 2: "nobody until Shehbaz names someone").
- The tester's `kill <pid>` may have hit `nest start --watch`'s parent. The watcher forwards the signal; if the child still lingers there, the backstop now ends it within 10 s.

## Open questions

1. Is making the seeded `admin@example.com` a SUPER_DUPER_ADMIN acceptable? It's the simplest way to give it `manage:safety-packs`, because permissions only come from groups. The alternative is granting `manage:safety-packs` to the PLATFORM_ADMIN group in the seed, but custom logins are PLATFORM_ADMIN (see H2), so I didn't.
2. Should `assistant_templates` ever be pre-filled? I recommend no (see TA-31).
