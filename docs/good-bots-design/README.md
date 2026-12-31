# Ally Good Bots — the look (LOCKED v1)

This is the Good Bots **look** of Ally's one design system: the values below are written once, in `ally-web/libs/design-system/tokens/tokens.json`, and applied by `data-look="good-bots"` on a screen's root. Where the rules and the code live: [design-system.md](./design-system.md).

Direction: editorial, serif-only, warm ivory with a single clay accent. Quiet, book-like, for non-technical business users.

## Colour
| Token | Hex | Use |
|---|---|---|
| ivory | #FAF9F5 | page background |
| cloud | #F0EEE6 | cards |
| oat | #E3DACC | card borders, dividers |
| line | #C9C5B8 | outlines, dashed "add" cards, inactive chips |
| slate | #141413 | text, primary buttons, dark panels |
| ink-2 | #4A4943 | body secondary |
| muted | #6B6A63 | labels, captions |
| clay | #D97757 | the only accent: emphasis word, logo dot, CTA, "+" |
| clay-deep | #A5522F | "Draft" / in-progress text |
| olive | #5E6F47 | "Live" / success text |
| white | #FFFFFF | inputs, chat bubbles |

Rule: colour appears only as clay accents. One italic clay word per headline.

## Type — Newsreader (serif only, no sans)
- Display: 70–84px / 1.02–1.04, weight 500, tracking -0.02em, italic for the emphasis word
- Card title: 28–34px / 1.1, weight 500
- Body: 18–22px / 1.5
- Label: 14px, uppercase, tracking 0.1em, weight 500, muted

## Shape and spacing
- Radius: 0. Square corners on buttons, cards, inputs and bubbles (changed 9 Dec 2026; the
  radius tokens are all 0 under `data-look="good-bots"`). Chips, toggles, avatars, the orb and the phone
  mock stay round, and the mockups in `screens/` still show the older rounded corners
- Borders: 1px oat/line; dashed 1.5px for "add" cards
- Spacing scale: 8 · 12 · 16 · 24 · 32 · 48 · 56
- Page margin 56px; card grid gap 16–18px
- No shadows, no gradients

## Components
- Button primary: slate fill, ivory text. CTA: clay fill, slate text. Secondary: transparent, 1px line border
- Chip: pill, 1px line border; selected = slate fill
- Card: cloud fill, 1px oat border, label top-left, title + meta bottom
- Chat bubble: bot = white + oat border; user = slate fill
- Step indicator: chips "1 Name … 5 Share", current = slate fill
- Touch targets ≥ 44px

## Screens defined
Home (good bots list), Define purpose (step 2), Teach / knowledge (step 3).

## Name
Product name: **Ally Good Bots**. Wordmark: "Ally" in slate, "Good Bots" in clay italic.
Audience: nonprofit leaders (non-technical). Tone: warm, plain words, fun but functional. Copy uses "bot", "make a bot", "on shift", "still learning".

## Words (8 Dec 2026: "assistant" is retired)
No text a person reads says "assistant" for this product any more: screens, emails, error messages,
the bot's own replies, templates, copy decks, the wiki and the Product Manual.

| Who reads it | Word | Examples |
|---|---|---|
| Anyone, as the product's name | **Ally Good Bots**, or **Good Bots** as a page or nav title | About tab, login wordmark, change log |
| Owners, their teams and Ally staff | **good bot**, **good bots** (lower case mid-sentence) | Your good bot · No good bots yet · Remove from good bot · Good bot owner |
| Short actions, where the deck already does | **bot** | Make a bot · Show good bots |
| People chatting with a bot (bot page, WhatsApp, widget, the bot's own words) | **bot** | This bot isn't available right now · Yeh bot abhi available nahi hai · Hello, I'm the bot for {name} |

Mind the article: "an assistant" becomes "a good bot" or "a bot". The bot still says plainly that it
is automated and not a person or a therapist: only the noun changes.

Unchanged on purpose: code names, file and folder names, routes and URLs (`/assistants`), API paths and
fields, database columns, role keys (`ASSISTANT_OWNER`), CSS classes, test ids, the chat-message role
`assistant`, the `{assistant}` placeholder (filled with the bot's name), code comments, Swagger
summaries, and historical records (build notes, PR write-ups, eval results, archives, logs, change
logs). Other products that use "assistant" in its ordinary sense (Simulation Studio, the Ally guide,
the roadmap's idea agent, the analytics glossary) keep it.

## Screens (mockups)
- `screens/good-bots-1.png` — Home: list of bots
- `screens/good-bots-2.png` — Step 2: define the bot's job, with live preview
- `screens/good-bots-3.png` — Step 3: teach it (documents, websites, Q&A)

Status: the direction is built. Its values live in the design-system library's `good-bots` look; the mockups above are the original design.
