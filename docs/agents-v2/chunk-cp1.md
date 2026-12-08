# Chunk CP1 — Chat page looks: presets plus a few controls (4 Dec 2026, updated 7 Dec)

> Brief for Claude Code. Read `CONTEXT.md`, `DESIGN.md`, `ONBOARDING-COPY.md`, the bot page code (`ally-web/.../src/botPage/`, `ally-be/src/chatbot/dto/bot-page.dto.ts`, `chatbot-page.entity.ts`) and the notes of the stage that retired the avatar, subtitle, disclaimer and footer link ("stage 7"), then this file. <!-- docs-path-lint: planned -->
> **When:** now (changed 7 Dec: features first), beside CM1 and MM1. Own worktree from up-to-date master, branch `feat/agents-v2-cp1`, own database and ports, off Docker. Tag commits `[CP1]`.
> **Running beside others:** MM1 is built at the same time in `../ally-platform-mm1`: read its notes for the media library's shape and build the welcome-media slot behind it (§2); don't edit that worktree. MM1 also changes chat page rendering, so keep your page changes in clearly separate components; **rebase on MM1 once it's merged, before your PR.** E2E and Shehbaz's manual test use the Docker stack; pause AI calls during E2E's quiet eval run.
> **Stops:** (1) the presets and controls as a clickable mock at 1440 and 390, light and dark, before building; (2) every new fixed text in `TEXTS-CP1.md`; (3) bringing back any field stage 7 retired: say why it was retired and why this is different.
> **Never relaxed:** crisis information is always visible and readable on every look; the AI notice; text contrast meets WCAG AA in every preset and every owner colour; nothing an owner sets can hide or restyle the crisis block.

## Decided (Shehbaz, 4 Dec)

- **Presets plus a few controls,** not full theming: no custom CSS, no free layout.

## What exists today

Logo, one brand colour, a title, one welcome line, pre-chat questions. The avatar, subtitle, disclaimer and footer link were retired in stage 7. The bubble and custom domains exist.

## 1. Presets (4–6 looks)

Each preset is a complete, tested look (colours, type, corners, spacing, header style, light and dark), named in plain words (e.g. "Calm", "Warm", "Clinic", "Bold", "Minimal"). Every preset passes AA contrast and axe in both modes, reads well in Devanagari and other Indian scripts, and keeps the crisis block in its fixed, prominent style. One is the default for each template.

## 2. Controls on top of a preset

| Control | Notes |
|---|---|
| Logo | As today |
| Brand colour | Used for buttons and accents; the page computes readable text colours, and refuses (with the reason) a colour that can't meet AA |
| Cover image | Optional, behind the header; cropped safely at 390 px; dimmed so text stays readable |
| Assistant avatar and name | Shown on its messages (Stop 3: avatar was retired in stage 7) |
| Welcome line, plus optional welcome media | The media comes from MM1's library (an image or a short audio greeting) |
| Suggested questions | Up to 4 chips on an empty chat, from the assistant's suggested questions; editable here |
| Font | A short list of 4–5 fonts that cover Indian scripts |
| Light, dark or follow the device | |
| Bubble | Launcher colour, position (left or right), and the greeting it shows; same look as the page |

## 3. Editing

- **Share → Chat page → Look:** pick a preset, then adjust the controls, with a **live preview** beside it (phone and desktop toggle; on a phone, a "Preview" button). Changes are drafts until **Publish changes** (UX3 §4). "Back to the preset" resets the controls.
- Every control has a plain one-line hint. Nothing technical (no hex codes unless the owner opens "Exact colour").

## Tests

- Every preset × light and dark × 1440 and 390: axe clean, the crisis block visible and unchanged, Devanagari text renders.
- A brand colour that fails contrast is refused with the reason; one that passes makes readable buttons.
- The bubble matches the page.
- Publish changes: the look reaches visitors only after publishing; an open chat isn't broken by a change.
- Playwright screenshots of each preset for the notes.

## Done when

- [ ] Mock and texts approved; any retired field's return justified
- [ ] Presets, controls, live preview, bubble, Publish changes
- [ ] `CHUNK-CP1-NOTES.md`, `PR-CP1.md`, the Progress row; PR opened with `gh`, CI green. Never merge
