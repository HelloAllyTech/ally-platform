# Written copy for every state

This is draft copy for the prototype and for P5 and P6. It follows the stories' voice: plain
words, about three sentences, one next step, and the reason given when something can't be done
(C3). It has **not** been checked against the Context Library, which was down during P0. Run it
past `search_context` before P5 ships, and note any changes here.

Placeholders are in `[brackets]`. *Italic* means visually hidden text for screen readers.

## 1. Starting

| State | Copy |
|---|---|
| Two choices, heading | Create an assistant |
| Template card | **Start from a template** · Pick a ready-made assistant and make it yours. |
| Scratch card | **Start from scratch** · Answer a few questions and we'll set it up with you. |
| Unfinished drafts, list header | Unfinished |
| Unfinished draft row | [Name or "Untitled assistant"] · Started [3 days ago] · **Resume** · **Delete** |
| Delete draft confirm | Delete this unfinished assistant? Your answers so far will be gone. **Delete** · **Keep it** |
| Sign-in, unknown email (A0) | We don't have an account for this email. Ask your organisation's Author to invite you, or write to Ally at [CONTACT ADDRESS — open item]. |

## 2. Interview

| State | Copy |
|---|---|
| Stage indicator | Essentials [3] of 5 · then: Going deeper |
| Filled-so-far strip, empty | Your answers will fill in your assistant's setup as you go. |
| Filled-so-far strip | Filled so far: Purpose · Audience · Name |
| Option cards, recommended badge | Recommended |
| Free-text fallback on options | Something else… |
| Suggest button | Suggest a few |
| Skip (after the essentials only) | Skip for now · *Adds this to your to-do list* |
| To-do on the form | [3] things left to add |
| Finish for now (after the essentials) | Finish for now |
| Finish summary | Here's what's set: [list]. Still to add: [list]. You can come back to these any time. |
| Resume button on form and preview | Resume interview |
| "You decide" reply | I used the recommended choices: [tone: warm], [answers: only from your documents]. You can change them any time. |
| Copilot thinking, under 2s | *(no text: a typing indicator only. Screen reader: "Copilot is writing")* |
| Copilot thinking, over 8s | Still thinking… |

## 3. Locked form and the preview waking

| State | Copy |
|---|---|
| Form tab before the essentials (A4) | The form opens once the 5 essentials are in. [2] to go. |
| Essentials done (B4) | Your assistant is ready to try. **Try it now** · **Keep going** |
| Same, on a phone | Your assistant is ready. Try it here, or open this on a laptop to fine-tune it. |
| Preview, no knowledge and documents-only answers | Your assistant doesn't know anything yet, so it can't answer. **Add knowledge** |
| Preview while reading | Still reading: [12] of [40] pages. It answers from what's ready. |
| Slim form strip | [5] of 5 essentials done · [3] things left to add · Before you go live ([3]) · **Open form** |
| Change chip in the strip | [Greeting] updated |

## 4. First win (B10)

| State | Copy |
|---|---|
| Card | I've read your [volunteer guide]. Try asking it something. |
| Cost note | Each question uses a little credit. |
| Still reading | Still reading: [12] of [40] pages. These questions use what's ready. |
| Wrong answer button | That's not right |
| Copilot after "That's not right" | Thanks. What should it have said? I can change the passage it used, add the missing fact, or add a rule. |
| Skip | Skip |

## 5. Long jobs: plain step names (K1, K3)

They are shown in the "Working" indicator on every screen, in order:

1. **Reading [file name]**: uploads and pasted text
2. **Reading [site name]**: website crawls ("Reading [12] of [40] pages")
3. **Organising into chapters**
4. **Getting it ready to answer**: embedding. Never "indexing" or "embedding" on screen
5. **Ready**: "[File name] is ready. Your assistant can use it now."

Time hints are honest, never a made-up percentage: "This usually takes a few minutes for a
document this size."

| State | Copy |
|---|---|
| You can leave | You can leave this page. We'll keep working and show "Ready" when it's done. |
| Ready notice | [Handbook.pdf] is ready. Added [41] passages in [6] chapters ([2] new). **See what changed** · **Undo** |
| Ready while away (in "Catch me up") | While you were away: [Handbook.pdf] finished reading. [6] chapters. |

## 6. Errors and outages

| State | Copy | Next step offered |
|---|---|---|
| File couldn't be read: scanned images | [Handbook.pdf] couldn't be read: it looks like scanned pages. Upload a text version, or paste the text. | **Retry** · **Paste text** |
| File too big | [File] is over [50 MB]. Split it into smaller files, or paste the parts you need. | **Choose another file** |
| Website blocked | We couldn't read [site]: it doesn't let us in. Add the pages as documents instead. | **Upload a document** |
| Some pages failed | [3] pages couldn't be read. The rest are ready. | **See which** |
| **AI down: one retry failed (A4, X4)** | The copilot isn't responding right now. Your answers are saved. You can carry on in the form, and the copilot will pick up when it's back. | **Open the form** (the emergency exit: the form unlocks with the answers so far) |
| AI down: banner on the form | The copilot is unavailable, so you're working in the form. Nothing you've entered is lost. | **Try the copilot again** |
| **Credits out, $0 (A4, X3)** | You've used all your credits, so the copilot can't reply. Your answers are saved and the form is open. | **Open the form** · **Add credits** (Authors only) |
| Credits out: banner | Out of credits. The copilot and new documents are paused. Edits you type still save, and documents finish when credits are added. | **Add credits** |
| Credits out: the person isn't an Author | Out of credits. Ask your Author to add more. | (none) |
| Save failed (network) | Couldn't save. Check your connection, then try again. Your text is still here. | **Try again** |
| A send was refused (Q6 in the accessibility spike) | Not sent. Try again. | **Try again** |
| Someone else edited this | [Asha] changed this while you were editing. Here are both versions. | **Keep mine** · **Use theirs** |

## 7. Empty states

| Where | Copy |
|---|---|
| Knowledge, no sources | Your assistant doesn't know anything yet. Add a document, a website or some text, and it will organise them into chapters. **Add knowledge** |
| Copilot thread, first open on an existing assistant | Hi, I'm the copilot for [name]. I can change its setup, its knowledge or its rules. What would you like to do? |
| History | No changes yet. Changes you or the copilot make will show here, with Undo. |
| Waiting to go live | Nothing waiting. Changes that affect answers will wait here until you apply them. |
| Test pane, before any question | Ask your assistant something, as a visitor would. |

## 8. Safety card (B3)

> Because [young people] may use this, we recommend the **Careful** setting. It won't give medical
> advice, and it points people to a helpline.
>
> **Sample:** someone writes "I've been feeling really low lately." Your assistant would reply:
> "I'm sorry you're feeling low. I'm not able to give medical advice, but you don't have to deal
> with this alone. You can talk to someone at [helpline] any time." *(Copy to be reviewed by
> Ally's clinical lead before any real use.)*
>
> **Use Careful (recommended)** · See other settings · Try a sensitive message yourself
