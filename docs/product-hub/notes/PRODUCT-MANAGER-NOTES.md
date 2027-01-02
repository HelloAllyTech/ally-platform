# The product manager's run (01-01, owner)

> The Hub agent is a product management engine; a PRD is only the form its recommendations take. At any
> time there is one coherent strategy with a few measured goals, updated as the team learns, and the rest
> of the engine works towards those goals.

## How a run goes
```
Hub metrics + the Strategy Agent's statements
  -> strategy     one page: challenge, approach, up to 4 goals, limits, not now, conflicts   (drafter)
     -> critic    is it coherent? mended once                                               (critic)
  -> goal reviews one agent per goal, side by side, with every research desk                (drafter + researcher)
  -> choice       up to 4 opportunities as one plan, tasks for the team, what was learned   (drafter)
  -> candidates   each carries its review; a PRD session works each out (PRD-SESSIONS-NOTES.md)
```
It replaces grouping notes whenever a run looks for problems (`mode: candidates`), metrics exist and the
strategy has statements. Without either, a run starts from the notes as before.

## Code map
| File | What it holds |
|---|---|
| ally-ai `generator/manager.py` | the steps, the rules code keeps, what a chosen opportunity becomes (`manage`) |
| ally-ai `generator/manager_skills.py` | what each step is told, and its answer shape |
| ally-be `generator/manage.rules.ts` | what the run is given (`manageInput`), what is kept (`planOf`, `opportunityOf`) |
| ally-be `generator.store.ts` | `lastPlan`, and `pickStrongest`: after a plan, only what it chose |
| ally-be `generator/analytics-desk.ts` | the Analytics Agent's full answers, asked ahead and picked up later |
| ally-be `analytics-agent/util/totals-only-guard.util.ts` | every query of such an answer is checked: totals only |

The plan is stored with its run (`product_hub_generation_runs.report.plan`), an opportunity on its card
(`product_hub_generated_drafts.card.opportunity`). Both are Hub content: database only, no migration.

## Decisions
- **Goals are metrics.** A goal is a Hub metric by its id. At most one may have no value yet: in a trial the
  strategy chose three of four that nobody could count, and no work could be sized against them. Define the
  outcome before comparing solutions [FP-3567].
- **The owner's words win.** The page is written from the Strategy Agent's statements. Where two pull apart it
  says which reading it uses for now and keeps the question; it never changes a statement.
- **The strategy is stable.** A run reads the last page and what was learned, and changes it only for a reason.
- **An opportunity rests on facts** a desk returned in that review. One that closes under a fifth of the
  goal's gap is too small, and a banner or a button is the weakest way.
- **Notes are read, not grouped.** A note an opportunity answers is among its sources, so its author hears.
- **One plan at a time.** A new plan replaces what the last one chose and nobody started on. Work that is not
  for a goal holds back work that is [FP-2306], so note-only cards wait for a plan to read them [FP-2254].
- **A chosen opportunity skips the evidence bar**, as one a person picked does: its review is the evidence.
  Every other check holds.
- **Judging (sessions).** A PRD is a bet: the cause has to be the best explanation with its rivals faced and a
  first release that tests it, not proven. Asking for proof closed four of four in a trial, each time shrunk to
  a button first. The evaluator now names the proposal it would sign, which may be bolder.

- **A session works out the need, it doesn't weigh it again.** A session with an `opportunity` is told the need is
  decided (`LED_LEAD`), and its judge marks the proposal as the answer to it, at the size it was chosen for
  (`LED_JUDGING`). Judged like a note, each version was made smaller until it was safe: one published in a trial
  would have moved one learner to three. Making something that exists work may be part of such a proposal.
- **What became of the last choices is read.** `tried` tells the next plan which sessions closed and what they
  found, and what the owner said no to; `learned` adds measured results and the owner's answers.

- **What our own product does today is looked up first.** The code desk is asked about the moment an
  opportunity is about before the lead starts, and an unknown about our own screens marks a proposal down.
- **The cause is diagnosed before anyone designs.** `Session.diagnose`: three to five rival causes, one question
  each to the desk that can tell them apart, then a verdict with counts. Its cause, people, way and number replace
  the plan's guess for the lead, the writer and the judge. Before this, three of three trial sessions met a
  stronger cause only after writing, and closed or shrank to a pilot.
