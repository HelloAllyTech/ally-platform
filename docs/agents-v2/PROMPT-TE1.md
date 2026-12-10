# Session prompt: TE1 (templates that work: every template usable, customisable and flawless)

> Open a new Claude Code session from the main checkout (`cd ~/Desktop/ally/ally-platform && claude`), Default mode, and paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-TE1.md and do what it says.**

0. **Don't touch the main checkout.** I'm testing on it. No `git checkout`, `git pull`, installs, builds or file changes there, and don't use its Docker stack, database or ports (`:8001`, `:8081`, `:3001`, `ally_local`). Only read the files this prompt names from its `docs/agents-v2/` folder.
1. Set up your own worktree from the latest remote master, then work only there:
   `git fetch origin && git worktree add ../ally-platform-te1 -b feat/agents-v2-te1 origin/master && cd ../ally-platform-te1`
   (`git fetch` only updates remote branches; it doesn't change my checked-out files.) Say the commit you branched from, and check OX1 (#537) is in it; if not, stop and tell me.
2. Read `docs/agents-v2/CONTEXT.md`, then from `~/Desktop/ally/ally-platform/docs/agents-v2/`: `chunk-te1.md` (the brief), `TEMPLATE-ENGINE-DESIGN.md`, `TEMPLATES-V2.md` and `PLAN-SPRINT2.md`. Copy those four and this file into the worktree's `docs/agents-v2/` in your first commit. Tag commits `[TE1]`.
3. The goal: every template on the Create tab (`/assistants?tab=create`) becomes a complete, working assistant with instructions, tables, skills, steps, when → then sentences, messages, surveys, results and tests, and everything in it can be changed. This is the product's moat: think as its architect, keep the core small, allow no special cases, and prove every idea on real templates.
4. Start with **Phase 0** (documents only; no product code, migrations or AI calls):
   - Stop 1: `TE1-FINDINGS.md` and a template sheet for every template. Look at the Create tab on your own stack to see each template as an owner does. Send it to me and wait.
   - Stop 2: `ENGINE-SPEC.md` with the walk-throughs. Send it to me and wait.
5. Then build **phase by phase** (1 to 6 in the brief). Each phase: plan and migration dry run, a clickable mock of new screens, the texts in `TEXTS-TE1.md`, each sent to me before building; then its own PR. A phase isn't done until its templates pass every check in the brief's §2, recorded in `TE1-SCORECARD.md`.
6. Build on OX1 (the copilot's tool registry, change cards, exact answers, the workspace) and on today's manifests, lists, `SessionScript`, the WA-B send engine and campaigns. No template gets its own code. Don't touch crisis code anywhere.
7. Own database and ports, off Docker, different from the main checkout's. When I say a quiet eval run is on, pause AI calls.
8. For each phase: `CHUNK-TE1-NOTES.md`, `PR-TE1-<phase>.md`, the Progress row; push, open the PR with `gh pr create`, watch CI with `gh pr checks --watch`, fix failures on the branch. **Never merge.**
