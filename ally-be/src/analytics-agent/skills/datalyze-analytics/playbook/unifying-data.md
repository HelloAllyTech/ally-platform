# Unifying data: making your tools agree on one user

Link to cite: https://www.joindatalyze.com/playbook/unifying-data

Unifying data can mean a few different things, so start with what you probably already have:

- a data warehouse
- a product analytics tool
- a CRM, maybe Hubspot
- an email marketing tool like Klaviyo
- a handful of other things

And if you're running ads, you have ad data too.

Most Founders I speak with have every one of these tools installed and none of them lining up.

This chapter is the general approach. Two posts go deeper on specific cases: [connecting your marketing site and product data](https://www.joindatalyze.com/blog/connecting-marketing-and-product-data/), and, for D2C brands, [unifying website, Blinkit, Swiggy and Amazon data](https://www.joindatalyze.com/blog/d2c-playbook-2-putting-all-your-data-in-one-place/).

## Where does unifying data happen?

The warehouse is where the unifying actually happens.

(Figure: Product analytics, backend database, CRM, email tool and ad platforms all feed into the warehouse, the source of truth, where every source is lined up on the same user or campaign. Optionally, reverse ETL syncs unified data back into your tools, like CRM fields into Mixpanel, priced per record synced.)

## At what level should you join data from different tools?

Join at the least detailed level both sides share. The level you unify on can be different, and this is the part worth getting right.

Most of your data is user level. A signup, an email open, a lead score, a purchase: all of it attaches to a person.

Ad spend doesn't. Google Ads gives you spend per campaign per day, and it can't tell you which of those dollars went to which user.

So you connect your data at the least detailed level both sides share. User level data stays user level. Ad spend only goes down to campaign and day, so that's where you join it.

| Data | Level it comes at | What you join it on |
|---|---|---|
| Signups, email opens, lead scores, purchases | User | Your internal user ID |
| Ad spend from Google Ads or Meta | Campaign per day | Campaign ID and day |

In practice: take a campaign's spend for a day, count the users who came in on it that day (through UTMs or MMP setup) and how many activated or stuck around, and you know what you paid per activated user.

(Figure: Product data is user level, since each sign-up, activation and purchase belongs to a person, while ad spend comes per campaign per day, because Google Ads can't say which dollar went to which user. You join them at the level both share, campaign and day, counting the users each campaign brought in that day and how many activated, which gives you cost per activated user.)

What you're building is one user journey across every source, so you can answer things like:

- if we spend this much on this campaign, how does this campaign perform on activation and retention?
- if one user's lead score is 8 and someone else's is 4, what actions in the product got them there?

## Should you sync unified data back into your tools?

A lot of the time these data points can also be synced back into other tools, to widen what those tools can do for you. You might want a lot of your Hubspot data in Mixpanel, for example, so you can answer these questions inside Mixpanel rather than writing SQL against the warehouse every time.

Whether you sync into your tools or query in the warehouse is a product decision you have to make, and both sides cost something. Syncing means a reverse ETL tool priced per record synced, and the fields have to be kept in step as your schema changes. Querying in the warehouse costs you nothing extra in tooling, but every question goes through someone who can write SQL, so you're paying in that person's time and in how long people wait for answers.

In an ideal setup you have a warehouse with all your data unified and proper models built on top of it. Models are the cleaned-up tables your team actually queries, covered in [Data modelling](playbook/data-modelling.md).

## How do you make your ad platform data match your product analytics data?

People really struggle with this one, and it's very simple.

Every tracking template (the extra text your ad platform adds to the end of the link) should have a utm_campaign parameter, the tag that tells your analytics tool which campaign a click came from (covered in MMP and UTM tracking). That parameter should contain your campaign ID.

You don't type the ID in by hand. Every platform has a macro, a placeholder it swaps for the real value at click time:

- In Google Ads, set a Final URL Suffix at the account level with `utm_campaign={campaignid}`.
- In Meta, use the URL parameters field with `utm_campaign={{campaign.id}}`.

Both get replaced with the real ID the moment someone clicks. Google lists `{campaignid}` among its [ValueTrack parameters](https://support.google.com/google-ads/answer/6305348), and Meta lists `{{campaign.id}}` in its [dynamic URL parameters](https://www.facebook.com/business/help/2360940870872492).

Set it once at the account level and every campaign you launch after that is tagged correctly, including the ones you forget about.

From Google Ads you know how much you spent on that campaign on that day. From your product analytics tool you know how many users came through that campaign, and what they did next. Now you can build out the entire funnel.

The linking happens on campaign ID, so the values have to match exactly. If they don't, it's not going to work.

This is what people get wrong. Say you send the campaign name as your utm_campaign value instead, it goes out uppercase, and the name on the platform is written differently. Now the same campaign has two different labels, and you'll never be able to map them together.

(Figure: Matching on campaign name fails: utm_campaign says SUMMER_SALE and the ad platform says Summer-Sale, so a name typed twice never joins. Matching on campaign ID works: both say 12345, filled in by a macro and set once at account level, with utm_campaign={campaignid} in Google Ads and utm_campaign={{campaign.id}} in Meta.)

So make sure the value in your utm_campaign and the ID in your ad platform are exactly the same. Once the IDs match, you can put spend next to activation and retention for every campaign you run.

Similarly, you can match on Ad group, Ad ID, keywords, etc.
