# Judge a result

## Step 1: Pin what "worked" means
- **Needs the user's answers.** Ask only what they haven't already answered.
- **Done when you have:** The one metric the change should move with its four-line definition, the counter metric that would catch a fake win, the date of the change, and anything else that changed around it. Give the user's answer in their words, or that they told you to go ahead on your proposals.
- **Chapters, only if you need more depth:** `playbook/north-star-metric.md`, `playbook/metric-definitions.md`, `playbook/experimentation.md`

The one metric the change should move, its definition, and the counter metric that catches a fake win (activation for more sign-ups; month 2 and 3 revenue for a new channel). Propose all three and ask the user to confirm them, with the date of the change and what else shipped around it, in one batch. Deciding what counts as a win after seeing the data is how fake wins get called.

## Step 2: Check the data didn't change with the launch
- **Read for this step:** `modules/data-health-check.md`
- **Cover every one** (done, doesn't apply and why, or couldn't and what you tried): event flowing, properties filled, distribution shift, duplicate firing, identity holding, source of truth
- **Done when you have:** The events behind the metric, the checks you ran on them either side of the launch date, and what you found: any event renamed, moved or firing twice, and from which date. Say plainly whether the data is comparable across the launch.
- **Chapters, only if you need more depth:** `playbook/event-verification.md`, `playbook/sense-checking-numbers.md`

Launches often ship tracking changes: an event renamed, moved, or firing twice. Run checks 1, 2 and 4 of `modules/data-health-check.md` on the events behind the metric, either side of the launch date.

## Step 3: List what else could explain the result
- **Needs the user's answers.** Ask only what they haven't already answered.
- **Usual suspects:** read the note in `suspects/` that fits the topic, if one does. Each suspect becomes a hypothesis or is ruled out with the reason.
- **Done when you have:** The numbered explanations other than the change itself, each with the data that would confirm or rule it out, and the user's answer on which they already know to be true or false and what is missing.
- **Chapters, only if you need more depth:** `playbook/correlation-is-not-causation.md`, `playbook/experimentation.md`

Principle 5. Before any significance test, write down everything other than the change that could explain the result, as numbered hypotheses (H1, H2...): another release or campaign at the same time, a holiday or seasonality, a novelty spike, a change in who arrived (mix), a tracking change shipped with the launch, an uneven split between groups, and the usual suspects where the topic has them. Each gets the data that would confirm or rule it out.

Show the list to the user, ask what is missing and which they already know to be true or false, then wait. If they say "go ahead", test them all. Don't ask again what else changed around the launch: they answered that in step 1, and their answer stands. "What is missing" means an explanation the list doesn't cover, not a new round of questions about releases, campaigns or pricing changes.

## Step 4: Check the sample size
- **Done when you have:** The users and conversions in each group, whether each clears principle 7's floor, and for a planned test the sample size it needs. If there isn't the traffic for a proper test, which alternative you suggested and why it is weaker.
- **Chapters, only if you need more depth:** `playbook/experimentation.md`

Enough users and conversions in each group to tell a real difference from noise? Use principle 7's thresholds as a floor. For a planned test, the A/B test calculator at joindatalyze.com/tools/ab-test-calculator gives the sample size needed.

- **No traffic for a proper A/B test:** a before/after on the one metric it should move, a held-back slice of users on the old version, or asking ten users who dropped off. Say which is weaker and why.

## Step 5: Check statistical significance
- **Done when you have:** The primary metric in each group, the difference, the confidence interval or p-value, and what that means in plain words. Say whether it is significant.
- **Chapters, only if you need more depth:** `playbook/experimentation.md`

Check statistical significance on the primary metric. Report the difference, the confidence interval or p-value, and what that means in plain words. Don't call a winner on a non-significant result.

## Step 6: Check for biases
- **Cover every one** (done, doesn't apply and why, or couldn't and what you tried): random split, other changes, novelty spike, control group, correlation alternatives
- **Done when you have:** For each bias check, what you compared and what you found: group sizes and mix against what you'd expect, anything else that changed at the same time, any novelty spike, and whether there is a control group. For a correlation, what users who converted without the action did instead, whether the action still stands out, and the test you proposed.
- **Chapters, only if you need more depth:** `playbook/correlation-is-not-causation.md`, `playbook/experimentation.md`

- Was the split between groups random and even? Compare group sizes and their mix (platform, country, source) against what you'd expect.
- Did anything else change at the same time: another release, a campaign, a price change, a holiday?
- Is it a novelty spike right after launch that fades after the first week or two?
- For a before/after comparison with no control group, say clearly that it is weaker evidence.

- **A correlation the user wants to act on:** first check what users who converted without the action did instead. If other behaviours explain them, it isn't just the action. If the action still stands out, test it: split non-converters at random, push one half to do it, compare. Up means causal, flat means correlation, down means the push itself gets in the way. Suggest talking to three cohorts: did it and converted, didn't and converted, did it and didn't convert.

## Step 7: Normalise and re-check
- **Done when you have:** The rates for both sides over windows of the same length aligned on weekday, how you accounted for seasonality, and whether the result still holds.
- **Chapters, only if you need more depth:** `playbook/reading-data.md`

Compare rates, not raw counts. Use the same length of window on both sides, aligned on weekday, and account for seasonality.

## Step 8: Run rate and mix analysis
- **Read for this step:** `modules/metric-tree-rate-mix.md`
- **Done when you have:** Whether a change in who arrived could explain the result, and if so the rate effect and mix effect with numbers. For a channel or campaign: its branch of the metric tree, its users' activation and revenue at months 1, 2 and 3, the cost per retained paying user, and whether it needs an incrementality test or media mix modelling to settle.
- **Chapters, only if you need more depth:** `playbook/rate-and-mix-analysis.md`, `playbook/incremental-testing.md`, `playbook/media-mix-modelling.md`

Run rate and mix analysis (`modules/metric-tree-rate-mix.md`) if the overall result could come from a change in who arrived rather than in how they behaved.

- **Is a channel or campaign working:** look at the channel's branch of the metric tree and at its users' activation and revenue at months 1, 2 and 3, not just first conversion. Judge it on cost per retained paying user, not cost per signup; the cheapest signups often never activate or pay. Ad platform numbers can't settle this (`suspects/attribution.md`).
- **Does the channel create demand or only intercept it:** that needs an incrementality test. Split markets into two matched groups with several cities or regions on each side, not one against one; switch ads off in one; run at least 4 weeks; confirm nothing still reaches the holdout (retargeting, a national email, WhatsApp, an influencer). Worth running from about 200,000 new website users a month.
- **Channels with no link to track** (influencers, offline, brand): media mix modelling. It needs about ten weeks of weekly data per channel, and spend that varies week to week.

## Step 9: Give a verdict in plain words
- **Read for this step:** `modules/story-output.md`
- **Done when you have:** The verdict (win, no clear effect, loss, or can't tell yet) with the numbers behind it, what would make it conclusive, and the other explanations you ruled out.
- **Chapters, only if you need more depth:** `playbook/correlation-is-not-causation.md`, `playbook/data-storytelling.md`

Close every hypothesis from step 3 first (principle 5): an explanation you couldn't rule out weakens the verdict, so say so.

Give a verdict in plain words: win, no clear effect, loss, or can't tell yet. Say what would make it conclusive (more time, more users, a holdout).
