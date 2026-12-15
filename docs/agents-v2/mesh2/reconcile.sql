-- MESH2 reconciliation (read-only), after CR4's (`../cr4/reconcile.sql`, which still holds).
--  4. every spending-limit counter (`cap_spend`) equals its rows: events spent, live reservations held;
--  5. capped periods that spent past their limit (expect none, or less than one reply's cost:
--     a reply is let through only when its estimate fits, and its real cost can be a little more);
--  6. an own key draws no Ally credits: its events are charged 0.
-- Section 4 means something only with MESH_WALLET_ENABLED on: while it's off no counter is kept,
-- and the nightly rebuild sets every counter from its rows once it's on (so run this after one).
-- Run: psql "$DATABASE_URL" -f docs/agents-v2/mesh2/reconcile.sql
BEGIN TRANSACTION READ ONLY;
\echo '== 4. Limit counters that differ from their rows (expect none)'
WITH computed AS (
-- BEGIN CAP_COMPUTED (a copy of `CAP_COMPUTED` in ally-be/src/billing/service/spend-caps.ts;
-- mesh2-reconcile-sql.spec.ts fails if they drift)

  WITH base AS (
    SELECT e."payerAccountId" AS account_id, e."chatbotId" AS chatbot_id, e."createdAt" AS at,
           coalesce(e."conversationId", r.conversation_id) AS conversation_id,
           CASE WHEN e.funding = 'ally' THEN 0
                WHEN e."keySource" = 'own' THEN coalesce(e."costMicros", 0)
                ELSE coalesce(e."chargedMicros", e."costMicros", 0) END AS cost,
           coalesce(r.funding = 'budget',
                    e.channel IN ('whatsapp', 'bot_page', 'bubble') AND e."chatbotId" IS NOT NULL) AS customer,
           c.settings->>'timeZone' AS zone
      FROM usage_events e
      LEFT JOIN credit_reservations r ON r.run_id = e."runId"
      LEFT JOIN chatbots c ON c.id = e."chatbotId"
     WHERE e."payerAccountId" IS NOT NULL
  ), recent AS (
    SELECT *, at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata' AS local_account,
           at AT TIME ZONE 'UTC' AT TIME ZONE coalesce(
             (SELECT z.name FROM pg_timezone_names z WHERE z.name = zone LIMIT 1),
             'Asia/Kolkata') AS local_bot
      FROM base WHERE at >= now() - interval '200 days'
  ), spent AS (
    SELECT 'account' AS subject_type, account_id::text AS subject_id, 'month' AS period_kind,
           date_trunc('month', local_account)::date AS period_start, NULL::uuid AS chatbot_id, cost FROM recent
    UNION ALL
    SELECT 'account', account_id::text, 'quarter', date_trunc('quarter', local_account)::date, NULL::uuid, cost FROM recent
    UNION ALL
    SELECT 'bot', chatbot_id::text, 'month', date_trunc('month', local_bot)::date, chatbot_id, cost
      FROM recent WHERE customer AND chatbot_id IS NOT NULL
    UNION ALL
    -- A conversation's ceiling is its whole life: every event of a conversation seen lately.
    SELECT 'conversation', conversation_id, 'all', DATE '1970-01-01', chatbot_id, cost
      FROM base WHERE customer AND chatbot_id IS NOT NULL AND conversation_id IN (
        SELECT conversation_id FROM recent WHERE customer AND conversation_id IS NOT NULL)
  ), spent_sum AS (
    SELECT subject_type, subject_id, period_kind, period_start,
           (array_agg(chatbot_id) FILTER (WHERE chatbot_id IS NOT NULL))[1] AS chatbot_id,
           sum(cost) AS spent_c
      FROM spent GROUP BY 1, 2, 3, 4
  ), held AS (
    SELECT p->>'subject' AS subject_type, p->>'id' AS subject_id, p->>'period' AS period_kind,
           (p->>'start')::date AS period_start, sum(r.reserved_micros) AS reserved_c
      FROM credit_reservations r, jsonb_array_elements(coalesce(r.periods, '[]'::jsonb)) p
     WHERE r.state = 'reserved' AND p->>'kind' = 'cap'
     GROUP BY 1, 2, 3, 4
  ), stored AS (
    -- Rows the window covers: a period that started in it, or a conversation seen in it.
    SELECT * FROM cap_spend
     WHERE (period_kind <> 'all' AND period_start >= (now() - interval '200 days')::date)
        OR (period_kind = 'all' AND updated_at >= now() - interval '200 days')
  )
  SELECT coalesce(s.subject_type, h.subject_type, c.subject_type) AS subject_type,
         coalesce(s.subject_id, h.subject_id, c.subject_id) AS subject_id,
         coalesce(s.period_kind, h.period_kind, c.period_kind) AS period_kind,
         coalesce(s.period_start, h.period_start, c.period_start) AS period_start,
         coalesce(s.chatbot_id, c.chatbot_id) AS chatbot_id,
         coalesce(c.spent_micros, 0) AS spent, coalesce(s.spent_c, 0) AS spent_c,
         coalesce(c.reserved_micros, 0) AS reserved, coalesce(h.reserved_c, 0) AS reserved_c
    FROM spent_sum s
    FULL JOIN held h USING (subject_type, subject_id, period_kind, period_start)
    FULL JOIN stored c USING (subject_type, subject_id, period_kind, period_start)

-- END CAP_COMPUTED
)
SELECT subject_type, subject_id, period_kind, period_start,
       spent AS stored_spent, spent_c AS from_rows_spent,
       reserved AS stored_reserved, reserved_c AS from_rows_reserved
  FROM computed
 WHERE round(spent::numeric, 3) <> round(spent_c::numeric, 3)
    OR round(reserved::numeric, 3) <> round(reserved_c::numeric, 3)
 ORDER BY 1, 2, 3, 4;
\echo '== 5. Capped periods spent past their limit (expect none, or under one reply)'
SELECT c.subject_type, c.subject_id, c.period_kind, s.period_start,
       round(c.cap_micros / 1e6, 4) AS cap_usd, round(s.spent_micros / 1e6, 4) AS spent_usd,
       round((s.spent_micros - c.cap_micros) / 1e6, 4) AS over_usd
  FROM spend_caps c
  JOIN cap_spend s
    ON s.subject_id = c.subject_id::text
   AND s.period_kind = CASE WHEN c.period_kind = 'conversation' THEN 'all' ELSE c.period_kind END
   AND s.subject_type = CASE WHEN c.period_kind = 'conversation' THEN 'conversation' ELSE c.subject_type END
 WHERE c.period_kind <> 'conversation' AND s.spent_micros > c.cap_micros
 ORDER BY over_usd DESC;
\echo '== 6. Own-key events charged to credits (expect none)'
SELECT 'own key charged' AS problem, e.id::text, e."chargedMicros"
  FROM usage_events e
 WHERE e."keySource" = 'own' AND coalesce(e."chargedMicros", 0) <> 0;
ROLLBACK;
