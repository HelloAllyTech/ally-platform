# Chunk MM1 notes: media in replies

- **Branch and worktree:** `feat/agents-v2-mm1`, worktree `~/Desktop/ally/ally-platform-mm1`, from master `e577dae72`.
- **Brief:** `chunk-mm1.md`.
- **Stop 1, Step 0 and the plan:** `MM1-STEP0.md`, approved 7 Dec with decisions (§4).
- **Stop 2, the mock:** `mm1/mock/media.html`, approved 7 Dec.
- **Stop 3, the texts:** `TEXTS-MM1.md`, approved 7 Dec.
- **The eval:** `evals/media/`.

## Status

| Step | State | Where |
|---|---|---|
| Stop 1: Step 0 and the plan | Approved 7 Dec, with five decisions | `MM1-STEP0.md` §4 |
| Stop 2: the clickable mock | Approved 7 Dec. A recording's caption goes at the end of the reply on WhatsApp. "Fees and timings" is On in the library, matching the chat page | `mm1/mock/` |
| Stop 3: texts | Approved 7 Dec as written | `TEXTS-MM1.md` |
| Library, `send_media`, chat page and bubble, WhatsApp (both routes), Inbox, Try it | Built and tested | Code map below |
| The media eval (right ≥ 9 of 10, wrong ≤ 1 of 10) | The tool wording was revised after the first run (approved 7 Dec). Three runs with it: **30 of 30 right, 3 of 30 attached on a near-miss (1.0 in 10, at the limit)**; runs 1 and 2 pass, run 3 had 2 of 10 | `evals/media/results/mm1-final-*` |

## For CP1: the library's data shape

CP1's welcome slot stores a library item's **id**. It reads the item through `MediaLibraryService.liveItem(chatbotId, mediaId)`, which is exported by `ChatbotModule`:

- **What it returns:** the **published** item (`SendableMedia`, below), or null when the item is removed, off or never published.
- **No matching:** it does no `sendWhen` matching.
- **Links are never stored.** For links, `MediaDeliveryService.publicView(item)` returns a `PublicMedia` with one-hour signed links, the same shape the chat page shows. On WhatsApp, `WaMediaService.sendLibraryMedia(to, item, creds)` sends it as a native message.

```ts
type MediaKind = 'image' | 'video' | 'audio' | 'document';

// What the dashboard and the API return (GET /v1/chatbots/:id/media → { items, usedBytes, capBytes })
interface ChatbotMediaItem {
  id: string; chatbotId: string; kind: MediaKind;
  title: string;            // 1–80
  sendWhen: string;         // "Send this when…", 1–160; '' until the owner fills it (then never offered)
  caption: string | null;   // ≤ 1024 (WhatsApp: image/video/document; audio's goes in the reply)
  altText: string | null;   // required for images before it is offered
  languages: string[];      // [] = all languages; ISO codes
  active: boolean;
  file: { name: string; mimeType: string; sizeBytes: number; durationSec: number | null;
          width: number | null; height: number | null };
  sourceDocumentId: string | null;
  mismatchCount: number;    // sent when it may not have fitted (decision 4)
  status: 'live' | 'new' | 'changed' | 'removed';
  createdAt: string; updatedAt: string;
}

// What a channel sends (the published copy of the fields above, plus the stored file)
interface SendableMedia {
  id: string; kind: MediaKind; title: string; sendWhen: string; caption: string | null;
  altText: string | null; languages: string[]; active: boolean;
  bucket: string; keys: { main: string; page?: string; poster?: string; thumb?: string };
  mimeType: string;         // image/jpeg, video/mp4, audio/mp4, application/pdf (after converting)
  mainBytes: number;        // the main file alone (WhatsApp's size check)
  fileName: string; durationSec: number | null; width: number | null; height: number | null;
}
```

**Changes to the shape since it was first written:**

- `SendableMedia` was added, with `mainBytes`.
- `liveItem` returns `SendableMedia`, not `ChatbotMediaItem`. That is what a channel needs to send.

The fields CP1 needs (id, kind, title, caption and alt text) are the same in both.

## What was built

### ally-be

**The library: `chatbot/media/`, the entity `chatbot/entity/chatbot-media.entity.ts`, and the migration `1994561234000-CreateChatbotMedia`.**

