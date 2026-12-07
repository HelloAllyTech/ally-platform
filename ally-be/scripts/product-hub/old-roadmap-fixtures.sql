-- Product Hub chunk 03: old Roadmap fixtures for trying the dry run on a LOCAL database only.
-- Never run against production. Generic wording; every row's description starts with
-- "Dry-run fixture:" so it can be found and removed. Safe to run again (skips rows already there).
--
--   docker exec -i ally-be-postgres-1 psql -U postgres -d ally_local < scripts/product-hub/old-roadmap-fixtures.sql
--
-- To remove them:
--   DELETE FROM roadmap_opportunities WHERE description LIKE 'Dry-run fixture:%';
--
-- One fixture per landing rule: archived, declined, released, building, thin and stale, a full
-- idea, an app user's bug report (never graded) and a thin but recent idea.

WITH ctx AS (
  SELECT (SELECT min(id) FROM users) AS uid,
         (SELECT name FROM roadmap_product_goals ORDER BY name LIMIT 1) AS goal
), fixtures (description, type, stage, plan_stage, review_state, source, updated_days_ago, prd, brief, transcript) AS (
  VALUES
  ('Dry-run fixture: an archived idea about exporting reports', 'idea', 'archived', NULL, 'accepted', 'staff', 10, NULL, NULL, NULL),
  ('Dry-run fixture: a declined idea about a new colour theme', 'idea', 'new', NULL, 'declined', 'staff', 10, NULL, NULL, NULL),
  ('Dry-run fixture: trainers can resume an unfinished roleplay where they left off', 'idea', 'released', NULL, 'accepted', 'staff', 30,
   E'Users: trainers and learners who drop out of a roleplay midway.\nAcceptance: a learner who closes the app mid-roleplay sees Resume on the roleplay card and continues from the last turn.\nNon-goals: resuming across devices.\nSuccess measure: share of roleplays finished rises from the current baseline, read on the completion chart.',
   NULL, NULL),
  ('Dry-run fixture: supervisors leave coaching notes on a trainee''s roleplay', 'idea', 'prioritised', 'building', 'accepted', 'staff', 5, NULL,
   '{"strategicFit":[{"goal":"Coaching quality","why":"Supervisors coach between sessions, and today that coaching is lost in chat threads."}],"reach":{"howMany":"Every supervisor of a training cohort","howOften":"Weekly"},"evidence":[{"source":"user_interviews","claim":"Supervisors said they keep notes in a separate spreadsheet.","ref":null}],"successMetric":"Supervisors leave at least one note per trainee per week.","assumptions":["Supervisors will write notes inside the product."],"alternativesDropped":["Email summaries"],"assessment":{"rating":"promising","summary":"Clear group and pain.","openRecommendations":[]}}'::jsonb,
   NULL),
  ('Dry-run fixture: a one-line idea nobody has touched in months', 'idea', 'new', NULL, 'accepted', 'staff', 200, NULL, NULL, NULL),
  ('Dry-run fixture: trainers running cohorts of 30 or more assign roleplays one by one, which takes most of a morning', 'idea', 'new', 'filed', 'accepted', 'staff', 3, NULL,
   '{"strategicFit":[{"goal":"Scale training","why":"Bigger cohorts need less admin per learner."}],"reach":{"howMany":"Trainers with cohorts of 30 or more","howOften":"Every new cohort"},"evidence":[{"source":"analytics","claim":"Assignment sessions for large cohorts last over an hour.","ref":"assignment timing chart"}],"successMetric":null,"assumptions":["Trainers assign the same roleplays to the whole cohort."],"alternativesDropped":["A CSV upload"],"assessment":{"rating":"promising","summary":"Clear pain, no success measure yet.","openRecommendations":["Say how we would know it worked."]}}'::jsonb,
   '[{"role":"agent","content":"Who runs into this?"},{"role":"admin","content":"Trainers running cohorts of 30 or more. They assign each roleplay to each learner one at a time."},{"role":"agent","content":"What is out of scope?"},{"role":"admin","content":"Grading stays as it is; this is only about assigning."}]'::jsonb),
  ('Dry-run fixture: the app closed when I opened a roleplay', 'bug', 'new', NULL, 'pending', 'consumer', 2, NULL, NULL, NULL),
  ('Dry-run fixture: a fresh idea with only a description, about saved filters', 'idea', 'new', NULL, 'pending', 'staff', 1, NULL, NULL, NULL)
)
INSERT INTO roadmap_opportunities
  (description, type, stage, "planStage", "reviewState", source, "productGoal", "createdBy", "updatedBy",
   "embeddingStatus", prd, brief, "interviewTranscript", "createdAt", "updatedAt")
SELECT f.description, f.type, f.stage, f.plan_stage, f.review_state, f.source, ctx.goal, ctx.uid, ctx.uid,
       'skipped', f.prd, f.brief, f.transcript,
       now() - make_interval(days => f.updated_days_ago), now() - make_interval(days => f.updated_days_ago)
  FROM fixtures f CROSS JOIN ctx
 WHERE NOT EXISTS (SELECT 1 FROM roadmap_opportunities o WHERE o.description = f.description);
