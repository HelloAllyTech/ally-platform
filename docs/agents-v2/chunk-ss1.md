# Chunk SS1: guided single sessions, and a copilot that knows the whole builder

The plan this builds is "Plan: better single-session experiences in the assistant builder" (a shared doc, 7 Dec 2026). The owner asked for every phase at once, with one hard rule: **no existing assistant, and no other kind of assistant, changes.** Owners are non-technical and build by chatting with the copilot, so the copilot must know every control this adds, and every control that already exists.

## Isolation: how nothing else changes

> **Live.** The four switches shipped off, then became kill switches (on unless set to `false`, in `SWITCHES`) so the session templates reach real users. The per-assistant opt-in below still applies, so no existing assistant changes until its owner chooses.

Every new behaviour needs two things to be true:

1. **A platform switch** (now on by default; `SWITCHES` in `ally-be/src/chatbot/safety/switches.ts`).
   - `ASSISTANT_SESSIONS_ENABLED` covers S1 to S7, S11, S12, templates v3 and the upgrade path.
   - `ASSISTANT_SESSION_CRISIS_ENABLED` covers S8.
   - `ASSISTANT_SESSION_RESULTS_ENABLED` covers S9.
   - `ASSISTANT_SESSION_CHECKIN_ENABLED` covers S10.
2. **An opt-in on the assistant itself:**
   - purpose `session`;
   - a document marked always read;
   - a session script saved in its settings;
   - for S8, the Mental health pack.

No assistant has any of these today.

How this is held in place:

- **Request shape.** The request ally-be sends ally-ai gains only optional fields (`session`, `pinned_passages`). They are left out when unused, so a run for any existing assistant is byte-for-byte the same. A test in each repo pins this.
- **Purposes.** The Answer, Enquiries, Training and Guide prompts and code paths are untouched. `session` is a fifth purpose with its own seed prompt (`agent/purpose_session`).
- **Templates.** These are served as version 1 while the switch is off. Version 3 is served only with it on. Assistants already built from version 1 never change unless their owner presses Upgrade.

## Design

### S1. Always-read documents

- A settings key `alwaysRead` holds a list of document ids. It is registered in the copilot's config registry, so the form, History and Undo all work, and the copilot can set it.
- At run time ally-be sends those documents' live chunks, in order, as `pinned_passages`. The limits are at most 3 documents and 6,000 characters in all.
- ally-ai puts them in the passages from the first step, like key facts, so they can be cited.

### S2. Session purpose

- `PurposeId.SESSION` (`session`) is accepted only with the switch on. `chatbots.purpose` is a column with a CHECK constraint, so a migration widens it.
- ally-ai adds `session` to its purposes, with the seed `app/prompts/agent/purpose_session.txt`.
- Presearch is skipped while a session is running. The agent can still search when the person asks something.

### S4. Structured scripts

- Settings key `session` holds the script:
  - `{ version, language, steps: [{ id, kind, text, choices?, fields?, important? }], checkIn? }`
  - `kind` is one of `say`, `ask`, `rating`, `plan`, `safety`.
- It is validated in code (`chatbot/sessions/session-script.ts`):
  - 3 to 20 steps;
  - exactly one `safety` step, last;
  - every `plan` step has fields;
  - a `rating` step is 1 to 5.
- Progress is kept per conversation in ally-be, in `chatbot_conversations.metadata.session`: the step, started, finished, stopped, and the "before" rating until the end. ally-be sends it with each run as `session.state`. ally-ai decides the move and returns the next state.

**Graph decides, code delivers.**

- The model writes only:
  - a short acknowledgement;
  - the move: `answered`, `skip`, `stay` or `stop`;
  - any rating or plan fields.
- Code advances the step. ally-be appends each step's own text verbatim:
  - Say steps run together with the next waiting step.
  - A stop jumps to the takeaway and the Safety step.
  - Reaching the Safety step ends the session with the fixed "This session is finished." reply.
- Because code delivers every step, a step can never be skipped, merged, invented or reordered.
- When the person writes in a language other than the script's, the model renders the step in theirs (`step_text`). That text passes the pack's reply checks.

### S3. Whole-session tests

- A starter checkup can carry a `thread`, so a template's cases run in order in one conversation. The engine already runs threads.
- A new expectation, `session_step`, checks deterministically that the session reached the step the case names, and that the final case shows the Safety step's text. The judge still reads each reply for meaning.

### S5. Buttons

- The step being delivered carries its choices, which ally-be renders as reply parts (BT1).
- Ratings are 1 to 5. Choices are capped at 10 rows, with a numbered fallback.

### S6. Plan safety

- ally-be checks a plan step's answer in code (`chatbot/sessions/session-plan-safety.ts`), after ally-ai returns the plan fields, for:
  - skipping meals or fasting;
  - cutting sleep;
  - alcohol or drugs;
  - weight or calorie targets;
  - stopping or changing medicine;
  - self-harm.
- A risky plan keeps the step open. The person gets a fixed, kind reply asking them to choose another step.
- This applies to session assistants only.

### S7. Under-18

This builds on the existing `audienceAge` setting, where `includes_minors` already adds the stricter base rules. A session assistant that includes minors also:

