-- CR4 reconciliation (read-only). TF3's "whole round" check, plus the split CR4 adds:
--  1. every charged event = builder spend (free) + budget spend, to the micro;
--  2. each stored counter equals its rows (accounts, budgets) — FX2 M6's drift check, in SQL;
--  3. each open budget's split rows equal their events, and never add up to more than the budget spent.
BEGIN TRANSACTION READ ONLY;
\echo '== 1. Events = builder spend + budget spend'
SELECT round(sum(coalesce("costMicros","chargedMicros"))::numeric, 3) AS events_charged,
       round(sum(coalesce("costMicros","chargedMicros")) FILTER (WHERE funding = 'free')::numeric, 3) AS free_events,
       round(sum(coalesce("costMicros","chargedMicros")) FILTER (WHERE funding = 'budget')::numeric, 3) AS budget_events,
       (SELECT round(sum(builder_spent_micros)::numeric, 3) FROM billing_accounts) AS accounts_builder_spent,
       (SELECT round(sum(spent_micros)::numeric, 3) FROM chatbot_budgets) AS budgets_spent
  FROM usage_events WHERE "payerAccountId" IS NOT NULL;
\echo '== 2. Stored counters that differ from their rows (expect none)'
SELECT 'account' AS subject, a.id::text, a.builder_spent_micros AS stored,
       coalesce((SELECT sum(coalesce(e."costMicros", e."chargedMicros")) FROM usage_events e
                  WHERE e."payerAccountId" = a.id AND e.funding = 'free'), 0) AS from_rows
  FROM billing_accounts a
 WHERE a.builder_spent_micros <> coalesce((SELECT sum(coalesce(e."costMicros", e."chargedMicros")) FROM usage_events e
                                            WHERE e."payerAccountId" = a.id AND e.funding = 'free'), 0)
UNION ALL
SELECT 'budget', b.id::text, b.spent_micros,
       coalesce((SELECT sum(coalesce(e."costMicros", e."chargedMicros")) FROM usage_events e
                  WHERE e."chatbotId" = b.chatbot_id AND e."payerAccountId" = b.account_id
                    AND e.funding = 'budget' AND e."recordedAt" >= b.created_at), 0)
  FROM chatbot_budgets b
 WHERE b.archived_at IS NULL
   AND b.spent_micros <> coalesce((SELECT sum(coalesce(e."costMicros", e."chargedMicros")) FROM usage_events e
                                    WHERE e."chatbotId" = b.chatbot_id AND e."payerAccountId" = b.account_id
                                      AND e.funding = 'budget' AND e."recordedAt" >= b.created_at), 0);
\echo '== 3. Split rows vs their events, and never more than the budget spent (expect none)'
SELECT s.budget_id, s.bucket, s.spent_micros AS stored,
       coalesce((SELECT sum(coalesce(e."costMicros", e."chargedMicros")) FROM usage_events e
                  WHERE e."chatbotId" = b.chatbot_id AND e."payerAccountId" = b.account_id AND e.funding = 'budget'
                    AND e."recordedAt" >= b.created_at AND e."splitBucket" = s.bucket), 0) AS from_rows
  FROM budget_split_spend s JOIN chatbot_budgets b ON b.id = s.budget_id AND b.archived_at IS NULL
 WHERE s.spent_micros <> coalesce((SELECT sum(coalesce(e."costMicros", e."chargedMicros")) FROM usage_events e
                  WHERE e."chatbotId" = b.chatbot_id AND e."payerAccountId" = b.account_id AND e.funding = 'budget'
                    AND e."recordedAt" >= b.created_at AND e."splitBucket" = s.bucket), 0)
UNION ALL
SELECT b.id, 'TOTAL > budget spent', sum(s.spent_micros), max(b.spent_micros)
  FROM chatbot_budgets b JOIN budget_split_spend s ON s.budget_id = b.id
 GROUP BY b.id HAVING sum(s.spent_micros) > max(b.spent_micros);
ROLLBACK;
