# Skill experiments (auto-improve)

Auto-improve takes one System Skill — a `prompts` row — and keeps trying to make its outputs better,
on real traffic, against a rubric an admin wrote. It is off for every skill until an admin turns it
on, and it can only run on skills whose call site reports what they produced ("connected" skills).

Code: `src/skill-experiment/`. Tables: [DATA_SCHEMA.md §3.18](../DATA_SCHEMA.md). Admin UI:
Skills Store → **Experiments** tab (ally-web).

## The loop

```
off ──start──▶ baseline ──enough outputs judged──▶ testing ──target reached / budget spent──▶ paused
                                                    ▲   │                                         │
                                                    └───┘ challenger wins or loses → next draft   │
                                                                                     resume ◀─────┘
```

1. **Baseline.** The skill's text is snapshotted as the run's _Original_ and serves 100% of traffic.
   Every output is judged. Once `minSamplesPerVariant` outputs are judged, the run learns the output
   shape (JSON with these keys, or text) and either pauses — the original already meets the target —
   or asks the designer for the first challenger.
2. **Testing.** The champion serves `100 − challengerTrafficPercent`% and one challenger the rest.
   When both have `minSamplesPerVariant` judged outputs the challenger **wins** if it leads by at
   least `minImprovement` points _and_ the gap is significant (one-sided Welch z ≥ 1.645); it
   **loses** if it is significantly worse, or has had twice the sample without winning. A winner
   becomes the champion and the loser is retired; either way the designer drafts the next
   challenger from the current champion.
3. **Paused.** The loop stops when the champion's mean reaches `targetScore`, the run has used
   `maxVariants`, `maxConsecutiveLosses` challengers lose in a row, or the designer fails three
   rounds running. **The champion then serves 100% of traffic** until an admin acts.
4. **Admin actions.** _Apply_ writes the champion to the skill as a new Skills Store version and
   turns the experiment off. _Resume_ continues with a fresh variant budget. _Turn off_ sends
   every request back to the skill's own text at once.

The engine ticks on the shared 5-minute scheduler bucket, but runs in the background under its own
advisory lock (`SkillExperimentEngineService.kick`) — a tick makes many LLM calls, and the bucket
runs its tasks one after another. `SKILL_EXPERIMENTS_SCHEDULE=off` freezes every loop: experiments
keep serving their current split, but nothing is judged or drafted.

