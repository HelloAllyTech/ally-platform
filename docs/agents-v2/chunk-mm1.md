# Chunk MM1 — Media in replies: images, video, audio and documents, on the chat page and WhatsApp (4 Dec 2026, updated 7 Dec)

> Brief for Claude Code. Read `CONTEXT.md`, `DESIGN.md`, `CHUNK-WA-A-NOTES.md` (media in and out, `send_source_file`, S3, signed links), `CHUNK-WA-G-NOTES.md` (Gupshup media), the design review `Ally Assistants Design.md` ("ally-ai agent graph", tools), then this file. <!-- docs-path-lint: planned -->
> **When:** now (changed 7 Dec: features first), beside CM1 and CP1; SF1 comes later, so rebase on it when it merges. Own worktree from up-to-date master, branch `feat/agents-v2-mm1`, own database and ports, off Docker. Tag commits `[MM1]`.
> **Running beside others:** CM1 and CP1 in their own worktrees; E2E and Shehbaz's manual test on the Docker stack. Pause AI calls during E2E's quiet eval run. **CP1 builds its welcome-media slot on your library:** write the library's data shape in your notes early. MM1 merges before CP1.
> **Stops:** (1) Step 0's findings and the plan; (2) a clickable mock of the media library and of media in a chat (page at 1440 and 390, and a WhatsApp transcript) before building screens; (3) every new fixed text and prompt line in `TEXTS-MM1.md`.
> **Never relaxed:** crisis, emergency and safeguarding replies stay fixed text with no media; "no write without a yes"; access control; nothing sent to someone flagged at risk in the last 24 hours except crisis replies.

## Decided (Shehbaz, 4 Dec)

- **The AI picks; the owner tags.** The owner uploads each file with a short **"Send this when…"** line (e.g. "when someone asks where we are", "after a booking is confirmed"). The assistant attaches a file only when the conversation matches that line. Owners don't write rules.

## What exists today

WhatsApp receives voice notes, photos and documents (WA-A); the team can send files from the Inbox; the agent can send one of the assistant's own **documents** with `send_source_file` (opt-in, off by default). The chat page shows text only. Nothing sends images, video or audio as part of a reply.

## Step 0 — Find out, then stop

- Meta's current media limits (types and sizes for image, video, audio, document, sticker) and Gupshup's for both routes; what the chat page can play on low-end Android browsers; S3 storage and signed-link lifetimes today.
- How `send_source_file` works end to end, and whether it becomes `send_media` or sits beside it.
- Plan the data, the tool, the prompt line and the screens. Stop.

## 1. The media library (owner side)

- **Assistant home → What it can send** (one plain place; name to be approved): upload image, video, audio or PDF; or pick one of the assistant's existing documents.
- Each item: **title**, **"Send this when…"** (required, one line), **caption** (optional; shown with it), **alt text** (images; required for the chat page), languages it suits (default all), on/off.
- Checks: type and size against the stricter of Meta's and Gupshup's limits, with a plain reason when refused; file type sniffed, not trusted from the name; stored private in S3, served by signed links.
- Changes reach people through **Publish changes**, like other staged fields. Editors and owners manage it; viewers see it.
- A **Try it** check per item: "Ask something that should send this" runs a test question and shows whether it was attached.

## 2. Sending at the right time

- The agent gets a `send_media` tool (or `send_source_file` widened) only when the library has active items. Each item is offered by its title and "Send this when…" line, never its file contents.
- **At most one item per reply**, and only when the line clearly matches the question or the step just completed (e.g. after a confirmed booking). The reply text must still answer on its own; the media adds to it.
- **Never** with a crisis, emergency, safeguarding, limit or refusal reply; never to someone flagged at risk in the last 24 hours; never the same item twice in one conversation unless asked again.
- The reply check (`check/`) rejects a reply that promises a file it didn't attach, and an attachment whose line doesn't fit (logged for the gaps report).
- The Inbox shows what was sent, with the item's title.

## 3. How it looks

- **Chat page and bubble:** images inline (tap to enlarge), video with a poster and controls (never autoplay), audio with a simple player and its caption, documents as a card with name and size. Alt text and captions always there. Works at 390 px and on slow connections (lazy load, small posters).
- **WhatsApp, both routes (Meta and Gupshup):** sent as native image, video, audio or document messages by link, with the caption in the reply's language; the reply text goes first, then the media. Inside the 24-hour window only (media outside it needs a template with a media header: note it for later, don't build).
- **Audio here is the owner's own recordings** (e.g. a welcome message in Hindi). Spoken replies generated from text are VO1's, not this block.

## 4. Money and limits

- No AI cost for choosing beyond the normal run. WhatsApp sends cost as today. Storage: a per-assistant cap (say 200 MB; confirm at Stop 1), shown on the library.
- Recorded in usage as today; the campaign preview (WA-C) is unchanged.

## Tests

- The agent attaches the right item for 10 matching questions and none for 10 near-misses (added to the use-case suite as a media set, in English and Hindi).
- No media on crisis, emergency, safeguarding, limit or refusal replies; none to an at-risk contact within 24 hours.
- Each type on the chat page (1440, 390, light and dark, axe clean) and as recorded WhatsApp sends on both routes.
- Refused uploads: wrong type, too big, a renamed executable.
- Publish changes: a new item reaches people only after publishing.

## Done when

- [ ] Step 0 and the mock approved; texts approved
- [ ] Library, `send_media`, rendering on page, bubble and WhatsApp (both routes)
- [ ] The media eval set passes (right item ≥ 9 of 10, wrong attachments ≤ 1 of 10)
- [ ] `CHUNK-MM1-NOTES.md`, `PR-MM1.md`, the Progress row; PR opened with `gh`, CI green. Never merge