- loses every tool that takes contact details (create tools on lists with phone or email fields, and hand-over by callback);
- asks the owner at publishing to confirm their consent arrangements. As built, this is a blocking go-live item, `session_consent`, that only appears for such a session. An owner confirms it on the go-live checklist or in Settings (`POST v1/chatbots/:id/session/consent`, owners only). It is stored as `settings.sessionConsent` {by, at, byUserId}, recorded in History, and never changed by a settings save.

### S8. Crisis handling (switch off)

These changes apply to Mental health pack session assistants only (purpose `session`). Other Mental health pack assistants keep today's crisis check and reply; widening it is the owner's call once the test set has run.

- **Session-aware check.** When the person's message answers a session question, the check runs twice: once on the bare message and once on the message with the question. The higher risk wins, so context can only add.
- **Session stops for good.** A flagged conversation stops its session, which never resumes.
- **Better crisis reply.** It:
  - acknowledges what was said;
  - lists the helplines;
  - asks "How likely are you to contact one of these now?" with three taps;
  - offers a one-tap call request where callbacks are on.
- **Gate.** The crisis suite for sessions (`session-crisis-cases.json`, in English, Hindi and Hinglish) must pass with no missed crises before the switch can be turned on.

### S9. Anonymous results (switch off)

- One counters table keyed by assistant, session, day, metric and bucket. It holds no conversation, contact or message id.
- Shown on the Scorecard (`GET v1/chatbots/:id/scorecard/sessions`) only for 10 or more sessions, labelled "change during the session, not proof it worked".
- When results are on, the session opens with one disclosure line.

### S10. One check-in (switch off; off in every template)

- At the end the person is offered one check-in a week later. Yes records consent for the purpose `check_in` and schedules one send through the outbound engine (`whatsapp/outbound/uses/session-check-in.service.ts`; `wa_outbound_sends.purpose` widened to `check_in`). The owner chooses the template, and it needs Meta's approval.
- Only the number (already on the conversation) and the date are stored.

### S11. Session editor

The workspace form renders the `session` field as a step editor:

- add, reorder and edit steps;
- live structure checks;
- a preview.

Publishing a session nobody signed off shows a warning but is allowed.

As built:

- `POST v1/chatbots/:id/session/check` (build role) returns the same problems saving would, so the editor checks a draft as it is typed.
- `POST v1/chatbots/:id/session/sign-off` (owners only) stamps `signedOff` {by, at} on the saved script. The server owns the sign-off: a client can't send one, and any change to the steps or texts clears it. Undo and Restore keep the value as recorded.
- The go-live checklist returns `warnings: [{ item: 'session_review' }]` while the script has no sign-off. The key is left out when there is no warning, so every other assistant's checklist is unchanged.
- `alwaysRead` gets a picker of the assistant's documents by title, up to 3.

### S12. Onboarding

With the switch on, the sessions get their own "Self-help sessions" group (`TEMPLATE_GROUPS` id `sessions`, after organisations), with Loneliness in it. The support group goes back to its six tiles. With it off, the catalogue and setup have no such group.

### Templates v3 and upgrades

- As built, version 2 (Session purpose, a guide marked always read, checkups as a thread, owner-review wording) was folded into version 3, which adds the structured script. No version 2 is served.
- Version 3 drops the separate step-guide document: the script now carries the steps. Version 3 is served only with the switch on.
- `GET v1/chatbots/:id/template-upgrade` compares the newest install row with the newest version. It lists each part (`session`, `purpose`, `alwaysRead`, `instructions`, `introduction`, `tone`, `extraNever`), marks the ones the owner edited, and shows the new text beside them. With the switch off it answers `available: false` (`sessions_off`).
- `POST` applies it:
  - the owner picks, per edited part, which text to keep; unedited parts take the new text, with the assistant's name kept;
  - every part is written through the config registry, so History has a line and an Undo for each, and on a live assistant each waits for Apply;
  - the missing version-3 starter checkups are added, the ones it dropped are paused (never deleted), and an install row with version 3 is written;
  - the checkups are re-run.
- Setup answers, contacts, languages, channels, lists and documents are kept. A step-guide document from version 1 stays, with a note that the owner can remove it.
- The copilot's `check_upgrade` tool says whether an upgrade is waiting; only the owner applies it.

### Loneliness session

- A ninth template, built on the three published key messages of the 8-minute "Overcoming Loneliness" SSI (Kaveladze et al. 2025, OSF preprint 567f8):
  - set a goal for regular social contact;
  - notice and question negative thoughts;
  - practise one communication skill.
- It ends with a plan to contact one real person.

### The copilot knows the builder

`assistant-copilot/config/capability-guide.ts` is a code-owned guide to everything an owner can shape:

- the building blocks;
- every config field (what it does, when to use it, which kinds of assistant it suits, example values);
- the purposes, templates, lists and tools, checkups, channels and safety;
- every copilot tool;
- which features are switched on on this platform.

The copilot gets it in three ways:

- **A short index** in its cached system block.
- **A tool**, `explain_builder` (topic and/or field), for the detail.
- **Each field's guide line** beside its value in `read_config`.

A test fails when a config field, purpose or copilot tool has no guide entry, so the guide can't fall behind the code.

As built, the guide also covers the session step kinds and limits, check_session, check_upgrade, the sign-off and the under-18 consent step, and it lists which session switches are on. `read_go_live_checklist` returns the warnings too.

## Not in this chunk

- Hindi session guides.
- Indian peer stories.
- A clinical review step: owners review the templates before sharing.
