# Product analytics by stage: what to build at your size

Link to cite: https://www.joindatalyze.com/playbook/product-analytics-by-stage

A company doing 100 sign-ups a month asks me to build them a full product analytics setup including BI tools and warehouses, and what not. A company doing 10,000 sign-ups a month is running on one basic tool, or nothing at all. I see both.

So let me talk about what not to build yet, and what actually makes sense at your stage.

  - **Under 1,000** Sign-ups a month: One product analytics tool, free tier
  - **1,000-20,000** Sign-ups a month: Add a warehouse alongside it
  - **Above 20,000** Sign-ups a month: The same setup, maybe a BI tool on top

## What analytics do you need under 1,000 sign-ups a month?

You need a very basic setup. Pick any product analytics tool, Mixpanel, PostHog, or Amplitude, and use the free tier.

At this volume you're nowhere near the event limits. [Mixpanel](https://mixpanel.com/pricing/) and [PostHog](https://posthog.com/pricing) both give you 1M events a month free, [Amplitude](https://amplitude.com/pricing) gives you 2M. What you'll actually run into is the saved report cap, 5 reports per user on Mixpanel's free plan and 10 charts for the whole org on Amplitude's. In such a case - opt for their growth plan, and it’ll be chargeable only after the 1Mn and 2Mn limit exhaust.

Then track the events that matter. An event is simply one action you record, like "signed up" or "completed onboarding". You want to know:

- how many people came to the website or the app
- how many people signed up
- how many people completed onboarding
- where they dropped off
- what feature they used
- whether they came back

Some of these take a few events each. Onboarding, for example, has several steps, and you want to see which step people leave on.

At this size you shouldn't be tracking more than 10 to 15 events. Those 15 events will give you a very clear idea of what your core metrics are.

This is also not the stage to go deep on those drop-offs. You don't need to work out from the data why people are leaving, or run a lot of experiments off the back of it. You use analytics here for two things: to understand where you stand, and to check whether the changes you're making actually move your metrics.

Building the full setup anyway is not recommended. You spend weeks instrumenting events nobody will use. Then you start making decisions off samples too small to mean anything. A handful of extra drop-offs in a week looks like a reason to rebuild onboarding, when it's just noise. And that's time you weren't spending talking to the people who left.

Your most useful tools at this point are session replays (recordings of real users clicking through your product) and talking to your own users. Replays are free at this size too, 5,000 recordings a month on PostHog and 10,000 sessions on Amplitude, though Amplitude only keeps them for a month. You still want a good analytics setup so you can see what's going on and occasionally dig into something.

But your focus shouldn't be on becoming really data-driven, with a full-time data person on the team living inside your numbers. At this size that won't give you much back.

## What analytics do you need between 1,000 and 20,000 sign-ups a month?

This is usually the point where you need a solid analytics foundation. You've made a lot of changes by now. Your product is somewhat stable. And toward the upper end of that range you finally have enough data to run experiments and trust that the result is real, not just chance. The "[Experimentation](playbook/experimentation.md)" chapter covers why that matters.

This is where you track all of the core actions on the product. When I say core actions, I don't mean every single button. I mean the important events and the important buttons a user can click, the ones where you'd want to know what people are doing.

Track those. Then use a combination of session replays, talking to users, and your data to work out:

- where people are dropping off
- why they're dropping off
- how you can improve those conversion metrics
- what to hypothesize and experiment with next

## What analytics do you need above 20,000 sign-ups a month?

It's the same setup. More volume means faster answers and more experiments running at once. But nothing about what you track or how you work with it changes. Except, you might want a BI tool on top of the warehouse you added earlier.

(Figure: What to build by monthly sign-ups. Under 1,000 a month, track 10 to 15 core events with one analytics tool on its free tier and focus on replays and talking to users; from 1,000 to 20,000, track every core action with an analytics tool plus a warehouse and focus on replays, user calls and why people drop off; above 20,000, track the same core actions with the analytics tool and warehouse, maybe adding a BI tool, and focus on more experiments and faster answers.)

| Sign-ups a month | What to track | What to use | What analytics is for |
|---|---|---|---|
| Under 1,000 | 10 to 15 events: visits, sign-ups, onboarding steps, drop-off, features used, return visits | One product analytics tool on its free tier, session replays, and talking to users | Knowing where you stand, and checking whether your changes move your metrics |
| 1,000 to 20,000 | All the core actions: the important events and buttons | Session replays, talking to users, and your data in a warehouse | Finding where and why people drop off, and what to experiment with next |
| Above 20,000 | The same core actions | The same setup, maybe with a BI tool on top of your warehouse | Faster answers and more experiments running at once |

If you're at 20,000 sign-ups a month or more, set this up now and start using data to understand how people actually use your product. The chapter on creating a tracking plan walks you through deciding exactly which events to track.
