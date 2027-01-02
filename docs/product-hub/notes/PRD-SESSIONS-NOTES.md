# PRD sessions (12-31, owner)

> Every session is one pain or gain, one goal (a PRD worth deciding on), one budget. An orchestrator agent
> has researchers, specialists, a writer and an evaluator, lets them work in turns or side by side, and may
> close with nothing when nothing reaches the mark.

## Code map (ally-ai `app/core/product_hub/generator/`)
| File | What it holds |
|---|---|
| `session.py` | the session: its case file, the orchestrator's six tools, the budget, how it ends, its log |
| `session_skills.py` | what the orchestrator, the seven specialists and the evaluator are told; the marks and the bar |
| `research_skills.py`, `desks.py` | the six research desks: what each is told, and how one is run |
| `todays_number.py` | one question to the Analytics Agent about the number a PRD bets on |
| `drafter.py` (`draft_one`, `write`) | starts the session, and writes a version when the orchestrator asks |
| `reviewer.py` (`look_at`) | the reviewer's and the critic's checks on one version, with no rewrite |

ally-be: `generator.service.ts` (`draftLiked`, `start`), `generator.store.ts` (`running`, `insertRun`),
`codebase-lookup.ts` (the manual as a place to look, code with the lines that matched).

## How a session goes
```
too few PRDs wait -> one run per idea, up to SHELF.SESSIONS (3) side by side
  first look (repair or our own work, and nothing more for people? -> closed)
  orchestrator -> research (analytics | manual | wiki | code | web)   several at once
               -> consult (problem | options | size | slice | experience | measure | premortem)
               -> write_prd (up to 4 versions) -> evaluate_prd
               -> publish_prd, or close_session with the reason
                  (one fact a person knows is missing -> they are asked, and the idea waits)
```
The orchestrator chooses the steps. Code keeps these, whatever it says:
- **The mark.** Only a version that passed the reviewer, the critic and the evaluator is published, and of
  several the one with the best marks: a rewrite that fails never loses an earlier one that passed. The evaluator gives nine marks from 1 to 5; problem, cause, solution and worth need 4, the
  others 3, the average 3.7 (`short_of`). What the critic only doubts is passed on and shown, not a bar of its own. It runs on another company's model than a writer picked in Settings and sees the
  facts, not the team's reasoning.
- **Claims.** The evaluator lists claims that no fact states, or that a fact says about other people, another
  language or role. When the marks are good, code has the writer put just those right (`repair`), and
  a judge says only whether they are: one that reads it all again finds others for ever. Loose words
  ("frequent") and the second reader's doubts go into the same repair, but keep nothing back. One that only lacks a
  source is advice: in a trial the judge found three of those in every version.
- **The groundwork** (`to_do_first`). A first version waits until analytics, web, the Context Library and one of manual,
  wiki or code were asked, and problem, options, measure and experience (or premortem) were heard. The lead is sent back
  twice at most.
- **The order of thinking** (`in_order`). Asked in one turn, the specialists still build on each other: the desks,
  the problem, the options, then the rest.
- **One doubt** (`doubt_of`). One 3 for the cause, the solution or the worth passes when the average is 3.8 or
  more, and the owner reads that doubt first among the page's open points. The problem itself never passes on a 3.
  The judge went from 4 to 3 and back over nearly the same text, mostly because other causes weren't ruled out.
- **The smaller proposal** (`wouldPassAs`). The evaluator names the part that would pass alone. The next version
  starts from it, and a session can't close while it is unwritten and there is money for it. In a trial two
  sessions kept a proven repair tied to a guess, at 3.67 of the 3.7 needed, and gave up.
- **The challenge.** Before the first version a sceptic reads the direction once: is it the cause, is there a
  simpler way, is something proven tied to a guess? The lead may still go on as it was.
- **A reason to close** (`close_supported`). Until three versions were judged, another model reads whether the
  facts carry the reason. "Already fixed" without the fix, or "something else is more urgent", does not hold
  ([FP-0485]: not finding something is no proof). It too sends back twice at most.
- **The first look** (`screen`). One call before the research: a bug or our own work closes, for cents. When it leaves
  people stuck all the same, or hides a need of theirs, the session goes on and the lead is told what is left to propose
  (`firstLook`). An idea someone chose, commented on or answered about always goes on.
- **One missing fact** (`askable`). Closing names its kind. With `unknown` and the one thing a person would know
  (`for_a_person` checks that it is theirs to know), the
  existing question flow (`asking.py`) writes them a question and holds the idea; the answer comes back as evidence for a new
  session. It keeps that flow's limits (`askLimits`), and when no good question comes out the session closes as before.
- **The budget.** Research and thinking stop while there is still money to write and evaluate. A session need
  not spend it all. Under `MIN_USD` no session starts: the PRD is written the short way, as before.
- **The facts.** A desk's fact is kept only when its tool returned that ref and those words. Facts are
  `uncounted`: never proof that someone has the problem.
- **The number.** Today's value comes only from what the product counts (`COUNTED_SOURCES`), never a note.
- **The end.** Closed: the idea is dropped with "its session found no PRD: …". Broken, or never evaluated: "not
  reviewed …", and ally-be puts it back in line.

## Judging the harness
Each run keeps its session in the database, `product_hub_generation_runs.report.sessions`: every question with
its answer, each specialist's conclusion, each version's marks and what it lacked, the money after each step,
and why it ended. Read there which desk finds nothing, which specialist is never used, which mark keeps failing.
It holds Hub content: never copy it into the repo, the wiki or a PR.

To improve one skill, change its text in `session_skills.py` or `research_skills.py` alone, then compare the
marks and the logs of the sessions before and after. The desks and specialists are told in code, not in the
Skills Store: their text and the answer's shape change together.

