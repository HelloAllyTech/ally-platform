# MM1 Step 0: findings and plan (7 Dec 2026)

> Stop 1 of `chunk-mm1.md`. What I found, what I plan to build, and the questions only Shehbaz can answer. **Approved 7 Dec**; the decisions are in §4.

## For CP1: the library's data shape (read this first)

CP1's welcome-media slot uses library items by **id**. It shouldn't copy any file. Each item is one row of a new table, `chatbot_media`, keyed by `chatbot_id`. The API returns this shape (`ChatbotMediaItem`):

```ts
type MediaKind = 'image' | 'video' | 'audio' | 'document';

interface ChatbotMediaItem {
  id: string;                 // uuid. CP1 stores this, e.g. welcome.mediaId
  chatbotId: string;
  kind: MediaKind;
  title: string;              // 1–80 chars, owner-facing and offered to the agent
  sendWhen: string;           // "Send this when…", 1–160 chars, required
  caption: string | null;     // ≤ 1024 chars, shown with it (WhatsApp: image/video/document only)
  altText: string | null;     // images: required. Video: optional (describes the poster)
  languages: string[];        // [] = all languages. Otherwise ISO codes, e.g. ['hi','en']
  active: boolean;            // on/off
  file: {
    name: string;             // the original file name, shown on document cards
    mimeType: string;         // after conversion: image/jpeg, video/mp4, audio/mp4, application/pdf
    sizeBytes: number;        // what is stored, all variants counted (used for the cap)
    durationSec: number | null;   // video/audio
    width: number | null; height: number | null;  // image/video
  };
  sourceDocumentId: string | null; // set when picked from the assistant's existing documents
  status: 'live' | 'new' | 'changed' | 'removed'; // against what people see (Publish changes)
  createdAt: string; updatedAt: string;
}
```

- **Links never sit on the item.** A caller asks for `GET /v1/chatbots/:id/media/:mediaId/links` (owner side) or gets links inside a public message (visitor side). Each link is signed for one hour.
- **For a welcome slot,** CP1 can call `MediaLibraryService.liveItem(chatbotId, mediaId)`. It returns the published item or null (removed, off, or never published) and does no matching, so the welcome never depends on `sendWhen`.
- **The shape is fixed from now on.** If it has to change, I'll put the change in `CHUNK-MM1-NOTES.md` under "Changes to the shape" before pushing.

## 1. Findings

### WhatsApp limits (official docs, checked 7 Dec)

