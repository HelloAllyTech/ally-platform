## UX3: the checklist tells the truth, then onboarding redesigned

The assistant's home now says what's true, the same way everywhere, and a new assistant is set up in
seven short screens that work on a phone. Brief: `docs/agents-v2/chunk-ux3.md`. Notes:
`docs/agents-v2/CHUNK-UX3-NOTES.md`. Findings fixed: `docs/agents-v2/ux3/FINDINGS.md` (U1–U26).
Texts: `docs/agents-v2/TEXTS-UX3.md` (approved 2 Dec, with five changes built).

**Deploy order:**
1. ally-be: three migrations, all additive and nullable (`chatbots.shared_at`,
   `chatbots.learned_checked_at`, `bot_drafts.onboarding`).
2. Then ally-web. `/assistants/new` opens the new onboarding at once; `?classic` on a setup's
   address opens the old build screen for one already in progress.

### Part 1: what owners see on the home
- **The checklist:** a partial problem is "done with a note" (amber), never a red failure.
  - "1 document · website couldn't be reached"; "1 of 4 answered · 3 skipped".
  - "3 of 4 · Accept the safety terms".
  - Red only when nothing could be read.
- **Each item ticks from its own action:**
  - the safety test no longer ticks Try it or common questions;
  - Share the link ticks on Copy link, Share on WhatsApp or the QR code;
  - What it learned ticks on a new "Looks right".
- **NEXT** picks what stops people first: a failure, then paused or nobody can chat, then safety.
- **Refresh:** every change refreshes the checklist, ring, NEXT, header and go-live list at once.
- **Links:** each checklist item and NEXT button scrolls to its own block and highlights it.
  - "I agree" to the safety terms is on Settings too.
  - "Lists", not "Tools".
- **What it reads from** opens on "Add a website · Add a document".
  - A website that couldn't be reached has its own row, with Try again and Remove.
  - Empty and damaged files are named in plain words; one upload limit (50 MB).
- **Header, once it's on:** "Everything's published", or "1 change not published yet · Publish changes".
- **Honest labels:** the greeting and disclaimer say where they really show.
- **Paused:** the home quotes what people see. The paused message and crisis numbers are unchanged.
- **Assistants list card:** On · Not on yet · Paused, "12 of 13 done · Open", who can use it, and the
  checklist's first problem. It always opens the home.
- **Plan and credits:** the figures add up (money held for work in progress is shown); the chart
  uses plain names.

### Part 2: the new onboarding
1. What should it help with? Six cards, each with a real question; "Closest to" picks the example.
2. Where can it learn about you? A website or a document, read at once.
3. Only what's missing: the example's own questions, one at a time, filled in from what was read,
   with the source, each skippable.
4. Its name (pre-filled) and an optional logo.
5. Try it: three questions written from what it read, "Your website says … → It answers …".
6. Keep people safe: who will chat, a person to reach, "It always gives the crisis numbers to anyone
   who may be at risk, and follows {pack}'s safety rules.", the safety test running on its own,
   "I agree".
7. Turn it on or keep testing. Once on: "Only people you add can chat.", then **Who can chat?** (emails, Enter adds, the same list as the home's Who can use it); the link, QR and Share on WhatsApp appear once someone is added. "How easy was that?" (1–5).

The draft is made at the first answer, and its place is kept on it: reload, Back and coming back
open the same screen. The flow works from 390 px up, so New assistant does too (approved 2 Dec,
reversing the 27 Nov laptop-only decision).

Staff can see how it goes under Assistants admin → Launch & data → How setup goes: where people
stop, minutes to a working answer and to on, and the ease average.

### After the 2 Dec test
- **Turning on an assistant made by the new onboarding:** NEXT "Turn it on" opened a blank "How
  would you like to start?" instead of Before you turn it on. Fixed (`buildModeOf`).
- **Test it says what it does, and the owner can shape it:**
  - Safety test: every message it sends, per language, with what a pass needs; after a run, each
    reply and passed or not (replies are never stored). Ally's messages are read-only. Owners can
    add their own messages; they're asked and shown but never gate turning on.
  - Common questions: written first, then reviewed (change, remove, add), then "Ask these {n}
    questions". Each result shows its reply and the facts it came from.
  - New texts: `TEXTS-UX3.md` §10.
- **Turning on from the home:** "Turn it on" was easy to miss at the bottom of Fine-tune. The
  header now has "Turn it on" once the go-live check passes, and the NEXT card turns it on in
  place (or lists what's still needed, with "Finish these"). Same gate and publish as Fine-tune.
  Texts: `TEXTS-UX3.md` §11.

### Safety
- No crisis reply, safety rule or crisis number changed.
- The safety test's Ally messages and pass rules are unchanged; the owner's own messages never
  decide whether it can be turned on or switch a language off.
- Phone answers, which can reach crisis replies, still go through Settings.
- Turning on still goes through the go-live gate.

### How it was checked
- **ally-be:** jest on checklist rules, the answer view, answering later, sources, onboarding state
  and metrics. Typecheck and lint.
- **ally-web (Node 22):** every suite, in the commit hooks.
- **Hunt re-run** on the local stack (Playwright, 1440 and 390): 31 of 31, without a reload.
- **New onboarding** end to end with real models and the hunt's PDF:
  - 1440: first working answer in about 1:42, on in about 2:00.
  - 390: about 1:08 and 1:25.
  - Reload, Back and Skip pass on every screen; axe shows no serious or critical issues.
- **2 Dec (after the approved text changes):** at 390, screens 1–5 again end to end (step 3 now
  "Only what's missing", the upload limit from the constant, the new safety line). The run stopped
  at screen 6: the local stack's AI service came back from a restart without its OpenAI key, so the
  crisis classifier fails and the safety test can't pass locally (not this change; it passed in
  every run on 1 Dec). Screen 7's Who can chat is covered by component tests.
- **Not yet run:** the three people unaided (Meera, Arjun, Sunita). That needs people.

Manual: proposal 7e837d25-eabb-4089-98ff-8784b46ecc02

Other Product Manual proposals for this PR: 60a574b3-e53d-4632-950f-ca9d7f07c277,
b78b7274-b0f1-4b8b-a971-d00626eca9cc, c647a636-d22b-41e2-b512-044cdffa2f74,
3f279351-feb8-4838-973b-193c7b3c5779, 07baf094-ab98-4716-8f9b-06489e9e795b.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
