# Every product is a funnel: how to model yours

Link to cite: https://www.joindatalyze.com/playbook/product-funnel

Take the last app you signed up for. You landed on the marketing site or you downloaded the app, you created an account, you went through onboarding, and you got into the product.

Four steps, in order. Walk back through any product you have used and you will find the same shape.

Every feature inside the product is a funnel too. On a social media platform, creating a post is a three-step funnel. You tap create post, you attach your photos, you hit post.

(Figure: The product funnel, landed on site or app, created an account, finished onboarding and using the product, with the last step opening into a feature funnel for creating a post: tap create post, attach photos and hit post, with fewer people at each step. Illustrative shape, not real data.)

**Example:** Four steps, in order: you land on the marketing site or download the app, you
create an account, you go through onboarding, you get into the product.

Build this model first, because every other chapter in this book sits on top of it.

## How do you model your product as a funnel?

A funnel is just steps in order. Looking at your data as a funnel means three things.

1. Write down the steps a person goes through, in order.
2. Count how many people reach each step.
3. Find the step where the biggest share of people drop off, meaning they reach it and never make it to the next one.

Mixpanel's [Funnels documentation](https://docs.mixpanel.com/docs/reports/funnels/funnels-overview) describes its funnel report the same way: conversions from one event to the next, within a time window.

| Funnel | Steps, in order |
|---|---|
| The product | Land on the marketing site or download the app, create an account, go through onboarding, get into the product |
| Creating a post (a feature) | Tap create post, attach photos, hit post |

Go back to the create-post example. Say lots of people tap create post, most attach their photos, but far fewer hit post. The drop sits between attaching photos and posting, so that is the only part of the flow you have to debug. You are not looking at the whole product anymore, you are looking at one step.

## How does a funnel tell you where to look and what to measure?

Without this model you will keep circling the same three questions: where do I look, what do I measure, and how do I think about this.

The funnel answers all three. You look at the step with the biggest drop. You measure how many people reach each step and how many move on to the next one. And you think about it as people moving through steps in order, then ask why some of them stop.

(Figure: A funnel from landed on site or app to created an account, finished onboarding and using the product. The biggest drop, by both number and share, is between created an account and finished onboarding, marked as the one step to debug. Illustrative shape, not real data.)

Start here every time you sit down with data. The analysis gets easier and so does deciding what to measure.