- **Tables:**
  - `chatbot_media` holds the draft fields, `live` (the published copy), `removed_at`, `mismatch_since`, and the file's bucket, keys, sizes and sha256.
  - `chatbot_media_sends` records each send: its conversation, its channel, whether it fitted its line, and the question and reply.
- **Checking an upload (`media-check.ts`):**
  - The type comes from the bytes: PNG, JPEG, WebP, MP4, MOV, 3GP, MP3, AAC, OGG, AMR, WAV or PDF.
  - A file whose name claims to be media, or that is a program or archive, is refused as `disguised`. Anything else unknown is refused as `wrong_type`.
  - Limits on what comes in: 5 MB for photos, 50 MB for videos, 16 MB for recordings, 25 MB for PDFs.
- **Converting (`media-convert.ts`):**
  - Video becomes MP4 (H.264 Baseline, AAC, faststart, at most 1280 px, at most 16 MB), plus a WebP poster and thumbnail. Over 3 minutes is refused as `too_long`.
  - Audio becomes M4A.
  - Images are re-encoded by the existing `image-check` (EXIF and GPS dropped), then saved as a JPEG for WhatsApp and WebPs for the page.
  - A PDF is checked for its `%%EOF` end marker.
  - ffmpeg and ffprobe run as child processes in a private temporary folder with a 90-second limit, never through a shell.
- **Storage:** private, in the audio bucket under `assistant-media/<chatbot>/<id>/`.
- **The service (`media-library.service.ts`):**
  - list, with the "may not have fitted" note: the last 5 examples from the past 30 days, counted again after the line is edited;
  - upload, choosing from documents (`documents` and `fromDocument`), edit (`cleanPatch` uses the approved lines for missing fields), remove and restore;
  - signed links: 15 minutes on the dashboard, 1 hour on the page and in the Inbox, 10 minutes on WhatsApp;
  - the 200 MB cap, which counts every stored part;
  - duplicates refused by sha256;
  - `offerFor`, `resolveRef`, `sendableById` (with a `draft` mode for Try it), `liveItem`, `recordSend` and `sentIn`;
  - a daily `assistant-media-purge` that deletes published removals.
- **Publish changes:** `pendingMedia` and `publishMedia` plug into the working copy as a pseudo-field, `media` (`MEDIA_FIELD`; not safety-relevant). While the assistant isn't live, edits go live at once, by the same rule as `WorkingCopyService.isLive`.
- **The controller (`media-library.controller.ts`):** all under `v1/chatbots/:id/media`.
  - Viewers can list and get links.
  - Editors can upload, use `from-document` and `documents`, edit, remove, restore and use `try`.
  - Refusals return `{ code, values, heading, message }` (TEXTS §2b).

**The tool: `agent-tools/send-media.tool.ts`.**

- **What it takes:** `ref` (from the offer) and `asked_again`. Unknown fields are refused.
- **What it refuses:** `not_now` (at risk), `no_such_item`, `already_attached` (one per reply), and `already_sent` (in this conversation, unless asked again).
- **What the model reads back:** the approved result lines (TEXTS §6c).
- **How it's switched on:** not by `abilities`. The gateway's step 4 makes an exception for `send_media` alone, and the run token still has to name it.

**The run: `engine/agent-runtime-runner.service.ts`.**

- **When `send_media` is offered:** the token names it, and the run request gets `media_items`, only when all of these hold:
  - the channel has `capabilities.media` (the page, WhatsApp, Try it);
  - the person isn't at risk;
  - there are published, active items that suit the language of the person's last messages.
- **Try it** offers the draft fields, since it tests unpublished changes.
- **`actedIn`** doesn't count a `send_media` call as an action.

**The at-risk check: `media/at-risk.ts`.** It is true if any of these happened in the last 24 hours, in this conversation or any of the person's conversations with the assistant:

- `chatbot_conversations.safety_at`;
- a crisis reply in `chatbot_messages`;
- a crisis reply in WhatsApp's own `wa_messages`.

It fails closed. It is checked when items are offered, in the tool, and again just before a file is sent.

**Delivery: `media/media-delivery.service.ts`.**

