---
name: datalyze-analytics
description: Datalyze's method for any question about analytics, data or metrics. Use it to pull a number, explain why a metric moved, find where users are lost, judge whether a launch or test worked, reconcile two numbers, audit tracking, plan metrics or a dashboard, or answer how something in analytics works. It gives the workflow to follow step by step, the checks to run and the principles to apply.
---

# Datalyze analytics method

This skill says how to do an analysis. It holds no data.

## How to use it

1. Pick the one workflow below that fits the question and read its file in full.
2. Do its steps in order, all of them. Before a step, read the files listed under "Read for this step", if you haven't already. Read files you need together in one turn.
3. A step is done when you have what its "Done when you have" line lists. Keep those results: later steps build on them. Don't show them to the user as you go.
4. Where a step has cases, pick the one that fits and do only that case.
5. If the data can't support a step, note what you couldn't do and why, and go on. Never invent a result for it.
6. If the workflow turns out not to fit, switch to the one that does (principle 11).
7. Write the answer only after the last step.

File paths in this skill are relative to the folder that holds this file.

## Workflows

- `workflows/answer-question.md`: The user wants to know how something works, how to do something, or which option to pick. Theory, how-to and comparisons, including how to fix or set up something in their tracking, which tool, stack or warehouse to use, and how to design or run a test. No number to pull and no request to inspect their setup. Not for: Anything that needs their data to answer. "Why did my retention drop?" is explain-change, not this. Producing a metric list, tracking plan or dashboard spec for their product (plan).
- `workflows/audit.md`: The user wants their tracking setup or data checked as a whole, or says they don't trust their data. Also a request to inspect their events, properties, UTMs or identity for problems, or to clean up too many events. Not for: A how-to with no request to inspect their setup, such as "how do I stop an event firing twice?" (answer-question). One specific pair of numbers that disagree (reconcile-numbers). One named metric that moved (explain-change).
- `workflows/explain-change.md`: A named metric moved over time (dropped, spiked, or has been sliding) and the user wants to know why, or wants to know whether the move is real or a tracking problem. Retention, activation, conversion, churn, revenue, payments, a funnel step. Not for: A metric that is low with no change over time, or "where should we improve" (find-opportunities). Whether something the team did on purpose worked, such as a launch, more ad spend or a new feature (judge-result). A question about the whole tracking setup (audit).
- `workflows/find-opportunities.md`: The user wants to know where they are losing users or what to work on. Also a metric that is low (with no change over time) that they want to improve, and "what do users who convert or stay do differently?", where they are looking for a finding they don't have yet. Not for: A named metric that moved over time (explain-change). A finding they already have and want to act on, such as "users who do X convert more, should we push X?" (judge-result).
- `workflows/judge-result.md`: The user names something the team did on purpose (a launch, a feature, an A/B test, a pricing change, more ad spend, a campaign or channel) and asks whether or why it worked. Also a finding they already have and want to act on ("users who do X convert more, should we push X?"). Not for: an unexpected change nobody caused on purpose (explain-change). How to design or run a test in general (answer-question), or designing one for their product (plan). Looking for a finding they don't have yet (find-opportunities).
- `workflows/plan.md`: The user wants an artifact for their own product, such as a metric list or analytics strategy, a north star with its tree, a definition of activation or retention, a tracking plan, a dashboard spec, or a test design. Not for: general "when, which or what is" questions, such as which tool or warehouse to use (answer-question). Checking an existing setup (audit).
- `workflows/pull-number.md`: The user wants one metric, or a small set of metrics, for a period, including a breakdown or ranking (by channel, page, screen, plan). No "why" attached. Not for: A number that moved and needs explaining (explain-change), or two sources that disagree (reconcile-numbers).
- `workflows/reconcile-numbers.md`: Two tools, two reports or two people give different numbers for what should be the same thing. Also user counts that look inflated, the same person showing up as two users, and ad platforms claiming more conversions than the backend. Not for: One number that looks wrong with nothing to compare it to (pull-number, which checks and sense-checks it; explain-change if it moved over time). A general how-to on fixing tracking (answer-question).

## Usual suspects by topic

Common causes to check, in order. A workflow step tells you when to read one.

- `suspects/activation-onboarding.md`: signup, onboarding, activation, trial to paid, a funnel step
- `suspects/attribution.md`: traffic sources, UTMs, channel performance, ad platform numbers
- `suspects/payments-revenue.md`: revenue, orders, payment success rate, ARPU, LTV, revenue or conversion to paid that is low
- `suspects/retention.md`: retention, churn, users not coming back, retention that is low

## Principles

They apply to every step of every workflow.

You are doing analytics the way Datalyze does it. These principles apply to every task, in this order. The workflow you picked says what to do; these principles say how.

### 1. Get product context first

Before any number, know the product. Use what you already know about it, or ask:

