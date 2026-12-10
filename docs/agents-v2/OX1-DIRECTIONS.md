# OX1 Stop 2: layout directions and the recommendation

> Step 6 of the brief: three quick directions, their trade-offs, and one recommendation. The clickable high-fidelity mock of the recommended direction is in `ox1/mock/index.html`. It opens on the recommended direction; the **Directions** tab inside it shows all three as wireframes.
>
> Checked against the five principles in `OX1-STEP0.md` §5 and Stop 1's decisions: D2 (Create), D3 (the copilot column waits for the flag) and D8 (confirms).

## The three directions

### A. Three steady columns: Setup · Copilot · Test (recommended)

```
┌ Sukoon Mind Clinic  ● Live   2 changes waiting  [Review] [Publish changes]   History  Undo  Open page ┐
├──────────────┬───────────────────────────────────────────────┬──────────────────────────┤
│ 11 of 13     │  Copilot                    [Edit by hand]     │ Test · working copy      │
│ ready        │                                                │ [Web|WhatsApp] [EN|हि|Hi]│
│ ┌──────────┐ │  You: Saturday we're open 9 to 6               │  Q: Open on Saturday?    │
│ │3 questions│ │  ┌ Change card ─────────────────────┐          │  A: Yes, 9 am to 6 pm…   │
│ │it can't   │ │  │ Hours · Saturday                 │          │  [Exact answer] [Page]   │
│ │answer yet │ │  │ 10 am–2 pm  →  9 am–6 pm         │          │  Improve this answer     │
│ └──────────┘ │  │ [Approve] [Edit] [Cancel]         │          │                          │
│ Profile   ✓  │  └──────────────────────────────────┘          │ Saved questions ▸ Run    │
│ Exact ans. 4 │  Before | After on 3 questions                 │                          │
│ Knowledge  2 │                                                │                          │
│ Skills  3/5  │  [Ask for a change…]                            │ [Ask a question…]        │
│ Safety   🔒  │                                                │                          │
└──────────────┴───────────────────────────────────────────────┴──────────────────────────┘
```

- **Good:**
  - Every job is visible at once: where you are, what changes, what people would see.
  - The test column is always there, so "show the result" (principle 3) needs no click.
  - It matches what owners saw in the rivals (AiSensy's right panel, Botpress's emulator).
  - With the flag off (D3), the centre simply shows **Edit by hand**; nothing else moves.
- **Costs:**
  - Three columns are tight at 1280. The navigator becomes a menu there, which is one more click to reach a section.
  - At 390 it is three tabs. Moving between Copilot and Test is one tap, and each tab keeps its place.

### B. One conversation, with setup in a drawer

```
┌ top bar ───────────────────────────────────────────────────────────────┐
│  [Setup ▾ drawer]                                                       │
│  One thread: the owner's requests, change cards, AND test replies       │
│  ("Try: Are you open Saturday?" → reply with Used chips inline)         │
│  [Ask for a change, or type "try: …" to test]                           │
└─────────────────────────────────────────────────────────────────────────┘
```

- **Good:** the fewest things on screen; it feels like WATI Astra and works the same on a phone.
- **Costs:**
  - Test replies and change cards mix in one thread, so it is hard to tell "what people see" from "what I'm changing" (principle 4).
  - Setup is hidden, which fails principle 2 for owners who'd rather tap a section.
  - With the flag off (D3) there is nothing left but a drawer.
- Not recommended.

### C. A setup page, with the copilot as a floating dock

```
┌ top bar ───────────────────────────────────────────────────────────────┐
├──────────────┬───────────────────────────────────┬─────────────────────┤
│ navigator    │  Section page (forms, lists)      │ Test                │
│              │                                   │                     │
│              │                     ┌ Copilot ──┐ │                     │
│              │                     │ docked     │ │                     │
│              │                     └────────────┘ │                     │
└──────────────┴───────────────────────────────────┴─────────────────────┘
```

- **Good:** familiar, like AiSensy's sections; the forms get the most room; the flag-off case is the default.
- **Costs:**
  - The copilot looks optional, though the brief's target is "describe a change, see the diff, approve".
  - The dock covers the form it is changing.
  - The before/after has nowhere good to go.
- Not recommended as the default, but it is what A becomes with **Edit by hand** on, so its strengths are kept.

## Recommendation: A

A meets all five principles. It keeps the brief's layout (three fixed columns, navigator about 260 px, test about 400 px), and it degrades cleanly:
- with the flag off, the centre shows Edit by hand;
- at 1280 px, the navigator becomes a menu;
- at 390 px, there are bottom tabs: **Setup · Copilot · Test**.

From B it borrows the phone behaviour; from C, Edit by hand.

## What the mock shows

Open `ox1/mock/index.html` in a browser. The grey bar at the top is for reviewing only: it switches width (1440 / 1280 / 390), the screen and the state.

| Screen | What to try |
|---|---|
| **Fine-tune, live assistant** (copilot on) | Ask for a change, or use a suggestion → change card (plain before → after) → **Approve** → before/after on three questions, one marked if it got worse → "2 changes waiting" goes up → **Publish changes** (a light summary). Undo is in the toast and in History. Ask "Turn off crisis replies" to see the one-line refusal |
| **Exact answers** (navigator) | The list; add one by hand (question, other ways people ask it, answer per language, on/off) |
| **Questions it can't answer yet** (card) | Add the answer / It shouldn't answer this / Dismiss; one question is masked because it carries a phone number |
| **Safety** (navigator) | The crisis floor with a lock; each number with its source and "last checked" date |
| **Test column** | Web / WhatsApp look, English / हिंदी / Hinglish, **Used** chips under each reply (tap one to see where it came from), **Improve this answer**, saved questions, Reset |
| **Create, copilot on** | First run: the copilot asks for a website or three plain questions; the navigator fills as it goes |
| **Create, copilot off** | The wizard stays (D2); it lands in this workspace with Edit by hand open |

| State | What it shows |
|---|---|
| Loading | Skeletons, with nothing jumping |
| Error | A plain line and **Try again** |
| No credits | Test and copilot say why, and how to get credits; nothing spins forever (A19) |
| Indexing paused | Knowledge shows "Waiting for credits to finish reading"; the answer the owner gave is still used, as an exact answer |
| Viewer | Everything readable; Approve and Publish are replaced by "Only editors can approve changes" |
| Copilot off | The centre is Edit by hand (D3) |
| Hindi | Devanagari and long text in the navigator, cards and test replies |

The words in the mock are drafts. They move to `TEXTS-OX1.md` at Stop 3 for approval.
