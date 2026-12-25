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
| | `candidates[].answers`, `candidates[].draft` | What people said while an idea waited, and what was written before. |
| ally-ai to ally-be | `held` | Ideas to ask about: state `waiting`, with questions. |
| | `stopped` | A person's answer ended the idea. ally-be checks the item exists. |
| | `lessons` | What this run learned. |
| | `drafts[].doubts` | What the product owner is warned about, by check. |

An idea in `waiting` keeps its card. A question on it uses the same `questions` rows, holders and
handover as a proposal's. All its questions answered: back to `candidate`, in line, with the answers.
Nobody left to ask: `lapsed`, and `waiting.missing` is what its notes say.

## Between ally-be and the admin

| Route (under `v1/product-hub/hub-agent`) | Answer |
|---|---|
| `GET lessons` | `{ lessons: LessonView[] }` |
| `POST lessons/:id/remove` | the same list, without it |
| `GET overrules` | `{ overrules: OverruleView[] }`, only checks with enough decisions |
| `POST drafts/:id/questions/:questionId/unsure` | `{ passedTo: { userId, name } \| null }`; null when nobody is left |
| `GET drafts/:id` | also `waiting`, `doubts` and `questions[].askedBefore` |

Lessons and overrules are for people who look after Hub Settings.
