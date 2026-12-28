# V3 parking

New things found during Stabilise V2 (24 Dec 2026 on). Stabilise fixes only, so anything that needs a
new feature waits here for V3 planning. Each entry names the backlog item it came from.

| Date | From | What | Why it's a feature |
|---|---|---|---|
| 24 Dec | S-67 | Accept `.txt` (and similar plain-text files) in "Bot from documents" and the other Create screens | The draft-sources API (`POST /v1/bot-drafts/:id/sources`) takes only uploaded PDF and Word files (`fileUrl`). A text file needs a new path: read in the browser and saved as a pasted document, or a `txt` source type on the backend. Stabilise fixed only the bug: one `.txt` no longer refuses the whole selection, and it is named. |

## Parked 28 Dec (evening)

- **Undo a setup answer (SV3-25).** A template answer writes facts, list entries and settings. A real Undo has to
  take back what the new answer added, not only put the old text back. Needs a design: which writes an answer
  owns, and what happens to an entry a visitor has already booked into.
- **"One a month" per person (SV3-48).** A list's per-person limit is `{field, max, where}` with no time window.
  "One booking a month" needs a window (week, month) on the rule, its check, and the words that explain it.
- **The "one click" hint (SV3-48).** The Workshops template says "You can add these as events with one click
  later." The button ("Turn into Events") exists only on Your answers. New words are copy for Shehbaz, e.g.
  "Later, Your answers can turn these into Events."

