-- MESH2 Step 0: migration dry run. Runs the DRAFT schema change inside one transaction and ROLLS BACK.
-- Run against a scratch database only (Step 0 used ally_mesh2 on its own server, :5493):
--   psql -h localhost -p 5493 -U postgres -d ally_mesh2 -v ON_ERROR_STOP=1 -f dry-run-migration.sql
-- Part A creates synthetic accounts, bots and usage like production's shapes (skip it on a real copy).
-- Part B is the draft migration. Part C checks that nothing existing changed and the new counters
-- equal the ledger's rows to the micro.
\set ON_ERROR_STOP 1
\pset footer off
BEGIN;

-- ===== A. Synthetic data (3 accounts, 3 bots, this month's and last quarter's usage) =====
INSERT INTO billing_accounts (id, owner_user_id, status, granted_micros, set_aside_micros, builder_spent_micros, reserved_micros)
VALUES ('00000000-0000-4000-8000-0000000000a1', 900001, 'active', 50000000, 20000000, 1250000, 0),
       ('00000000-0000-4000-8000-0000000000a2', 900002, 'active', 10000000, 0, 9990000, 0),
       ('00000000-0000-4000-8000-0000000000a3', 900003, 'suspended', 5000000, 5000000, 0, 0);
INSERT INTO chatbot_budgets (id, account_id, chatbot_id, set_aside_micros, spent_micros, reserved_micros)
VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000c1', 15000000, 4200000, 20000),
       ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000c2', 5000000, 5000000, 0),
       ('00000000-0000-4000-8000-0000000000b3', '00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000c3', 5000000, 0, 0);
-- Usage: customer turns on bot c1 (this month and last month), builder turns, an Ally-paid row.
INSERT INTO usage_events ("createdAt", channel, "runId", step, seq, kind, "chatbotId", "conversationId",
                          "costMicros", "chargedMicros", "payerAccountId", funding, task)
SELECT now() - (g || ' hours')::interval, 'whatsapp', 'dry-run-' || g, 0, 0, 'customer_reply',
       '00000000-0000-4000-8000-0000000000c1', 'conv-' || (g % 7), 1000 + g, NULL,
       '00000000-0000-4000-8000-0000000000a1', 'budget', 'whatsapp-agent-step'
  FROM generate_series(1, 200) g;
INSERT INTO usage_events ("createdAt", channel, "runId", step, seq, kind, "chatbotId", "costMicros",
                          "chargedMicros", "payerAccountId", funding, task)
SELECT now() - interval '40 days' - (g || ' hours')::interval, 'owner', 'dry-run-old-' || g, 0, 0, 'change_by_chat',
       '00000000-0000-4000-8000-0000000000c1', NULL, 20000, '00000000-0000-4000-8000-0000000000a1', 'free',
       'assistant-copilot-turn'
  FROM generate_series(1, 50) g;
INSERT INTO usage_events ("createdAt", channel, "runId", step, seq, kind, "chatbotId", "costMicros", funding)
VALUES (now(), 'owner', 'dry-run-ally', 0, 0, 'pack_suite', '00000000-0000-4000-8000-0000000000c1', 5000, NULL);

CREATE TEMP TABLE before_accounts AS SELECT * FROM billing_accounts;
CREATE TEMP TABLE before_budgets AS SELECT * FROM chatbot_budgets;
CREATE TEMP TABLE before_bots AS SELECT id, settings, privacy_level, model_choice, model FROM chatbots;

-- ===== B. Draft migration (MESH2) =====
-- B1. How the account pays: Ally credits (today) or the builder's own OpenRouter key.
ALTER TABLE billing_accounts
  ADD COLUMN funding_mode varchar(12) NOT NULL DEFAULT 'ally_credits',
  ADD COLUMN funding_changed_at timestamp NULL,
  ADD COLUMN funding_changed_by integer NULL,
  ADD CONSTRAINT "CHK_billing_accounts_funding_mode" CHECK (funding_mode IN ('ally_credits', 'own_key'));

-- B2. Caps: one row per cap. Account month and quarter, bot month, bot conversation ceiling.
CREATE TABLE spend_caps (
  subject_type varchar(10) NOT NULL CHECK (subject_type IN ('account', 'bot')),
  subject_id   uuid        NOT NULL,           -- billing_accounts.id or chatbots.id
  period_kind  varchar(12) NOT NULL CHECK (period_kind IN ('month', 'quarter', 'conversation')),
  cap_micros   numeric(20,3) NOT NULL CHECK (cap_micros > 0),
  set_by       integer NULL,
  set_at       timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (subject_type, subject_id, period_kind),
  CHECK (NOT (subject_type = 'account' AND period_kind = 'conversation')),
  CHECK (NOT (subject_type = 'bot' AND period_kind = 'quarter'))
);

-- B3. Spend per cap period (same shape as end_person_spend: a new period is a new row).
--     Counts the COST of every call on the account, whoever pays (Ally credits or own key).
CREATE TABLE cap_spend (
  subject_type    varchar(12) NOT NULL CHECK (subject_type IN ('account', 'bot', 'conversation')),
  subject_id      varchar(120) NOT NULL,       -- account uuid, chatbot uuid, or conversation id
  period_kind     varchar(12) NOT NULL CHECK (period_kind IN ('month', 'quarter', 'all')),
  period_start    date NOT NULL,               -- 1970-01-01 for 'all'
  chatbot_id      uuid NULL,
  spent_micros    numeric(20,3) NOT NULL DEFAULT 0 CHECK (spent_micros >= 0),
  reserved_micros numeric(20,3) NOT NULL DEFAULT 0 CHECK (reserved_micros >= 0),
  updated_at      timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (subject_type, subject_id, period_kind, period_start)
);

