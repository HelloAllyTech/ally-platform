# Chunk MM1 notes: media in replies (in progress)

Branch `feat/agents-v2-mm1`, worktree `~/Desktop/ally/ally-platform-mm1`, from master `e577dae72`. Brief: `chunk-mm1.md`. Step 0 and plan: `MM1-STEP0.md` (approved 7 Dec). Mock: `mm1/mock/media.html`.

## Status

| Step | State | Where |
|---|---|---|
| Stop 1: Step 0 findings and plan | Approved 7 Dec, with decisions | `MM1-STEP0.md` §4 |
| Stop 2: clickable mock (library at 1440 and 390, chat page, WhatsApp transcript) | Approved 7 Dec: a recording's caption goes at the end of the reply on WhatsApp; "Fees and timings" is now On in the library to match the chat page (re-shot) | `mm1/mock/` |
| Stop 3: texts | Waiting for review | `TEXTS-MM1.md` |
| Build | Not started | |

## For CP1: the library's data shape

CP1's welcome-media slot stores a library item's **id** and reads the item through `MediaLibraryService.liveItem(chatbotId, mediaId)`. That returns the **published** item, or null when the item is removed, off or never published. It does no `sendWhen` matching. Links are never stored. They're signed when needed: for one hour on the page and Inbox, and for 10 minutes on WhatsApp.

```ts
type MediaKind = 'image' | 'video' | 'audio' | 'document';

interface ChatbotMediaItem {
  id: string;                 // uuid
  chatbotId: string;
  kind: MediaKind;
  title: string;              // 1–80 chars
  sendWhen: string;           // "Send this when…", 1–160 chars, required
  caption: string | null;     // ≤ 1024 chars (WhatsApp: image/video/document only)
  altText: string | null;     // required for images
  languages: string[];        // [] = all languages; otherwise ISO codes, e.g. ['hi','en']
  active: boolean;            // on/off
  file: {
    name: string;             // the original file name
    mimeType: string;         // after converting: image/jpeg, video/mp4, audio/mp4, application/pdf
    sizeBytes: number;        // everything stored for it (used for the 200 MB cap)
    durationSec: number | null;
    width: number | null; height: number | null;
  };
  sourceDocumentId: string | null; // picked from the assistant's documents
  mismatchCount: number;      // times sent when it may not have fitted (decision 4)
  status: 'live' | 'new' | 'changed' | 'removed';
  createdAt: string; updatedAt: string;
}
```

The table is `chatbot_media`, keyed by `chatbot_id`. What people see is the `live` copy, which Publish changes updates. **Changes to the shape:** none yet. If it changes, the change is listed here before it's pushed.

## The mock (Stop 2)

`mm1/mock/media.html` is one self-contained page. To use it:

- **Getting around:** the yellow reviewer bar at the bottom left jumps between screens and switches the admin to dark, the upload refusal shown, the Try it result and the WhatsApp route. `?clean` hides the bar.
- **Screenshots:** `mm1/mock/{1440,390}-*.png`.
- **Wording:** every fixed text is in the mock's `T` object. Stop 3 generates `TEXTS-MM1.md` from it.

| # | Screen | What to look at |
|---|---|---|
| 1 | Library (editor), and in dark | Storage bar, the four kinds, Live / Not published yet / Changes not published / Off, on/off switch, the mismatch note with examples (decision 4) |
| 2 | Empty | Three examples of what owners add |
| 3a–e | Add a file | Accepted types and limits; "Preparing…" while a video converts; refusals: a renamed program, too big, over 200 MB (also wrong type, video too long in the bar) |
| 4 | Choose from your documents | PDFs only; already added and non-PDF sources disabled |
| 5a–c | Edit drawer | Title, Send this when… (required), Describe the photo (required for photos), Caption, Languages, on/off, **Try it** attached / not attached, Remove (undoable until publish) |
| 6 | Viewer | Read-only, with a note |
| 7, 7b | Chat page | Photo (tap to enlarge), video with poster and controls (no autoplay), recording with caption, PDF card; media sits under the reply, above sources |
| 8 | WhatsApp transcript | Reply text first, then the native media message; recording's caption moves into the reply; Meta and Gupshup notes |

## Notes for later chunks

- **WhatsApp outside the 24-hour window:** a file there needs an approved template with a media header. It's not built in MM1.
- **Sending by media id:** WhatsApp sends would be faster by media id than by link (Meta's advice), and Gupshup's `uploadMedia` already exists.
- **Retiring `send_source_file`:** the library may make it redundant. That's a decision after MM1.
