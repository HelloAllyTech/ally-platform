# MM1: new fixed texts, for approval (Stop 3)

Every fixed text chunk MM1 adds, in one place: what owners see, what visitors see, what the server returns, and what the model reads. **Approved by Shehbaz on 7 Dec 2026** as written. Once approved, the code holds these texts in:

| Texts | Where |
|---|---|
| Owner screens (§1–§3) | `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/copy/media.ts` (`MEDIA`) |
| Chat page labels (§4) | `botPage/copy/en.ts` and `hi.ts` (`media` block) |
| WhatsApp and Inbox (§5) | `ally-be/src/chatbot/media/media-copy.ts` and `pages/Inbox/copy.ts` |
| Server refusal reasons (§2) | `ally-be/src/chatbot/media/media-copy.ts` (`MEDIA_REFUSALS`) |
| What the model reads (§6) | `ally-ai/app/core/agent_runtime/tools/send_media.py` and `instructions.py` |

Each is marked `COPY: needs approval` in the code. The owner screens are English only, like the rest of the admin. The visitor labels come in English and Hindi; the Hindi is a draft and needs a native speaker's check, as with BT1 and WA-A. `{braces}` are filled in by the code.

Source of §1–§4: the approved mock's `T` object (`mm1/mock/media.html`, Stop 2, approved 7 Dec).

## 1. Owner screens: What it knows → What it can send

### 1a. Section and part

