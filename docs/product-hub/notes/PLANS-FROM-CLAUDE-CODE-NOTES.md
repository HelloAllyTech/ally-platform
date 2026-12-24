# Plans from Claude Code (12-23, HP13)

A person thinks a plan through with Claude Code (laptop, desktop app or phone), says "save this
plan", and forgets about it. The plan is saved in the private repository, and the Product Hub
uses it the way it uses a rough note: it shows in the team's feed, and the Hub agent reads it when
it proposes Opportunities.

The owner's four answers (12-23) are the brief:

| Question | Answer |
| --- | --- |
| What does the Hub agent read from a plan? | A one-page summary written when the plan is saved. The whole plan stays in the private repository |
| Can one plan become a proposed Opportunity by itself? | Yes. A plan is enough by itself |
| Does it show in the team's feed on Home? | Yes, marked as a plan |
| When is a plan saved? | Only when the person says so ("save this plan", `/save-plan`) |

## What it does

1. **Save.** The `save-plan` skill writes one file (a header with the title and the author's
   email, a `## Summary`, a `## Plan`) and its script pushes it to the `plans` branch of
   `HelloAllyTech/ally-private` as `plans/<date>-<title>.md`. No pull request: the branch is a
   store of its own, like the `changelog` branch, and shares no history with `master`.
2. **Copy in.** On the Hub agent's 15-minute tick, and just before Run now, ally-be lists that
   branch with the read-only token it already reads the changelog with, and copies each file it has
   not seen in as a note from its author: `source = 'person'`, `input = 'plan'`,
   `sourceRef = 'plan:<path>'`. The note's words are the title, a blank line, then the Summary
   (4,000 characters at most). The `## Plan` section is never copied.
3. **Show.** The note is in Home's feed for everyone with the Hub, as the plan's title marked
   "Plan from Claude Code". Its page is tagged Plan, shows the summary, and links to the whole plan
   in the private repository (which opens only for someone who can read that repository).
4. **Use.** The Hub agent reads it in its batch like any person's note, with `plan: true`. A theme
   that holds a plan meets the evidence bar by itself, in ally-ai and again in ally-be's gate. A
   short card that rests on one plan carries the label "From one saved plan". A product owner
   still decides, as for every proposal.

With `PRODUCT_HUB` off, or the Hub agent off, nothing here runs: the tick returns before it reads
the branch, and no screen shows anything new.

## Code map

| Where | What |
| --- | --- |
| `.claude/skills/save-plan/SKILL.md` | The skill: when to save, what to write, what must stay out, what to tell the person |
| `.claude/skills/save-plan/save-plan.sh` | Checks the file, names it, pushes it to the `plans` branch. `--dry-run` pushes nothing |
| `ally-be/src/product-hub/plans/plans.rules.ts` | Where plans live, what a plan file is, what is copied from one. Pure rules |
| `ally-be/src/product-hub/plans/plan-source.ts` | Reads the branch from GitHub (a port, faked in specs) |
| `ally-be/src/product-hub/plans/plan-import.store.ts` | Finds the author by email, inserts the note once |
| `ally-be/src/product-hub/plans/plan-import.service.ts` | The copy: list, skip what is already in, check, insert |
| `ally-be/src/product-hub/generator/generator.service.ts` | Calls the copy on the tick and before Run now; packs `plan: true` |
| `ally-be/src/product-hub/generator/generator.rules.ts` | `draftProblem`: a draft that cites a person's saved plan passes the evidence bar |
| `ally-be/src/database/migrations/1996590000000-AddProductHubPlanNotes.ts` | Lets `product_hub_notes.input` hold `plan` |
| `ally-ai/app/core/product_hub/generator/signals.py` | `meets_bar`: a theme holding a plan passes; `rests_on_a_plan` |
| `ally-ai/app/core/product_hub/generator/candidates.py` | The "From one saved plan" label and the evidence line |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/home/NoteFeed.tsx` | The feed row for a plan |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/home/NotePage.tsx` | The plan's page: summary, link to the whole plan |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/settings/DecisionRules.tsx` | One line under "When it may propose something" saying a saved plan counts by itself |

Tests: `ally-be/src/product-hub/test/plans.spec.ts`, the 12-23 cases in
`ally-be/src/product-hub/test/generator.spec.ts`, `ally-be/src/product-hub/test/generator.rules.spec.ts`
and `ally-be/src/product-hub/test/notes.pg.spec.ts` (Postgres);
`ally-ai/tests/core/product_hub/test_generator_plans.py`; the plan cases in
`ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/__tests__/noteFeed.test.tsx` and
`ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/__tests__/captureNotes.test.tsx`.

## Decisions

- **The repository is the store; the Hub pulls.** The owner asked for plans to be saved in the
  private repository. So the save is one git push and needs no Ally key, and the Hub reads the
  branch with a token it already has. Nothing in Claude Code calls the Hub.
- **A branch of its own.** The private repository's `master` takes reviewed pull requests only. A
  plan saved "and forgotten" cannot wait for a review, so plans go to an orphan `plans` branch, as
  the changelog does.
