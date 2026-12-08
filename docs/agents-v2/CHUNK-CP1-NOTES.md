# Chunk CP1 notes: chat page looks (presets plus a few controls)

> Built, waiting for review. Stops 1–3 (`CP1-STOPS.md`: mock `cp1/mock/look.html`, texts `TEXTS-CP1.md`, the retired fields) approved 7 Dec with the answers in its "Decisions". The PR waits for MM1 to merge, then rebases on it (the brief's order).

## What it does

- **Share → Chat page** is four tabs: **Link and QR** (link, QR, your own web address, whether the page is on, business name), **Look**, **Before the chat**, **Limits**. Look replaces the old Look and feel.
- **Five presets** (Calm, Warm, Clinic, Bold, Minimal), each a complete look in light and dark: colours, heading and text font, corners, top bar style. "Suggested for" names the templates each suits; a new page starts with its template's preset; every page saved before CP1 shows as **Minimal** with its own colour and logo.
- **Controls on top:** logo; brand colour (swatches or Exact colour); cover image; the assistant's picture and name; welcome line plus a picture or sound from "What it can send"; suggested questions (up to 4); font (5); Light, Dark or Follow the device; the website bubble (brand colour or dark, left or right, its words). **Back to the preset** resets colour, font, light or dark and the bubble colour, with Undo.
- **Live preview** beside the controls (Start, Chat, Website bubble; Phone or Computer); below 900 px a **Preview** button opens it as a sheet.
- **Publish changes:** before an assistant first goes live the look saves as you go (as before). After, the whole look is one staged working-copy field, `pageLook`: drafts until **Publish changes** in the header, no safety check and no cost.
- **Never relaxed:** crisis information is on the first screen and above every chat, in one fixed style (fixed colours per light/dark, fixed font, red border) that no preset, colour, font or cover reads. Crisis replies are drawn in that style, with no picture and no media. The AI notice has its own fixed style. The brand colour is only ever a fill, never text.

## Code map

| Where | What |
|---|---|
| `ally-be/src/chatbot/type/page-look.ts` | Preset and font ids, each preset's default colour and font, the readable-colour rule (`textOnColour`, `nearestReadable`), `COLOUR_REFUSED`, `presetForTemplate` |
| `ally-be/src/chatbot/bot-page/page-look-value.ts` | `PageLook` (the staged value), `lookOf(settings)` (pre-CP1 pages read as Minimal, light, no cover), `parsePageLook` (shape and readable colour) |
| `ally-be/src/chatbot/bot-page/welcome-media.ts` | The seam to MM1's library: `WELCOME_MEDIA_SOURCE`, `WelcomeMedia`; `NoWelcomeMedia` until MM1 merges |
| `bot-page.service.ts` `saveBrand` / `saveLook` / `resolveBrand` / `view` | The CP1 rules on save (below); cover, avatar and welcome media resolved for visitors; the owner view carries `look` and `helplineCrisis` |
| `bot-page-public.service.ts` | `PublicLook` (preset, font, theme, cover, avatar, `onAccent`, welcome media); the bubble's colour; `crisis: true` on crisis replies (history and stream) |
| `bot-page-otp.service.ts` | The code email keeps a white-text-safe colour (a page colour may now carry dark text) |
| `bot-draft/working-copy/*`, `bot-draft/service/bot-draft.service.ts`, `dto/bot-draft.dto.ts`, `type/bot-draft.type.ts` | `pageLook` staged: live value, edit path, Apply writes through `saveLook` |
| `assistant-copilot/config/config-fields.ts` | `pageLook` labelled "Chat page look", read-only for the copilot |
| `entity/bot-image.entity.ts`, `dto/bot-image.dto.ts`, `type/bot-page.type.ts` | `avatar` image kind; CP1 brand fields; `theme` and `coverImage` no longer refused |
| `ally-web/.../botPage/look/` | `presets.ts` (the five looks, fonts, fixed crisis colours), `style.ts` (look → CSS variables), `fonts.ts` (chosen font only; other Indian scripts on demand), `parts.tsx` (avatar, welcome media), `useDeviceDark.ts`, `look.css` |
| `botPage/screens/{Cover,Chat,Access}.tsx`, `components/parts.tsx` | Cover photo, crisis block on start and chat, avatar beside replies, crisis replies, cover band in the header |
| `ally-web/.../pages/AssistantHome/look/` | `ChatPageTabs`, `LookTab`, `LookPreview`, `useLookEditor`, `useWelcomeMediaItems` (empty until MM1), `look.css` |
| `pages/AssistantHome/copy/cp1.ts` | Owner texts, generated from the approved mock by `docs/agents-v2/cp1/texts.mjs` |
| Removed | the old Look and feel screen (`LookAndFeel`, in `pages/WhatsAppBot/`) and its test, replaced by the Look tab; `botPage/theme.ts` `themeVars` (unused) |

## Decisions

1. **The colour rule:** white or near-black (`#111114`) text, whichever reads at 4.5:1; refused (400 `colour_unreadable`, with the nearest darker and lighter readable shades) only when neither does. Stored as chosen, never darkened. A colour sent unchanged keeps what is stored, so pages stage 7 darkened keep their colour (decided 7 Dec).
2. **Pre-CP1 pages stay put.** No preset stored = Minimal, light, no cover, the colour shown today. Values stored before stage 7 (a dark theme, a cover) stay inert and are dropped, not revived, on the page's first CP1 change. The only visible change for them is the heading font (Minimal uses Noto Serif because Instrument Serif has no Devanagari), plus crisis information on the first screen and above the chat, as approved in the mock.
3. **Staging:** one staged field for the whole look, written by the same `saveBrand` checks on Publish changes, so a staged colour can never fail at Publish. The assistant's name and suggested questions keep their existing fields and saves (as on Personality).
4. **Fonts:** each font's CSS is its own chunk, loaded only when used; full-subset files with `unicode-range`, so a page fetches Devanagari only when Hindi appears. The other eight Indian scripts' Noto Sans faces are declared only when a page's text contains that script. Crisis information's font (Noto Sans) is always declared.
5. **Cover:** a 58% black layer under the chat header's text (white text ≥ 5.3:1 over any picture). On the first screen the cover takes the existing 20d cover slot, with no words on it. Covers must be at least 1200 px wide.
6. **The bubble:** brand colour or dark (two choices, both pass contrast); position and words are the existing `widget.position` / `widget.label`.
7. **Bold's "Suggested for"** matches templates by key (`cowork`, `coach`, `event`); none is installable yet.

## Fonts: added weight and slow 3G (decided 7 Dec: record both)

The production build served by `vite preview`, phone width, Chrome's "Slow 3G" profile (400 ms latency, 400 kbit/s), cache off, the start screen. "Fonts" is every font file the page downloaded, so it includes the always-declared crisis font (Noto Sans) and Geist from the shared v2 fonts. The page's JavaScript is 69.8 KB gzipped, within its 70 KB budget (welcome media loads only on pages that have it).

| Preset (font) | English: fonts | Hindi: fonts | First screen shown | All fonts in (English / Hindi) |
|---|---|---|---|---|
| Calm (Clean: Geist) | 66 KB | 203 KB | 2.5 s | 4.8 s / 7.5 s |
| Warm (Friendly: Baloo 2) | 97 KB | 228 KB | 2.5 s | 5.4 s / 8.1 s |
| Clinic (Plain: Noto Sans) | 40 KB | 114 KB | 2.5 s | 4.3 s / 5.8 s |
| Bold (Rounded: Mukta) | 102 KB | 273 KB | 2.5 s | 5.5 s / 9.0 s |
| Minimal (Classic: Noto Serif + Noto Sans) | 55 KB | 129 KB | 2.6 s | 4.6 s / 6.2 s |

- The first screen never waits for fonts (`font-display: swap`): it shows in about 2.5 s with every preset; the fonts swap in after.
- Only the chosen font loads, and Devanagari only when Hindi is on the page (checked: an English page fetched no Devanagari file). Minimal's heading font (Noto Serif) is declared up front rather than on demand: every page saved before CP1 is Minimal, and a late declaration drew the first screen in a fallback serif. Declarations cost CSS only; the files download when drawn.
- **Fixed while measuring:** an older shared rule (`.brand-surface :lang(hi)` in `tokens.css`) forced Noto Sans Devanagari on every element of a Hindi page, so the chosen font never showed in Hindi. It no longer applies to the chat page (each CP1 font stack carries its own Devanagari face); Hindi pages now use Baloo 2's and Mukta's own Devanagari, and Clinic and Minimal Hindi pages dropped from 229 KB and 244 KB to 114 KB and 129 KB.

## Mismatches and corrections

- **The mock's "colour that fails" example was wrong.** `#208C7C` reads with near-black text (4.58:1), so the build accepts it with dark text. The mock and tests now use `#1E8878`, which fails both ways (4.33 and 4.35). Colours neither text reads on are a narrow band (luminance about 0.183–0.200). Screenshot `cp1/screens/07` still shows the old colour code.
- The brief says "Share → Chat page"; in code that's the Channels section's Reach part.
- **Two existing tests changed with the approved behaviour:** `CrisisAndBlocked.test.tsx` (the crisis block is now also above the chat, so the assertion looks inside the notification) and the Channels e2e (it expected Look and feel's phone preview on Share; it now expects the Chat page tabs). `LookAndFeel.test.tsx` went with the component.

## How to test

- ally-be: `npx jest src/chatbot/bot-page/test/cp1-look.spec.ts src/bot-draft/test/working-copy.service.spec.ts`.
- ally-web: `npx vitest run --config apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/botPage/__tests__/Look.test.tsx` (every preset's contrast, light and dark; the resolver; crisis replies; welcome audio).
- Playwright: `e2e/look.e2e.ts` (every preset × light/dark × start/chat at 1440 and 390: axe with every A/AA rule, the crisis block's fixed style, Devanagari drawn; the cover layer; the bubble; the owner's refused colour and preset preview). `CP1_SHOTS=<dir>` saves each preset's screens.
- By hand: Share → Chat page → Look on a live assistant; change the preset and colour; the header says "1 change not published yet"; the public page is unchanged until **Publish changes**.

## Open questions

1. The assistant's name and suggested questions on the Look tab save as they do on Personality. On a live assistant, should they wait for Publish changes like the look does?
2. Welcome media is wired to MM1's library through one seam; it goes live when MM1 merges and this branch rebases on it.
