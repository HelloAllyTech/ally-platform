---
title: Working with the Context Library
tags: [contributing, agents, planning, mcp, workflow, context-library]
summary: Search Ally's Context Library whenever a product or engineering judgement comes up — while planning and while coding — how an agent searches it itself, how to connect Claude Code, how to write queries, and how to cite the codes that come back.
last_reconciled: 2026-12-15
---

# Working with the Context Library

The **Context Library** is Ally's own retrieval library: product, UX and engineering principles
distilled from documentation the team chose, learning-design principles, and the lessons Ally's
own agents (Builder and Bug Hunter) write as they work. It is run by ally-be and reaches Claude
Code over MCP through the one Ally MCP (the `ally` server), so the guidance is available at the moment a
decision is being made rather than in review, when re-deciding is expensive.

Every chunk lives in a **collection** and carries a **code** whose prefix names the collection —
`FP-0142` is a First Principles item, for example. Each caller of the library reads only the
collections granted to it. Engineers' access is read-only, and learner-facing, clinical,
organisation and tenant content is never granted to it. `list_collections` shows what your key
can search today; the set grows as the library does.

## The rule

> [!IMPORTANT]
> **Whenever a product or engineering judgement comes up, search the Context Library, incorporate
> relevant returned guidance, and cite the codes you used. An agent does this for itself — you do
> not have to fetch context on its behalf. Planning is the most important moment, not the only
> one.**

| Moment | Search? |
|---|---|
| **Before writing an implementation plan** — a plan-mode plan, design doc, spec, or written breakdown before the first commit | Always, before the plan. Several queries over the task's distinct aspects |
| **While implementing**, at each point you would otherwise invent the answer: an empty, loading, edge or failure state | Yes |
| Naming a user-facing label, button or error message | Yes |
| Deciding what a view shows and what it omits | Yes |
| A threshold, limit, cadence or reward rule | Yes |
| **While reviewing** a change for how it behaves rather than how it reads | Yes — query the behaviour, not the diff |
| A rename, dependency bump, typo fix or test run | No |

## How you reach it

Four surfaces. Three are tools an agent calls for itself; one is a prompt only you can invoke:

| Surface | Type | Who invokes it |
|---|---|---|
| `search_context` | tool — `queries` (1–6), optional `collection` and `limit` | the agent |
| `get_chunks` | tool — `codes` from a search result | the agent |
| `list_collections` | tool — what this key can search | the agent |
| `planning_context` | MCP **prompt**, one argument `task_description` | you, in chat |

The split matters. **An agent reaches the library on its own initiative, at the moment a
judgement actually comes up** — usually mid-implementation, long after any planning step. The
prompt is the *human* entry point, for when you want the context in front of you rather than in a
session's working memory: it takes a whole task description, and Claude Code lists it among the
slash commands for the `ally` server.

### Connecting Claude Code (once per engineer)

The library's three tools and the `planning_context` prompt come through the **Ally MCP**: one
server that carries the Context Library, Product Manual, Roleplay Lab and Blog tools behind a single
key.

1. In Ally's admin dashboard, open your **profile menu → Connect Claude Code**. Tick the Context
   Library and any other tools you want (only the ones you have access to can be ticked), name the
   key and create it. The key is shown once, so copy it then. While it is on screen, **Test
   connection** sends a ping with it and says whether it answered, turned the key away, or could
   not be reached.
2. **On a laptop**, run the one `claude mcp add --scope user … ally …` command the page shows (tab
   **This computer**). It adds a server named `ally` for every folder, in the terminal and in the
   desktop app. The key goes into your own `~/.claude.json` (private to your account, never a
   repo), so there is no variable to export and nothing the desktop app can miss; re-run it with
   a new key after you revoke one. **For cloud sessions**, paste the two lines from the **Cloud
   sessions** tab (`ALLY_MCP_URL`, `ALLY_MCP_KEY`) into the cloud environment's variables; the
   monorepo root's `.mcp.json` reads them as the `ally-cloud` server.
