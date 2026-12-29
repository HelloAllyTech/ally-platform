# Media mix modelling: measuring untrackable channels

Link to cite: https://www.joindatalyze.com/playbook/media-mix-modelling

You paid an influencer for a campaign. The money went out, your signups moved that month, and nothing in your analytics tool tells you how much of that movement was them. Same with an offline campaign.

Other channels are easy. Ads with [tracked links](playbook/mmp-and-utm-tracking.md), campaigns running on their own URLs, referrals. You know exactly how much traffic each one sent you.

Media mix modelling, also called marketing mix modelling or MMM, is for the rest.

This chapter covers the data it needs and what it gives you back. For a full worked example on a D2C brand, including adstock, saturation and calibrating the model against a test, read [marketing mix modeling for D2C brands](https://www.joindatalyze.com/blog/d2c-playbook-7-marketing-mix-modeling-mmm/).

Let's get into it.

## What data does media mix modelling need?

A spreadsheet. One row per week. You can use months if that fits how you spend, but weekly is usually better because it gives you more rows.

Each row says:

- This week, this is how much we spent on the influencer campaign.
- This is how much we spent on Google Ads.
- This is how much we spent on the offline campaign.
- This is my total number of signups that week.
- And this is what else was going on: a festive week, a sale, a launch.

Notice what you are not giving it. You are not giving it the split. You never tell it "Google got me 400 signups that week". You give it the spend, you give it the total, and you let it work backwards.

(Figure: A weekly input sheet with one row per week and columns for influencer, Google Ads and offline spend, total sign-ups and events: W01 to W04 show varied spend, sign-ups between 1,240 and 1,610, and a sale, a launch and a festive week. Give the model the spend and the total, never the split, with about ten weeks of varied spend for each channel you want to measure.)

## How much history does media mix modelling need?

Roughly ten weeks of data for every channel you want to measure. Four channels means about forty weeks. Eight channels means well over a year.

| Channels you want to measure | History you need |
|---|---|
| 1 | About ten weeks |
| 4 | About forty weeks |
| 8 | Well over a year |

Meta's open-source Robyn project gives the same ratio in its [analyst's guide to MMM](https://facebookexperimental.github.io/Robyn/docs/analysts-guide-to-MMM/): ten observations for every independent variable, with weekly data as the best practice.

And it has to be varied history, not just long history. If you spent the same amount on Google every single week, the model has nothing to work with, because nothing ever moved. Spend that changes week on week is what makes this work.

## What does a media mix model tell you?

A media mix model splits your signups into base and the part each channel caused. To get there, a regression model reads your spreadsheet. A regression is a statistical method that looks at how your signups rose and fell as each channel's spend rose and fell, and works out how much each one moved the total. It splits your signups into named pieces.

The first piece is base: the signups you would have got with every ad switched off. Organic search, word of mouth, people who already knew your name.

Base is usually the single largest piece, bigger than any individual channel.

Getting base right is most of the value here. Every signup that belongs to base but gets credited to Google makes Google look better than it is. That pulls your budget toward spend that was never doing the work. The channel splits are almost a byproduct.

What is left after base is the part your spending actually caused, divided across your channels.

(Figure: Illustrative stacked area chart of weekly sign-ups split by the model into four layers, base at the bottom, then Google Ads, influencer and offline, with base by far the largest. Base is usually the biggest piece, and if you get it wrong every channel looks better than it is.)

Once you have that, you can use it:

- Launch something new and you can see what it moved.
- Ask what worked this week and what did not, and the model has the history to answer.
- Ask what it would cost you to turn a channel off. No dashboard answers that.