| Key | Text | OK / change |
|---|---|---|
| Knowledge subtitle (replaces today's) | What your assistant learned, where it came from, your own lists, and what it can send. | |
| Part tab | What it can send | |

### 1b. The library

| Key | Text | OK / change |
|---|---|---|
| Intro | Photos, videos, recordings and PDFs your assistant can send with a reply. It sends one only when the conversation matches its "Send this when…" line, and never with a safety reply. | |
| Storage | {used} of 200 MB used | |
| Add button | Add a file | |
| Pick button | Choose from your documents | |
| Row label | Send this when: | |
| Languages, none chosen | All languages | |
| Switch | On / Off | |
| Edit button | Edit | |
| Kinds | Photo · Video · Recording · PDF | |
| Status: live | Live | |
| Status: new | Not published yet | |
| Status: changed | Changes not published | |
| Status: removed | Removed when you publish | |
| Status: off | Off | |
| Footnote | Changes reach people when you publish them. | |
| Viewer note | You can see what your assistant sends. Editors and owners can change it. | |
| Switch, screen-reader label | On: {title} | |

### 1c. "May not have fitted" note (decision 4)

| Key | Text | OK / change |
|---|---|---|
| Note, several | Sent {n} times when it may not have fitted. | |
| Note, once | Sent once when it may not have fitted. | |
| Show | See examples | |
| Hide | Hide examples | |
| Each example | Asked: "{question}" | |
| Advice | If these were wrong, make "Send this when…" more specific. | |

The note shows the last 5 examples from the past 30 days. It goes away when the owner edits "Send this when…", and the count starts again from that edit.

### 1d. Empty library

| Key | Text | OK / change |
|---|---|---|
| Title | Nothing to send yet | |
| Body | Add a file and say when to send it. Your assistant picks the right moment. For example: | |
| Example 1 | A map of how to find you, sent when someone asks where you are | |
| Example 2 | A welcome recording in Hindi, sent when someone first writes in Hindi | |
| Example 3 | Your price list as a PDF, sent when someone asks about fees | |

### 1e. Publish changes: the line for each pending change

The header's count and button already exist. These are the new lines in its list of pending changes.

| Key | Text | OK / change |
|---|---|---|
| Added | Added to what it can send: {title} | |
| Changed | Changed in what it can send: {title} | |
| Turned on / off | Turned on: {title} / Turned off: {title} | |
| Removed | Removed from what it can send: {title} | |

## 2. Adding a file, and why one is refused

### 2a. Add a file

| Key | Text | OK / change |
|---|---|---|
| Dialog title | Add a file | |
| Drop (desktop only) | Drop a file here | |
| Or | or | |
| Button | Choose a file | |
| Button after a refusal | Choose another file | |
| Limit: photos | Photos: JPG, PNG or WebP, up to 5 MB | |
| Limit: videos | Videos: MP4 or MOV, up to 3 minutes | |
| Limit: recordings | Recordings: MP3, M4A, OGG, WAV or AMR, up to 16 MB | |
| Limit: PDFs | PDFs: up to 25 MB | |
| Preparing | Preparing "{name}" so it plays on every phone… | |
| Preparing, video | Videos can take up to a minute. | |

### 2b. Refusal reasons (server code → what the owner reads)

The server answers with `{ code, values }`. The screen shows the heading in bold and the line under it. The same codes come back from the API for anyone calling it directly.

| Code | Heading | Line | OK / change |
|---|---|---|---|
| `wrong_type` | We can't send this kind of file. | Choose a photo, video, recording or PDF. | |
| `disguised` | This file isn't what its name says. | "{name}" isn't a photo, video, recording or PDF, so we didn't keep it. | |
| `too_big` | This file is too big. | {kind} can be up to {limit}. This one is {size}. | |
| `too_long` | This video is too long. | Videos can be up to 3 minutes, so they fit on WhatsApp. This one is {length}. | |
| `over_cap` | There's no room for this file. | Your assistant has {left} left of its 200 MB. Remove a file you no longer need, then try again. | |
| `too_big_after` *(new)* | This file is too big to send. | After preparing it for phones it's {size}, over WhatsApp's {limit}. Try a shorter or smaller file. | |
| `not_readable` *(new)* | We couldn't open this file. | It may be damaged. Try saving it again, or choose another file. | |
| `empty` *(new)* | This file is empty. | Choose another file. | |
| `duplicate` *(new)* | You've already added this file. | It's in your list as "{title}". | |
| `not_pdf` *(new, Choose from your documents)* | Only PDFs can be sent. | Choose a PDF from your documents. | |

Notes:

- **`disguised`** covers a renamed program and any file whose bytes match none of the accepted types while its name claims one (`.jpg`, `.mp4`, `.pdf`…). A program is refused and never stored.
- **`{kind}`** is Photos, Videos, Recordings or PDFs.
- **`too_big_after`** is the rare case where a converted file is still over WhatsApp's limit, for example a 3-minute video with a lot of motion.

### 2c. Choose from your documents

| Key | Text | OK / change |
|---|---|---|
| Title | Choose from your documents | |
| Sub | PDFs your assistant already reads from. It will send the file itself. | |
| Button | Add to what it can send | |
| Disabled: already added | Already added | |
| Disabled: not a PDF | Only PDFs can be sent | |
| Cancel | Cancel | |

## 3. Owner screens: the edit drawer

| Key | Text | OK / change |
|---|---|---|
| Title (existing item) | Edit | |
| Title (just uploaded) | Add details | |
| Saved | Saved | |
| Replace | Replace file | |
| Required tag | Required | |
| Title: label / hint | Title / What you and your team call it. | |
| Send this when: label / hint | Send this when… / One line about the moment it helps. For example: when someone asks where we are. | |
| Caption: label / hint | Caption / Shown with it. Optional. | |
| Caption on a recording: hint | Shown with it on your page. WhatsApp doesn't show captions on recordings, so there it goes in the reply instead. Optional. | |
| Photo description: label / hint | Describe the photo / For people who can't see it. Required for photos. | |
| Languages: label / hint | Languages it suits / Your assistant only sends it in a conversation in these languages. | |
| On/off: label / hint | Send it / Turn off to keep it without sending it. | |
| Missing "Send this when…" | Say when to send it, so your assistant knows the right moment. | |
| Missing photo description | Describe the photo, so everyone can follow your reply. | |
| Try it: title | Try it | |
| Try it: sub | Ask something that should send this. Uses your unpublished changes. | |
| Try it: placeholder | Where is the clinic? *(per item: the example in its line when there is one)* | |
| Try it: button | Try it | |
| Try it: attached | Attached: {title} | |
| Try it: not attached | Not attached | |
| Try it: advice when not attached | Your assistant didn't think this fitted. Try making "Send this when…" closer to how people ask. | |
| Try it: another item attached *(new)* | It attached "{other}" instead. If that's wrong, make the two "Send this when…" lines more different. | |
| Remove | Remove from what it can send | |
| Remove note | People stop getting it when you publish. You can undo until then. | |
| Undo toast *(existing pattern)* | Removed. Undo | |

## 4. Chat page and website bubble (visitors)

The reply's own text is the assistant's. The caption and photo description are the owner's. Only these labels are new.

| Key | English | Hindi (draft) | OK / change |
|---|---|---|---|
| Open a photo larger (button label, read aloud with the photo description) | Open the photo larger | फ़ोटो बड़ा करके देखें | |
| Close the larger photo | Close | बंद करें | |
| PDF card: kind | PDF | PDF | |
| PDF card: action | Open | खोलें | |
| PDF card, read aloud | {title}, PDF, {size}. Open | {title}, PDF, {size}. खोलें | |
| A file whose link expired (open again to refresh) *(new)* | This file is no longer available here. | यह फ़ाइल अब यहाँ उपलब्ध नहीं है। | |
| A file that didn't load | Couldn't load this file. Try again | यह फ़ाइल लोड नहीं हो सकी। फिर से कोशिश करें | |

Sizes use the person's locale (`240 KB`) and durations use `m:ss`.

## 5. WhatsApp and the Inbox

**No new text reaches people on WhatsApp.** The file goes as a native message after the reply, with the owner's caption.

- **A recording's caption:** WhatsApp can't carry one, so it's added on a new line at the end of the reply text (approved at Stop 2).
- **A caption in a different language from the reply:** it's still sent. The owner sets the languages each item suits, so it's only offered in those conversations.

The Inbox (team only):

| Key | Text | OK / change |
|---|---|---|
| A file the assistant sent, above the file | Sent: {title} | |
| A `send_source_file` document (now with its file) | Sent: {title} | |
| Failed send, outside the 24-hour window | Not sent: it's been more than 24 hours since their last message. | |
| Failed send, the item was removed or turned off before it went | Not sent: this file was removed or turned off. | |
| Failed send, WhatsApp refused the file | Not sent: WhatsApp couldn't take this file. | |

## 6. What the model reads (ally-ai)

### 6a. The `send_media` tool

It follows the convention used by `hand_over` and `send_source_file`.

| Part | Text | OK / change |
|---|---|---|
| Description | Attach one of the organisation's own files (a photo, video, recording or PDF) to your reply, from the list under "What you can send". Before every reply, read that list: when an item's "send when" line fits this message or the step you just completed (for example, a booking you just confirmed), attach it first, then reply. At most one per reply. Your reply must still answer fully on its own; the file adds to it. Say in a few words what you've sent (for example, "I've sent a map below"). Never attach a file to a reply about someone's safety, an emergency or a refusal, or when the line only touches the subject. If it says the file was already sent, don't attach it again unless they asked for it again. | ✓ 7 Dec (revised after the media eval: the first wording attached the right file 7 of 10) |
| `ref` | The file's reference from "What you can send", for example m1. | |
| `asked_again` | True only if the person asked for this same file again. | |

### 6b. The "What you can send" block (in the instructions, only when the tool is offered)

```
What you can send (attach at most one with send_media, only when its line clearly fits):
- m1 · photo · "Map to the clinic" · send when: someone asks where we are or how to reach us
- m2 · recording · "Welcome from Dr Mehta (Hindi)" · send when: someone writes to us in Hindi for the first time
```

| Part | Text | OK / change |
|---|---|---|
| Heading | What you can send (attach at most one with send_media, only when its line clearly fits): | |
| Each line | - {ref} · {kind} · "{title}" · send when: {sendWhen} | |
| Kinds | photo · video · recording · PDF | |

The owner's title and line are inserted as data, quoted, with newlines removed. The model never sees file contents, captions or links.

### 6c. Tool results the model reads (server refusals)

| Code | Result text | OK / change |
|---|---|---|
| ok | Attached "{title}". It is sent just after your reply. | |
| `no_such_item` | There is no file {ref}. You can send: {refs and titles}. | |
| `already_attached` | You've already attached a file to this reply. Only one per reply. | |
| `already_sent` | "{title}" was already sent in this conversation. Don't send it again unless they ask for it again. | |
| `not_now` | Files can't be sent in this conversation right now. Answer in words only. | |

`not_now` is a guard: the tool isn't offered at all to someone flagged at risk in the last 24 hours, so the model should never see it. It's there if the flag lands mid-run, for example from a late crisis verdict.

### 6d. The reply check (deterministic, no new model call)

**A promised file that wasn't attached:** if no `send_media` (or `send_source_file`) went through in this run, the sentence promising a file is removed. Nothing replaces it. These patterns are case-insensitive and matched per sentence:

| Lang | Patterns | OK / change |
|---|---|---|
| en | "I've/I have (sent / attached / shared)…", "here's/here is (a/the) (photo / picture / image / video / recording / audio / map / PDF / file / document / brochure)", "(sending / attaching) (you) (a/the) …", "see the (photo / video / map / file / PDF) below/attached" | |
| hi | "भेज (दिया / दी / रहा / रही) (है / हूँ)", "(फ़ोटो / तस्वीर / वीडियो / रिकॉर्डिंग / नक्शा / PDF / फ़ाइल) नीचे (है / दी गई है)", "संलग्न" | |
| hi-latn | "bhej (diya / di / raha / rahi)", "(photo / video / recording / map / pdf / file) neeche (hai / di hai)", "attach (kar diya / kiya)" | |

**A file that may not fit its line:** when a file went but its "send when" line and the turn share no content words, a `media_mismatch` row is saved with the item, the question and the reply. The file is still sent, and the owner sees the note in §1c. There's no text here except that note.

## 7. Not new

These are reused unchanged:

- the crisis, emergency and safeguarding replies (no media ever goes with them);
- the decline, limit and run-failed replies (no media goes with them either);
- the Publish changes button and its count, Undo, and the Saved dot;
- `send_source_file`'s description and its results (WA-A §5).
