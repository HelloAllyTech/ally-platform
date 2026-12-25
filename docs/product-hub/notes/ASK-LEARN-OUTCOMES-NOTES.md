# Ask before dropping, learn, and follow outcomes (12-25)

The Hub agent used to drop an idea when something a person knows was missing, and learned only from
rejections. Now it asks, tries once more, keeps short lessons, and accepted proposals are followed to
their outcome. Everything is additive: with the Hub off, or an older service on the other side of a
call, nothing changes.

## Words

`ally-be/src/product-hub/generator/ask.constants.ts` holds the lists and limits; the AI service's
`ally-ai/app/core/product_hub/generator/schemas.py` and the migration
`1996660000000-AddProductHubAskLearnOutcomes` repeat them.

## Between the services

| Direction | Field | Meaning |
|---|---|---|
| ally-be to ally-ai | `askLimits` | It may ask. Absent: it drops as before. |
| | `lessons`, `removedLessons`, `examples` | What the drafter reads. |
| | `useLessons` | Whether the writing steps read them (Settings › Agent, on by default: the owner's choice, no gain measured yet). |
| | `candidates[].answers`, `candidates[].draft` | What people said while an idea waited, and what was written before. |
| ally-ai to ally-be | `held` | Ideas to ask about: state `waiting`, with questions. |
| | `stopped` | A person's answer ended the idea. ally-be checks the item exists. |
| | `lessons` | What this run learned. |
| | `lessonChanges`, `lessonsLookedAt` | What it changed in the list, and the lessons it looked at. |
| | `drafts[].lessonIds` | The lessons a draft was written with. |
| | `drafts[].doubts` | What the product owner is warned about, by check. |

An idea in `waiting` keeps its card. A question on it uses the same `questions` rows, holders and
handover as a proposal's. All its questions answered: back to `candidate`, in line, with the answers.
Nobody left to ask: `lapsed`, and `waiting.missing` is what its notes say.

## Between ally-be and the admin

| Route (under `v1/product-hub/hub-agent`) | Answer |
|---|---|
| `GET lessons` | `{ lessons: LessonView[], changes: LessonChangeView[] }` |
| `POST lessons/:id/remove` | the same, without it |
| `POST lessons/:id/restore` | the same, with that change of the agent's undone |
| `GET overrules` | `{ overrules: OverruleView[] }`, only checks with enough decisions |
| `POST drafts/:id/questions/:questionId/unsure` | `{ passedTo: { userId, name } \| null }`; null when nobody is left |
| `GET drafts/:id` | also `waiting`, `doubts` and `questions[].askedBefore` |

Lessons and overrules are for people who look after Hub Settings.

## Models judge, code keeps the limits

| Models decide | Code enforces |
| --- | --- |
| Whether it is worth asking, what one thing is missing, the question and its suggested answers | At most 2 questions an idea ever, 2 new ones a person a day, 3 ideas a run |
| What an answer means: fills the gap, helps, not a real problem, same as another item, doesn't know | Who is asked and in what order, and who may see it |
| Which Roadmap item a person describes | One clear match (0.8 or more, no other at 0.5) to an item still open; ally-be checks it again |
| Which accepted proposals fit an idea, and what a lesson says | One rewrite, the budget, and every final check: sources, already shipped, real duplicates, non-goals |

"Don't ask" is a possible answer; its reason is kept in the run's report. A clear duplicate, a
non-goal or something already shipped is never asked about.

## In the run (`ally-ai/app/core/product_hub/generator/`)

- Drafting graph: `plan → take_up → draft_one | ask → report`. `take_up` reads the answers an idea came
  back with and stops, asks again or goes on. The review graph asks in its `ask` step.
- A failed model or network call is tried again on its node. If it still fails, only that idea is put
  back in line; the others keep their results.
- An answer is a source only when the person has seen the problem themselves. The writer of the note
  can say more, but isn't a second source, and "I don't know" isn't one.
- Lessons and examples reach the first draft and the rewrite only, never a reviewer.
- `/memories/AGENTS.md` holds only the themes the agent watches. ally-be's list is the one place for
  lessons, so a person can remove any of them in Settings.
- Feedback marked `[TEST]` in the title, the note or the feedback teaches nothing, in both services.
  Feedback that doesn't say what was wrong with the writing gives no lesson.

## Keeping the lessons useful (`lesson_care.py`)

At the end of a run, inside its budget, and never while the lessons are switched off:

- **How a lesson does.** After 3 new decisions by people on proposals written with it, the decision model
  reads each rejection and edit against the lesson. A lesson changes only when at least 2 reactions,
  and a third of the decided proposals, say the same: people want the opposite (`against`: new words,
  or off the list), or the problem came `again` (clearer words, or it stays).
- **Overlaps.** A new lesson is compared once with every other. Two that say the `same` become one;
  of two that `clash` one stays: a person's over the agent's, else the newer.
- At most 3 changes a run. ally-be keeps the old words with the reason; Settings › Agent shows them for
  60 days with Undo. One a person put back is `pinned`: still read, never changed by the agent again.
- When nothing could be judged, the lesson waits for the next run.

## While it waits (`ally-be/src/product-hub/generator/`)

- State `waiting`: in no queue and no count of proposals, but the next run knows of it, so it isn't
  proposed twice. The question goes to the note's writer, then whoever Settings lists, then the product
  owners. "I don't know" (`POST …/questions/:id/unsure`) or no answer in time asks the next person.
- An answer puts the idea back in line, first. With nobody left it is `lapsed`, or goes on if another
  answer came. It can come back when a new note brings up the same theme, with the earlier answers.
- An answer that ends an idea sets it aside as `stopped:…` in `dropReason`. Nobody rejected it, and it
  teaches nothing.

## On the note's page

New steps: `asked` and `no_answer` (what is missing), `not_a_problem` (the person's words only for
those who could already read a rejection's reason on that note) and `same_as` (a link to the item).
An admin that doesn't know a step leaves it out.

## Trying it with and without lessons

`ally-ai/scripts/product_hub_generator_eval.py --lessons FILE` runs the drafter with
`{"lessons": [{"id", "text", "from"}], "examples": [...]}`. Without the flag it gets none.