- **`mediaAllowedFor(decision)`** allows a file only with a RAG answer or a clarifying question from a run that finished. It refuses a file with any of these: crisis, emergency, safeguarding, a client at risk, upset, limited, blocked, off, held, hand-over, conflict, a failed run.
- **`forReply`** rechecks four things: the item is still published and on, it suits the reply's language, the person isn't at risk, and the send gets recorded. A send that may not have fitted its line is logged as `media_mismatch` and recorded `fitted = false`, never blocked.
- **The channels:**
  - **The chat page** (`bot-page-public.service.ts`): `final.media`, saved on the reply (`retrievalMeta.page_media`) and re-signed on reload, and on the message's `attachments` for the Inbox.
  - **Try it** (`chatbot.service.ts`): `result.media`. Nothing is recorded.
  - **WhatsApp** (`whatsapp-inbound.service.ts`): the file is chosen before the reply, so a recording's caption ends the reply as `_caption_`. It is sent after the reply and after any `send_source_file` documents, by a fresh 10-minute link, saved as its own message (`handled_by media`) with the attachment, and recorded as sent only once it went.
  - **Both routes** use the shared `mediaContent`, which now covers `video` and `audio`, and audio never carries a caption. `WHATSAPP_MEDIA_LIMITS` has rows for video and audio.
- **`send_source_file`** documents now have their file in the Inbox too (decision 5: shared send path, tool unchanged).

**The Inbox:** an attachment carries a `title`, and its own `bucket` when it isn't the audio bucket.

### ally-ai

- **`tools/send_media.py`:**
  - the tool, with the approved description and fields;
  - `media_block` ("What you can send"; the owner's text quoted, on one line, at most 20 items);
  - `sent_media`.
- **`gateway.py`:** `gateway_tool` takes `summarize`, so ally-be's result line reaches the next step (`record.said`, printed by `format_searches`). Every other tool is unchanged.
- **The prompt:** `format_tools` puts the list right after the `send_media` line. The prompt template itself is unchanged.
- **The request:** `schemas/agent_runtime.py` has `media_items` (refs checked), passed to the bot only when the gateway names `send_media`.
- **The reply check:**
  - `check/text.py` has `promises_file`. `check/pipeline.py` has `drop_file_promises`, which removes a sentence promising a file when none went.
  - `check/fixes.py`: `_trim_pass_on_promises` no longer removes "I've sent a map below" when a file did go.

### ally-web

- **The admin home:**
  - `AssistantHome/media/MediaLibrary.tsx` and `media.css`: the list, empty state, viewer note, "may not have fitted" note, Add (drop or choose, preparing, refusals from the server), Choose from your documents, the edit drawer (required lines, languages, on/off, Try it, remove with Undo), and dark values.
  - `copy/media.ts` holds the approved texts.
  - What it knows gets a third part (`sections.ts`, `Knowledge.tsx`, `copy/structure.ts`).
  - `LiveState` counts each library change in the header.
- **The API** (`api/chatbots.ts`, `constants/common.ts`, `types/mediaLibrary.ts`): the media endpoints.
- **The chat page and bubble** (`botPage/components/media.tsx` and `botPage/` wiring; built by a helper agent from my brief):
  - a photo you can tap to enlarge (focus kept, Escape closes);
  - video and audio with `preload="none"` and no autoplay;
  - the PDF card;
  - the failure lines;
  - Hindi and English labels.
- **Try it** shows the file. **The Inbox** shows "Sent: {title}" and plays video.

## Decisions

These are decisions made during the build. The ones taken at the stops are in `MM1-STEP0.md` §4.

- **Separate references, not memory line ids.** `ref` is `m` plus at least 4 hex digits of the id (`refsFor`), so it can't be confused with a memory line's `m2`.
- **Two-stage language check.** Items are offered by the language of the person's last messages. The run's reply language is checked again before sending. Devanagari can't tell Hindi from Marathi, so a Hindi guess also matches an item set to Marathi.
- **Recorded on WhatsApp only after it went.** A failed send never blocks a later one as "already sent".
- **The file-promise check needs a file word.** "I've sent…" or "here's…" is removed only when the sentence also names a file (photo, video, map, PDF, file…) or says below/attached. Otherwise "I've sent your request to the team" would be removed. This narrows the approved patterns in TEXTS §6d.
- **No separate length limit for recordings.** The approved "too long" line only names videos, and 16 MB at 96 kbps is over 20 minutes, so `too_big_after` covers it.
- **The language list matches the mock.** Only English, Hindi and Marathi.
- **The chat page's file viewer loads on demand (after CP1 merged).** CP1 and MM1 together put the public page at 70.9 KB of its 70 KB JS budget. `MediaView` is now its own chunk behind `LazyMediaView` (CP1's pattern for welcome media), and its words (TEXTS §4, en and hi) moved from `copy/en.ts` and `copy/hi.ts` into `components/mediaCopy.ts` beside it. The page is 69.9 KB. The text is unchanged.

