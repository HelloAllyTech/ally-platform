# Cloud sessions

Work on this repo from claude.ai/code or the Claude phone app with your computer off. Each session runs
on a fresh Linux VM with the repo cloned. How a session behaves once it starts (installs, `run.sh`,
limits) is in the root [`CLAUDE.md`](../../CLAUDE.md#cloud-sessions-claudeaicode-and-the-claude-phone-app).

## What's in here

| File | Does |
|---|---|
| [`session-start.sh`](session-start.sh) | SessionStart hook (`.claude/settings.json`). In a cloud session it starts every app's install in the background; on a laptop it exits at once. |
| [`prepare.sh`](prepare.sh) | Installs one app the way its CI job does. Skips when the dependency files are unchanged; concurrent runs queue on a lock. |
| [`run.sh`](run.sh) | `run.sh <app> <command…>`: waits for that app's install, sets its toolchain, runs the command in the app's directory. |
| [`toolchain.sh`](toolchain.sh) | Node 24 for ally-be, Nx without Nx Cloud for ally-web, Python 3.12+ for the Poetry apps, and the Flutter version `test-ally-mobile.yml` pins for ally-mobile. |

## Set up your cloud environment (once, about five minutes)

Do this on a computer at **claude.ai/code**; the phone app uses the environment but can't create one.

1. Open the environment selector under the message box → **New environment**.
2. **Name:** `Ally`.
3. **Network access:** **Limited**, with **Allow package managers** ticked. Under **Allowed domains** add:
   - the host of your `ALLY_*_URL` values (the Ally API), so the MCP servers can connect
   - `storage.googleapis.com` (the Flutter SDK)
   - `pub.dev` (Dart packages)
4. **Environment variables** (`.env` format). Each pair is the one you export locally; the admin
   dashboard shows how to create each key:

   | Variables | Key from |
   |---|---|
   | `ALLY_CONTEXT_LIBRARY_URL`, `ALLY_CONTEXT_LIBRARY_KEY` | Context Library → Connect Claude Code |
   | `ALLY_PRODUCT_MANUAL_URL`, `ALLY_PRODUCT_MANUAL_KEY` | Product Manual → settings drawer |
   | `ALLY_ROLEPLAY_LAB_URL`, `ALLY_ROLEPLAY_LAB_KEY` | Roleplay Lab → Connect Claude Code |
   | `ALLY_BLOG_URL`, `ALLY_BLOG_KEY` | Blog → Connect Claude |

   Leave out any you don't use: that server just won't connect. Everyone who uses the environment can
   read its variables, so keep it personal (the default) rather than shared.
5. **Setup script:** leave it empty. The repo's SessionStart hook installs what each session needs, and
   it changes through pull requests rather than a settings form.

The Claude GitHub App must be installed on the HelloAllyTech organisation (it is, for all repositories).

## Start a session from your phone

Claude app → **Code** → repository `HelloAllyTech/ally-platform`, branch `master`, environment `Ally` →
describe the task. Claude works on its own branch; open the PR from the session.
