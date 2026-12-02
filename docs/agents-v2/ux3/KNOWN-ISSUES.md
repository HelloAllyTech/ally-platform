# UX3 issues (Shehbaz, from testing master, 30 Nov)

## U1. One unreadable file turns "What it reads from" into a red failure
- Screen: assistant home, checklist + NEXT card (u1-home-checklist.png). Annapurna Food Bank, 10 documents, 1 couldn't be read.
- What happens: checklist item red "!" "A file couldn't be read"; step counted not done (2/3); NEXT card says "Add your website or a document, so it answers from what you've written" with "Add a website or document" as if nothing was added.
- Should: 9 of 10 read is done. Show an amber note, not a red failure: "9 of 10 read · 1 couldn't be read: <file name> (<reason>)" with "Try again" / "Remove it". The item counts as done; it isn't the NEXT step unless nothing at all was read. The NEXT card names the real next thing (here: replace the 1 sample shift).
- Wider rule (other places like it): a partial problem never reads as total failure. Checklist states are: done, done with a note (amber), needs you, failed (red only when the step truly can't work).
- Also seen on this screen:
  - Header says "ON · Changes save as you go", but UX2 said once it's on, changes are a draft until Publish changes. Check which is true and make the header say it.
  - The tick icons render as a "√" glyph, not a clean check icon.