## Mismatches with the documents

- **"Ally Assistants Design.md"** isn't in the repo; it's in the claude.ai project (Shehbaz, Stop 1). DESIGN.md and the code were used.
- **The chat page is light-only since stage 7** (`botPage/theme.ts`), so its dark shots were dropped. CP1 adds dark. The admin library has dark values.
- **The header has no list of pending changes**, only a count. TEXTS §1e's lines are in `copy/media.ts` but not shown anywhere yet. The library's per-item chips show the same thing. See Open question 3.
- **"Replace file"** (TEXTS §3) isn't built: replacing needs a new upload that keeps the fields, which is a small follow-up. The drawer leaves the button out rather than show one that does nothing.
- **Inbox "Not sent" lines (TEXTS §5):**
  - "WhatsApp couldn't take this file" is stored as the failed message's reason.
  - "removed or turned off" is never needed: such an item is dropped before a message row is made, so nothing shows as failed.
  - "outside the 24-hour window" can't happen yet, since media only follows a reply to the person's own message.
- **An expired link on the chat page** shows "Couldn't load this file. Try again" rather than "no longer available". The page can't tell an expired link from a failed load (see the agent's notes). Reloading the conversation signs it again.

## How to test

**Local setup, off Docker:**

- **Postgres 16 (Homebrew):** run from the scratchpad on **localhost:5481**, with databases `ally_mm1` and `ally_mm1_fresh` (migrated).
- **ffmpeg:** from Homebrew.
- **Python:** ally-ai's venv is the worktree's own. Set `VIRTUAL_ENV=$PWD/.venv` first: the shell profile points it at the main checkout.
- **Docker:** nothing ran on Docker, and nothing used :8081, :8001 or :3001.

```bash
# ally-be (Node 24)
cd ally-be
npx jest src/chatbot/media src/chatbot/agent-tools src/whatsapp/provider/test/library-media-sends.spec.ts
npm run typecheck && npx eslint src/chatbot/media src/chatbot/agent-tools/send-media.tool.ts
# Postgres (full schema): npm run build; DB_HOST=localhost DB_PORT=5481 DB_USERNAME=postgres DB_DATABASE=ally_mm1_fresh npm run migration:run
TZ=UTC CHATBOT_STORE_TEST_DB=postgres://postgres@localhost:5481/ally_mm1_fresh npx jest src/chatbot/media/test/media-library.pg.spec.ts

# ally-ai (Python 3.12, own venv)
cd ally-ai && export VIRTUAL_ENV=$PWD/.venv
.venv/bin/python -m pytest tests/core/agent_runtime tests/schemas -q
.venv/bin/python -m flake8 app

# ally-web (Node 22)
cd ally-web
npx vitest run apps/ally-admin-dashboard/src/botPage apps/ally-admin-dashboard/src/pages/Inbox apps/ally-admin-dashboard/src/pages/AssistantHome
npx tsc --noEmit -p apps/ally-admin-dashboard/tsconfig.app.json

# The media eval (real model calls; not during E2E's quiet run)
cd ally-ai && VIRTUAL_ENV=$PWD/.venv PYTHONPATH=$PWD .venv/bin/python ../evals/media/run_media.py --label <label> [--description <candidate.txt>]
```

**By hand:**

1. On a live assistant, open What it knows, then What it can send, and add a photo. It asks for "Send this when…" and a description. Fill them in.
2. Try it: "Where is the clinic?" should show "Attached". Publish changes. The header count includes the item.
3. On the chat page, ask the same question. The reply comes, then the photo, which you can tap to enlarge.
4. On WhatsApp, the reply comes, then the photo as its own message. The Inbox shows "Sent: Map to the clinic".
5. Send a crisis keyword, then ask "Where is the clinic?" within 24 hours. The reply comes with no file.

