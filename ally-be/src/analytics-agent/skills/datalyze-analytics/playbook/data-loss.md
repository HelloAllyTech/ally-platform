# Analytics data loss: why you're missing 15-20% of events

Link to cite: https://www.joindatalyze.com/playbook/data-loss

I'm using Mixpanel in the examples. The same applies to PostHog and Amplitude.

  - **15-20%** Lost to ad blockers: Client-side web tracking, at minimum
  - **More** If your users are technical: Developers and designers block the most

## How do you check whether you're losing analytics data?

Pick a core event you can count somewhere else as well. Signups are the easiest one, because your database already has the real number.

Take yesterday, count the signups in your database, then count the same event in Mixpanel for the same window.

If Mixpanel is lower, that gap is your data loss. A gap of a percent or two is normal timing noise and isn't worth chasing. Anything in double digits means your client-side tracking is being blocked, and the rest of this chapter is for you.

## Why does client-side tracking lose data?

Ad blockers recognise the big analytics tools and block the requests going to them.

Most teams set up tracking with the SDK that Mixpanel or any of these tools provide. The SDK is the small piece of code your engineer adds to the product so it can send events.

With the usual setup, the data goes directly from the user's browser to Mixpanel. A lot of people run ad blockers, and those blockers already recognize Mixpanel, PostHog and Amplitude, so they block the request. You miss out on all of those users.

I use the Arc browser myself, and client-side tracking doesn't work on it at all.

## Fix one: how does a proxy reduce data loss?

The solution is to set up a proxy. It's still your client-side tracking, but the data now moves from the browser to one of your own subdomains, an address under your own domain like `t.yourproduct.com`, and from there to Mixpanel. Ad blockers are unlikely to block your own subdomain. PostHog's [reverse proxy guide](https://posthog.com/docs/advanced/proxy) gives the reason: ad blockers keep lists of known analytics domains, and yours isn't on them.

(Figure: In the usual setup, an ad blocker stops the request from the browser, so the data never reaches Mixpanel. With a proxy, events go from the browser to t.yourproduct.com and on to Mixpanel, because ad blockers know Mixpanel, PostHog and Amplitude but rarely block your own subdomain.)

That cuts your data loss a lot. It's still not going to be zero, but it drops to a small fraction of what you were losing. You also keep everything client-side capture gives you, like city, browser, OS and app version.

This is a job for your engineer. Each tool documents the setup: Mixpanel under [tracking via proxy](https://docs.mixpanel.com/docs/tracking-methods/sdks/javascript#tracking-via-proxy), PostHog in its [reverse proxy guide](https://posthog.com/docs/advanced/proxy), and Amplitude under [Domain Proxy](https://amplitude.com/docs/analytics/domain-proxy).

On mobile apps the data loss is much lower, so a pure client-side setup should be fine. A proxy is still recommended, and if you do see data loss happening, the first thing to do is set up a proxy.

## Fix two: which events should you send server side?

Your core events: sign-ups, payments and core feature usage.

Server side means sending data directly from your backend, your own servers, to any of these tools. This data can't be blocked, so it matches your database, as long as your backend retries a request that fails. It's the best way to set up your tracking so you know your numbers are real.

You could send everything server side. But you'd lose out on a lot of auto-capture events and properties.

Auto-capture is the detail the browser SDK collects on its own, without anyone coding it. Properties that arrive for free client side, like UTM sources (the tags on a link that say which campaign sent the visitor, covered in "MMP and UTM tracking") country, browser, browser version, etc. On server side, you'd have to configure every one of them yourself, which is a big mess.

(Figure: Client side against server side. Client side loses 15 to 20% of web data to ad blockers (more with technical users), captures UTMs, country and browser for free, sits below your database numbers, and suits mobile apps or web clicks and page views through a proxy; server side is never blocked, needs each of those built yourself, matches your database with retries, and suits sign-ups, payments and core features.)

So I suggest a split (the [client-side vs server-side tracking guide](https://www.joindatalyze.com/resources/client-vs-proxy-vs-server-tracking) goes through it event by event):

- Proxy side: user interactions, like clicks and page views. These are much easier to implement here.
- Server side: your core events. Sign-ups, payments, your core feature usage.

(Figure: Clicks, page views and other interactions go through the proxy, while sign-ups, payments and core feature use go from your server, and both feed your analytics tool. Both must carry the same user ID, or one person becomes two.)

| | Client side | Proxy side | Server side |
|---|---|---|---|
| Blocked by ad blockers | Yes, 15 to 20% at minimum on the web | Rarely | Never |
| UTM, country, browser and device detail | Automatic | Automatic | You configure every one yourself |
| Matches your database | No | Mostly | Yes, as long as your backend retries a failed request |
| Use it for | Mobile apps, where data loss is much lower, though a proxy is still recommended | User interactions, like clicks and page views | Sign-ups, payments, core feature usage |

## Why must proxy and server-side events use the same user ID?

The user ID you send with proxy-side events has to be exactly the same as the one you send with server-side events. If it isn't, the platform can't map them, and you'll see the same user as two different profiles.

This is a very common mistake I've seen across setups. Be careful on that. The next chapter, "Identity stitching", goes deeper on this.