| Type | Meta Cloud API | Gupshup partner v3 | Gupshup self-serve | **Ally accepts (the stricter)** |
|---|---|---|---|---|
| Image | jpeg, png, static webp (converted); 5 MB; up to 4096 px | Copies Meta's limits | jpeg, png; 5 MB | **jpeg, png, webp in. Stored as JPEG (WhatsApp) plus WebP (page). 5 MB in, 4096 px** |
| Video | mp4, 3gpp; 16 MB; H.264 + AAC | mp4, 3gp; 16 MB | mp4, 3gpp; 16 MB | **mp4, mov, 3gp in. Converted to MP4 (H.264 Baseline + AAC, faststart). 16 MB after converting** |
| Audio | aac, amr, mp3, m4a, ogg (Opus, mono only); 16 MB | Same | Same | **mp3, m4a, aac, ogg/opus, amr, wav in. Converted to M4A (AAC). 16 MB** |
| Document | pdf, doc(x), xls(x), ppt(x), txt; 100 MB | 100 MB | Any; 100 MB | **PDF only, 25 MB** (WA-A's in-memory cap, `WHATSAPP_DOCUMENT_MAX_BYTES`) |
| Sticker | webp 100/500 KB | Not stated | 100 KB, static | **Not offered** |

- **Captions:** up to 1024 characters on image, video and document. Audio and sticker have no caption on either route, and Gupshup self-serve has none on documents either. A caption on audio is shown on the chat page only. On WhatsApp it goes into the reply text that comes before the audio.
- **Sending by link:** Meta keeps a linked file for 10 minutes, and each send gets a freshly signed URL, so that doesn't bite. Error 131053 means the MIME type doesn't match the file. Converting on upload means our stored type always matches. Meta notes that sending by media id is faster, and WA-G already built `uploadMedia` on Gupshup. I'll keep sending by link, as WA-A does, and leave media ids for later.
- **Voice notes:** audio only shows as a voice note when it's OGG/Opus, sent with `voice: true`, and 512 KB or smaller. The owner's recordings go as an ordinary audio message, which is enough for a welcome message in Hindi.
- **Not verified:** Meta's rules on redirects, Content-Type headers and timeouts for linked files. Presigned S3 links have no redirect and return the stored type.

### What the chat page can play (low-end Android, iOS Safari)

- **Play everywhere:** MP4 (H.264 + AAC), MP3, M4A. WebP and JPEG show everywhere.
- **Don't play reliably:** 3GP, AMR, raw `.aac`, and OGG/Opus on iOS before 18.4.
- **So I convert everything on upload,** with ffmpeg, which is already in ally-be's Dockerfile and used through `fluent-ffmpeg` in `voice-preview`. One stored file then plays on the page and is valid on both WhatsApp routes. Video is H.264 Baseline without B-frames, for weak decoders. Each video gets a small WebP poster (about 768 px, about 40 KB) for lazy loading.

### Storage and signed links today

| What | Bucket | Link |
|---|---|---|
| WhatsApp media (WA-A) | the private audio bucket, `wa-media/<chatbot>/<conversation>/<message>.<ext>` | Presigned for 10 minutes (`WA_MEDIA_SIGNED_SECONDS`) |
| Bot images (20d) | `botImagesBucket`, content-hashed keys | Dashboard: presigned for 15 minutes. Visitors: the public proxy `/v1/public/bot-images/:slug/:file`, cached for a year, served only while the page is live and its brand uses the image |
| Knowledge documents | `kb_documents.file_url` | Presigned on demand |

The brief says private files with signed links, so library media goes in the **private audio bucket** (where WA-A media already is) under `assistant-media/<chatbot>/<id>/…`. The links are:

- **The chat page and the Inbox:** presigned for 1 hour, made fresh each time a conversation loads.
- **WhatsApp:** presigned for 10 minutes, as WA-A does.

Images still go through `image-check.ts`. It works out the type from the bytes, re-encodes the image (which drops EXIF and GPS data), and refuses anything over 6000 px. The only change is that it also makes a JPEG for WhatsApp.

### How `send_source_file` works end to end

1. **Turning it on:** `abilities.send_source_file = do_it` in the bot's own stored settings (`AgentToolRegistry.servedFor`). There is no dashboard switch.
2. **The run:** ally-ai offers the tool. The model names a document by title. The gateway checks it against the assistant's own `kb_documents` and records `{document_id, will_send}` in `tool_runs`. Nothing is sent from inside the run.
3. **After the reply, WhatsApp only** (`whatsapp-inbound.service.ts` `sendSourceFiles`): it reads the run's `tool_runs`, rechecks the file, signs it for 10 minutes, and sends a `document` with `sendMedia`. That's at most 2 per run, each saved as its own message (`handled_by source_file`) whose body is the title.
4. **Elsewhere:** the chat page ignores it. The Inbox shows that message as a plain text bubble with no file.

**Recommendation: `send_media` goes beside it, not instead of it.**

- **They're asked for differently.** `send_source_file` runs when someone *asks for* a document ("send me the form"), choosing from every document in the assistant's sources. `send_media` attaches an owner-tagged item when the conversation *matches its line*, at most one per reply, with rules about repeats.
- **Merging would change existing behaviour.** Folding them together would change WA-A's tool description, its tests and every opted-in assistant's requests.
- **Both use one send path.** I'll widen the after-reply sender into a single `sendRunMedia` that sends `send_source_file` documents as today and `send_media` items as their own kind. WA-A's tests stay unchanged.
- **One later step for you:** once the library exists, a PDF picked into it covers most of what `send_source_file` does. Whether to retire `send_source_file` is your call, after MM1.

### Other facts from the code

- **The at-risk rule:** nothing checks "flagged in the last 24 hours" yet. Conversations only have `safety_first_at` and `safety_level`. I'll add `isAtRiskWithin24h(conversationId, contactId)`, which looks for any `crisis` message from the assistant to this contact (any of their conversations with this assistant) in the last 24 hours, or `safety_first_at` in that window. It needs no migration.
- **No other tool works this way.** `send_media` is the first gateway tool that is on because data exists, not because of `abilities`. The gateway's step 4 (`abilityFor === 'do_it'`) gets one explicit exception for it: it's on when the assistant has at least one live, active item. The run token still has to name it.
- **The chat page has no media yet.** `PublicMessage`, `PublicFinal` and `ChatItem` have no attachments. Reply parts are stored on `retrievalMeta.page_card` and rebuilt on reload. Media gets its own `retrievalMeta.media`, which holds the item id, with links signed on each read. The website bubble is an iframe of the same page, so one renderer serves both.
- **Mismatch: the chat page has no dark mode.** Since stage 7 it is always light (`botPage/theme.ts:44`), but the brief asks for screenshots in light and dark. I'll test the page in light, and the admin library in light and dark if the admin has dark mode. Otherwise the dark tests are dropped, and I'll note it.
- **Mismatch: a design doc is missing.** "Ally Assistants Design.md", the design review the brief cites, isn't in the repo. I used `DESIGN.md` and the code.
- **Publish changes:** live values are on the chatbot, and staged edits are in the working copy (`STAGED_FIELDS`, with sources as the pseudo-field `pendingDocumentIds`). The library copies the sources pattern (§2.1).

## 2. Plan

### 2.1 Data (ally-be migration)

The `chatbot_media` table:

- **Identity:** `id`, `chatbot_id`, `tenant_id`, `kind`.
- **The draft fields:** `title`, `send_when`, `caption`, `alt_text`, `languages text[]`, `active`.
- **The file:** `source_document_id`, `bucket`, `key_main`, `key_page` (WebP for images), `key_poster` (video), `mime_type`, `size_bytes`, `duration_sec`, `width`, `height`, `sha256`, `file_name`.
- **Publish:** `live jsonb` (the published copy of the draft fields, or null if never published), `removed_at` (a staged removal).
- **Bookkeeping:** `created_by`, `created_at`, `updated_at`.
- **Indexes:** on `chatbot_id`, and unique on `(chatbot_id, sha256)` for files that haven't been removed, so the same upload isn't stored twice.

How Publish changes works with this table:

- **Live assistant:** edits change the draft columns. `status` is worked out from the draft against `live`. The working copy's `pending` counts library changes (one line per item: "Added: Map to our clinic"), and `apply` copies draft to `live`, or deletes a removed item's row and files.
- **Assistant not live yet:** edits reach `live` at once, like the other fields.
- **People only ever see `live`:** the agent's offer, the welcome slot, and the links.

### 2.2 Upload and checks (ally-be)

`MediaLibraryController` under `v1/chatbots/:id/media`:

| Route | Who |
|---|---|
| `GET` list | `@ChatbotRole(VIEWER)` |
| `POST` multipart upload | `EDITOR` |
| `POST from-document` (pick an existing PDF) | `EDITOR` |
| `PATCH :mediaId` | `EDITOR` |
| `DELETE :mediaId` | `EDITOR` |
| `GET :mediaId/links` | `VIEWER` |
| `POST :mediaId/try` | `EDITOR` |

How an upload is checked:

1. **The type:** worked out from the bytes (PNG, JPEG or WebP; `ftyp` for MP4, MOV or 3GP; MP3 frames or ID3; OGG; AMR; WAV; `%PDF-`). The name and the claimed type are ignored. Anything else is refused with `wrong_type`, including a renamed `.exe` (MZ), ELF, a zip or a script.
2. **Size limits:** checked before converting (in at most 50 MB for video, 16 MB for audio, 5 MB for images, 25 MB for PDFs) and after (the WhatsApp limits above).
3. **Conversion:** images through `image-check`. Video and audio through ffmpeg, in a temporary folder with a 60-second limit. A video over 3 minutes is refused, since it wouldn't fit in 16 MB at a watchable quality.
4. **The assistant's cap:** 200 MB, all variants counted, refused with `over_cap` (to be confirmed, Q2).
5. **Refusals:** each one is a plain reason from `TEXTS-MM1.md`.

### 2.3 The tool: `send_media`

**In ally-be:**

- **When it's offered:** the run request gets `media_items: [{ref: "m1", title, send_when, kind}]` (at most 20, live and active, matching the conversation's language or set to all languages) and the token names `send_media`. Only when all of these hold:
  - the list isn't empty;
  - the contact isn't at risk within 24 hours;
  - the channel can show media (the page, the bubble, WhatsApp, and Try it).
