# PR RX1 family I: actions the bot has but doesn't use

This is Part 2, family I of RX1. The findings are in `family-H-I-J.md`, sections I1 to I4, on the `fix/agents-v2-rx1` branch. Each fix started with a test that failed on master (`51b394270`). Paths are relative to `ally-be/src/` or `ally-ai/app/`.

## What changes

### I2. A person can cancel their own booking (TE1 #3, D9)
- `chatbot/agent-tools/list-tools.ts`: `cancelStateOf` / `withdrawable(list, stored)` extend TF1 B4's withdraw-only change.
  - A list tied to the person whose status has `cancelled` now gets a **cancel-only** `update_<list>` while Change is Never. Its schema takes only `id` and `status: "cancelled"`, so it can't move the booking or change anything else.
  - This happens only when two things are true:
    - the bot books into that list (Add is Do it);
    - the list's moves (its transitions rule), if it has any, reach `cancelled` from some state.
  - The tool says "Cancel an entry in Booked sessions… can't move it to another time".
  - `withdrawn` lists (callbacks, applications) work exactly as before.
- `list-tools.service.ts`: `resolve` and `withdrawOnly` (which the gateway and the Confirm tap use) now read the bot's stored abilities for this, so the gateway lets exactly that cancel through.
- I rejected making `update: do_it` the helpline default, as the findings did, because that would also let the bot move bookings.
- One existing assertion was updated as intended drift: `list-tools.spec.ts`, "a create with a date-and-time target books". It lists every offered tool, so it now includes `update_appointments: 'booking'`.

### I1. "Book a session" looks in Free times, not Booked sessions (TE1 #3)
- **ally-be tool descriptions** (`list-tools.ts`, `bookedFrom` / `bookedInto`). These are code, so they take effect when deployed.
  - `find_appointments` adds: "These are bookings already made, never what's free: to see what's free to book, use find_slots (Free times)."
  - `find_slots` adds: "This is what's free to book into Booked sessions: use it whenever they ask what's free or want to book."
  - Both are derived from the booking list's writable relation to a dated list, so every template with a booking list gets them.
- **ally-ai check** (findings option d). `tools/lists.py` `empty_finds` works out which list people book from: the dated relation of a booking create. If the run found nothing elsewhere and never called that list's find, the check:
  - refuses an uncited answer or a decline;
  - sends it back with the new rejection `FIND_FREE` ("…look up what's free first, with the find of the list people book from…");
  - keeps it to question turns.
- **Prompt:** `prompts/agent/playbook_booking.txt`, first rule: "…look it up first with a find for that day on the list people book from (its find says what's free to book), never on the list of what's already booked…".

### I3. An empty list isn't an answer (TE1 #10, #11; S1-2; Sahara Services card; Peer group)
- **ally-be** (`list-tools.service.ts`): a find that found nothing, and has no nearest results, now says what that means:
  - `own: true` when it read only the person's own entries;
  - `list_empty: true` when the list has no entries at all.
- **ally-ai** (`tools/lists.py`): each find call records `timed` (it used an `_at` / `_from` / `_to` filter), `own` and `list_empty`.
  - `empty_finds` replaces "any empty find is the answer".
  - An empty find **is** the answer in these cases:
    - nearest results came back;
    - a timed look on a list with entries;
    - any look at the list people book from;
    - the person's own entries, unless the list they book from went unread (I1).
  - It is **never** the answer in these cases:
    - a list with nothing on it;
    - a look by words alone.
- **ally-ai check** (`check/pipeline.py`). When the agent declines, every find in the run was empty and not the answer, and nothing was searched, it is sent back with `SEARCH_FIRST`, in its own words. A find that found entries still counts as having looked: the existing test `test_a_find_counts_as_having_looked` is unchanged and green.
- **Prompt:** `prompts/agent/lists.txt`. The rule that read as general ("If find shows nothing at the time they asked, that is your answer") is now limited to time finds: "An empty find about anything else, or a list with nothing on it, isn't an answer: search your information before you say you don't have it."
- **Template lines** (`chatbot/templates/templates.ts`, Services, Mental health resources, Support groups, Events): "If a detail is empty, say you don't have it" becomes "If a detail is empty, search the information; if it isn't there either, say you don't have it." Each is marked `// COPY: needs approval (RX1 I3)`, and all are under 300 characters. This affects new installs only; the prompt and check changes cover bots already installed.
- One existing ally-ai test was changed: `test_list_tools.py::test_finds_are_not_searches`. Its empty find now has a time, so "Nothing is free then" stays the answer. Without a time, the same untimed empty look now searches first, which is the I3 change.

### I4. Registration dead ends (Kalakriti)
Done here, which is what the findings recommend without a new decision:
- `playbook_booking.txt` gets: "If you can't book it here (nothing to book from, or no way to book it), search your information for how to book or register (a number, a desk, a link) and give it, citing it. Never say only that you can't do it from here."
- The I3 check also covers this. "Register me" with Events empty gives `find_events` → `list_empty`, then the decline is sent back to search. Once searched, `system.txt`'s cited-contact rule applies.

