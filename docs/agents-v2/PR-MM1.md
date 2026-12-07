# [MM1] Media in replies: the assistant's media library, `send_media`, chat page and WhatsApp

Owners add photos, videos, recordings and PDFs under **What it knows → What it can send**. Each one has a "Send this when…" line, and the assistant attaches one to a reply when the conversation matches it. The file shows under the reply on the chat page, the website bubble and Try it. On WhatsApp (Meta and Gupshup) it goes as a native message after the reply. The Inbox shows what was sent.

- **The brief, stops and approvals:** `docs/agents-v2/chunk-mm1.md`, with Step 0 in `MM1-STEP0.md`, the mock in `mm1/mock/` and the texts in `TEXTS-MM1.md`, all approved 7 Dec.
- **Details:** `docs/agents-v2/CHUNK-MM1-NOTES.md`.

## What changes

**ally-be**

- **The library:**
  - The `chatbot_media` and `chatbot_media_sends` tables (migration `1994560000000-CreateChatbotMedia`).
  - Uploads are checked by their bytes; a renamed program is refused.
  - Files are converted with ffmpeg: MP4 H.264 Baseline, M4A, JPEG plus WebP, and a video poster.
  - Stored privately in the audio bucket, served by signed links, with a 200 MB cap per assistant.
  - Edits wait for Publish changes on a live assistant (the working copy's `media` pseudo-field).
- **The `send_media` gateway tool:** on while the library has published, active items. At most one per reply, not twice in a conversation unless asked again, and nothing to someone flagged at risk in the last 24 hours.
- **Delivery:**
  - A file goes only with a normal answer or a clarifying question. Never with a crisis, emergency, safeguarding, upset, limit, blocked, refusal, hand-over or failed-run reply.
  - The chat page, Try it, and WhatsApp on both routes (shared `mediaContent` now covers video and audio).
  - A recording's caption ends the WhatsApp reply.
- **The Inbox:** a sent file's title, and `send_source_file` documents now with their file.

**ally-ai**

- The `send_media` tool and the "What you can send" list after it.
- ally-be's result line reaches the next step (`gateway_tool(summarize=…)`).
- The reply check removes a sentence promising a file that wasn't sent.
- The prompt template is unchanged.

**ally-web**

- The library screen: list, add, choose a PDF from documents, edit with Try it, remove with Undo, viewer mode, dark mode.
- Media on the chat page and bubble (photo you can tap to enlarge, video and audio that never autoplay, PDF card).
- Try it and the Inbox show the file.

## Not changed

- WA-A's `send_source_file` is unchanged; it shares the send path.
- The crisis and emergency replies are unchanged.
- The prompt templates are unchanged.
- v1 is unchanged.

## How to test

See "How to test" in `CHUNK-MM1-NOTES.md`. In short: the jest, pytest and vitest suites listed there; the Postgres spec on a migrated `_fresh` database; and `evals/media/run_media.py` for the media eval, which makes real model calls.

## Results

| Where | Result |
|---|---|
| ally-be | 111 new specs, 885 existing in the touched areas (50 Postgres skipped), typecheck and ESLint clean |
| ally-be Postgres (`media-library.pg.spec.ts`, 878 migrations) | 14 passed |
| ally-ai | 822 passed, 1 skipped; flake8, black and isort clean |
| ally-web | 1,590 passed; `tsc` (admin), ESLint and Prettier clean on changed files |
| concepts-lint | ok |
| ally-ai full suite (pre-commit) | ran in the commit hook; two earlier attempts each hit one unrelated timing test under machine load (both pass alone) |
| The media eval, first wording | 7 of 10 right, 1 of 10 on a near-miss (below the bar) |
| The media eval, revised wording (approved 7 Dec, in the code), three runs | **30 of 30 right; 3 of 30 attached on a near-miss (1.0 in 10, at the limit)** |

## Open before merge

- Near-misses sit exactly at the eval's limit (1.0 in 10 over three runs); the steady one is "parking" with a map whose line says "how to reach us".
- Not run: Playwright and axe on the built screens, live WhatsApp sends.

Manual: proposal 13c38664-6557-45c8-8fb4-a25e79693d0b

🤖 Generated with [Claude Code](https://claude.com/claude-code)
