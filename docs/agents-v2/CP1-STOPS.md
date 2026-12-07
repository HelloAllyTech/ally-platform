# CP1: the three stops (mock, texts, retired fields)

> Stops 1–3 of `chunk-cp1.md`. **Approved by Shehbaz on 7 Dec 2026**, with the answers in "Decisions" at the end.

## How to review

- **The mock:** open `docs/agents-v2/cp1/mock/look.html` in a browser. Every control works. The dark bar at the top is for reviewers: it switches the page language (English or हिंदी), the crisis view (the compact line or a helpline's full block), shows a crisis reply, tries a colour that fails, makes the "device" dark, and sets every control at once. Narrow the window below 900 px to see the phone layout with its **Preview** button.
- **Screenshots** are in `docs/agents-v2/cp1/screens/`: the owner screen at 1440 and 390 (01–07), and every preset at 390, light in English and dark in Hindi (08–17), plus two at 1440 (18–19).
- **The texts** are in `TEXTS-CP1.md`, generated from the mock (`node docs/agents-v2/cp1/texts.mjs`).

## Stop 1: the presets and controls

### Five presets

| Preset | Feel | Corners | Top bar | Font | Default colour | Suggested for |
|---|---|---|---|---|---|---|
| **Calm** | Soft greens and space | 20 | Plain, on the page | Clean | `#2F6B58` | Helpline front door, Wellbeing pulse |
| **Warm** | Cream and terracotta, rounded | 22 | Tinted | Friendly | `#B4441F` | Community information |
| **Clinic** | Cool white and blue | 10 | Solid, in the brand colour | Plain | `#1F5FAF` | Clinic front desk |
| **Bold** | White and black, strong type | 14 | Solid ink | Rounded | `#5B2BD1` | Coworking, coaching, events (business templates; none is installable yet) |
| **Minimal** | Today's page, tidied | 8 | A line under it | Classic | `#264D8E` (Ally's) | A blank assistant, and every page that exists today |

Every preset has its own light and dark colours. Existing pages become **Minimal** with their colour and logo. The one visible change is the heading font: Instrument Serif has no Devanagari, so Minimal uses Noto Serif.

### What never changes, whatever the owner picks

- **Crisis information and crisis replies** use one fixed style: a red-bordered box, the same font (Noto Sans with Noto Sans Devanagari) and fixed colours for light and dark. No preset, colour, font, corner or cover reads into it. It's always above the conversation. Helplines get the full block, and other assistants get the compact line with the full block one tap away, as UX2 approved. A crisis reply has no avatar and no media.
- **The AI notice** also has a fixed style.
- The brand colour is only ever a **fill** (buttons, the person's own messages, the bubble). It's never used for text, so text contrast never depends on it.

### The controls

| Control | What it does | Notes |
|---|---|---|
| Logo | As today | |
| Brand colour | Six swatches, or **Exact colour** for a code | The page picks white or black text, whichever reads at 4.5:1. A colour where **neither** reads is refused, with the reason and "Use a darker shade" / "Use a lighter shade" buttons (the nearest that pass). **A change from today:** ally-be currently darkens the colour without saying so. Existing pages keep their stored colour. |
| Cover image | Behind the name at the top | Always under a flat 58% black layer. White text on it reads at least 5.1:1 over any picture, even pure white. Centre-cropped at 390. Uses 20d's image checks. |
| Assistant picture and name | Beside its messages | Initials when there's no picture. Not on crisis replies. |
| Welcome line, plus a picture or sound | From MM1's library | Only an image or an audio item, picked by id. Uses `MediaLibraryService.liveItem`: if the item is removed, switched off or not yet published, the welcome just doesn't show it. |
| Suggested questions | Up to 4 chips on an empty chat | The **same field** as the assistant's suggested questions (staged today), edited here as well |
| Font | 5 choices | Each covers Latin and Devanagari (see below) |
| Light or dark | Light, Dark, Follow the device | |
| Bubble | Colour (brand or dark), position, words on it | Position and words are today's `widget.position` and `widget.label`. The colour is limited to two choices, so it always passes contrast. The open panel is the page in the same look. |
| **Back to the preset** | Resets colour, font, light or dark, and the bubble colour | Keeps the logo, pictures and words |

**Fonts** (all self-hosted with `@fontsource`, and only the chosen font loads):

| Name | Faces | Hindi |
|---|---|---|
| Clean | Geist + Noto Sans Devanagari | Noto Sans Devanagari |
| Plain | Noto Sans | Noto Sans Devanagari |
| Classic | Noto Serif headings, Noto Sans text | Noto Serif Devanagari |
| Friendly | Baloo 2 | Its own Devanagari |
| Rounded | Mukta | Its own Devanagari |

For other Indian scripts (Bengali, Gujarati, Gurmukhi, Tamil, Telugu, Kannada, Malayalam, Odia), each font falls back to that script's Noto Sans face. It loads by `unicode-range` only when a message contains that script.

### Editing and publishing

- **Where:** Share → Chat page → **Look**. Today the look sits inside the Page group in Channels → Reach.
- **Before an assistant first goes live,** edits save as you go, as they do today.
- **After that,** the look is one new staged field, `pageLook`, in the working copy. It isn't in `SAFETY_RELEVANT`, so Publish changes runs no AI check and costs nothing. The preview shows the draft. Visitors get the published look, read when their page loads, so an open chat keeps its look until they reload. A field that isn't sent back keeps its stored value, so older clients still work.

### Checks run on the mock

There were **362 axe runs (WCAG 2.0 / 2.1 A and AA), with 0 violations.** They covered:

- every preset, in light and dark, on the start screen, the chat and the bubble, in English and Hindi, at 390 and 1440;
- each of those plain, with a picture, a helpline block, a crisis reply and an image, and with a cover, an audio greeting, Friendly and a yellow brand colour (`#F5C518`, which gets black text);
- the owner screen at both widths.

The cover's text can't be measured by axe over a picture, so the dark layer is worked out by hand (above). The build repeats all of this with Playwright on the real page.

## Stop 2: texts

`TEXTS-CP1.md`: about 110 owner texts and 6 visitor texts (English and Hindi). Nothing about crisis information or the notice changes.

## Stop 3: bringing back fields stage 7 retired

Stage 7 ("Assistants" build, `ff3adb4d1`, "Channels: … limited page look") retired seven things: the **subtitle, avatar, disclaimer, footer link, cover, theme and heading style**. Stage 7's plan isn't in the repo. The reasons below come from its code comments, its commit, and the Playwright commit that followed (`343e6a502`). **Please correct me if the reason was something else.**

| Field | What stage 7 says | CP1 | Why this is different |
|---|---|---|---|
| **Avatar** (`branding.avatarUrl`) | "No longer accepted or shown". It was a pasted https link, hotlinked and never checked | **Back**, as the assistant's picture | It's uploaded through `bot_images`, like the logo: the type is checked from the bytes, the picture is re-encoded (EXIF and GPS stripped) and served by our proxy, never hotlinked. It's only on its normal replies, never on crisis replies, with initials as the fallback. |
| **Cover** (`brand.coverImage`) | The orb replaced it: "no cover image" | **Back** | It's under a fixed dark layer that makes white text readable on any picture, cropped safely at 390, and it never sits behind the crisis block (that's below the top bar). Same storage and checks as today. |
| **Theme** (`brand.theme`) | "One look for every page (light…)". The dark baselines were deleted because dark was never tested per look | **Back** as light, dark or follow the device | Each preset has its own tested dark colours (axe-clean above), and the crisis block has fixed dark colours. MM1's §4 decision 6 already expects CP1 to add dark. |
| **Heading style** (`brand.headingStyle`) | "Classic headings" for all | **Replaced** by Font | The old styles (Instrument Serif, Geist, Nunito) had no Devanagari, so Hindi headings fell back to a system font. All 5 new fonts cover it. The old field stays inert. |
| Subtitle | The welcome line replaced it | Stays retired | The welcome line does that job |
| Disclaimer | "The fixed crisis notice owns it" | Stays retired | Unchanged: the pack's disclaimer and the notice stay fixed |
| Footer link | Retired | Stays retired | Not in the brief |

