# Pull a number

## Step 1: Pin the definition
- **Done when you have:** The four-line definition of the number (counted, out of, window, excludes), the time zone, and how test and internal users are excluded. Say where each line came from: the user's request, the company's written definition, the user's answer to your question, or your assumption.
- **Chapters, only if you need more depth:** `playbook/metric-definitions.md`

Principle 2. Write the four lines: counted, out of, window, excludes, with the time zone and how test and internal users are excluded.

This is a lookup, so keep it quick. If the request and the company's written definition (a saved metric, the tracking plan) pin the number between them, use them and carry on: the definition goes back with the number in step 6, where the user can correct it.

Ask first, and wait for the answer, only when the request is ambiguous in a way that changes the number by more than rounding:
- no written definition, and more than one reasonable one;
- retention without the day, bounded or unbounded, or what counts as coming back;
- "active" or "users" without the action or the unit (users, accounts, workspaces);
- a written definition that doesn't match what they asked for.

## Step 2: Confirm the source of truth
- **Done when you have:** The tool or table you will pull the number from, any other source that could answer it, and why you chose this one.
- **Chapters, only if you need more depth:** `playbook/unifying-data.md`, `playbook/metric-definitions.md`

Which tool or table owns this number? Payments and paid users usually belong to billing or the backend database. Behaviour belongs to the product analytics tool. If two sources could answer it, say which you are using and why.

## Step 3: Check the data
- **Read for this step:** `modules/data-health-check.md`
- **Cover every one** (done, doesn't apply and why, or couldn't and what you tried): event flowing, properties filled, duplicate firing, identity holding, source of truth
- **Done when you have:** Each check you ran, on which events and over which dates, and what it found. Say whether checks 5 and 6 applied, any check you couldn't run and why, and plainly whether the data is healthy or broken.
- **Chapters, only if you need more depth:** `playbook/sense-checking-numbers.md`, `playbook/data-accuracy-as-a-system.md`

Run checks 1, 2 and 4 of `modules/data-health-check.md` on the events the number depends on, over the period plus a few weeks before. Add checks 5 and 6 when the number is per user or a source of truth exists; otherwise mark them "doesn't apply" with the reason.

## Step 4: Pull the number
- **Done when you have:** The number with its period, and the query or report you ran to get it.

Pull the number with the definition from step 1. If the tool can't run that definition exactly (a setting it won't take, a filter it rejects), tell the user what you can run instead before you hand anything over (principle 10).

## Step 5: Sense-check it
- **Done when you have:** What you checked the number against, the figure it was compared with, and whether it passed. If it failed, what looks off and what you did to verify it.
- **Chapters, only if you need more depth:** `playbook/sense-checking-numbers.md`

Sense-check it against something known: the last period, their own dashboard, their billing system, or a rebuild from rough counts. If it fails, do not hand it over as an answer. Say what looks off and verify it first.

## Step 6: Return the number with its definition and caveats together
- **Done when you have:** That the number went to the user with all five parts: the number and period, the four-line definition, what it was checked against, the caveats, and the query or report.
- **Chapters, only if you need more depth:** `playbook/reading-data.md`

Never the number alone. Format:
- The number, with the period.
- The definition used, in four lines.
- What you checked it against.
- Caveats: small samples, data issues found, assumptions you made.
- The query or report you used, so they can rerun it.
