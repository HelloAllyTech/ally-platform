# What is product analytics?

Link to cite: https://www.joindatalyze.com/playbook/what-is-product-analytics

Most Founders and PMs treat product, data and business analytics as the same thing. They're very different, and so are the skillsets, so if you treat them as one you'll struggle the moment you go to hire an analytics person: a strong data analyst may be a really bad product analyst.

Analytics on its own is simple. You take data, pull some insight out of it, and understand what's happening. That's it.

What makes it product analytics is that it's rooted in user behavior. That's the definition I work with, and the test is whether you can point at a row of data and say which user did it. A sign-up, a click, a page view, a feature used by a specific person.

Product analytics tools are built around the same test. Mixpanel's [data model documentation](https://docs.mixpanel.com/docs/data-structure/concepts) describes events as actions that take place within your product, and uses a `distinct_id` to identify the user associated with each event.

**The test:** If you cannot point at a row of data and name the user who did it, you are not
looking at product analytics.

(Figure: One test: can you point at the user who did this? Yes means product analytics, such as a sign-up, a click or a feature used. No means something else, such as revenue by country, sales by region or financial reconciliation.)

For example:

- You have a website and you're looking at how users move through the funnel: where they drop off, what they use and what they ignore.
- You have a mobile app and you want to see what each user does after they install it: which screens they open, which features they come back to.

All of that is product analytics.

## What isn't product analytics?

Questions about business totals, rather than about what users did, aren't product analytics. For example:

- Reconciling financial data.
- Figuring out which country brought in the most revenue.
- Looking at sales data to see which regions sell well and which don't.

These are questions about business totals, not about how users behave in your product. You can answer every one of them without knowing which user did what.

| Question | Can you name the user? | Product analytics? |
|---|---|---|
| Where do users drop off in the website funnel? | Yes | Yes |
| Which screens does each user open after installing the app? | Yes | Yes |
| Which features do users come back to? | Yes | Yes |
| Which country brought in the most revenue? | No | No |
| Which regions sell well? | No | No |
| Do the financial numbers reconcile? | No | No |

So when you look at a report, ask one question: does this tie back to what a user did? If yes, it's product analytics. If no, it's something else.

The next chapter, "Product vs data vs business analytics", covers where product analytics ends and data and business analytics begin.
