# Clickable prototype spec: from two choices to a first test answer

For the P0 design sessions (story G7). **No sessions have taken place yet.** This is the kit for
running them. The prototype is a clickable mock (Figma or plain HTML). It is **not** built on the
app, and there is no model behind it. A person, the "wizard", plays the copilot from a second
screen, using [`moderator-script.md`](moderator-script.md). Every word on screen comes from
[`state-copy.md`](state-copy.md).

## What it must let a participant do, unaided

1. Pick **Start from scratch** from two equal choices.
2. Answer the interview, one question per screen, until the 5 essentials are done.
3. Add one knowledge source: their own document, a website, or "Add later".
4. See the first-answer card, and tap one of three questions from their own material.
5. See the preview wake up, then ask it a question of their own and get an answer with a source.
6. Notice that the form is locked before the essentials are done and open after.

Pass bar and timing are in [`recruiting-and-pass-bar.md`](recruiting-and-pass-bar.md).

## Screens

IDs are used in the moderator's notes. "Wizard" means the reply is typed live by the person
playing the copilot. Everything else is static.

| ID | Screen | What is on it | Clicks that work |
|---|---|---|---|
| P0 | **New assistant** | Title "Create an assistant". Two cards of equal size: **Start from a template** ("Pick a ready-made assistant and make it yours") and **Start from scratch** ("Answer a few questions and we'll set it up with you") | Scratch goes to P1. Template goes to a dead-end card: "Not in this test. Please choose Start from scratch." The moderator notes if they tried it |
| P1 | **Interview, essential 1: what it's for** | Full-screen card. Stage "Essentials 1 of 5". Question: "What should your assistant help people with?" Big text box. **Continue** (Enter works). A "Filled so far" strip, empty for now. No form visible anywhere | Continue goes to P2 with the wizard's reply |
| P2 | **Essential 2: who it serves** | "Who will talk to it?" Option cards (one marked **Recommended**, with a one-line reason the wizard picks from the bank), "Something else…" free text, **Back** | Option or text goes to P3. Back goes to P1 with the answer kept |
| P3 | **Essential 3: name** | "What should we call it?" Text box plus a small **Suggest a few** button (the wizard types 3 suggestions) | Goes to P4 |
| P4 | **Essential 4: language** | "Which language should it answer in?" Options: English, Hindi, Marathi, Tamil, Kannada, "Something else…". The interview itself stays in English (G6) | Goes to P5 |
| P5 | **Essential 5: knowledge** | "What should it know? Add a document, a website, or paste some text." Three buttons plus **Add later**. On a phone: "Choose a file", "Paste a link" | Upload or link goes to P5a. Add later goes to P6, with the essential shown as "added later" |
| P5a | **Reading your material** | Working indicator with plain steps (see state copy, section 5). It runs about 20 seconds in the prototype. "You can keep going while we read it." The essential counts as done straight away (B3) | Goes to P5b automatically, or **Keep going** goes to P6 |
| P5b | **First win (B10)** | Card: "I've read your *[document name]*. Try asking it something." Three questions **written by the wizard from the participant's own document during the session**. "Each question uses a little credit." **Skip** | A question goes to the side panel with the wizard's real answer and a source link. **That's not right** goes to the wizard's fix offer. Skip goes to P6 |
| P6 | **Essentials done, preview wakes (B4)** | "Your assistant is ready to try." Two buttons: **Try it now**, **Keep going**. Small text: "You can change anything later." On a phone: "Your assistant is ready. Try it here, or open this on a laptop to fine-tune it." | Try it now goes to P8. Keep going goes to P7 |
| P7 | **Safety card (B3)** | Three plain lines with a recommendation based on the audience, then a sample reply to "I've been feeling really low lately." **Use Careful (recommended)**, "See other settings". **Try a sensitive message yourself** | Confirm goes to P8 |
| P8 | **Workspace, new-author layout (F1)** | Left: copilot pane continuing the thread. Right: test pane, "Ask your assistant something", with three suggested questions. Edge: slim form strip "5 of 5 essentials done · 3 things left to add · Before you go live (3) · **Open form**" | Typing in the test pane gets the wizard's answer as the assistant, with a source chip. Open form goes to P9 |
| P9 | **Form, unlocked** | Sections: Personality, Answering, Knowledge, Safety, Channels, Settings, with the essentials pre-filled from the interview | Static. The moderator asks one question about it |
| L1 | **Locked form, before the essentials (A4)** | Reachable only if the participant looks for a form during P1–P5, through a "Form" tab that shows: "The form opens once the 5 essentials are in. 3 to go." | Back to the interview |
| E1–E3 | **Failure states** | Shown **once per session**, by the moderator's choice, in sessions 4–6 only (see the moderator script): E1 AI down, E2 credits out, E3 file couldn't be read | See state copy |

## The phone session

The same flow at 390×844, built mobile-first:

- One question fills the screen.
- The option cards stack.
- "Choose a file" opens the phone's own picker. The prototype accepts any file and uses a sample
  document if the participant has none on the phone.
- P8 becomes tabs: **Copilot** (first) and **Test**. The **Form** tab exists, but nothing leads
  to it (F1).

## Build notes for whoever makes it

- Hot spots everywhere a real user would tap, including wrong ones. Note misses.
- The wizard's screen is a shared doc or chat that the prototype reads. The simplest set-up is a
  text field on a hidden second window that pushes into P1–P8's reply slot. If that is too much
  work, the moderator reads the wizard's reply aloud and points at the screen. Record which set-up
  was used, because it changes the timings.
- No real assistant. No real data leaves the room. A participant's own document is read only
  by the wizard, on the session laptop, and deleted afterwards (see the consent text).
- Keyboard and screen reader: the prototype is **not** the place to test X6. Say so if a
  participant uses assistive technology, and record what they needed.
