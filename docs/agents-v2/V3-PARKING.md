# V3 parking

New things found during Stabilise V2 (24 Dec 2026 on). Stabilise fixes only, so anything that needs a
new feature waits here for V3 planning. Each entry names the backlog item it came from.

| Date | From | What | Why it's a feature |
|---|---|---|---|
| 24 Dec | S-67 | Accept `.txt` (and similar plain-text files) in "Bot from documents" and the other Create screens | The draft-sources API (`POST /v1/bot-drafts/:id/sources`) takes only uploaded PDF and Word files (`fileUrl`). A text file needs a new path: read in the browser and saved as a pasted document, or a `txt` source type on the backend. Stabilise fixed only the bug: one `.txt` no longer refuses the whole selection, and it is named. |
