-- CR4 dry run: read-only. What every live or paused assistant becomes.
BEGIN TRANSACTION READ ONLY;
\pset footer off
\echo '== 1. Per assistant: budget, invited people, pool, share (default pool: 100% if nobody invited, else 20%)'
WITH team AS (
  SELECT m.chatbot_id, lower(u.email) AS email FROM chatbot_members m JOIN users u ON u.id = m.user_id
), invited AS (
  SELECT chatbot_id, 'email:'||lower(value) AS who FROM chatbot_audience WHERE kind = 'email'
  UNION SELECT chatbot_id, 'phone:'||value FROM chatbot_audience WHERE kind = 'phone'
  UNION SELECT a.chatbot_id, 'email:'||lower(u.email) FROM chatbot_audience a JOIN users u ON u.id::text = a.value WHERE a.kind = 'user'
  UNION SELECT p.chatbot_id, 'email:'||lower(pa.value) FROM chatbot_page_access pa JOIN chatbot_pages p ON p.id = pa.page_id WHERE pa.kind = 'email'
), invited_people AS (
  SELECT i.* FROM invited i
  WHERE NOT EXISTS (SELECT 1 FROM team t WHERE t.chatbot_id = i.chatbot_id AND 'email:'||t.email = i.who)
), orgs AS (
  SELECT chatbot_id, count(*) n FROM (
    SELECT chatbot_id, value FROM chatbot_audience WHERE kind = 'organisation'
    UNION SELECT p.chatbot_id, pa.value FROM chatbot_page_access pa JOIN chatbot_pages p ON p.id = pa.page_id WHERE pa.kind = 'organisation') x
  GROUP BY 1
), per AS (
  SELECT c.id, c.name, c.status, c.access_mode AS wa_access,
         (SELECT string_agg(DISTINCT access::text, ',') FROM chatbot_pages p WHERE p.chatbot_id = c.id) AS page_access,
         coalesce((SELECT count(*) FROM invited_people i WHERE i.chatbot_id = c.id), 0) AS invited_n,
         coalesce((SELECT n FROM orgs o WHERE o.chatbot_id = c.id), 0) AS org_entries,
         b.set_aside_micros / 1e6 AS budget_usd, b.spent_micros / 1e6 AS spent_usd,
         (b.set_aside_micros - b.spent_micros - b.reserved_micros) / 1e6 AS left_usd,
         c.settings -> 'userLimits' AS user_limits,
         (SELECT count(*) FROM seats s WHERE s."chatbotId" = c.id AND s.status <> 'cancelled') AS seats
    FROM chatbots c LEFT JOIN chatbot_budgets b ON b.chatbot_id = c.id AND b.archived_at IS NULL
   WHERE c.status IN ('live','paused')
)
SELECT left(name, 28) AS assistant, status, wa_access, page_access, invited_n AS invited, org_entries AS orgs,
       round(budget_usd::numeric, 2) AS budget, round(left_usd::numeric, 2) AS left_now,
       CASE WHEN invited_n = 0 THEN 100 ELSE 20 END AS pool_pct,
       round((coalesce(left_usd,0) * CASE WHEN invited_n = 0 THEN 1 ELSE 0.2 END)::numeric, 2) AS pool_usd,
       CASE WHEN invited_n = 0 THEN NULL ELSE round((coalesce(left_usd,0) * 0.8 / invited_n)::numeric, 4) END AS share_each,
       seats AS seats_unused, user_limits
  FROM per ORDER BY invited_n DESC, budget_usd DESC NULLS LAST, name;

\echo '== 2. Totals'
SELECT (SELECT count(*) FROM chatbots WHERE status IN ('live','paused')) AS live_or_paused,
       (SELECT count(*) FROM chatbots c WHERE status IN ('live','paused') AND NOT EXISTS (SELECT 1 FROM chatbot_budgets b WHERE b.chatbot_id=c.id AND b.archived_at IS NULL)) AS no_budget,
       (SELECT count(*) FROM chatbots WHERE settings ? 'userLimits') AS with_user_limits;

\echo '== 3. Plan data that stops being read (kept, marked unused)'
SELECT 'plans' AS what, count(*) FROM plans
UNION ALL SELECT 'seat_types', count(*) FROM seat_types
UNION ALL SELECT 'subscriptions', count(*) FROM subscriptions
UNION ALL SELECT 'seats ('||kind||', '||status||')', count(*) FROM seats GROUP BY kind, status
UNION ALL SELECT 'usage_counters', count(*) FROM usage_counters
UNION ALL SELECT 'usage_counter_hits', count(*) FROM usage_counter_hits
UNION ALL SELECT 'customer_activity', count(*) FROM customer_activity
UNION ALL SELECT 'spend_periods', count(*) FROM spend_periods
UNION ALL SELECT 'seats noted "FX2 deploy"', count(*) FROM seats WHERE note ILIKE '%FX2 deploy%';

\echo '== 4. Creators held back by the publish limit today (would be free to publish)'
SELECT u.id, left(u.email, 3)||'***' AS creator, p.key AS plan, p."maxPublished",
       (SELECT count(*) FROM chatbots c WHERE c.created_by = u.id AND c.status = 'live') AS live,
       (SELECT count(*) FROM chatbots c WHERE c.created_by = u.id AND c.status = 'draft') AS drafts
  FROM users u
  JOIN LATERAL (SELECT pl.* FROM subscriptions s JOIN plans pl ON pl.id = s."planId" WHERE s."userId" = u.id ORDER BY s."createdAt" DESC LIMIT 1) p ON true
 WHERE p."maxPublished" IS NOT NULL
   AND (SELECT count(*) FROM chatbots c WHERE c.created_by = u.id AND c.status = 'live') >= p."maxPublished";
ROLLBACK;