## Plan (after approval)

- **ally-be:** `BotPageBrand` gains `preset`, `font`, `avatar` (image id), `welcomeMediaId` and `bubbleColour`, and `theme` and `coverImage` come back into use. These are all additive, with no migration, because brand is JSON in the page settings. Also: the readable-colour rule (white or ink text, or 400 `colour_unreadable`), `pageLook` in the working copy, and the public view's `look` (preset, font, theme, cover, avatar, the welcome media's signed link, the text colour on the brand colour).
- **ally-web:** the new page look lives in its own folder (`botPage/look/`: presets, variables, cover header, avatar, welcome media), so it stays apart from MM1's changes to how messages render. The crisis block's CSS moves to fixed tokens. The owner's **Look** tab lives in `pages/AssistantHome/look/` and replaces `LookAndFeel` inside Page. The bubble reads the same look.
- **Tests:** the ones in the brief, plus a check that existing pages render unchanged as Minimal.
- **Order:** rebase on MM1 after it merges, then open the PR.

## Questions for Shehbaz

1. **Presets:** are the five looks, their names and the "Suggested for" choices right? Bold has no template yet.
2. **Colour:** should an unreadable colour be **refused with the reason** (the brief), instead of today's silent darkening? Existing pages keep their stored colour either way.
3. **Fonts:** this needs new dependencies: `@fontsource/baloo-2`, `mukta`, `noto-sans`, `noto-serif` and `noto-serif-devanagari`, plus the Noto Sans faces for the eight other scripts. These are additions, not upgrades. OK?
4. **Bubble colour:** just "Brand colour" or "Dark", instead of a free colour. Is that enough?
5. **Location:** should the look become a **Look** tab under Share → Chat page (as the brief says), splitting today's Page group into Link and QR, Look, Before the chat and Limits? Or should it stay one long page with a Look section?

## Decisions (Shehbaz, 7 Dec)

1. **Presets:** the five as named. "Suggested for": Bold → business templates that suit it (coworking, coaching, events); the rest as proposed.
2. **Colour:** refuse an unreadable brand colour with the reason and the "Use a darker / lighter shade" buttons. Existing pages keep their current colour (no silent change).
3. **Fonts:** OK. Load only the chosen font and only the scripts a page needs. Record the added weight per page, and the load time on a slow 3G profile, in the notes.
4. **Bubble:** "Brand colour or Dark" is enough.
5. **Location:** Look is its own tab under Share → Chat page (Link and QR / Look / Before the chat / Limits).
6. **Retired fields:** avatar, cover and dark come back as proposed; heading style is replaced by Font; subtitle, disclaimer and footer link stay retired.
7. **Texts:** `TEXTS-CP1.md` approved as generated.
