What every roleplay declares, and the one way the Lab starts it. The **manifest** says who the roleplay is (its code, like LAB-001, never reused), its version, a short `brief` for the counselor (who is calling and why now, never a secret), what it trains (from the skills vocabulary), the languages it speaks, its cast of agents and their lanes, its budgets, and the ingredients it is built from, each pinned to the version it was tested against. The Lab then calls the roleplay's `run` with a session that gives it the voice kit, model calls and the activity log.

## Why pins

A roleplay pins each ingredient it picks, such as `ING-005@1.0.0`. When an ingredient changes in a way that could break its users, its major version goes up, and every roleplay still pinned to the old one fails its tests until someone replays it against the new version and moves the pin.

## How to add a roleplay

Give it the next free LAB code and list it in the registry (`app/core/roleplay_lab/registry.py`); listing it there is what publishes it to the Lab.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-018-REV2 · 1.1.0 · shipped

- **Tried:** The manifest needs a `brief`: one to three sentences on who is calling and why now, shown on the Lab's join screen and the call's overview, with no secrets and no focus skills. A package may also hold `portrait.webp` (512 by 512), served at `GET /api/v1/roleplay-lab/roleplays/{id}/portrait`; the catalog says whether it has one (`portrait`), its `brief` and its default `voice`.
- **Because:** The Lab's call screen shows who is calling before the call starts, and the summary was written for staff choosing a roleplay, not for the counselor picking up the phone.
- **Expected:** Every roleplay has a brief and a portrait on the call screen; no roleplay plays differently.
- **Result:** Unmeasured: it changes what the Lab shows, not how a roleplay plays.
- **Learned:** Nothing yet.

### ING-018-REV1 · 1.0.0 · unmeasured

- **Tried:** First version, built with the Lab.
- **Because:** Every roleplay gets it from the Lab.
- **Expected:** Roleplays run on it without code of their own for it.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.
