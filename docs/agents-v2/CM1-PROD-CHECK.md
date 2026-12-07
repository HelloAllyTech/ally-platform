# CM1 — what production actually uses (for Shehbaz to run)

> Read-only. Nothing here writes. Claude never runs it against production. The full list of where each model is named in code is `CM1-INVENTORY.md`. Paste the outputs back into the CM1 session (or into `CHUNK-CM1-NOTES.md`, §Production) and the move is planned from them.

Models that shut down (from OpenAI's `/v1/models`, `shutdown_date`, read 7 Dec 2026):

| Shuts down | Models |
|---|---|
| **11 Dec 2026** | `gpt-5`, `gpt-5-mini`, `gpt-5-nano`, `gpt-5-pro`, `o3` and their snapshots |
| **14 Jan 2027** | `gpt-4o`, `gpt-4o-mini`, `gpt-4.1`, `gpt-4.1-mini` and their snapshots |
| 1 Apr 2027 | `gpt-5.1`, `gpt-5.4-nano` and their snapshots |

## 1. What served each kind of call in the last 7 days (the ground truth)

`llm_usage` gets one row per model call from every service, with the model that actually answered. This is the answer to "what does production use", whatever the code defaults or Skills Store say.

Run on the production ally-be database, as a read-only user if there is one:

```sql
BEGIN TRANSACTION READ ONLY;

-- Every task and model in the last 7 days, the retiring ones flagged.
SELECT task,
       model,
       count(*)                                    AS calls,
       max("occurredAt")                           AS last_seen,
       CASE
         WHEN model ~ '^(gpt-5|gpt-5-mini|gpt-5-nano|gpt-5-pro|o3)(-\d{4}-\d{2}-\d{2})?$' THEN '11 Dec 2026'
         WHEN model ~ '^(gpt-4o|gpt-4o-mini|gpt-4\.1|gpt-4\.1-mini)(-\d{4}-\d{2}-\d{2})?$' THEN '14 Jan 2027'
         WHEN model ~ '^(gpt-5\.1|gpt-5\.4-nano)(-\d{4}-\d{2}-\d{2})?$'                 THEN '1 Apr 2027'
         ELSE ''
       END                                         AS shuts_down
FROM llm_usage
WHERE "occurredAt" > now() - interval '7 days'
  AND provider = 'openai'
GROUP BY task, model
ORDER BY shuts_down DESC, calls DESC;

-- The crisis check alone, by day (whatsapp_crisis_classify; MD1's subject check too).
SELECT date_trunc('day', "occurredAt") AS day, task, model, count(*) AS calls
FROM llm_usage
WHERE task IN ('whatsapp_crisis_classify', 'whatsapp_crisis_subject')
  AND "occurredAt" > now() - interval '7 days'
GROUP BY 1, 2, 3
ORDER BY 1 DESC, 2, 3;

ROLLBACK;
```

If the second query returns **no rows**, either the crisis check isn't metered in production (the usage feed is off: `LLM_USAGE__QUEUE_URL` unset on ally-ai) or nothing reached it. Then sections 2 and 3 are the answer.

## 2. What the Skills Store and settings would send

ally-be sends the current version's model, else the prompt row's model; with neither, ally-ai uses its own default (`KNOWLEDGE_AGENT__CRISIS_MODEL`, code default `gpt-4o-mini`).

```sql
BEGIN TRANSACTION READ ONLY;

-- The crisis prompts: what ally-be sends today.
SELECT p."promptCode", p."currentVersion", pv.model AS version_model, p.model AS row_model,
       pv.provider AS version_provider, p.provider AS row_provider,
       COALESCE(pv.model, p.model, '(none: ally-ai default)') AS sent
FROM prompts p
LEFT JOIN prompts_versions pv ON pv."promptId" = p.id AND pv.version = p."currentVersion"
WHERE p."promptCode" IN ('ally_ai_knowledge_crisis_classify', 'ally_ai_knowledge_crisis_subject');

-- Every prompt whose live model shuts down (any date above).
SELECT p."promptCode", COALESCE(pv.model, p.model) AS sent, p."isObsolete"
FROM prompts p
LEFT JOIN prompts_versions pv ON pv."promptId" = p.id AND pv.version = p."currentVersion"
WHERE COALESCE(pv.model, p.model) ~ '^(gpt-4o|gpt-4o-mini|gpt-4\.1|gpt-4\.1-mini|gpt-5|gpt-5-mini|gpt-5-nano|gpt-5-pro|o3|gpt-5\.1|gpt-5\.4-nano)(-\d{4}-\d{2}-\d{2})?$'
ORDER BY 2, 1;

-- AI Lab skills, and the live Ally Guide / debrief release routing (inventory A2, B2).
SELECT model, count(*) FROM lab_skills WHERE model IS NOT NULL GROUP BY 1 ORDER BY 2 DESC;

-- Assistants with their own model choice, and language LLM configs.
SELECT model->>'model' AS model, count(*) FROM chatbots WHERE model IS NOT NULL GROUP BY 1;
SELECT name, provider, config->>'model' AS model, active FROM llm_configs ORDER BY 3;

ROLLBACK;
```

## 3. The environment the services run with

On the production host, model settings only (no secrets are printed: the pattern matches names ending in `MODEL`):

```bash
for c in <ally-ai container> <ally-be container> <ally-ai-learn container>; do
  echo "== $c"; incus exec "$c" -- sh -c 'env | grep -E "MODEL(=|_)" | sort'
done
```

(Or the same names in the Ansible vars for production: anything ending `_MODEL` / `__MODEL`.) For the crisis check the one that matters is `KNOWLEDGE_AGENT__CRISIS_MODEL` on ally-ai: **unset means `gpt-4o-mini`**. Also note `KNOWLEDGE_AGENT__DEFAULT_MODEL` and `KNOWLEDGE_AGENT__FALLBACK_MODEL` (code default `gpt-5-mini`, which shuts down on **11 Dec**).

## 4. Optional cross-check

OpenAI dashboard → Usage, filtered to the production project, grouped by model, last 7 days: any `gpt-4o*`, `gpt-4.1*`, `gpt-5`, `gpt-5-mini`, `gpt-5-nano` or `o3` there is a call that stops working on its date.
