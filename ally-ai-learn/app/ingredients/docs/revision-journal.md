How Claude Code remembers what it tried. Every attempt to make a roleplay or an ingredient better is a **revision**, and every revision gets an entry, whether it shipped, worked, failed or was given up before it shipped. What a revision teaches becomes a **lesson** in the ingredient it is about. So the next attempt, by anyone, starts from what was already learned, and the wisdom in the ingredients can always be traced back to what happened.

## Where it lives

- A roleplay's journal is `JOURNAL.md` beside its code, newest first.
- An ingredient's journal is the Journal section of its doc, shown on the Ingredients tab.
- Lessons about one ingredient are in that ingredient's Lessons section. Lessons for roleplays in general are in the cookbook (ING-017).

The repository holds only each entry's **heading** (its id, version and status, which CI checks, reviewed in a pull request with the change it describes) and each lesson's **pointer** (`### ING-005-L1`). The prose of both lives in the Lab's private wisdom store, because this repository is public: read it with `list_lab_revisions` and `find_lab_lessons`, write it with `record_lab_revision` and `record_lab_lesson`.

## A revision

Its heading names it, the version it shipped as and how it went, e.g. `LAB-001-REV4 · 0.2.2 · shipped`. Revision numbers only go up and are never reused, like run references. Five fields follow, in the store, not under the heading:

- **Tried:** what changed.
- **Because:** the runs, feedback and numbers that led to it.
- **Expected:** what should move, and by how much.
- **Result:** what the runs showed, version before against version after (`lab_compare_versions`), or why it was given up.
- **Learned:** what it taught, and where that lesson was written.

## How it went

| Status | Means |
|---|---|
| `shipped` | Live, waiting for 10 runs or more to settle it |
| `kept` | The numbers moved as expected |
| `mixed` | Some moved as expected, some did not, or something else got worse |
| `reverted` | It made things worse and was undone, by a later revision |
| `abandoned` | Tried and given up before shipping: its version is `not shipped` |
| `unmeasured` | Runs cannot settle it: it came before runs carried signals, or it changes how Claude Code works rather than how a roleplay plays |

## A lesson

A `###` section titled with the lesson itself, with **Do**, **Because**, **From** (the revisions and runs it came from: at least one) and **Seen in** (the roleplays). The cookbook's lessons also name their **Ingredients** and must be seen in two roleplays.

## Rules

- Before changing anything, Claude Code reads the journal, settles the shipped revisions it can, and reads the Lessons of the ingredients involved.
- A revision that was reverted or abandoned is not tried again without a new reason, written in the new entry's Because.
- Every revision gets an entry, including one given up before shipping.
- The tests check every journal and lesson: the format, newest first, the newest shipped entry is the live version, and every revision a lesson cites exists.

The prose of revisions and lessons is moving to the Lab's private wisdom store (ING-033), because this repository is public. Here, an entry may then be a **pointer**: its heading alone, with no lines. A pointer keeps the id, version and status, so the checks still hold; its lines are read with `list_lab_revisions` and `read_lab_ledger` on the Lab's MCP. A lesson's pointer is headed by its id in the store, such as `ING-005-L1`.

Run `python -m app.ingredients.journal` in ally-ai-learn, with the worker's `.env`, to see what is waiting to be settled and the next free revision id of each roleplay and ingredient.

## Lessons

None yet.


## Journal

Every revision tried, newest first, shipped or not.

### ING-025-REV2 · 1.1.0 · unmeasured

### ING-025-REV1 · 1.0.0 · unmeasured
