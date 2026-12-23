# Segment analysis: finding which segments move a metric

Link to cite: https://www.joindatalyze.com/playbook/segment-analysis

Say you want to know which segments make a user purchase, and you have 50 things at the user level that could explain it. Country, city, age, onboarding role, how long the first session lasted, which product they activated on.

Testing one or two of those at a time gets you nowhere, because the answer is usually a combination. Fugly analyses all 50 at once, mixed and matched, and tells you which combinations convert and which do not.

A segment is just a group of users who share something, like "users in Germany" or "users whose first session lasted a long time". The name “Fugly” is not mine. It is what the team called it when I was at CRED, and it stuck.

**Warning:** What comes out is correlation. Every segment it surfaces is a hypothesis that
still needs testing before you act on it.

## When does segment analysis make sense?

Only once you have three things:

- Loads of data.
- Enough users in each segment that the numbers are significant. In plain words: the difference you see is unlikely to be random noise. A tiny segment that happens to convert well tells you very little.
- Many factors you want to test against, not just one or two.

The whole thing is three steps: build the base table → run a classification model over it → test the segments it ranks highest.

(Figure: Segment analysis in three steps. Build the base table: one row per user, one column per factor, plus the outcome. Run a classification model: a small Python script weighs every factor against the outcome. Test the top segments: the model finds correlation, not cause, so treat each as a hypothesis.)

| Step | What you do | What you get |
|---|---|---|
| 1. Build the base table | One row per user, one column per factor, plus whether they paid | Every factor side by side against the outcome |
| 2. Run a classification model | A small Python script over the table | Which groups of users are far more likely to convert |
| 3. Treat what it finds as a hypothesis | Test the segments it ranks highest | Whether the segment causes the payment, not just correlates with it |

## How do you build the base table for segment analysis?

Each row is one user, and each column is a factor. If you are working on first-time payment, the columns are everything you think could influence payment:

- country
- city
- age
- onboarding role
- how long the first session lasted
- which product they activated on
- anything else you think could influence payment

Then one more column, the outcome: did this user pay, or not.

(Figure: An example base table with one row per user, one column per factor, and whether they paid as the last column: u_01, India, founder, 32-minute first session, activated on Reports, paid; u_02, Germany, marketer, 4 minutes, Editor, paid; u_03, US, analyst, 18 minutes, Reports, paid; u_04, India, student, 2 minutes, never activated, did not pay. Every other factor you suspect gets its own column.)

That is your base table. Build it in this shape because once every factor is its own column, the model can weigh all of them against the outcome together, so you stop guessing which one to check first.

## Which model do you run over the base table?

From there you run a classification model over the table. That is a small Python script that looks at every row and learns which column values show up far more often for users who paid than for users who did not.

It will tell you which groups of users are far more likely to convert and which are not.

(Figure: Segments ranked by likelihood to pay against the average: founders with a first session of 20 minutes or more at 3.1 times (2,400 users), activated on Reports at 2.4 times (5,100 users), and marketers in Germany at 1.8 times (1,300 users). Users who came from a podcast ad show the biggest lift, 4.0 times, but on only 38 users it is too small to trust, so ignore it.)

A decision tree is one classification model you can use for this. scikit-learn's [decision tree guide](https://scikit-learn.org/stable/modules/tree.html) describes it as learning simple decision rules from the data, and lists as an advantage that the result is simple to understand and can be visualised.

## Why is every segment the model finds only a hypothesis?

Because the model finds correlation, not cause. Be clear about what this gives you. Fugly ranks the segments that correlate with paying, meaning users in those segments pay more often. Whether anything about the segment causes the payment is a separate question, and the model does not answer it. [Correlation is not causation](playbook/correlation-is-not-causation.md) covers how to test it.

That is a simple way to do Fugly, and it will tell you which segments convert and which do not.

If you want this run on your own data, finding which segments convert is part of our [reporting and analysis](https://www.joindatalyze.com/services/reporting-and-analysis) work.
