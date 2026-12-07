-- AI verdict reviewer (2026-12-07, user): a separate model (verdict_judge) judges each
-- report waiting in Needs you. One row per judgement. A judgement is applied as an AI
-- verdict (verdicts.source = 'ai') only when the code-side rule allows it: diagnosis
-- correct, confidence high, no patch, nothing safety-related, auth, tenant or data
-- exposure. Every other judgement stays a draft: the dashboard pre-fills the verdict
-- form with it, and it teaches Bug Hunter only when a person saves. Idempotent.

CREATE TABLE IF NOT EXISTS bughunter.verdict_drafts (
    id          BIGSERIAL PRIMARY KEY,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    report_id   BIGINT NOT NULL,
    run_id      TEXT NOT NULL DEFAULT '',
    app         TEXT NOT NULL,
    diagnosis   TEXT NOT NULL CHECK (diagnosis IN ('correct', 'wrong', 'not_a_bug')),
    fix         TEXT NOT NULL CHECK (fix IN ('worked', 'needed_edits', 'wrong', 'none')),
    confidence  TEXT NOT NULL CHECK (confidence IN ('high', 'medium', 'low')),
    reason      TEXT NOT NULL,
    checked     JSONB NOT NULL DEFAULT '[]'::jsonb,
    held_because TEXT,               -- why it was not applied (NULL when applied)
    model       TEXT NOT NULL,
    cost_usd    NUMERIC(10, 4) NOT NULL DEFAULT 0,
    -- pending: waiting for a person | applied: written as an AI verdict |
    -- used: a person saved a verdict on the report | failed: the reviewer gave no answer
    status      TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'applied', 'used', 'failed')),
    verdict_id  BIGINT
);
CREATE INDEX IF NOT EXISTS verdict_drafts_report_idx ON bughunter.verdict_drafts (report_id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bughunter_dashboard') THEN
    GRANT SELECT ON bughunter.verdict_drafts TO bughunter_dashboard;
    GRANT UPDATE (status) ON bughunter.verdict_drafts TO bughunter_dashboard;
  END IF;
END $$;