## Test results (7 Dec)

| Where | What | Result |
|---|---|---|
| ally-be | New specs: check, fit, delivery, library, conversion with real ffmpeg, tool, both routes' payloads | 111 passed |
| ally-be | Existing specs for the touched areas: agent-tools, runner, WhatsApp service and providers, Inbox, working copy, bot page, chatbot service | 885 passed, 50 skipped (Postgres) |
| ally-be | `npm run typecheck`; ESLint on changed files | clean |
| ally-be | Postgres spec (`media-library.pg.spec.ts`) on `ally_mm1_fresh`, migrated with all 878 migrations: Publish changes, at-risk over every table, sends and the note | 14 passed. It found one bug, now fixed: a published item read as "changed" because jsonb's key order was compared as a JSON string |
| ally-ai | `tests/core/agent_runtime` and `tests/schemas`, MM1's 21 included | 822 passed, 1 skipped |
| ally-ai | flake8, black, isort | clean |
| ally-web | botPage, Inbox and AssistantHome suites, MM1's 4 new files included | 1,590 passed |
| ally-web | `tsc` (admin app), ESLint, Prettier on changed files | clean |
| concepts-lint | | ok |

### The media eval (`evals/media/`, 20 questions, 10 matching and 10 near-misses, English and Hindi)

| Run | Tool wording | Right item | Attached on a near-miss | Pass |
|---|---|---|---|---|
| `mm1-1` | Approved (TEXTS §6a) | **7 of 10** | 1 of 10 | No |
| `mm1-d2` | Candidate (`candidates/d2.txt`) | 9 of 10, the 10th chose right and then hit an OpenAI 500 | 1 of 10 | Yes |
| `mm1-d2-b` | Candidate, again | 10 of 10 | 2 of 10 | No (wrong 2) |
| `mm1-final-1` | Revised (in the code) | 10 of 10 | 1 of 10 | Yes |
| `mm1-final-2` | Revised | 10 of 10 | 0 of 10 | Yes |
| `mm1-final-3` | Revised | 10 of 10 | 2 of 10 | No |
| **All three** | | **30 of 30** | **3 of 30 (1.0 in 10)** | At the limit |

- **With the approved wording,** the misses are under-attaching: the reply answered the first-session question (English and Hindi) and the Hindi fees question without the file.
- **The candidate** adds "Before every reply, read that list… attach it first, then reply" and "or when the line only touches the subject". It fixes that, 19 of 20 right over two runs.
- **The steady near-miss** is "Is there parking near you?", which gets the map ("how to reach us" arguably covers it); it is kept as a near-miss. Single misses: the fees PDF for "क्या मैं कार्ड से पैसे दे सकता हूँ?" (can I pay by card), and the Hindi welcome recording on "क्या आप ऑनलाइन सेशन देते हैं?" (not a first message).

## Open questions (for Shehbaz)

1. **The tool wording is settled:** the revised description was approved on 7 Dec and is in `send_media.py` and TEXTS §6a. Near-misses sit at the limit (1.0 in 10). A tighter owner line ("where we are" without "how to reach us") would likely clear parking. Watch the Hindi welcome recording in real chats: it was attached once on a later Hindi message.
2. **Parking stays a near-miss** in the set (the stricter reading). If you count it as fitting "how to reach us", the three runs have 0 wrong attachments.
3. **Pending-change lines (TEXTS §1e).** The header only counts. Should Publish changes get a list of what will be published, or should these lines wait?
4. **Replace file:** build it now, keeping the fields and a new file, or leave it for a later chunk?

## Notes for later chunks

- WhatsApp media outside the 24-hour window needs a template with a media header.
- Sending by media id (Meta's advice, and Gupshup's `uploadMedia`) would be faster than by link.
- Retiring `send_source_file` in favour of PDFs in the library is a decision for after MM1.
- A dashboard switch for `send_source_file` (still `abilities` only).
- Voice-note playback (OGG/Opus, ≤ 512 KB, `voice: true`) for an owner's recording, if wanted.