-- B4. The builder's own OpenRouter key, encrypted (CryptoService, AES-256-GCM, as MESH1's key).
CREATE TABLE account_model_keys (
  account_id    uuid PRIMARY KEY REFERENCES billing_accounts(id) ON DELETE CASCADE,
  key_enc       text NOT NULL,
  last4         varchar(4) NOT NULL,
  allowlist     jsonb NULL,                    -- builder's own model list; NULL = every model Ally allows
  set_by        integer NULL,
  set_at        timestamp NOT NULL DEFAULT now(),
  tested_at     timestamp NULL,
  failing_since timestamp NULL,                -- set when OpenRouter refuses it mid-conversation
  failure_code  varchar(40) NULL               -- short code only, never the response text
);

-- B5. The ledger learns the new payers and the conversation.
ALTER TABLE credit_reservations DROP CONSTRAINT "CHK_credit_reservations_funding",
  ADD CONSTRAINT "CHK_credit_reservations_funding" CHECK (funding IN ('free', 'budget', 'own_key')),
  ADD COLUMN conversation_id varchar(120) NULL;
ALTER TABLE usage_events ADD COLUMN "modelCallId" uuid NULL;   -- joins the call log to the micro
ALTER TABLE model_calls ADD COLUMN key_source varchar(8) NULL
  CHECK (key_source IN ('ally', 'own'));                      -- whose OpenRouter key paid
ALTER TABLE credit_warnings DROP CONSTRAINT "CHK_credit_warnings_subject_type",
  ADD CONSTRAINT "CHK_credit_warnings_subject_type"
  CHECK (subject_type IN ('account', 'budget', 'share', 'account_month', 'account_quarter', 'bot_month'));

-- B6. Backfill this month's and this quarter's counters from the ledger (Asia/Kolkata, the
--     default zone of credit-periods.ts), so a cap set mid-month counts what was already spent.
INSERT INTO cap_spend (subject_type, subject_id, period_kind, period_start, spent_micros)
SELECT 'account', e."payerAccountId"::text, p.kind, p.start, sum(coalesce(e."chargedMicros", e."costMicros"))
  FROM usage_events e
 CROSS JOIN LATERAL (VALUES
   ('month',   date_trunc('month',   (now() AT TIME ZONE 'Asia/Kolkata'))::date),
   ('quarter', date_trunc('quarter', (now() AT TIME ZONE 'Asia/Kolkata'))::date)) p(kind, start)
 WHERE e."payerAccountId" IS NOT NULL
   AND (e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') >= p.start
 GROUP BY 2, 3, 4;
INSERT INTO cap_spend (subject_type, subject_id, period_kind, period_start, chatbot_id, spent_micros)
SELECT 'bot', e."chatbotId"::text, 'month',
       date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::date, e."chatbotId",
       sum(coalesce(e."chargedMicros", e."costMicros"))
  FROM usage_events e
 WHERE e."payerAccountId" IS NOT NULL AND e.funding = 'budget' AND e."chatbotId" IS NOT NULL
   AND (e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')
       >= date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))
 GROUP BY 2, 5;
-- Conversation counters are built on first use from usage_events (no backfill).

-- ===== C. Checks =====
\echo '== C1. Existing accounts unchanged (expect 0 rows), and all on Ally credits'
SELECT b.id FROM before_accounts b JOIN billing_accounts a USING (id)
 WHERE (a.granted_micros, a.set_aside_micros, a.builder_spent_micros, a.reserved_micros, a.status, a.grant_epoch)
    IS DISTINCT FROM (b.granted_micros, b.set_aside_micros, b.builder_spent_micros, b.reserved_micros, b.status, b.grant_epoch);
SELECT funding_mode, count(*) AS accounts FROM billing_accounts GROUP BY 1;
\echo '== C2. Budgets and bots unchanged (expect 0 and 0)'
SELECT count(*) AS budgets_changed FROM before_budgets b JOIN chatbot_budgets c USING (id)
 WHERE (c.set_aside_micros, c.spent_micros, c.reserved_micros, c.epoch) IS DISTINCT FROM (b.set_aside_micros, b.spent_micros, b.reserved_micros, b.epoch);
SELECT count(*) AS bots_changed FROM before_bots b JOIN chatbots c USING (id)
 WHERE (c.settings, c.privacy_level, c.model_choice, c.model) IS DISTINCT FROM (b.settings, b.privacy_level, b.model_choice, b.model);
\echo '== C3. No caps exist after the migration (expect 0): existing accounts are not limited'
SELECT count(*) AS caps FROM spend_caps;
\echo '== C4. Backfilled counters equal the ledger rows to the micro (expect 0 rows)'
SELECT s.subject_type, s.subject_id, s.period_kind, s.spent_micros, x.events
  FROM cap_spend s
  JOIN LATERAL (
    SELECT sum(coalesce(e."chargedMicros", e."costMicros")) AS events FROM usage_events e
     WHERE (e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') >= s.period_start
       AND e."payerAccountId" IS NOT NULL
       AND CASE s.subject_type WHEN 'account' THEN e."payerAccountId"::text = s.subject_id
                               ELSE e."chatbotId"::text = s.subject_id AND e.funding = 'budget' END) x ON true
 WHERE s.spent_micros IS DISTINCT FROM x.events;
\echo '== C5. The counters (synthetic data)'
SELECT subject_type, left(subject_id, 36) AS subject, period_kind, period_start, spent_micros / 1e6 AS usd
  FROM cap_spend ORDER BY 1, 2, 3;
\echo '== C6. Ally-paid rows stay out of every counter (pack_suite has no payer)'
SELECT count(*) AS ally_paid_rows_without_payer FROM usage_events WHERE kind = 'pack_suite' AND "payerAccountId" IS NULL;

ROLLBACK;
