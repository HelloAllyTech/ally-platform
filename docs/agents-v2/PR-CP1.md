# [CP1] Chat page looks: five presets plus a few controls

Brief: `docs/agents-v2/chunk-cp1.md`. Stops (mock, texts, retired fields), approved 7 Dec: `docs/agents-v2/CP1-STOPS.md`. Notes (code map, decisions, how to test, open questions): `docs/agents-v2/CHUNK-CP1-NOTES.md`.

## What this does

- **Share → Chat page is four tabs:** Link and QR, **Look**, Before the chat, Limits. The Look tab replaces the old Look and feel.
- **Five presets:** Calm, Warm, Clinic, Bold and Minimal. Each is a complete look in light and dark, checked for AA contrast and with axe, in English and Hindi. A new page starts with the preset its template suggests. Every page saved before CP1 shows as **Minimal**, with its own colour and logo.
- **Controls on top of a preset:**
  - Logo.
  - Brand colour. The page puts white or black text on it, whichever is readable; a colour that neither can be read on is **refused**, with the reason and "Use a darker / lighter shade". It's never darkened silently.
  - Cover image.
  - The assistant's picture and name.
  - Welcome line, plus a picture or sound from "What it can send" (MM1).
  - Up to 4 suggested questions.
  - 5 fonts, all of which cover Hindi and other Indian scripts.
  - Light, dark, or follow the device.
  - The website bubble: brand colour or dark, left or right, and its words.
  - **Back to the preset**, with Undo.
- **Live preview:** phone or computer; Start, Chat or Website bubble. Below 900 px, a Preview button opens it.
- **Publish changes:** on a live assistant the whole look is one staged field, `pageLook`. People see it only after Publish changes. There's no safety check and no cost. Before go-live it saves as you go, as before.

## Never relaxed

- **Crisis information** sits on the first screen and above every chat, in one fixed style (fixed colours for light and dark, a fixed font, a red border). No preset, colour, font or cover reads into it.
- **Crisis replies** are drawn in that fixed style, with no picture and no media. They're flagged `crisis: true`, both when they arrive and when a chat is reloaded.
- **The AI notice** has its own fixed style.
- **The brand colour** is only ever a fill, never text.

## Retired fields (Stop 3, approved)

- **Back, with checks:** avatar (uploaded and checked like the logo, not a pasted link), cover (behind a fixed dark layer, at least 1200 px wide) and dark mode (every preset is tested in dark).
- **Replaced by Font:** heading style.
- **Still retired:** subtitle, disclaimer and footer link.
- **Pages from before stage 7:** a dark theme or cover they stored is never brought back.

## Tests

- ally-be:
  - `cp1-look.spec` (27): the colour rule, pre-CP1 pages, template presets, images, the bubble, welcome media and the staged value.
  - The working copy's `pageLook` (3).
  - The related suites (chatbot, bot-draft, assistant-copilot) pass. A streaming spec failed once under machine load and passes on its own.
- ally-web:
  - `Look.test` (20): exact AA contrast for every preset in light and dark, the resolver, crisis replies, welcome audio.
  - botPage, AssistantHome, Onboarding and widget: 2,074 pass.
- Existing tests updated for approved behaviour:
  - the stage 7 public view (theme and cover are back);
  - a light colour is no longer darkened;
  - the list of retired fields;
  - `CrisisAndBlocked` (the crisis block now also sits above the chat);
  - the Channels e2e (it now expects the Chat page tabs).
- Playwright `look.e2e.ts`: every preset × light/dark × start/chat at 1440 and 390 (axe with every A/AA rule, the crisis block's fixed style, Devanagari drawn); the cover layer; the bubble; the owner's refused colour.

## Dependencies

New `@fontsource` packages at 5.3.0 (additions only, no upgrades): `baloo-2`, `mukta`, `noto-sans`, `noto-serif`, `noto-serif-devanagari`, and `noto-sans-{bengali,gujarati,gurmukhi,tamil,telugu,kannada,malayalam,oriya}`. Only the chosen font loads, plus another script's face only when a page uses that script.

## Deploy

- No migration: the brand is JSON in the page settings.
- No prompt changes, and no env changes.

Manual: proposal db287a04-a030-4c4f-b511-84dccd67b16b

🤖 Generated with [Claude Code](https://claude.com/claude-code)
