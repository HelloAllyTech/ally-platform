# Session prompt: MD1 (care-team assistant, internal)

> Open a new Claude Code session from the main checkout (`cd ~/Desktop/ally/ally-platform && claude`), Default mode, and paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-MD1.md and do what it says.**

0. **Pull the latest master first**, in the main checkout: `cd ~/Desktop/ally/ally-platform && git checkout master && git pull origin master`. Say the commit you got. If the pull fails (local changes, conflicts), stop and tell me; don't force anything.
1. Set up your own worktree from that master, then work only there:
   `git fetch origin && git worktree add ../ally-platform-md1 -b feat/agents-v2-md1 origin/master && cd ../ally-platform-md1`
   After the pull, don't change files in the main checkout or any other worktree.
2. Read `docs/agents-v2/CONTEXT.md`, then `~/Desktop/ally/ally-platform/docs/agents-v2/chunk-md1.md`. Copy the brief and this file into the worktree's `docs/agents-v2/` in your first commit. Tag commits `[MD1]`.
3. Do MD1: an internal-only assistant for counsellors, therapists and care coordinators; answers only from the organisation's approved documents, always cited; medicines by referral only, never a drug or dose; never public.
4. **GR1 is being built at the same time** in `../ally-platform-gr1` on `feat/agents-v2-gr1`. Read its `CHUNK-GR1-NOTES.md` for the rule format as it appears; **don't edit that worktree.** Start with what doesn't need GR1: internal-only access everywhere, documents-only answers with citations, medicine questions referred, the template and its go-live checks, the eval set.
5. Own database and ports, off Docker. CR4 also runs beside you in `../ally-platform-cr4`; never touch it.
6. **Stop 1:** the pack's rules and the template, as one table. Stops 2–4 as in the brief (the clinical reviewer's sign-off is needed before release, not before building).
7. Once GR1 is merged: rebase on master and express the pack in GR1's format. Only then: `CHUNK-MD1-NOTES.md`, `PR-MD1.md`, the Progress row; push, open the PR with `gh pr create`, watch CI with `gh pr checks --watch`. **Never merge.**
