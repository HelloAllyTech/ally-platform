Two versions of a roleplay, or of an ingredient, played against each other on many calls by AI practice players (ING-027), never by staff or counselors. Counselors always get the version that shipped; variants are research.

## Running one

`poetry run python -m app.core.roleplay_lab.wisdom.variants LAB-002 --a origin/master --b WORKTREE --runs 10 --player listener --player fixer`

Each side (a git ref, or `WORKTREE` for the working copy) is checked out in its own git worktree and plays the same practice calls. For an ingredient (`ING-005`), each side plays every roleplay that pins it there, or those given with `--roleplays`. With `--cases`, each side also runs the roleplay's test cases.

## What it compares

Each side is measured the same way: the share of character lines the realism judge (ING-031) calls real; the share of runs where a secret opened, and where every secret did; secrets opened per run; and with `--cases`, cases passed. Every number is compared with a plain sentence: which side did better, and **whether the difference is real given the run count** (a two-proportion or Welch test at p below 0.05). When it is not yet real, it says roughly how many runs each side would need.

## Recording

`--record` stores the result in the wisdom store's ledger (ING-033) as a variant, and with `--revision LAB-002-REV4` as that revision's evidence (`--does-not-support` for counter-evidence). A variant is evidence about a change before people play it; the revision's Result still comes from people's runs.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not.

### ING-034-REV1 · 1.0.0 · unmeasured

- **Tried:** First version: two git refs in separate worktrees, the same practice calls on each, realism, secrets and cases compared with a significance test and a plain verdict, recorded as a revision's evidence.
- **Because:** A revision could only be judged after people played it, and ten runs a version is often too few to tell a real change from chance.
- **Expected:** Revisions arrive with a variant result as evidence, and fewer revisions are reverted after shipping.
- **Result:** Unmeasured: no variant has been run yet.
- **Learned:** Nothing yet.
