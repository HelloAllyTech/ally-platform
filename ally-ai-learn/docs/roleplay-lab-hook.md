# Roleplay Lab: the worker's hook

**Purpose.** Where the Roleplay Lab lives, how this public worker reaches it, and what happens
when it is not installed. The Lab itself (its runtime, shared ingredients, roleplays, their
tests, tools, skills and docs) is in a private repository; this page is the public pointer.

---

## Where the Lab lives

The admin **Roleplay Lab** tab plays code-authored roleplays in `lab-` rooms of this worker.
Their code is in the private repository `HelloAllyTech/ally-private` (named `ally-changelog` until
its rename), folder `roleplay-lab/`,
laid out as the paths it fills here:

| Path in `ally-ai-learn/` | What |
|---|---|
| `app/core/roleplay_lab/` | the Lab runtime: dispatch, session, routes, tools |
| `app/ingredients/` | the shared ingredients |
| `app/roleplays/` | the roleplays |
| `tests/unit/roleplay_lab/`, `tests/unit/ingredients/`, `tests/unit/roleplays/` | their tests |
| `docs/roleplay-lab*.md`, `.claude/skills/<Lab skills>`, `scripts/make_portrait.py` | docs, skills, tools |

The Lab's skills are also linked at the monorepo root (`.claude/skills/<Lab skills>`, listed in the root `.gitignore`), so a Claude Code session started there finds them; the CI step below checks both places.

These paths are in this folder's `.gitignore`: nothing of the Lab is committed here. The module
names stay `app.core.roleplay_lab`, `app.ingredients` and `app.roleplays`.

- **Developers with access** clone the private repository beside `ally-platform` and run its
  link script (`roleplay-lab/scripts/link.sh` there), which links each path in. <!-- docs-path-lint: ignore -->
  Cloud sessions that have the private repository do this at start
  (`scripts/cloud/session-start.sh`).
- **Image builds that ship the Lab** run in the private repository: they copy the paths onto a
  checkout of this worker and build with this repository's `build-push` action.

## The hook

`app/core/lab_hook.py` is the worker's only link to the Lab:

- `route_job` (called by `app/worker.py` `dispatch_entrypoint`): with the Lab installed, a Lab
  job (a `lab-` room whose dispatch, or room metadata, has `kind: roleplay_lab`) goes to the Lab;
  without it, the job is refused, logged and never joined. Every other job is the scenario engine.
- `api_router` (included by `app/api/__init__.py`): the Lab's routes under
  `/api/v1/roleplay-lab/`, or, without the Lab, every such route answering
  `503 {"detail": "Roleplay Lab not installed"}`.
- "Installed" means the package `app.core.roleplay_lab` imports (a leftover folder with no
  `__init__.py` does not count), looked up once per process.

The Lab's model-call labels stay in `app/core/llm_usage/tasks.py`, so usage rows keep their
names whichever build runs.

## Tests and CI

This repository's tests and CI pass without the Lab: `tests/unit/test_lab_hook.py` covers the
not-installed path, and `tests/unit/test_worker.py` routes a job through a stand-in Lab. The
private repository runs the Lab's own tests, and this whole suite with the Lab laid in.

## Releases

A learn release here tests this code, then hands the build and deploy to the private
repository (a `repository_dispatch`), which builds the worker at the release's tag together
with the Lab's latest released content, so every production image has the Lab. A content
release in the private repository builds the worker at the version now in production with the
new content. Both deploy with this repository's `deploy-metal01` action. The dev deploy
(`deploy-ally-ai-learn.yml`) dispatches the same way and gets the Lab's latest content,
deployed with this repository's `deploy-ecs` action.