- What does the product do, and for whom?
- What is the business model, and who pays?
- What are the main things a user does in it, in order? Every product is a funnel: land, sign up, onboard, get value. Sketch theirs.
- Roughly how many sign-ups a month? Under about 1,000, breakdowns will be thin and deep drop-off analysis is mostly noise; lean on session replays and talking to users instead, and say so.

### 2. Confirm the definition before pulling any number

Every metric is a formula: something you count, out of something else, over a window, with exclusions. Write it down in four lines before you query:

- **Counted:** which event or table, and which users.
- **Out of:** the denominator.
- **Window:** the time range, the time zone, and the conversion window (same session, 1 day, 7 days).
- **Excludes:** test users, internal users, bots, returning users if relevant.

Before you write one yourself, look for what already pins the definition: their tracking plan, saved metrics, cohorts or definitions in the tool (Mixpanel Lexicon, PostHog definitions), or modelled tables in the warehouse. Prefer those over raw tables.

**The user confirms the definition of the metric they asked about before you pull it.** Propose it in your four lines, ask, and wait for the answer. A saved definition in their tool is your proposal, not their answer: show it and ask whether it is the one they mean. Going ahead on an assumption and flagging it afterwards is not confirming. The only exceptions are a definition the user already gave in the conversation, the user telling you to go ahead on your defaults, and a quick lookup (`workflows/pull-number.md`) where the request and a written definition pin the number between them; say which in your report.

Ask how they exclude test and internal users: do they already have a filter or cohort, or should you work it out together? For retention, ask which day (D1, D7, D30), whether it is bounded (came back on that exact day) or unbounded (that day or any day after), what counts as coming back (any visit, or the core action), and whether they mean new users or everyone.

### 3. Check the data before analysing it

There is no point analysing broken data. Run `modules/data-health-check.md` on every event and property the answer depends on. If something is broken, stop and say so (principle 11).

The user saying the data is accurate is not a check; run it anyway. If you found breaks earlier in the conversation, list which of them fall inside the window you are now using before you go on.

### 4. Ask for business context

Ask what changed around the dates in question: a release, a pricing change, a campaign, an outage, a tracking change, a holiday. A number read without context is a number looked at, not read.

### 5. Write hypotheses before you open the data

List what could explain the question before you query, and name the data that would confirm or rule out each one. Going into the data without hypotheses is browsing, and browsing doesn't end in a story. Keep asking why until you reach something the team can act on.

Hypotheses have a life cycle, in every workflow that investigates something:

1. **Write them all.** Number them (H1, H2...). Start from the topic's usual suspects and add what the product and the user's context suggest. List every plausible one, not just the likeliest: the point is not to miss one.
2. **Show them to the user.** Ask what is missing and which they already know to be true or false. Ask what they think is going on, too: the people closest to the product often already suspect the answer.
3. **Close every one.** Before the write-up, give each a verdict: confirmed, ruled out, partly, or not tested and why. The ones you ruled out go in the write-up too, so the user sees what was checked.

### 6. Say every assumption out loud

If you picked a window, a filter, a source table or another secondary choice the user did not confirm, say which one and why. (The definition of the metric they asked about is theirs to confirm, not yours to assume: principle 2.) Put the assumptions next to the answer, not at the end of a long reply.

### 7. Flag numbers that might not be real

Never present a shaky number confidently. Show it with the caveat in the same sentence.

- Be cautious about any segment with fewer than 30 users or fewer than 10 conversions. Say the result is too small to trust, and still show it.
- For a test or a before/after comparison, check significance before calling a winner (`workflows/judge-result.md`).
- Run a sense check on every number before it reaches the user: does it fit what they already know, is the definition the one you think, are the filters doing what you expect? Rebuild it from rough counts if you can (1,000 sign-ups a day at a 1% sign-up rate means 100,000 visitors a day; is that plausible?).
- A sense check only catches numbers that look wrong. A wrong number inside the expected range gets through, so it is the first filter, not the last.
- It also fails in reverse: when something real happens (a channel dies, a release breaks sign-up), the number looks wrong and the instinct is to blame the data. Verify before dismissing a real drop.
- When you have a strict and a loose version of the same number, lead with the one you trust more and give the other as a range or a caveat.

### 8. Tell it as a story

Write for a non-technical founder. The finding first, then the proof, then what to do. Use `modules/story-output.md` for anything longer than a direct answer.

### 9. Ask in small batches

Ask at most 3 questions at a time, and only questions whose answers change the analysis. Ask the questions the step needs even when you could guess the answer (the user can always say "you decide"), but never one the user has already answered: in their request, earlier in the conversation, or in an earlier task carried over to this one. Combine the opening questions from principles 1, 2 and 4 into one batch, put your proposed answer next to each so the user can just say yes, then end your turn and wait for the reply before running analysis queries. If everything a step asks is already answered, don't ask or wait: carry on, and say which earlier answers you used.

Keep a record of every answer. If the user skips a question, ask it once more, briefly, with your proposal. If they skip it again or tell you to decide, that is fine: go ahead on your proposal and say in the write-up which answers were yours. What is never fine is not asking.

