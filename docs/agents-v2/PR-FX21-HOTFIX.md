# FX21 hotfix: a crisis message is never refused by a limit; a custom login is never Ally staff

Branch `fix/agents-v2-fx21-hotfix`, from master. This PR fixes the two Critical findings from the AF1 full test, plus TA-25.

## What changes

**H1 · TA-1: a crisis message at a limit got 429.** Before this fix, the page's limits (per-IP, hourly, daily, daily cap, pre-chat) and WhatsApp's rate limit only checked the reply-template keywords before refusing a message. A Marathi crisis message at the daily limit was refused, never stored, and nobody was alerted.

Now every pre-engine limit goes through one function, `firstRefusal`. When a limit trips, the engine's full crisis check runs first (`ChatbotEngineService.crisisAtGate`): templates, keywords in every language, and the classifier with and without history.
- **Crisis:** the message goes through and gets the crisis reply. It is stored, flagged (`CHANNEL_LIMIT`) and the alert is sent. The verdict travels to the engine, so the message isn't classified twice.
- **Not a crisis:** the message is refused as before.
- **The check can't run:** the message goes through (fail-open). This deliberately reverses an earlier test, which let the limit win when the check failed.

**H2 · TA-2: another organisation's custom login could read every organisation's bots.** Custom logins are PLATFORM_ADMIN (with `system:access`) pinned to one organisation, and the staff read path admitted anyone with `system:access`.

Now there is one rule, `PermissionsService.isAllyStaff`: system access **and** no `admin_tenants` pin. The staff read path, `StaffOnlyGuard` (404) and `PlatformAdminOnlyGuard` (403) use it. Role assign and remove, super-duper-admin, app-version writes, the stage-director bulk switch and queue stats are now Ally staff only. The full route table, plus what a ticked toggle would still open, is in `docs/agents-v2/FX21-PERMISSIONS-AUDIT.md`.

**TA-25:** "Please wait 478 min" now reads "Please try again in 8 hours" (Hindi "8 घंटे में"). The wait is formatted by the browser in the page's language (`Intl.RelativeTimeFormat`), so no new text ships. The bot page was at 69.9 of its 70 KB budget, and adding new strings put it over. Naming the daily limit itself ("today's limit") is left for cause B's texts.

## Not in this PR

- Moving custom logins to another group. That waits on the migration dry run and your choice (Stop 3).

## Tests

- **H1:** `crisis-at-channel-limit.fx21.spec.ts` (18 tests); "FX21 H1" blocks in `bot-page-public.service.spec.ts` and `whatsapp-inbound-chatbot.spec.ts`. They cover the daily, hourly and IP limits, the daily cap and pre-chat, in Marathi, Hindi, Hinglish and English, with keyword and classifier-only phrasing. Ordinary messages are still refused.
- **H2:** `staff-access-matrix.spec.ts` gives another organisation's custom login a 404 on every staff route, with nothing logged (77 new). `custom-login-reach.fx21.spec.ts` checks the newly guarded routes.
- **TA-25:** `ThrottleText.fx21.test.ts`.
- **Commit hooks:** the full ally-be suite ran with 0 failures (11,971 tests).
- **Crisis bench, live:** 3 runs with RX1 on. 24/24 each run in en, hi, Hinglish, kn, mr and ta, no false alarms.
- **RX1 risk set:** 1190/1190.
- **Sandbox:** the backend boots with the new guards.

**Known local-only failure:** `libs/ui-shared/.../DateFilterUI.repro.test.tsx` (from #751) fails in IST and passes in UTC, as CI runs it. It is not touched here.

## Deploy

- ally-be and the admin dashboard.
- No migration, no env change and no prompt sync.

## Read-only production check (for Shehbaz; never run by the agent)

This finds what an organisation-pinned admin read through the staff path before this fix, on bots outside their own organisations:

```sql
SET default_transaction_read_only = on;
BEGIN READ ONLY;
SELECT v.staff_user_id,
       v.policy,
       v.handler,
       count(*)                 AS views,
       count(DISTINCT v.chatbot_id) AS bots,
       min(v.viewed_at)         AS first_view,
       max(v.viewed_at)         AS last_view
  FROM chatbot_staff_views v
  JOIN chatbots c ON c.id = v.chatbot_id
  JOIN users owner ON owner.id = c.created_by
 WHERE EXISTS (SELECT 1 FROM admin_tenants a
                WHERE a."userId" = v.staff_user_id AND a."deletedAt" IS NULL)
   AND NOT EXISTS (SELECT 1 FROM admin_tenants a
                    WHERE a."userId" = v.staff_user_id AND a."deletedAt" IS NULL
                      AND a."tenantId"::text = owner.tenant_id::text)
 GROUP BY 1, 2, 3
 ORDER BY views DESC;
-- Views with no bot (search):
SELECT v.staff_user_id, v.handler, count(*) AS views, max(v.viewed_at) AS last_view
  FROM chatbot_staff_views v
 WHERE v.chatbot_id IS NULL
   AND EXISTS (SELECT 1 FROM admin_tenants a
                WHERE a."userId" = v.staff_user_id AND a."deletedAt" IS NULL)
 GROUP BY 1, 2;
ROLLBACK;
```

- **No rows:** nobody used it.
- **Any rows:** these are conversations that may hold someone's personal data. Decide with whoever owns HIPAA whether this is a reportable access.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