- **What it receives:** `send_media({ ref, asked_again? })`, where `ref` is the short id from the list. File contents never go to the model.
- **The gateway's refusals:** `already_attached` (one per reply), `already_sent` (this item was already sent in this conversation, unless `asked_again`), `no_such_item`, `not_now` (at risk). It records `{media_id}` in `tool_runs`.
- **After the run:** media is attached only if the final reply is a normal answer. It's dropped on a crisis, emergency, safeguarding, limit, refusal (decline or blocked), a failed or timed-out run, or a hand-over line. That rule is one function, `mediaAllowedFor(decision)`, with a test for each case.

**In ally-ai:**

- The new tool `tools/send_media.py`. Its description (in `TEXTS-MM1.md`) says to attach at most one item, only when its line clearly fits this question or the step just done, with the reply still answering on its own.
- A short "What you can send" block lists the items as `- m1 · "Map to our clinic" · send when: someone asks where we are`.

**The reply check (`check/`):**

1. **A promised file that didn't go:** a reply that promises a file it didn't attach ("I've attached…", "here's a photo/video/map…", "sending you…", in English, Hindi and Hinglish) loses that sentence. It's a deterministic rule like `_PROMISES_TO_REMEMBER`, and it's logged.
2. **An attachment whose line doesn't fit:** checked deterministically, with no extra AI call (the brief says choosing costs nothing beyond the normal run). If the item's `send_when` and the turn (question, the reply, and the step just done) share no content words after normalising, it's logged as `media_mismatch` for the gaps report and not blocked. This will miss Hindi paraphrases, and I'd rather log than wrongly block (Q4).