## The Context Library as a source (12-31)
The `library` desk asks `hub_gen_context_library`: Ally's own guidance on product, UX and learning design. It goes
through the interview's search (`HubResearchSources`, use case `product_hub`), so only the platform's collections
are read, never an organisation's. At most 4 searches a run, each of up to 4 short queries.
- Its source is `context_library`, a context source like `codebase`: a PRD may cite an item (`context:<CODE>`, which
  opens it), and it counts for nothing toward the evidence that people have a problem.
- Only a session's desk sees the tool; the theme researcher doesn't. Settings > Hub agent has a switch, on by default.
- Release ally-ai before ally-be: an ally-ai that doesn't know the tool would offer it to the theme researcher.

## What the first sessions taught (12-31)
Thirteen sessions, two PRDs. What the logs showed, and what changed:
- About half of the closures rested on nothing that was looked up, or on other work being more urgent. Hence
  the reason to close, and `worth` is judged on the work alone.
- The web desk and the experience specialist were never used, and one PRD was written after two desks and no
  specialist. Hence the groundwork.
- A published PRD carried facts about one language over to another. Hence the claims.
- The evaluator read the company metric's own fields as the number of the work and called it a contradiction.
  It now gets `judged_page`, without them.
- A desk that broke looked like one that found nothing. It is asked again, and then said to have broken.
- The evaluator read the idea a session started from as part of the PRD, and refused good versions for words no
  rewrite could change. It now gets it as `ideaItStartedFrom`, and only the PRD's own words can hold it back.
- Its answers were cut off at 2,000 tokens and the evaluation was lost. It has 6,000.
- Texts of the one page were cut at 400 characters, in the middle of a sentence. `whole` ends them with a
  sentence, and the writer is told the room.
- In three trials the lead chose a way, and the evaluator doubted that choice (cause, solution, worth) in every
  version. Hence the challenge, before the money is spent.
- The evaluator cut proposals down to a repair, which the critic then refused as a bug for Bug Hunter. The
  evaluator, the sceptic and the lead now all know that a repair is no proposal.
- It also asked for proof that something new will work. The problem needs facts; the way needs a good reason and
  a first slice that tells.
- Still open: several sessions can work on the same cause without knowing of each other.

## What the second round taught (12-31, night)
Longer sessions, better researched, and still few PRDs. Read from their logs:
- **The Analytics desk couldn't answer plain counts**, and good ideas closed for "nobody could count it". Its
  planner asked back ("which courses?") where nobody could answer, or guessed a value (`COMPLETED` for a roleplay that
  is `ENDED`), and the zero that came back was believed. Now it is told what words mean in the data
  (`analytics-words.constants.ts`, built from the code's own values), never asks back, gets three goes, may read a
  roleplay's language (only that key of `metadata`), and may not guess a key of `settings`. Only zeros are refused as an
  answer. Replaying 14 questions that failed: 5 usable plans before, 8 after; the other 6 ask for
  things the catalogue doesn't hold (page views, a setting, background tasks), and now say so.
- **The lead never heard why.** The desk now passes on what the Analytics Agent said (`whyNot`), also in the log.
- **Proposals shrank to investigations.** The evaluator's smaller proposal was often an audit or a trace, and one was
  published. An audit is a task (`changes: own_work`), never a proposal; the session closes and names what to find out.
- **Sessions went over $2.** ally-be pays for Analytics and the web on the same cap, and ally-ai didn't know: each
  answer now carries `toolSpendUsd`.
- Ideas that closed after a version was written get one more session (`recheckOld`), since they were judged without
  the numbers.

## The third round (01-01)
All fifteen sessions of the day before gave one PRD, for about $24. Seven were about repairs or work of our own, and four of
those used most of a budget to find that out: hence the first look. Others ended on a fact nobody but a person could give, and
the idea was lost with it: hence the question. On 15 made-up problems, four times each, the first look was wrong once, and
let a plain bug through: the cheap mistake. Asked in free words whether anything was left for people it was not reliable,
so that is a yes or no (`more`).

Trial sessions showed two faults, both mended. The judge of closing refused to let an idea wait although a good question was
ready: now a question needs no such judgement. And one question asked a person for a count: now a small check
(`for_a_person`) says whether it is a person's to know, and refuses counts and how the product works.

A second trial showed two more. A good question was thrown away for its length or one word of ours, and the idea closed without
a trace: it is now written once more, told what to put right (`_faults` in `asking.py`). And a published PRD held repairs beside
the product change: the evaluator now quotes each (`repairs`; a plain yes or no missed
them in a third trial), and the version stays back until they are taken out. When the first look said "bug", the writer is
told from the start to leave the repair out (`leaveOut`).
In the fourth trial two of four sessions published, neither with a repair in what it builds.

## Decisions
- One idea a run instead of up to five: a session can go deep, a failure costs one PRD, and each has its own log.
- Three side by side: they share GitHub's code searches a minute and the providers' limits. A run that looks
  for problems still goes alone.
- The writer, the orchestrator and the specialists use a stronger model (`GENERATOR_WRITER_MODEL`) unless
  Settings picks one; the desks stay on the everyday one. A session costs about $1, where a PRD cost cents.
- At most 100 sessions a day (`SHELF.WRITES_PER_DAY`), only to stop a loop gone wrong: the month's budget is the limit. It was 15 until 01-01; the owner does not want PRDs to wait for the next day.
- `ONE_PAGE_LIMITS.RULES` is 4: the agent's own waiting PRDs go back in line and get a session each.

## Order of release
ally-ai first: an older ally-be still sends several ideas in a run, and each then gets its session. Then ally-be.
The second round too: ally-be takes the closed ideas back in line, and ally-ai must word its closings the new way first.
