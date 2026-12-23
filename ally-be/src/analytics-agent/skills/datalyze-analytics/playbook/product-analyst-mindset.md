# How to hire a product analyst: screen for the mindset

Link to cite: https://www.joindatalyze.com/playbook/product-analyst-mindset

Founders keep asking me the same question. They want to hire a product analyst, and they want to know how to tell a good one from a bad one.

The reason it's hard is that a product analyst looks a lot like the other two analytics roles on paper. Same tools, same SQL, often the same job titles. But a good product analyst thinks very differently from someone with a business analytics or a data analytics mindset. I've written about the three roles separately in [Product vs data vs business analytics](playbook/product-vs-business-analytics.md). In my experience product is the toughest of the three.

## What separates a good product analyst from a bad one?

Understanding how users move through the product. Past the SQL and the Python, that's what it comes down to. I call these paths flows: sign up, set up, invite a teammate, come back next week. There are so many different flows a user could take.

Someone hands you a problem statement. You have to condense all of those flows into one specific question, or one metric, that will actually get you the answer.

(Figure: Four flows, sign up, set up, invite a teammate and come back next week, all feed into one question: do you understand how users move through the product?)

That sounds easier than it is. It mostly comes with experience, from working as a product analyst long enough to know: this is the flow, so this is the metric we look at here. Different flow, and a different set of metrics makes more sense.

Here's what that looks like on two example problems.

## How does a product analyst investigate a retention drop?

If someone tells me retention has gone down, here's roughly how I go at it.

First I ask what retention means here. Day 7, day 30, monthly? Bounded or unbounded?

**Note:** Bounded means the user came back on that exact day. Unbounded means they came
back on that day or any day after. A lot of retention conversations go nowhere
because two people in the room mean different things by the word.

(Figure: A user signs up on day 0 and comes back on day 9. On bounded day 7 retention they are not retained, because it counts only a return on day 7 itself; on unbounded day 7 retention they are retained, because it counts a return on day 7 or any day after.)

Then I split the drop. Are new users retaining worse, or are existing users leaving? Those are two different problems with two different fixes, and the overall number hides which one you have.

If it's new users, I go back to the flows. I take a look at what the users who stuck around did in their first session, and what the ones who left did instead. Compare the two groups on the actions they took, the channel they came from, the platform they were on. The difference between the two groups is where the answer usually sits.

If it's existing users leaving, I look at what changed in the product around the time the drop started. A new release, a bug, a pricing change, a feature that moved. Then I check whether the drop is spread across everyone or sitting in one cohort, because a change that only affects one plan or one platform shows up as one group leaving, not all of them.

## How does a product analyst approach increasing activation?

Activation is the moment a new user first gets real value from the product. If the question is how do we increase activation, I start somewhere else:

1. Ask why a user would not activate.
2. Turn each answer into a hypothesis, a guess you can check in the data.
3. Go deeper into the data for each one.
4. Validate or invalidate it.

We did this with VideoTap. Most signups were dropping out during onboarding, and the ones who finished it still weren't uploading a video, which is where the product's value actually shows up. So we audited the onboarding step by step, then went deeper into the upload failures. The upload went from four steps to two, we added guidance where users were getting stuck, and we fixed the YouTube upload errors that were killing uploads outright. Onboarding completion went from 28% to 80%, and activation went from 7% to 19%.

(Figure: VideoTap before and after: onboarding completion rose from 28% to 80% and activation from 7% to 19%, after the upload was cut from four steps to two and onboarding guidance and upload fixes were added.)

That's the product analyst mindset.

## How do you spot a good product analyst in an interview?

Give the candidate your product and ask them to map it out and tell you where people would drop off. Let them use the product for a few minutes first.

You're not grading the answer against what you know to be true. You're watching whether they ask what the product is for and who's using it, whether they walk the flows in order instead of listing features, and whether the drop-off points they name are places a real user would get stuck rather than just the last screen before payment.

| What you're testing | A good product analyst | A weak one |
|---|---|---|
| A vague problem, like "retention has dropped" | Asks which segment, which step of the funnel and over what window before touching the data | Starts writing a query straight away |
| Mapping your product | Asks what the product is for and who's using it, then walks the flows in order | Lists features |
| Naming drop-off points | Names places a real user would get stuck | Names the last screen before payment |
| Explaining a number | Asks what the metric means, splits it into its parts, and checks hypotheses | Jumps to a fix |

If they can't do that, they don't understand how users move through the product, or how products get built, and they're not going to be good at this job.

## What does a good product analyst do once hired?

The same mindset shows up in how someone answers a question you asked them. You're looking for someone who:

- asks what a metric means before answering a question about it
- splits a number into its parts before explaining it
- goes back to how users move through the product to find the cause
- builds hypotheses and checks them, instead of jumping to a fix

And the same test applies to you. Could you map out your own product and say where people would drop off?

Hope this was helpful. If you're hiring for this and want a second pair of eyes on a candidate, or on a number that isn't adding up, [hit us up](https://www.joindatalyze.com/contact).
