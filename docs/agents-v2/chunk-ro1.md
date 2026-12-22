# Chunk RO1 — Router on: fix M12-2 and the routed-call findings, then switch on (17 Dec 2026)

> Brief for Claude Code. Source: `MANUAL-TEST-16DEC-MESH1-MESH2-RESULTS.md` (M12-2 to M12-10). Read `CONTEXT.md`, `MODEL-MESH-PLAN.md`, `CHUNK-MESH1-NOTES.md`, `CHUNK-MESH2-NOTES.md`, `MESH1-KEY-DAY.md`, `CHUNK-MESH3-NOTES.md`, `CHUNK-MESH3FX-NOTES.md`, then this file.
> **Where:** own worktree from up-to-date master, branch `fix/agents-v2-ro1`, own database and ports, off Docker. Tag commits `[RO1]`.
> **This session owns `ally-be/src/llm/`, the router, `model_calls` and `ally-ai/app/core/llm/` while it runs.** MESH4 runs beside you and won't touch them; tell Shehbaz if you need to touch MESH4's files.
> **Rule for every fix:** fix the decision that caused it, then add the check that stops the same *kind* of bug coming back. No per-model special cases.

## 1. The outcome

Every Good Bots job can go through OpenRouter at Strict and Standard and work as well as today's direct path: answers come back, crisis is caught on every route without relying on the fallback, every call is priced in the books, Strict really is served by zero-retention providers, and crisis jobs can't be switched onto OpenRouter by accident. Then it is switched on, locally first, job by job, following Key day.

## 2. The causes, in order

### A. M12-2 (High, blocker): routed answering fails with 400
Error body, every routed `whatsapp-agent-step` (providers OpenAI ×113, Azure ×13):
`Invalid schema for response_format 'emit_result': In context=(), 'additionalProperties' is required to be supplied and to be false.` (`invalid_json_schema`)

- **Cause to confirm:** the OpenRouter path sends the job's JSON schema in **strict** structured-output mode, and our schemas don't meet strict mode's rules (every object must have `additionalProperties: false`, and every property must be listed in `required`; optional fields become nullable instead). The direct path either doesn't send strict mode or sends the schema another way, which is why it works there.
- **Fix at the cause:** one function that turns any job schema into a strict-valid one (recursively: `additionalProperties: false` on every object, all properties required, optional ones made nullable, unsupported keywords removed), used by **every** path that sends a response format, direct and routed. Don't hand-edit `emit_result` alone.
- **Guard:** a test that walks every schema in the AI task registry through the function and validates the result against strict mode's rules. A new job with a bad schema fails CI, not production.
- Check the parsed results still validate against the original (non-strict) schema, so nulls for optional fields don't break callers.

### B. Routed crisis-describe failing (High)
At Strict, 135 of 226 crisis-describe calls failed and 216 fell back. Crisis was caught only because of `crisis_direct_fallback`. Find whether it's the same schema cause (A) or another (timeouts, a model refused, provider filter). Fix it at its cause. **The fallback stays**, but the bench's crisis row must pass on each route **without** it: count fallbacks as a fail in the bench's crisis recall.

### C. M12-3 (High): crisis and safety jobs can be switched Through OpenRouter
The Model map shows an enabled switch on crisis/safety rows. Make it impossible in the server first (a crisis job can't be routed unless the safety catalogue says it may be and its crisis suite passed on that route), then show "Always direct" with no switch in the admin view. Use MESH3-FX's safety catalogue as the one list.

### D. M12-6 (Medium): provider pinning that works, and the app name
Strict sends `zdr: true, data_collection: deny` yet was served by OpenAI. Find out what OpenRouter actually honours (provider `only` / `order` / `allow_fallbacks: false`, or the ZDR endpoint filter) and pin Strict to providers that are zero-retention for that model; if a model has none, Strict refuses it (the model check already has the idea). Send `X-Title` and `HTTP-Referer` on every call. **Guard:** the call log records the serving provider; a check (in the hourly router check) alerts if a Strict call was served by a provider outside the Strict list.

### E. M12-9 and M12-10 (Medium): routed calls cost $0, and the bench estimate is 3× off
- Price routed calls from OpenRouter's own usage figures in the response (cost and tokens), stored in `model_calls` like every other call. An unpriced call stays an alert, never a silent $0.
- The bench's estimate and the real cost must come from the same per-call price; the estimate counts the fallback calls too.

### F. M12-4, M12-5 (Medium, Low): Live and the bench's records
Bench calls carry the run id (not per-route ids) and are left out of Live and the hourly "job failing" alert; cancelled hedge losers aren't failures; one row per job **and** route.

### G. M12-8 (Docs): one switch
The router needs both ally-be's `MODEL_ROUTER_ENABLED` and ally-ai's `MODEL_ROUTER__ENABLED`. Make ally-ai read the decision from ally-be's ticket (one switch), or, if that's not possible now, document both in `MESH1-KEY-DAY.md` and make the admin screen say when they disagree.

### H. For MESH4: the part on each call
Add the leading recipe part to each `model_calls` row (nullable; `whatsapp-agent-step` calls get the part that led the turn), so cost can be split by part. Tell the MESH4 session the column name when it's merged. (A migration: pause point.)

## 3. Switch on (after A–G are done and tested)

Follow `MESH1-KEY-DAY.md`, on **your own local stack first**:
1. Ask Shehbaz to top up the OpenRouter key (at least $5). Never print the key.
2. Run the bench: crisis set first, routes Today, Strict, Standard. **Show the cost first; stop if over $1.** Crisis must reach 100% on every route **without the fallback**, in every language.
3. Then answering and building sets. An OpenRouter route within a couple of points of Today is fine.
4. Switch jobs on one at a time in the Model map, building jobs first, then `whatsapp-agent-step` on MT bots. Crisis jobs stay direct. Watch Live after each.
5. With the router on, run the four checks MESH3 couldn't: a part's own model in a live reply; a safety-model change through the guarded path (staff); Apply and rollback on a live MT bot; answers after a 3-large re-read.
6. Write the results as a table in the notes.

**Not your step:** turning the router on in staging or production. Prepare a short Key day checklist for Shehbaz (what to set, in what order, what to watch, how to switch off) and stop. The plan also needs CM1 deployed and Stop 2 approved before production; say whether anything in RO1 affects them.

## 4. Pause for Shehbaz only before

- the top-up, and any bench run over $1;
- any migration (H);
- switching a job on with the router, even locally (tell him which, then carry on unless he says no);
- anything that changes crisis wording, crisis models or the crisis fallback.

Carry on with the next cause while you wait.

## 5. Never relaxed

- Crisis replies go out at every limit and every outage. The direct crisis fallback is never removed.
- Crisis jobs are never routed by a switch in the admin; only by the safety catalogue plus a passing suite.
- Keys are never shown, logged or sent to a model.
- No conversation text in any log line you add.

## 6. Done when

- [ ] A–H fixed, one commit per cause, each with its guard (strict-schema test over the whole registry, crisis-routing refusal test, provider check, unpriced-call alert, bench/Live filters)
- [ ] Bench: crisis 100% on Today, Strict and Standard without the fallback, every language; answering within a couple of points of Today; no 400s; every routed call priced; Strict served only by zero-retention providers
- [ ] The four MESH3 router-on checks done
- [ ] Crisis suite and RX1 risk set 3 of 3, every language, router off and on
- [ ] `CHUNK-RO1-NOTES.md`, `FIXES-RO1.md` (one row per M12 finding), the production Key day checklist, `MESH1-KEY-DAY.md` updated; PR opened with `gh`, CI green. **Never merge.**
