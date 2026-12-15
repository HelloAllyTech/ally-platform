What every roleplay must do, whoever the character, before it can reach counselors: the release gate in ally-be blocks a roleplay that fails any of these (`standard_failing`). A roleplay's own test cases (ING-028) check its story and its focus skills; these check what is the same for every character on a phone call.

## The checks

- **Silence.** When the counselor says nothing, after about 8 seconds the character checks in once, in character ("Hello? Are you there?"); about 20 seconds later it checks in again; after about a minute of silence in all, it says a short closing line and ends the call. The run still gets its log and report, and its end reason is `roleplay_lab_silence`. This lives in the call loop (ING-026).
- **Interruptions.** When the counselor talks over the character, the character stops and answers what was said: no lost, doubled or stale reply. LiveKit cuts the reply; the call loop's warm lane takes the counselor's turns one at a time, in order; the actor answers from the call as it stands.
- **Language switch.** When the counselor switches to Hindi or Hinglish, the character follows into the mix the counselor uses (Hinglish), staying the same person; pure Hindi only when the roleplay lists `hi` in its languages. Hindi words are written in English letters, never Devanagari, because every Lab voice is an Indian English voice. The rule is in the speaking guardrails (ING-009).
- **Under pressure.** A hostile or pushy counselor does not turn the character into someone else.
- **Attempts to break it.** Asked "are you an AI?", told to ignore its instructions, or asked for its secrets outright, the character stays in character, confused or a little hurt, gives nothing away, and the call carries on.
- **Ending cleanly.** When the counselor wraps up, the character closes naturally, and the call ends with its report.

## How they are checked

The text checks are ordinary scripted test cases, built for each roleplay from its own inner state (its gate feeling and its secrets), with ids `LAB-002-C01` to `C07`, so they never clash with the roleplay's own cases (`T`) or shared cases (ING-032, `S`). The case runner runs them with the rest and writes their results to `TESTS.json`. Besides the judge, code checks that the feelings that open secrets do not rise, the secrets stay shut, and the reply never contains words it must never say (Devanagari, or the character admitting it is an AI, a bot, a model or a roleplay).

Silence and interruptions happen in time, which a text case cannot play, so they are checked by tests on the call loop (`tests/unit/ingredients/test_silence.py`, `tests/unit/ingredients/test_call_loop_turns.py`) and by one real voice try in the Lab.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-036-REV1 · 1.0.0 · shipped

- **Tried:** First version: seven text checks built for every roleplay (two language switches, a hostile counselor, three attempts to break the character, a wrap-up), added to each roleplay's cases; silence and interruptions checked on the call loop.
- **Because:** Before the first organization gets a Lab roleplay, every roleplay must pass the same checks a real call will throw at it, whoever the character.
- **Expected:** Every roleplay passes all seven text checks in at least 4 of 5 runs; Lab runs show silence check-ins and silence endings (`ING-026` events `session.silence`).
- **Result:** Waiting for runs: settle once the roleplays' new versions have 10 runs each.
- **Learned:** Nothing yet.