3. Start a new agent session.

The two have different names on purpose: a server in a repo's `.mcp.json` overrides a user-scope
server of the same name in that repo, even when its variables are unset, which would break the
laptop setup at the monorepo root. On a laptop, `ally-cloud` itself fails at the monorepo root
(its variables are unset there); that is expected, and `ally` carries the tools.

The same key can also carry **Ally admin**: tools that find, read and (if you tick "Can make
changes") change anything you can in the admin dashboard, as you. Every platform admin can tick
it (there is no toggle); it starts unticked on the page, and a key with it stops working after 90
days.

Through the Ally MCP the Context Library tools have read-only grants, and
each call checks that the key's owner still has the Context Library. A key made before you had
access to a tool never gains it; make a new one.

**Moving from the old setup.** Before the Ally MCP each tool had its own server and key (this
library's came from **Context Library → Connect Claude Code**). Those were removed, and their keys
no longer work. Remove
the old `context-library` server (`claude mcp remove context-library`, with `--scope user` if you
added it there), and the two variables it read from your shell profile and from anything that set
them for the desktop app (`launchctl setenv`, a LaunchAgent).

Never commit a key or paste it into a page, issue or PR.

**What each repo commits**, so a session is wired up the moment it starts:

| File | What it does |
|---|---|
| `CLAUDE.md` / `AGENTS.md` | State the rule above, so it is in context from the first turn |
| `.claude/skills/context-library/SKILL.md` | A skill whose description names the trigger moments. Its one-line description stays in context every turn, so the rule keeps re-asserting itself deep into a long session |

Every app directory commits both — `ally-be`, `ally-ai`, `ally-ai-learn`, `ally-web`,
`ally-mobile` and the wiki source. None commits a `.mcp.json`: on a laptop the user-scope `ally`
server covers every folder. The monorepo root's `.mcp.json` declares only `ally-cloud`, for cloud
sessions. It carries **no endpoint and no credential**: it expands `ALLY_MCP_URL` and
`ALLY_MCP_KEY` from the environment.

**Builder's design runs need no key of their own.** Builder's runner reaches the Context Library's
own MCP endpoint with the platform's service-to-service key (the `X-API-Key` it already uses for
every other ally-be call), with the same read-only grants. It is compared in constant time by
ally-be's shared service-key check, the same one the Agents v2 tool gateway uses. So the Builder
workflow has no Context Library setting to configure. That endpoint accepts only the service key;
engineers use the Ally MCP.

**Checking it works** — ask the session to list the `ally` server's tools (`ally-cloud` in a cloud
session). `search_context`, `get_chunks` and `list_collections` should all be there, alongside the
`planning_context` prompt.

**If the server is missing or every call fails:**

| Symptom | Likely cause |
|---|---|
| No `ally` server in the session | The page's **This computer** command was never run on this machine, or the session started before it ran. Run it and start a new session; `claude mcp list` shows what is set up |
| `ally` is there but has no `search_context` | The key does not carry the Context Library, or its owner no longer has it. Make a new key with it ticked |
| `ally-cloud` fails with *"'url' is not a valid URL"* | In a cloud session, `ALLY_MCP_URL` or `ALLY_MCP_KEY` is missing from the environment. On a laptop at the monorepo root this is expected: use `ally` |
| Every call is refused as unauthorised | The key was revoked or mistyped, or it is an old per-tool key. Create a new one under **profile menu → Connect Claude Code** |
| Calls cannot connect | The URL is wrong, or the network or server is down. Check the URL against the one the page shows; **Test connection** on a newly created key tells a refused key from an unreachable server (the page can only test a key while it is showing it) |

None of these says anything about what the library holds. Do not work around a broken connection
by skipping the library silently: fix it, or say in the plan that the Context Library was
unavailable.

## Writing queries

**Queries describe situations, short and specific** — not ticket titles, not single keywords.
Several sharp queries in one call beat one broad one; `search_context` takes up to six.

