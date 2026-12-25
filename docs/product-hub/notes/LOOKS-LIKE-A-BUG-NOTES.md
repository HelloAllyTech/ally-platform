# Settings' definitions decide, and "Looks like a bug" (12-25)

Two changes the owner asked for together: one source for what a bug, an idea and a note are, and a
person's answer for every note the Hub agent holds as a bug (plan.md HP14).

## One source for the words

Settings › Opportunities › Definitions (`product_hub_decision_rules.definitions`) is read by:

| Where | What it asks | Code |
| --- | --- | --- |
| The Hub agent's bug check | Is this group of notes a bug, an idea or a question? | `ally-ai/app/core/product_hub/generator/decisions.py` (`kind_question`) |
| Home's one box | Is this message a note, a question, a request or a bug? | `ally-be/src/product-hub/front-door/hub-kind-reader.ts` (`kindQuestion`) |
| The composer's reader | The same, for an idea page or an older client | `ally-be/src/prompts/product_hub/composer_intent.txt`, with the definitions in front |

- ally-be sends the words as `definitionWords` beside `definitions` (additive). A run without them
  uses the old wording, with its own cut-off.
- "Question" and "request" stay in code: Settings has no such words.
- The live text of `product_hub_composer_intent` is in the Skills Store: publish the new text there
  for its part to apply.

## The bug check reads a group, not each note

Note by note, one note that reads as a bug ("it doesn't open") tied with one that explains it ("it
isn't in the app yet"), and a tie held the theme. The check now asks once per group. The cut-off is
0.8 (`BUG_MIN`), chosen on one synthetic set and confirmed on another it had not seen; the numbers
are in the module's docstring. Home's bar stays 0.6.

Known: by Settings' present words an AI character that behaves wrongly (answers in the wrong
language) reads as a bug. A line in the bug definition's "is not" changes that.

## The card

`ally-be/src/product-hub/bug-questions/` (`HubBugQuestionsService`), on the shared decision cards:

1. After a run is saved, each group it held is one question (`product_hub_bug_questions`) with its
   notes. A later note about the same problem joins it: no second card.
2. It goes to the first person whose note it is. An agent's note, or a writer without the Hub, goes
   to the product owners. After Settings' working days without an answer it moves to them, on the
   Hub agent's tick; any one of them settles it.
3. **Report bug** files the words on the card through the same service as Report a bug, as whoever
   answered. A failure brings the card back; a filing cut short is finished by the tick.
4. **Not a bug** goes to ally-ai with the notes (`bugAnswer`), so the group is neither held nor asked
   about again, and counts once as something new to read.
5. A reported bug that is fixed (its report released or archived) and noted again is asked again.

## A bug one person noticed

A note standing alone is asked the same question, at the same cut-off (measured on single notes, in
the docstring of `decisions.py`). One that isn't a bug waits for similar notes, as before.

- It is read once. ally-ai's memory keeps the reading with a key made from Settings' bug, idea and
  note words (`words_key`), and a later run reads it again only when those change. A failed reading is
  not kept. Once the note joins a group, the group is read as a group.
- Not read alone: a saved plan, a Roadmap idea, and a note that is already a bug report or in a live
  proposal (`takenUp`, sent by ally-be).
- A person's answer stays with the note. A card still open is not repeated when the note is grouped.

The note's page says who is asked, then "Reported as a bug" with a link, or that it isn't one. It has
no buttons. With the Hub or the Hub agent off nothing is asked, moved or filed.

## Tests

`bug-questions.spec.ts`, `bug-questions.pg.spec.ts`, `note-journey.spec.ts`, `hub-kind-reader.spec.ts`,
`generator.spec.ts` (ally-be); `test_generator_decisions.py` (ally-ai); `decisionStream.test.tsx`,
`captureNotes.test.tsx` (admin). Home's box: `scripts/product-hub/kind-eval.ts`.