- **A plan is a note, not a new kind of thing.** It is a row in `product_hub_notes` with
  `input = 'plan'`, so the feed, withdrawing, the batch read and "read by the agent" all work with
  no second path. The one difference is the evidence bar.
- **One plan is enough (owner, 12-23), and the card says so.** HP12's rule that one note never
  becomes one Opportunity stays for notes. A plan passes alone, in both places the bar is checked.
  Because a decision then rests on one source, the short card is labelled "From one saved plan" and
  Settings says so beside the bar's two numbers, so the product owner sees how little is behind it
  [FP-2234]. Only a person's plan counts: the mark is ignored on anything else.
- **Only the summary reaches the Hub and the model.** The feed is read by everyone with the Hub and
  a note holds 4,000 characters, so the save writes a one-page summary and the Hub copies only the
  title and that summary. The title leads the note so the feed row and the page heading are the
  plan's own name [FP-0771].
- **Copied once.** `sourceRef` is unique, so a file is copied one time. Changing or deleting the
  file later changes nothing in the Hub, the same as a note that cannot be edited. To revise, save
  a new plan; to take one back, withdraw the note.
- **The author comes from the file.** The header's email is matched, in any letter case, to a user
  who holds `PRODUCT_HUB`. A file with no author, or an author without the Hub, is left out and
  logged by path only (never its words or the email), and is not read again until it changes.
- **The person is told what happens next.** Saving and copying in are two steps, so the skill says
  what was saved, under which email, and that the Hub copies it in within about 15 minutes while
  the Hub agent is on [FP-3294].
- **No new model call.** The copy is code. The Hub agent reads a plan's summary in the run it
  already makes, so the AI task registry is unchanged.
- **Plan text never enters this repository.** The script refuses a plan file that sits inside a
  checkout, and the skill says where a plan may and may not be written.
- **A plan is never told it waits for more evidence (12-24).** A note's page now says what happened
  to it and what the evidence bar still asks for. The count of what is missing comes from one place
  in the AI service (`bar_needs`), and it is zero for a topic that holds a saved plan, so the page
  and the bar cannot disagree. On that page a plan shows its title as the heading and its summary
  under it; a note shows its words alone.

## How to test

```bash
# ally-be: the rules, the copy, the tick, the gate
scripts/cloud/run.sh ally-be npx jest src/product-hub/test/plans.spec.ts \
  src/product-hub/test/generator.spec.ts src/product-hub/test/generator.rules.spec.ts \
  src/product-hub/test/notes.spec.ts src/product-hub/test/product-hub-toggle-off.spec.ts

# ally-be on Postgres (a migrated database with at least one user)
PRODUCT_HUB_TEST_DB=postgres://… scripts/cloud/run.sh ally-be npx jest src/product-hub/test/notes.pg.spec.ts

# ally-ai: the bar, the label, a planted week end to end
scripts/cloud/run.sh ally-ai poetry run pytest tests/core/product_hub -q

# ally-web
scripts/cloud/run.sh ally-web npx vitest run --root apps/ally-admin-dashboard src/pages/ProductHub

# the script, against a throwaway repository (nothing reaches the real branch)
ALLY_PLANS_REMOTE=/path/to/test.git .claude/skills/save-plan/save-plan.sh /tmp/plan.md
.claude/skills/save-plan/save-plan.sh /tmp/plan.md --dry-run   # the real branch, nothing pushed
```

By hand, once released: in a Claude Code session on this repository make a plan, say "save this
plan", wait for the next tick (or press Run now in Settings › Agent), and look for the plan on
Home marked "Plan from Claude Code".

## Releasing it

1. ally-be first (the migration lets `input` hold `plan`), then ally-ai, then the admin. An older
   ally-ai ignores `plan` and holds a plan to the ordinary bar; an older admin shows a plan as a
   long note. Neither breaks.
2. The token ally-be reads the changelog with (`GITHUB_CHANGELOG_TOKEN`, else `GITHUB_TOKEN`) must
   be able to read the contents of the private repository, including the `plans` branch. It needs
   no write access. Without a token the copy does nothing.
3. People who save plans need write access to the private repository. In a cloud session the
   repository is attached when the skill first needs it.

## Open questions

- **Plans wait while the Hub agent is off.** The copy runs on the agent's tick, so with the agent
  off a saved plan is not in the feed until it is turned on. Copying on a tick of its own would
  show plans in the feed regardless; left for the owner to ask for.
- **Anyone who can push to the branch can name any author.** Fine inside the team (the same people
  can post a note). Matching the commit's author to the header would close it.
- **A file left out is retried only when it changes** (or ally-be restarts). Someone given the Hub
  after they saved a plan re-saves it, or waits for a restart.
- **Other repositories.** The skill lives in this repository's `.claude/skills`. To save plans from
  a session on another Ally repository, copy the folder to `~/.claude/skills/save-plan`.
- **Seeing the whole plan from the Hub** needs access to the private repository. If people without
  it should read whole plans, the Hub would have to store them, which the owner chose against.
