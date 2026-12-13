One way for any agent in a roleplay to call a model: streamed, for the character's reply, or as structured JSON, for agents that judge or label. Every call is recorded with the roleplay and the agent that made it, so a run shows what each agent used.

## Why it is shared

A roleplay names the model and temperature for each agent; the Lab makes the call through the platform's usual model setup (same providers and keys as the rest of the voice service) and records the usage. So a roleplay never needs its own model client. The budgets in a roleplay's manifest are recorded today, not yet enforced.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-020-REV1 · 1.0.0 · unmeasured

- **Tried:** First version, built with the Lab.
- **Because:** Every roleplay gets it from the Lab.
- **Expected:** Roleplays run on it without code of their own for it.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.