Not done here:
- **"Events filled from setup and documents"** is H7 and family B.
- **Whether Workshops should collect registration requests** (a details list when Events is empty) is a decision. See below.

## Needs approval / gate
- **Decision (I4): should Workshops collect registration requests** (a details list) when Events is empty? Not built.
- **Copy:** the four template lines above (`// COPY: needs approval (RX1 I3)`). Model-facing tool descriptions (I1, I2) and the `FIND_FREE` feedback are Ally-written instructions, not copy shown to people.
- **Prompt changes, after merge:** publish to the Skills Store (code first, then text; no variables changed). Until they are published, only the code parts (tool descriptions, check, find facts) are live:
  - `ally_ai_agent_lists` (`agent/lists.txt`)
  - `ally_ai_agent_playbook_booking` (`agent/playbook_booking.txt`)

  Neither has a Hindi or Hinglish variant.
- **Answer suites must be run before merging.** The prompt, tool description and check changes alter what bots say. I made no model calls. Measure:
  - the booking suite (find, offer, confirm, book, cancel own) in English, Hindi and Hinglish, on the helpline with books = yes, Workshops and Services. The trace must show `find_slots` before any offer;
  - the I3 labelled cases (Rangmanch Sunday workshop, Kalakriti pottery fee, Saathi circles, Sahara Services card, Peer group; Hinglish and Devanagari). Each must show a search after an empty non-time find;
  - the 6b "nothing free" cases.

  The helpline eval set still has only books = no cases (`evals/usecases/sets/t1-helpline.json`). Adding books = yes cases is left for the suite run.
- **Cost:** at most one more search (about 2–4 s) on turns where a find came back empty and the agent declined.
- **Behaviour note (I2):** bots made from a template with a booking list whose Add is Do it now get a cancel-only tool. Today that is the helpline with books = yes and others with `cancelled` and Add on. The owner's abilities screen still shows Change: Never, which stays true for moving a booking.

## Before and after
| | Before (master 51b394270) | After |
|---|---|---|
| Helpline books = yes, "cancel my session" | no update tool offered; impossible | cancel-only `update_appointments` (status `cancelled` only) |
| `find_appointments` description | "…call it first" for anything of their own | also: "never what's free: use find_slots (Free times)" |
| "Nothing is free" after only an empty `find_appointments` | accepted, uncited | sent back (`FIND_FREE`) to look in Free times |
| Empty find on an empty Events list, then "I don't have it" | accepted, no search | sent back (`SEARCH_FIRST`) |
| "Nothing's free Thursday evening" after an empty timed find | answer | answer (unchanged) |
| "You have no bookings" after an empty own find | answer | answer (unchanged, unless the free-times list went unread) |
| New tests, ally-be | none | 8 in `list-tools.spec.ts` (5 I2, 3 I1; 1 playbook case updated), 2 pg in `list-tools.pg.spec.ts`, 1 in `templates.spec.ts` |
| New tests, ally-ai | none | 17 in `test_rx1_empty_finds.py` |
| ally-be (agent-tools unit specs, start-cards, engine-gateway, templates; 13 suites) | passing | 528 passed, 0 failed; full `tsc --noEmit` clean |
| ally-be `list-tools.pg.spec.ts` | 21 | 23 passed |
| ally-ai agent_runtime, checkup, agent_parts, llm_usage, prompts | passing | 940 passed, 1 skipped (1 flaky stream-cancel timing test failed once in the batch; passed alone, 17/17) |

The pre-existing pg failures fail without these changes too. pg specs don't run in CI:
- `lists-owner.pg.spec.ts` "finds people by name or number" (`Visitor · 4821` against the raw number);
- `template-install.pg.spec.ts` "care_team installs…" and "raises a less strict pack…" (H's area).

## How to test
- **ally-be:**
  - `JEST_MAX_WORKERS=1 npx jest src/chatbot/agent-tools/test/list-tools.spec.ts src/chatbot/templates/test/templates.spec.ts --forceExit`
  - `CHATBOT_STORE_TEST_DB=postgres://…/<db>_test JEST_MAX_WORKERS=1 npx jest src/chatbot/agent-tools/test/list-tools.pg.spec.ts --forceExit`
- **ally-ai:** `.venv/bin/python -m pytest tests/core/agent_runtime/test_rx1_empty_finds.py tests/core/agent_runtime/test_list_tools.py -q`
- **By hand:** install the Helpline template with books = yes and add a few Free times.
  - "I want to book a session": the trace shows `find_slots`, and it offers the free times.
  - Book one, then "cancel my session": it asks to confirm, then the status is `cancelled`.
  - "Move it to Friday": it says it can't move it, and offers to cancel and book again.
- **By hand, Workshops:** with Events empty and the PDF giving a WhatsApp number, ask "pottery workshop ki fees kitni hai" and "register me for the pottery workshop". Each shows a search after `find_events` and gives the cited contact.

Manual: proposal cc233968-6128-4edd-96f4-583649851310
