-- MESH2 Step 0: read-only facts from production, for Shehbaz to run. Changes nothing.
-- What the migration's backfill would hold, and the sizes that set sensible defaults.
BEGIN TRANSACTION READ ONLY;
\pset footer off

\echo '== 1. Accounts by state (all become funding_mode = ally_credits, no caps)'
SELECT status, count(*) AS accounts FROM billing_accounts GROUP BY 1;

\echo '== 2. Spend this month and this quarter per account (Asia/Kolkata): what cap_spend backfills'
WITH p AS (SELECT date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AS m,
                  date_trunc('quarter', now() AT TIME ZONE 'Asia/Kolkata') AS q)
SELECT count(DISTINCT e."payerAccountId") AS paying_accounts,
       round(sum(coalesce(e."chargedMicros", e."costMicros")) FILTER (WHERE e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata' >= p.m) / 1e6, 2) AS month_usd,
       round(sum(coalesce(e."chargedMicros", e."costMicros")) / 1e6, 2) AS quarter_usd
  FROM usage_events e, p
 WHERE e."payerAccountId" IS NOT NULL AND e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata' >= p.q;

\echo '== 3. Cost per customer conversation, last 30 days (sets a sensible ceiling suggestion)'
WITH c AS (
  SELECT "conversationId", sum(coalesce("chargedMicros", "costMicros")) AS micros
    FROM usage_events
   WHERE "conversationId" IS NOT NULL AND channel IN ('whatsapp', 'bot_page', 'bubble')
     AND "createdAt" > now() - interval '30 days'
   GROUP BY 1)
SELECT count(*) AS conversations,
       round(percentile_cont(0.5)  WITHIN GROUP (ORDER BY micros)::numeric / 1e6, 4) AS p50_usd,
       round(percentile_cont(0.95) WITHIN GROUP (ORDER BY micros)::numeric / 1e6, 4) AS p95_usd,
       round(percentile_cont(0.99) WITHIN GROUP (ORDER BY micros)::numeric / 1e6, 4) AS p99_usd,
       round(max(micros) / 1e6, 4) AS max_usd
  FROM c;

\echo '== 4. Spend by builder-facing job group, this month (what the usage report would show)'
SELECT CASE
         WHEN task LIKE 'whatsapp-crisis%' OR task IN ('output-screen','apply-safety-judge','safety-rule-judge') OR kind IN ('crisis_check','crisis_check_blocked') THEN 'Safety checks'
         WHEN task = 'whatsapp-translate-query' THEN 'Translation'
         WHEN task LIKE 'assistant-copilot%' OR task LIKE 'onboarding-%' OR kind IN ('change_by_chat','setup','instructions') THEN 'Building and copilot'
         WHEN task LIKE 'knowledge-%' OR kind IN ('site_reading','document_reading','indexing') THEN 'Reading your knowledge'
         WHEN kind IN ('checkup','judge','try_it') OR task LIKE 'checkup-%' THEN 'Testing'
         WHEN kind = 'whatsapp' THEN 'WhatsApp message fees'
         WHEN kind = 'voice_note' THEN 'Voice notes'
         ELSE 'Answering' END AS job_group,
       round(sum(coalesce("chargedMicros", "costMicros")) / 1e6, 2) AS usd, count(*) AS calls
  FROM usage_events
 WHERE "payerAccountId" IS NOT NULL AND "createdAt" >= date_trunc('month', now())
 GROUP BY 1 ORDER BY 2 DESC;

\echo '== 5. Usage rows with no task (the report would put them in Answering or Other)'
SELECT kind, count(*) FROM usage_events WHERE task IS NULL AND "createdAt" > now() - interval '30 days' GROUP BY 1 ORDER BY 2 DESC;

\echo '== 6. Routed calls charged the fallback price (expect 0 while the router is off)'
SELECT count(*) AS openrouter_rows, count(*) FILTER (WHERE "costMicros" IS NULL) AS unpriced
  FROM usage_events WHERE provider = 'openrouter';

ROLLBACK;