### 2.4 Sending and showing it

- **The chat page and bubble:** the `final` event and the conversation history get `media: [{id, kind, title, caption, alt, url, pageUrl?, posterUrl?, fileName, sizeBytes, durationSec}]`. It renders under the reply bubble, before sources:
  - an image inline (`loading=lazy`, with width and height set), tap to enlarge in a dialog;
  - a video with its poster, `preload="none"` and `controls`, never autoplaying;
  - audio with `<audio controls preload="none">` and its caption;
  - a PDF as a card with its name, size and "Open".
- **WhatsApp, both routes:** the reply text goes first. Then `sendRunMedia` sends a native `image`, `video`, `audio` or `document` by a 10-minute link, with the caption in the reply's language. It's saved as its own message (`handled_by media`) with the attachment, so the Inbox's `MessageFiles` shows it with ticks.
  - **Outside the 24-hour window,** nothing is sent. That case would need a template with a media header, which I'll note for later.
  - **`WhatsAppMedia.kind`** gets `video` and `audio`, and `WHATSAPP_MEDIA_LIMITS` gets their rows. The payload builder is shared, so Gupshup gets the same JSON.
- **The Inbox:** media messages show the item's title ("Sent: Map to our clinic") above the file, and `source_file` messages get their file too (a small fix).
- **Try it per item:** "Ask something that should send this" runs one Try it turn on the draft, a normal preview run, and shows "Attached" or "Not attached", plus the reply.

### 2.5 Screens (mocked at Stop 2 before building)

- **Assistant home → What it knows → a new part, "What it can send"** (name in Q1):
  - the list of items (thumbnail, title, "Send this when…", type and size, languages, on/off, live/changed);
  - Add (upload, or pick from the assistant's documents);
  - an edit drawer, Try it, and a storage bar ("34 MB of 200 MB").
- **Who can do what:** viewers see it read-only. Editors and owners manage it.
- **Bot page:** the four media renderings at 390 and 1440.
- **WhatsApp:** a transcript mock (reply, then the media message), for both routes.

### 2.6 Tests

- **ally-be (Jest):**
  - type detection, including the renamed executable;
  - the limits for each type;
  - conversion (small fixtures; skipped with a note if ffmpeg is missing on CI, though CI's image has it);
  - the cap;
  - the publish states;
  - the gateway refusals;
  - `mediaAllowedFor` for each kind of reply;
  - the at-risk 24-hour rule;
  - WhatsApp payloads for the four kinds on both routes, recorded;
  - a new item reaching people only after publishing.
- **ally-ai (pytest):** the tool's schema, the prompt block, and the check rules (promised file, mismatch logging).
- **ally-web (Vitest, Playwright and axe):** the library screens; the four renderings at 1440 and 390; refusal messages.
- **Evals:** a media set in `evals/usecases/`: 10 matching questions and 10 near-misses, in English and Hindi, on one assistant with 4 items. Passing means the right item at least 9 times out of 10, and wrong attachments at most 1 in 10. **It runs only when E2E isn't in its quiet run.**

### 2.7 Running locally

- **Postgres:** `postgresql@16` from Homebrew (none is installed), run from the scratchpad on **localhost:5481**, database `ally_mm1`, TCP only.
- **Redis:** none of my own unless a spec needs it.
- **Dev servers:** ally-be on **:8021**, ally-ai on **:3021**, the admin on **:8098** with live reload off.
- **Docker:** untouched, along with :8081 and every other worktree.

## 3. Questions for Stop 1

1. **Name and place:** "What it can send", as a third part of **What it knows** (beside What it learned and Lists), or its own tab?
2. **The storage cap:** 200 MB per assistant?
3. **Documents:** only PDF, or also Word, Excel and PowerPoint as WhatsApp allows? (PDF previews everywhere. Office files only download on the page.)
4. **A mismatched attachment:** log it only (my recommendation, no AI cost), or block it?
5. **`send_source_file`:** keep it unchanged beside `send_media` (my recommendation), or fold it into `send_media` now?

## 4. Decisions (Shehbaz, 7 Dec)

1. **"What it can send"** is a third part of **What it knows**, beside What it learned and Lists.
2. **The storage cap is 200 MB per assistant.**
3. **Documents are PDF only for now.** Images, video and audio work as planned.
4. **A file that doesn't fit its line is logged, not blocked.** The library shows a note on that item ("Sent N times when it may not have fitted") with the examples. This needs `media_mismatch` rows stored per item with the question and the reply, not just logged.
5. **`send_source_file` stays unchanged** beside `send_media`, and they share one send path.
6. **The chat page being light-only is fine;** CP1 adds dark. The design review is in the claude.ai project, not the repo. `DESIGN.md` and the code were the right sources.
