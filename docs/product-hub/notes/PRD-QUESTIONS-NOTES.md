# Five questions that make PRDs better, always (12-30, owner)

The owner asked for at least five questions in Decisions at any time, whose answers help the agent write
better PRDs. Code: `ally-be/src/product-hub/prd-questions/`, and `question-budget/` for what shows.

## How it works
- **Ten in hand.** Each product owner has up to ten open cards (source `hub_prd_question`). At seven or fewer,
  one model call writes more: on the Hub agent's tick, or just after an answer. The stock is why answering
  several in a row doesn't empty the page.
- **Five show.** `nextToday` keeps `PRD_QUESTIONS_KEPT` (5) in front of the person: the agent's own questions on
  its drafts first, then these. Places they take count in the day's limit, and the rest of the limit goes to
  other agents. Once the limit is used up only these go on coming, so a person who answers a lot can pass it.
  With a limit below five in Settings, that many show. The rest of the stock never shows and is not said to wait.
- **What is asked.** About a PRD that waits, an idea next in line (at most two each), or the product as a whole.
  The writer sees each PRD's weak points, the metrics, and what was asked before with its answer. It asks for what
  only a person knows: what customers said, a real case, what was tried, a rough size, a trade-off. Never what the
  code or the figures would show (CONTEXT rule 4; [BL-0050], [BL-0052]). Rough answers and own words are welcome.
- **Code checks** (`readQuestions`): it names something the writer was shown, is one question, has two to four
  answers that differ, and is not a repeat (word overlap with every earlier question).

## What an answer does
| About | Then |
|---|---|
| An idea next in line | Kept on the idea as an answered question, so its write-up reads it like any other answer |
| A PRD that waits | The same, and once no other question about it is open, the PRD leaves the shelf and is written again with the answers (`sent_back`, as when a person sends it back) |
| The product as a whole | Sent to every write-up as `ownerSaid`; the writer and the critic both read it, as the owner's judgement and never as a count |

"Not sure" changes nothing. A question about an idea that was decided or dropped is taken back. An answer can't be
reopened, because the agent has acted on it; Undo works until it is sent.

## When there are none
The Hub agent is off, there is no metric (so no shelf), or the month's money is spent and the stock is used up.
A failed call is tried again after ten minutes; at most 40 questions a day are written for one person.

## Model call
`product-hub-owner-questions` in the AI task registry, prompt `product_hub_owner_questions`, on the drafter's model.

## How to test
`npx jest src/product-hub/test/prd-questions.spec.ts src/product-hub/test/question-budget.spec.ts`; with
`PRODUCT_HUB_TEST_DB`, `prd-questions.pg.spec.ts`; ally-ai `test_generator_one_page.py`; ally-web
`decisionStream.test.tsx`.

## Order of release
ally-ai (it accepts `ownerSaid`), ally-be, then the admin dashboard. No migration.
