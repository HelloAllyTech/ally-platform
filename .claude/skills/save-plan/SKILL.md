---
name: save-plan
description: Save the plan made in this conversation to Ally's private repository, where the Product Hub picks it up and treats it like a rough note towards a proposed Opportunity. Use only when the user asks for it ("save this plan", "save the plan", "send this plan to the Hub", /save-plan). Never save a plan on your own initiative, and never for a plan the user has not seen.
---

# Save a plan for the Product Hub

The user thinks a plan through with you, says "save this plan", and forgets about it. This skill
writes the plan as one file and pushes it to the `plans` branch of the private repository
(`HelloAllyTech/ally-private`). ally-be reads that branch, and the Product Hub copies each new plan
in once as a note from its author, marked as a plan. The Hub agent then uses it as it uses rough
notes, except that one saved plan is enough for it to propose an Opportunity.

Only the **title and the summary** go into the Hub: everyone who can open the Hub sees them in the
Home feed, and the Hub agent reads them. The whole plan stays in the private repository.

## Rules

- **Only when asked.** One "save this plan" saves one plan. Do not offer to save after every plan,
  and do not save again when the plan changes later unless the user asks.
- **Never write a plan into this repository**, its wiki, a pull request or a comment: this
  repository is public. The plan goes only to the `plans` branch of the private repository, through
  the script below.
- **Keep out** secrets, keys and tokens, and anything about a real learner, client or caller (a
  name, a phone number, a transcript, a message). Describe them instead ("a trainer in the pilot
  said…"). The Hub agent may never be given a learner's words.
- **Do not change the plan while saving it.** The `## Plan` section is the plan as the user last
  saw it. The summary is new words, so it must say nothing the plan does not.

## Steps

1. **Pick the plan.** The latest plan in this conversation, or the one the user names. If there are
   two it could be, ask which. If there is no plan yet, say so and stop.

2. **Find the author.** It is the email the user signs in to Ally admin with: the Hub files the
   plan under that person. Use the account email you already know for this session; otherwise
   `git config user.email`. If neither is the user's Ally address, ask once.

3. **Write the file** in a temporary folder outside any repository (`mktemp -d`, or your
   scratchpad), never in a checkout:

   ```markdown
   ---
   title: One line that names the plan (160 characters at most)
   author: you@helloally.ai
   saved: 2026-12-23
   ---

   ## Summary

   One page at most (3,800 characters).

   ## Plan

   The whole plan, as the user last saw it.
   ```

   The summary is the only part most people will read, so write it to stand alone, in plain words
   for someone who was not in this conversation:

   - the problem, and who has it;
   - what the plan proposes;
   - what it rests on: what was checked in the code or the product, and what is a guess;
   - what is still open.

   No file paths, no code, no headings inside it. Short paragraphs or a few plain list lines.

4. **Save it** with the script beside this file:

   ```bash
   "$(git rev-parse --show-toplevel)/.claude/skills/save-plan/save-plan.sh" /path/to/plan.md
   ```

   It checks the file, names it `plans/<today>-<title>.md` and pushes it. It needs only git and
   access to the private repository. If it reports a problem with the file, fix the file and run it
   again. `--dry-run` checks everything and pushes nothing.

   In a cloud session (claude.ai/code, the phone app) the private repository may not be attached
   yet: if the script cannot read it, attach `HelloAllyTech/ally-private` with the `add_repo` tool,
   asking for push access, and run the script again. If access is refused, tell the user the plan
   was **not** saved and why; do not put it anywhere else.

5. **Tell the user what happened**, in a few lines:

   - the file's name, and that it is on the `plans` branch of the private repository;
   - which email it was saved under;
   - what happens next: the Hub copies it in within about 15 minutes while the Hub agent is turned
     on, it shows in the Home feed marked "Plan from Claude Code", and the Hub agent reads its
     summary on its next run. A product owner still decides whether it becomes an Opportunity;
   - that there is nothing more for them to do.

   Do not say it is "in the Hub" already: saving and copying in are two steps, and you only did the
   first.

## Things to know

- **Saved once.** The Hub copies a file one time. Editing or deleting the file later changes
  nothing in the Hub. To revise a plan, save a new one; to take one back, its author withdraws the
  note in the Hub (Home, the plan's page, Withdraw), which works until the Hub agent has read it.
- **The author must be able to open the Product Hub.** A plan saved under an email the Hub does not
  know stays in the repository and is not copied in.
- **Plans wait while the Hub agent is off.** They are copied in when it is turned on again.
- The file format and what the Hub reads from it are defined once, in
  `ally-be/src/product-hub/plans/plans.rules.ts`. How it all fits together:
  `docs/product-hub/notes/PLANS-FROM-CLAUDE-CODE-NOTES.md`.
- To use this skill in another Ally repository, copy this folder to `~/.claude/skills/save-plan`
  and run the script from there.