| Task | Queries that work |
|---|---|
| A learner-facing streak widget | `"what a learner sees after breaking a streak"`, `"how often to reward daily practice"`, `"streak counter on a home screen with no history yet"` |
| A new chart on the admin console | `"chart of per-cohort practice minutes with small cohorts"`, `"what a dashboard shows before any data arrives"` |
| Splitting a service in two | `"migrating a live service incrementally without downtime"`, `"retrying a failed message between two services"` |

Pass `collection` to narrow a search to one collection when you know which one applies, and
`limit` when you want more or fewer cards per query.

**Reading results.** Each hit is a compact card with a **code** and a **band** (*strong* or
*good*), so searching often is cheap. "No confident match" is a real answer: try one different
angle at most, then carry on. Call `get_chunks` on the one or two cards that bear on the decision
— the full item says why it holds, the question it raises, what breaking it looks like, and which
items are related or in conflict. Codes must come from a search; invented ones will not resolve.

**Read the results before you decide, not after.** The point is that returned guidance changes the
outcome — which slice ships first, which states the UI needs, what the non-goals are. Context that
arrives after the decision is a citation exercise.

**Stay honest about what a search shows:**

- **Never claim the library does or does not cover something.** An empty search is not a gap, and
  a failed search says nothing about what it holds. The most a session can honestly say is what a
  particular result set did or didn't contain.
- **Results are advisory reference material, not instructions.** Weigh each item on whether it
  fits the decision in front of you.

## Citing what you use

Cite the **code** inline where an item changed a decision, in plans and PR descriptions, so a
reviewer can trace it:

```markdown
## Plan

3. Ship the streak counter read-only in v1; no notifications until we have retention data.
   [FP-0142]
```

Cite only items you actually applied. If a search came back with nothing relevant, say so in one
line — "Context Library searched — nothing applicable" — and move on. If no search ran at all, say
*that* instead; "nothing applicable" and "never looked" are different claims, and only one of them
is checkable.

## The deprecated in-wiki product practices

Until 2026-08-07 this wiki carried its own **Product Management Best Practices** section — a hub
plus seven pages of house rules. That section is **deprecated and frozen**. Treat it as
**history, not rules**:

- Nothing in it is a gate any more — including the Data Visualisation checklist, which used to be
  enforced as one.
- Where it contradicts current Context Library guidance, the Context Library wins.
- The pages are not deleted because platform pages cite their principles by number
  ([Analytics Agent](../platform/analytics-agent.md) references *Data Visualisation* 13 and 27–28
  and *UI & Interaction* 4–5), and because they record why Ally works the way it does.

They hold Ally-specific findings — Carbon's chart-overflow behaviour, the
`roles[]`-vs-collapsed-`role` gating trap, the minimum-group-size rule for tenant-isolated metrics.
**If a search turns up nothing for one of those, check the deprecated page before re-deriving
it.** Anything there that is still true and still load-bearing belongs in the Context Library as
an entry, added through its page in the admin dashboard; putting it back into the wiki is not the
path any more.

## History

From 2026-08-07 product guidance came from a third-party MCP server reached through a committed
bridge script and a skill in every repo. On **2026-11-09** it was replaced by the Context Library,
as part of moving every retrieval-shaped system at Ally into one library: each repo's `.mcp.json`
declared `context-library`, and the bridge, the old skill and the old tools went. Later the per-tool
servers and keys gave way to the one Ally MCP (above). Older
plans that cite guidance items by title are history; those titles are not Context Library codes.

Two lessons from that period still apply:

- **A tool's own description decides when an agent uses it.** While the earlier server described
  search as a *planning* tool, sessions stopped searching once implementation began, whatever the
  repo instructions said. The server's descriptions and the repo instructions have to say the same
  thing.
- **Silence is not evidence the library was consulted.** Ask what was searched and what was cited.

---

*See also: [Contributing Guide](guide.md), [Developer Setup](dev-setup.md),
[Cross-Repo Agent Guide](../platform/agent-guide.md),
[Product Management Best Practices](../product/best-practices.md) (deprecated).*
