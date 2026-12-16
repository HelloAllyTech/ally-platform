-- MESH3 Step 0: the count of bots and templates, and the models they use today.
-- READ ONLY. No text from any message is read: counts only.
-- Run with:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f docs/agents-v2/mesh3/count-readonly.sql
SET default_transaction_read_only = on;
BEGIN READ ONLY;

-- 1. Bots by status (archived counted apart).
SELECT CASE WHEN archived_at IS NOT NULL THEN 'archived' ELSE status END AS state,
       count(*) AS bots
FROM chatbots GROUP BY 1 ORDER BY 1;

-- 2. Bots by the template they came from (built-in key or library id), and status.
SELECT coalesce(i.template_id, '(no template)') AS template,
       coalesce(i.template_kind, '-') AS kind,
       c.status, count(*) AS bots
FROM chatbots c
LEFT JOIN LATERAL (
  SELECT template_id, template_kind FROM chatbot_template_installs t
  WHERE t.chatbot_id = c.id ORDER BY installed_at ASC LIMIT 1
) i ON true
WHERE c.archived_at IS NULL
GROUP BY 1, 2, 3 ORDER BY 4 DESC, 1;

-- 3. The models they use today: the engine's own `model`, MESH1's choice, privacy, answer mode, pack.
SELECT coalesce(c.model::text, '(platform default)') AS engine_model,
       c.model_choice->>'mode' AS choice_mode,
       coalesce(c.model_choice->'jobs', '{}'::jsonb)::text AS own_jobs,
       c.privacy_level, c.answer_mode, coalesce(c.safety_pack, '(none)') AS pack,
       count(*) AS bots
FROM chatbots c WHERE c.archived_at IS NULL
GROUP BY 1, 2, 3, 4, 5, 6 ORDER BY 7 DESC;

-- 4. Per-bot prompt or model overrides held in settings (the engine merges these into its prompts).
SELECT count(*) FILTER (WHERE settings ? 'prompts') AS with_prompt_overrides,
       count(*) FILTER (WHERE settings ? 'model')   AS with_settings_model,
       count(*) AS live_or_draft
FROM chatbots WHERE archived_at IS NULL;

-- 5. Managed templates by status (built-ins are counted from code: 21 keys, 30 forms).
SELECT status, count(DISTINCT template_key) AS templates, count(*) AS versions
FROM assistant_templates GROUP BY 1 ORDER BY 1;

-- 6. Past chats available for the dress rehearsal: person messages in the last 30 days, per bot band.
SELECT CASE WHEN n = 0 THEN '0' WHEN n < 20 THEN '1-19' WHEN n < 100 THEN '20-99' ELSE '100+' END AS band,
       count(*) AS bots
FROM (
  SELECT c.id, count(m.id) AS n
  FROM chatbots c
  LEFT JOIN chatbot_conversations v ON v.chatbot_id = c.id
  LEFT JOIN chatbot_messages m ON m.conversation_id = v.id
       AND m.role = 'user' AND m.created_at > now() - interval '30 days'
  WHERE c.archived_at IS NULL
  GROUP BY c.id
) per_bot GROUP BY 1 ORDER BY 1;

-- 7. Model calls by job in the last 7 days (MESH1's call log), live traffic only.
SELECT job, route, model_served, count(*) AS calls
FROM model_calls
WHERE occurred_at > now() - interval '7 days' AND bench_run_id IS NULL
GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 60;

ROLLBACK;
