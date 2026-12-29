# Qual plus quant analysis: why half the picture misleads

Link to cite: https://www.joindatalyze.com/playbook/qual-plus-quant-analysis

I've seen this split over and over. Some Founders and PMs watch session recordings, or talk to a couple of users, and stop there. Others plot charts and funnels and stop there.

Quantitative analysis is the numbers: charts, funnels, conversion rates. Qualitative analysis is the people: watching session recordings and talking to users.

- **Numbers only:** You go deep into the data and never check what you found by watching a
recording or talking to a user. You know what is happening and not why.
- **Conversations only:** You watch recordings and talk to a handful of users, and never go deep into the
data. You know why it happens to them and not how widespread it is.

## Why does doing only qual or only quant mislead you?

Look at either half on its own and you'll get some good insights. That's exactly the problem. The insight is good enough that you think you have the whole picture, and you start acting on it. In a lot of cases you don't have it.

The people who plot the charts go deep into the data. But they rarely take the time to check what they found by watching recordings or talking to users. The people who rely on recordings and conversations never go deep into the data.

## What does quantitative analysis leave out?

The numbers leave out why. Say your funnel tells you that sign up to activation is 60%. Activation is the first key action that shows a user got value from your product.

You take the other 40% and split them into buckets. Some ended their session right after signing up. Some went to the page where the activation action happens and never took it. A few other patterns.

Now you pick a bucket. The biggest one is people who reach that page and do nothing, so you decide to run experiments there.

You still have no answer to why. Why did those people go to the page and do nothing?

That answer comes from session recordings and talking to users. You take that group, watch their recordings, speak to them, and you get a much better idea of what's happening and what you need to solve.

(Figure: The funnel shows 60% of users activate and 40% do not. The 40% splits into buckets: reached the activation page and did nothing (the biggest), left right after sign-up, and other patterns; to find out why, watch that bucket's recordings and talk to those users.)

All three tools let you go from the funnel straight to the sessions. 
- In Mixpanel you click a point on a funnel report and select View Replays, as [Mixpanel's Session Replay docs](https://docs.mixpanel.com/docs/session-replay) describe. 
- In PostHog you drill into a funnel step and watch recordings of the users who converted or dropped off at it ([PostHog's guide to watching recordings](https://posthog.com/docs/session-replay/how-to-watch-recordings)). 
- In Amplitude you click a converted or drop-off point on a funnel step and select Watch Session Replays ([Amplitude's Session Replay docs](https://amplitude.com/docs/analytics/session-replay#availability-in-amplitude-charts)).

Without the qualitative half you end up with a list of experiments that takes you nowhere. You're testing guesses one by one and hoping one of them lands.

## What does qualitative analysis leave out?

Recordings and conversations leave out how many users a problem affects. It goes the same way in reverse. You watch session recordings, spot a problem, speak to a few users who point at the same thing, and you spend time fixing it.

In reality it might not be much of a problem. Maybe five or ten users hit it in a month, and you're better off spending that time somewhere else. The users you spoke to are telling you about something real. It's just not real for the larger group.

Before you fix it, check your data for how many users actually hit that problem. If it's a handful, park it. If it's a big share of the funnel, it's worth your time.

## How do you combine qualitative and quantitative analysis?

| Half | What it tells you | What it leaves out | Check it with |
|---|---|---|---|
| Quantitative: charts, funnels, conversion rates | What is happening, and where users drop off | Why those users drop off | Recordings of that group, and talking to them |
| Qualitative: session recordings, talking to users | Why it happens to the users you watched or spoke to | How widespread it is | The numbers: how many users actually hit the problem |

1. Start in the numbers to find where users drop off and which bucket is biggest.
2. Watch that group's recordings and talk to them to find out why.
3. When recordings or conversations show you a problem first, go back to the numbers to check how many users it affects before you spend time on it.

(Figure: Two ways into the same finding. Start in the numbers to find where (which step drops, which bucket is biggest), then use recordings and users to find why by watching that group's sessions and talking to them; or start when recordings show a few users pointing at the same issue, then use the numbers to check how many it affects: only a handful, park it; a big share, fix it first.)