That lock does not cover the weekly feedback job ([below](#user-feedback-debrief-improvements)),
which can put its own challenger in the slot at any moment. So each engine write to the slot names
what it expects there: a launch goes only into an empty slot, and a promotion or retirement applies
only while the slot still holds the challenger the tick judged. The check is part of the `UPDATE`
itself (`SkillExperimentStateService.guardedUpdate`), not a read before it. When it fails, the job's
challenger keeps running. A draft that lost the slot is retired without serving, with a
`variant_rejected` event. A verdict on a challenger the job already replaced is dropped, and the new
challenger collects its own sample.

## Guardrails

- **The runtime contract is locked.** Every placeholder token in the original — `{name}`,
  `{{ name }}`, `<name>`, character for character — must survive in a draft, and no new one may
  appear (`util/placeholder-lock.util.ts`). A template with no lone `{` / `}` may not gain one,
  because the Python runtimes fill templates with `str.format`. A draft that fails is retried with
  the errors fed back, then stored as `rejected` and **never served**.
- **The output shape is locked.** If ≥ 80% of the original's outputs were JSON objects, a
  challenger output must be a JSON object with every key they all shared. One that is not — or a
  call that failed outright — scores 0 without a judge call.
- **Bad drafts are pulled early.** A challenger is retired before its full sample if 3+ outputs
  (> 20%) failed or broke the shape, or it trails the champion by 15+ points after a third of the
  sample.
- **A failing challenger never costs a user their result.** Both pilot call sites retry once on the
  skill's own text when the challenger arm throws; the failure is still recorded against the
  challenger.
- **The judge is blind.** It sees the rubric, the input, the output and the _original_ instructions
  — never which variant produced the output, and never the variant's text, so a challenger that
  lowered its own bar is still graded against the original job.
- **An admin's edit wins.** If the skill text changes in Skills Store while a run is live, the
  next tick restarts the run from the new text.
- **The rubric and judge are fixed for a run.** Changing either is refused while a run is live,
  because scores from a different rubric or judge are not comparable.
- **Nothing on the request path can fail.** `SkillExperimentRouterService.assign` returns null
  (serve the skill as usual) on any error and reads a 30-second snapshot, not the database;
  `record` never rejects. Recording stops while 500+ outputs wait for the judge.

## The judge and the designer

Both are Skills Store, editable in the admin like any other: `skill_experiment_judge` and
`skill_experiment_designer` (`src/prompts/skill_experiment/`). Their data arrives as a separate
JSON message, so the files have no placeholders. Both are AI-task-registry rows
(`skill-experiment-judge` with `neverFallback`, `skill-experiment-designer`) and meter to
`llm_usage` with `metadata.experimentId`. The judge scores each criterion 1–5; the overall score is
the weighted mean mapped to 0–100.

## User feedback (Debrief improvements)

Debrief skills can also be improved using direct learner feedback. When a learner rates a debrief (thumbs up/down) via the learner app, the rating is translated into a score (100 for positive, 0 for negative) and stored in `skill_experiment_observations`.

Only the learner who ran the session can rate it: `POST /v1/scenario-sessions/:sessionId/debrief-feedback` returns 404 for a session outside the caller's tenant and 403 for anyone else's session. A session takes one rating, so letting a supervisor or peer rate first would judge the experiment on someone else's opinion and take the learner's one rating. Supervisors viewing a debrief read-only never see the rating control.

The debrief posts twice: the rating the moment a thumb is tapped, then the optional comment with the same rating. The second post updates the session's row instead of creating one: a non-blank comment (trimmed) is saved, and the rating is ignored, because the first rating has already judged the observation and the UI locks the thumbs after it. The observation is therefore judged once, by the first rating. A post with no comment on an already-rated session returns the stored row unchanged.

A weekly job (`SkillExperimentChallengerJobService`) aggregates this feedback and generates a new challenger prompt using the `skill_experiment_challenger_generator` system skill. This allows the debrief quality to improve recursively based on real user sentiment, handled automatically by the same engine that manages standard AI-judged experiments.

Its draft goes through the designer's `validateDraft`: the placeholder lock against the original text, and the length bounds against the champion. A draft that fails is retried once, with the errors appended to the user message (as the designer's `previousAttemptErrors` are), never to the Skills Store text, so the prompt's variables stay `championPrompt`, `feedback` and `rubric`. If the retry fails too, nothing is saved, the current challenger keeps running, and a `variant_rejected` event records the errors on the experiment. The next chance is the following week's run.

Each experiment runs on its own: if anything throws for one, it gets an `error` event with the message and the job moves on to the next experiment. That event does not set the experiment's `lastError`, which belongs to the engine's 5-minute tick and is cleared by its next run. The model call comes before anything is saved, so when it throws, the experiment keeps its current challenger. A thrown call is not retried; the experiment tries again the following week.

The swap itself is one transaction: retire the current challenger, save the new one, point the experiment at it. If any step fails, all three roll back, so an experiment never points at a retired challenger. The draft was written against the experiment as the job read it before the model call, and the engine may have moved it since. So the transaction first re-reads the experiment under a row lock. If its run, status or best version changed, the draft is discarded and a `variant_rejected` event says why. Without that check, a challenger the engine had just promoted would be retired while it was the best version. A challenger that changed is fine: the feedback draft replaces whichever one is current. Events and the router cache refresh happen only after the commit.

## Data

`skill_experiment_observations` stores each judged execution's **raw input and output** — for the
debrief that is the roleplay transcript and the debrief itself — and is kept indefinitely (a product
decision). `tenantId` is stamped on every row. Reading experiments needs
`view:admin:skill-experiments`, which the migration grants only to roles that already hold
`edit:admin:prompts`: observations span every tenant, so multi-tenant admins (who can view prompts)
do not get it.

## Connected skills

| Skill (`promptCode`)                               | Runtime | Call site                                                       |
| -------------------------------------------------- | ------- | --------------------------------------------------------------- |
| `track_quiz_open_ended_grading_user`               | ally-be | `TrackQuizLlmGraderService.gradeOpenEndedAnswer`                |
| `ally_ai_scenario_scenario_evaluation`             | ally-ai | `AiService.getScenarioSessionEvaluation` (`needMemory = false`) |
| `ally_ai_scenario_scenario_evaluation_with_memory` | ally-ai | the same, `needMemory = true`                                   |

### Connecting another skill

1. At the call site, ask the router which text to run, and report what happened:

   ```ts
   const arm = await this.skillExperiments.assign(PROMPT_CODE); // null = no experiment
   try {
     const text =
       arm?.content ??
       (await this.promptSharedService.getPromptByCode(PROMPT_CODE));
     const output = await runTheSkill(text, variables);
     void this.skillExperiments.record(arm, {
       input: variables,
       output,
       tenantId,
     });
     return output;
   } catch (error) {
     void this.skillExperiments.record(arm, {
       input: variables,
       error: String(error),
       tenantId,
     });
     if (arm && !arm.isOriginal) return runTheSkill(await ownText(), variables); // never cost the user
     throw error;
   }
   ```

   `input` is what the judge reads as "the data the skill ran on" — pass the variables or the
   request payload, flattened to strings where you can. For an ally-ai skill, send `arm.content`
   in the request's `prompts` map under the **full prompt code** (see `AiService.experimentPromptEntry`).

2. Add the code to `CONNECTED_SKILLS` in `constants/skill-experiment.constants.ts` with a one-line
   output description and a starting rubric.
3. Import `SkillExperimentModule` in the call site's module and add a test for the arm, record and
   fallback paths (see `track-quiz-llm-grader.service.spec.ts`).

Skills in the live voice agent (ally-ai-learn) are not connectable this way yet: their text ships
once per session in the room metadata, and their "output" is a whole conversation.

## ally-ai override keys

`AiService.getPromptOverrides` sends every ally-ai prompt's live text under its full code
(`ally_ai_<dir>_<file>`), which is how ally-ai looks prompts up, plus the legacy slash-mapped
key for older builds. So any Skills Store version of an ally-ai skill — an experiment's applied
winner included — reaches ally-ai. Apply goes through the one write path: it is refused if the
skill was edited after the experiment started.
