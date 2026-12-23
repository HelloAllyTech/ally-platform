# Data accuracy as a system: keeping numbers right

Link to cite: https://www.joindatalyze.com/playbook/data-accuracy-as-a-system

This chapter is about keeping data accurate once it is right. If your team already distrusts the numbers, start with [how to fix data nobody on your team trusts](https://www.joindatalyze.com/blog/you-have-data-flowing-everywhere-and-trust-none-of-it/), then come back here.

So here is what the system looks like.

(Figure: Accurate data as a system of three habits: alerts on events and properties that run on their own and catch spikes, drops, missing properties and shifts in the mix; verifying every new event each time one ships; and comparing sign-ups, orders and payments with your backend once every couple of months.)

| Habit | When it runs | What it catches |
|---|---|---|
| Alerts on events and properties | Continuously | Spikes, drops to zero, a property that stops showing up, a shift in a property's distribution, one person showing up as several |
| Verifying every new event | Every time an event ships | New events nobody checked, especially the ones added six months in |
| Comparing against the backend database | Once every couple of months | A gap between analytics and the database that suddenly widens |

## What should you set analytics alerts on?

You want to know when:

- an event spikes or drops, including all the way to zero
- a property stops showing up with an event
- a property value changes
- a property's distribution shifts, so 50% of your sign-ups were coming from Google and one day it is down to 10%
- your tool stops linking actions to the right user, so one person starts showing up as several (more on this in the identity stitching chapter)

Your analytics tool covers part of this. Mixpanel, PostHog and Amplitude all let you set threshold alerts on a report, and all three have anomaly detection that flags a metric moving sharply against its own history ([Amplitude's alerts](https://amplitude.com/docs/analytics/insights#set-an-alert), for example).

Mixpanel and PostHog can both alert on a breakdown, so a property is not out of reach. But you build that alert yourself, one report at a time, and you have to already know which property is worth watching. Nobody does that across forty events, so in practice the properties go unwatched.

That matters because a property problem does not move the event count. A property stops coming through, or your sign-ups stay flat while the mix inside them changes, with Google going from 50% of your sign-ups to 10%. The event count is identical either way, so nothing fires.

(Figure: Sign-ups before and after, the same total both times, while Google's share of them falls from 50% to 10%. The event count doesn't change, so an event alert never fires, which is why the properties need watching too.)

I have built a tool that covers this for Mixpanel and PostHog, so that is worth a look. [Data Alerting](https://www.joindatalyze.com/alerting)

Even if you do not use it, get something running (warehouse cron jobs) on your core events at least. The point is to find out what your data is doing without going looking for it.

## Do you need to verify every new event you add?

Yes. That is the verification process from the previous chapter, [Event verification](playbook/event-verification.md). The system part is doing it every time an event ships, not only at launch.

Make it a rule rather than a habit, because the events added six months in are the ones nobody checks.

## How do you check analytics numbers against your backend database?

Your backend database holds the real record of sign-ups, orders and payments, and your engineer can pull counts from it.

Take a few of your core metric numbers and check what your product analytics tool reports against what that database says. Do this once in a couple of months.

They will not match exactly, and they are not supposed to. Some events never reach your analytics tool:

- ad blockers stop the tracking code from running
- consent tools, the cookie banners where users can say no, block tracking for people who decline
- some tracking requests fail on a bad connection and never arrive

So your analytics number will always sit a little below your database number.

What matters is the size of the gap and whether it stays put. A gap that holds steady is fine (5-10%), because you can correct for it. A gap that suddenly widens means something broke between the two.

(Figure: Two illustrative charts of backend database counts against analytics tool counts. A steady gap of 5 to 10% is fine and can be corrected for, while a gap that suddenly widens as the analytics line falls away means something broke.)

The [data loss](playbook/data-loss.md) chapter goes through where that data usually goes missing.
