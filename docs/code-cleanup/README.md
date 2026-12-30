# Code cleanup

A monthly Claude Code routine that finds code nobody needs, asks the owner about each find, and opens
pull requests that remove what they agree to.

```
 ally-be counts calls per route ─┐
 PostHog, Postgres, toggles ─────┤                                        owner answers in
 dead-code scan, code search ────┴─► routine investigates ─► question ─►  Product Hub → Decisions
                                          ▲                                       │
                                          └──────── next run reads the answers ◄──┘
                                                    and opens one pull request each
```

## Why it is split this way

- **The routine does the thinking and the removing**, because it has the whole checkout, can run
  tests and opens pull requests. Its instructions are
  [`.claude/skills/code-cleanup/SKILL.md`](../../.claude/skills/code-cleanup/SKILL.md).
- **ally-be does the measuring and the asking**, because only it sees real use, and decisions already
  have one inbox. [`ally-be/src/code-cleanup/`](../../ally-be/src/code-cleanup/) needs the
  `PRODUCT_HUB` toggle and is reached through the Ally MCP's admin tools.
- **There is no state of its own.** The decision cards remember what was asked and answered; the pull
  requests show what was done.

## What each source can and cannot say

| Source | Says | Blind to |
|---|---|---|
| `endpoint_usage_daily` | which routes were called, by anyone, including old mobile releases | the time before it shipped; WebSockets, queues and schedules |
| Postgres statistics | tables nothing writes to since the last statistics reset | what only reads |
| PostHog screens | web screens opened | the mobile app, people who block it, the talker page (left out on purpose) |
| Admin toggles | who has a feature on | whether they use it |
| `scripts/dead_code.py` | code nothing imports | features that are wired up and unused; Dart and Go |
| `scripts/code_cleanup.py uncalled` | routes no client in this repository names | everyone calling from outside it |

Endpoint counts hold no user, id, query or body. They need 90 days before they can support a removal.

The Product Hub agent also reads the weekly dead-code report (its `unused_code` source) and may raise a
large module as an idea. Leave that source on in one place only: with this routine running, switch it
off in Product Hub → Settings → Agent.

## Guard rails

- Protected areas (safety, sign-in, privacy, money, migrations, workflows) are a list in
  [`scripts/code-cleanup.config.json`](../../scripts/code-cleanup.config.json), checked by
  `scripts/code_cleanup.py protected`.
- ally-be refuses a sixth waiting question, and never asks the same one twice.
- Anything reachable is switched off for 28 days before it is deleted. Data is never deleted.
- Every removal is its own pull request, merged by a person.

## Running it

- **On a schedule:** the "Ally code cleanup" scheduled task on the owner's Claude account.
- **By hand:** in a Claude Code session on this repository, say "run the code cleanup".
- **It needs** an Ally MCP key with Ally admin ticked and allowed to make changes, belonging to someone
  who has the Product Hub. Without it, the routine still reports what it finds and changes nothing.
