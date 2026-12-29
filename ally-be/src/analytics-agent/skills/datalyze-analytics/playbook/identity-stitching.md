# Identity stitching: why your user counts don't match

Link to cite: https://www.joindatalyze.com/playbook/identity-stitching

Say your analytics tool reports more signups last month than your own database does. Same period, same definition, two different numbers. That gap is usually identity.

`identify` is the line of code that tells your analytics tool "this visitor is user 123". Before it runs, the tool only knows a visitor by a random anonymous ID. After it runs, the tool knows who they are. Identity stitching means joining all of one person's activity into one profile, no matter which device or browser it came from.

Let's start with where people go wrong.

## What are the common identity stitching mistakes?

**Mistake:** Three mistakes account for most broken identity: calling `identify` before the
user has authenticated, not linking IDs across client and server, and losing
the user across subdomains.

1. **Calling `identify` before the user has authenticated.** Authenticated means they've logged in or signed up. People fire `identify` the moment someone lands on the website or installs and opens the app. At that point you have no user ID, no email, nothing. So there's nothing real to tie the profile to. If that same person opens your product in another browser tomorrow, you still have no way of knowing it's them. Call it at login or signup instead, more on this below.
2. **Not linking IDs across sources.** Some of your events come from the client, meaning the user's browser or app. Others come from your server, your own backend, for things like "payment succeeded". Both streams need to carry the same user ID. When they don't match, one person turns into several profiles instead of one. The fix: send the same internal user ID with every event, from both places.
3. **Losing the user across subdomains.** The tool remembers a visitor with a cookie, a small file saved in their browser. `www.yoursite.com` and `app.yoursite.com` are subdomains of one root domain, and most tools share that cookie across them by default ([Mixpanel](https://docs.mixpanel.com/docs/tracking-methods/sdks/javascript#hosted-subdomains), [PostHog](https://posthog.com/docs/libraries/js/config) and [Amplitude](https://amplitude.com/docs/sdks/analytics/browser/browser-sdk-2#cookie-domain) all do). It breaks when somebody has switched that setting off, when a hosted subdomain refuses the cookie, or when your marketing site and your app sit on two different root domains, say yoursite.com and yourapp.io. Either way, the same person ends up with one profile on the marketing site and another on the app. If the setting is off in the initialisation script of the analytics tool, turn it back on.

| Mistake | What you see | Fix |
|---|---|---|
| Calling `identify` before the user has authenticated | Nothing real to tie the profile to, so the same person in another browser tomorrow can't be recognised | Call it at login or signup |
| Client and server events carry different user IDs | One person turns into several profiles | Send the same internal user ID with every event, from both places |
| The cookie isn't shared across subdomains | One profile on the marketing site and another on the app | If the setting is off in the analytics tool's initialisation script, turn it back on |

## How should identity stitching work?

Someone arrives on your website as an anonymous visitor. Every product analytics tool assigns them an anonymous ID on its own.

The moment they authenticate, at login or at signup, you call `identify` and give them a user ID. Use your internal user ID if you have one, the ID your own database gives each account. Email and phone number both work, but people change them. When they do, that user splits in two, which is the exact problem you're trying to avoid. Mixpanel's [identity management guide](https://docs.mixpanel.com/docs/tracking-methods/id-management/identifying-users-simplified) gives the same advice: call identify at registration or login, with an ID that is unique to each user and doesn't change, such as a database ID. PostHog's [guide to identifying users](https://posthog.com/docs/product-analytics/identify#identified-on-the-frontend) and Amplitude's [advice on user IDs](https://amplitude.com/docs/get-started/identify-users#best-practices-for-setting-user-ids) say the same.

`identify` creates a mapping between the anonymous ID and the user ID. Everything they did before logging in now sits in the same profile as everything they do after.

Say that user picks up a different laptop tomorrow, or a different browser, or their phone. They get a fresh anonymous ID. They log in, `identify` fires with the same user ID, and Mixpanel or whichever tool you use pulls that activity into the same profile. One person, one profile.

Anonymous ID assigned → user logs in → `identify` fires with your user ID → past and future activity land in one profile.

(Figure: One person on a laptop (anon_a1), a phone (anon_b7) and a second browser (anon_c3) logs in on each, identify(user_123) fires, and all three feed a single profile, user_123, with every event from every device in one place.)

## How do you know identity stitching is broken?

Nothing alerts you when identity stitching fails. It quietly inflates your user count instead.

So compare that count against a source you trust. Take the number of users your analytics tool reports for a period, for example users who signed up last month. Put it next to the same number from your own database or your billing system. If analytics is meaningfully higher, you're counting one person as several.

That gap drags down every per-user number you have. Activation rate falls because the denominator, the number of users you divide by, is too big. Events per user falls. Retention looks worse than it is, because someone who came back on a second device looks like someone who never came back.

(Figure: In an illustrative example, true activation is 50%, 50 activated out of 100 people, but the tool shows 36%, 50 activated out of 140 profiles. Split profiles inflate the denominator, so activation, events per user and retention all look worse for the same people doing the same things.)