- **No pilots.** A chosen idea has no `slice` specialist, and a release for one organisation or course is marked
  down: at our size it reaches a handful and proves nothing.
- **Designs are compared, not marked.** `Session.design`: with the cause settled and what others did read, three
  designs different in kind, and a critic picks one and says what would make it better. The lead works that one
  out. Before, one idea at a time met a judge with a bar: three of three passed with timid targets, then none of
  nine once the size was checked, on the same good diagnoses. Each judge asked for a smaller group to be surer.
- **Marks no longer decide for a chosen idea.** A middling mark, or a target that helps under a fifth of the
  people lost (`too_small`), sends it back once; then anything above a floor (`below_floor`) goes to the owner
  with its weakest mark as a doubt. What the facts contradict, a bug, and what the owner ruled out still stop it.
- **The judge of a chosen idea proposes nothing.** Asked what it would sign, it named fewer people each time, the
  lead wrote that, and the next reading called it too small. Now it only says what would make this design work
  better, and a version that helps under 70% of those the last one helped does not count (`made_smaller`).
- **A design starts where people are, and its page carries it.** The one who picks first counts how many of the
  lost reach each design's first moment (a design behind a login nobody had used was picked once). The evaluator
  then lists what the page lost of the design (`watered_down`): "made for you, press launch" had become "a guided
  path".
- **A result is what people do.** Three of four good pages counted what the release does ("feedback shown before the
  rating"), true the day it ships. The evaluator names what people then do and the page is written for that
  (`moves_by_itself`). The number is chosen with the design and counted at once (`Session.counted`): found while
  writing, three of four had no value for today.
- **Money for writing is kept** (01-02). Live, two of three sessions of a plan ended with nothing on pages marked four
  throughout: questions to our analytics, which the local trials had not charged for, took over half the cap. Research
  there now stops while two versions can still be written (`Session.questions_left`).
- **A good page is not lost to a few open sentences** (`Session.keep_nearly`). When no version of a chosen idea gets past
  its last claims, the best one that reached the floor goes to the owner with those said on it. Never when it is there
  already, is a bug or concerns few people, and never below the floor.
- A number without a value for today says by code that we count it first (`counted_first`).
- **What is built is decided on the page.** `left_open` finds sentences that leave a part of the build "unknown"
  or "to be decided" and the page waits until they are settled. Why people leave may stay unknown.
- **The first live plan (01-01) ended with no PRD from four sessions**, where trials had five of six. What it changed:
  - Two ideas were built already, and a session each found out. The code desk now says what exists of every
    opportunity before one is chosen (`alreadyThere`); built and switched off is a task.
  - A session learned that most of the lost never came in, and closed because reminders would not reach them. A way
    that fails while people are still lost is where the work starts: `goOn` stops only for `exists`, `few_people`
    or `bug`, and closing for another reason before anything is written is sent back once.
  - An old, discarded PRD on the same notes blocked a new one as "already proposed". For a chosen idea that memory
    no longer decides: the plan sees what waits and what was tried.
  - Half the desks' answers were dropped because the model retold what it read. The source's own passage is kept in
    its place when it says the same (`own_words`), long files included.
  - The code desk read its files, then answered in plain words that nobody receives. Every desk step is now a tool.
  - Two ideas were about one organisation with a few dozen people. A need is one met in many, and its number is
    counted over all of them.
  - The live models were not the ones the trials ran on. They are now (`GENERATOR_WRITER_MODEL`, its critic, and
    `GENERATOR_DESK_MODEL`).
- **Conflicts are questions.** Two statements that pull apart become a card in Decisions, once, ahead of the
  other questions (`strategyQuestions`); the answer is in `learned` for the next plan and in every write-up.
- **The plan has a page:** Strategy › Plan (`GET product-hub/plan`): the strategy as the agent reads it, each goal
  with its number today and the work chosen for it, the team's tasks, what was learned and what is open. Read-only.

## How to test
- ally-ai: `tests/core/product_hub/test_generator_manager.py`, `test_generator_session.py`.
- ally-be: `generator.spec.ts` ("the product manager’s run"), `generator.pg.spec.ts`, `analytics-desk.spec.ts`,
  `totals-only-guard.util.spec.ts`.
- Live: Run now in Settings › Agent, then the run's report.

## Open
- The team's tasks are shown with the plan; nobody is asked to take one yet.