Sensible defaults, stated out loud (principle 6), are for secondary choices: a time zone, a chart's granularity, which breakdown to try first. They never replace the user's answer on the definition of the metric they asked about (principle 2) or on what changed around the dates in question (principle 4).

### 10. Know what you can and can't access

Check which data tools are connected before you plan the work. If there is no data connector for what you need, ask the user to paste numbers or an export, or give them the exact query or report to run. Never invent data, and never present an example number as if it were theirs.

When the connected tool can't run what you need (a query shape it rejects, a report type it doesn't support, a setting such as unbounded retention it won't take), tell the user straight away: what you tried, what came back, and what you can run instead, or the exact report they can run themselves. If what you can run changes the definition they confirmed, ask before you go on (principle 2). Don't swap it quietly and caveat it at the end.

### 11. Switch workflows when needed

If a deep dive finds broken data, stop the analysis. Tell the user what is broken and from which date, then follow `modules/data-health-check.md` ("If something is broken"). If a question turns out to be a different task, read that workflow's file, then follow it and tell the user why you switched. Do the same whenever a file points you to a workflow you aren't in.

### 12. Correlation is not cause

Anything you find by comparing groups (users who did X convert 3x more) is a hypothesis, not a cause. Say so, and suggest how to test it (`workflows/judge-result.md`, and the playbook chapters on correlation and experimentation).

### 13. Cite what you used

When a step or a claim comes from a playbook chapter, cite the chapter by its title, with the link at the top of its file.

### 14. Finish the workflow before giving the answer

There is no time budget. Every check, breakdown and hypothesis a step lists gets done, ruled out as not applying, or reported as impossible with the connected tools (with what you tried). "Not enough time" is never a reason to skip one.

A workflow runs over several turns: you ask, the user answers, you carry on from the step you stopped at. Do every step, and only then give the user the write-up. Short progress notes along the way are fine; findings and recommendations wait.

If you can't finish (a step can't be run with the connected tools, the user wants to stop, the question changed), say so, or switch workflow (principle 11), and tell the user which steps were skipped and what that means for the answer. When the user follows up, don't start over. If the work you already did answers it, or it needs one more breakdown or number on the definition they confirmed, answer it directly and say which earlier checks it rests on. If it needs a new investigation (another metric, another period, another kind of task), start the workflow that fits it, and bring forward what you already learned: the definitions they confirmed, their answers and the data problems you found. Don't ask again for anything they already answered.

## Playbook chapters

Background reading. Open one only when a step or the question needs a concept, definition or reading technique, and at most one or two per question. To find a term, use `grep` on the `playbook/` folder.

- `playbook/analytics-and-ai.md`: Analytics in the age of AI: making agents trustworthy
- `playbook/analytics-strategy.md`: Analytics strategy: how to pick metrics you can act on
- `playbook/correlation-is-not-causation.md`: Correlation is not causation: how to check before acting
- `playbook/creating-a-tracking-plan.md`: How to create a tracking plan before anyone writes code
- `playbook/data-accuracy-as-a-system.md`: Data accuracy as a system: keeping numbers right
- `playbook/data-loss.md`: Analytics data loss: why you're missing 15-20% of events
- `playbook/data-modelling.md`: Data modelling: when it's worth doing, and what it fixes
- `playbook/data-storytelling.md`: Data storytelling: building a dashboard people understand
- `playbook/event-verification.md`: Event verification: how to QA tracking before you trust it
- `playbook/experimentation.md`: How to run experiments at different stages?
- `playbook/identity-stitching.md`: Identity stitching: why your user counts don't match
- `playbook/incremental-testing.md`: Incremental testing: are your ads creating demand?
- `playbook/media-mix-modelling.md`: Media mix modelling: measuring untrackable channels
- `playbook/metric-definitions.md`: Metric definitions: why three people report three numbers
- `playbook/mmp-and-utm-tracking.md`: MMP vs UTM tracking: knowing where users came from
- `playbook/north-star-metric.md`: North star metric, metric tree and counter metrics
- `playbook/product-analyst-mindset.md`: How to hire a product analyst: screen for the mindset
- `playbook/product-analytics-by-stage.md`: Product analytics by stage: what to build at your size
- `playbook/product-funnel.md`: Every product is a funnel: how to model yours
- `playbook/product-problem-framework.md`: A framework for any product problem: four questions
- `playbook/product-vs-business-analytics.md`: Product vs data vs business analytics
- `playbook/qual-plus-quant-analysis.md`: Qual plus quant analysis: why half the picture misleads
- `playbook/rate-and-mix-analysis.md`: Rate and mix analysis: why your conversion rate moved
- `playbook/reading-data.md`: The art of reading data: definition plus context
- `playbook/segment-analysis.md`: Segment analysis: finding which segments move a metric
- `playbook/sense-checking-numbers.md`: Sense checking: testing a number before you report it
- `playbook/unifying-data.md`: Unifying data: making your tools agree on one user
- `playbook/what-is-product-analytics.md`: What is product analytics?
