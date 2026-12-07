# Ally Good Bots — Design System (LOCKED v1)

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
- Radius: buttons 10px, cards 16px, inputs/bubbles 12–14px, chips pill
- Borders: 1px oat/line; dashed 1.5px for "add" cards
- Spacing scale: 8 · 12 · 16 · 24 · 32 · 48 · 56
- Page margin 56px; card grid gap 16–18px
- No shadows, no gradients

## Components
- Button primary: slate fill, ivory text. CTA: clay fill, slate text. Secondary: transparent, 1px line border
- Chip: pill, 1px line border; selected = slate fill
- Card: cloud fill, 1px oat border, label top-left, title + meta bottom
- Chat bubble: assistant = white + oat border; user = slate fill
- Step indicator: chips "1 Name … 5 Share", current = slate fill
- Touch targets ≥ 44px

## Screens defined
Home (assistant list), Define purpose (step 2), Teach / knowledge (step 3).

## Name
Product name: **Ally Good Bots**. Wordmark: "Ally" in slate, "Good Bots" in clay italic.
Audience: nonprofit leaders (non-technical). Tone: warm, plain words, fun but functional. Copy uses "bot", "make a bot", "on shift", "still learning".

## Screens (mockups)
- `screens/good-bots-1.png` — Home: list of bots
- `screens/good-bots-2.png` — Step 2: define the bot's job, with live preview
- `screens/good-bots-3.png` — Step 3: teach it (documents, websites, Q&A)

Status: design only. No application code changed.
