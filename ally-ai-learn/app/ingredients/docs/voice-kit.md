Speech in and out, per language: speech recognition, the character's voice, and turn detection (knowing when the person has finished speaking). Defaults are chosen per language, so a roleplay only says what is different about its character, such as a female voice or a particular speaker. Every roleplay has its own speaker, so no two characters sound alike, and staff may choose another voice for a call (the dispatch's `voice`).

## Why it matters

Latency is the product. The voice kit is shared so that every improvement to how fast and how naturally a character answers reaches every roleplay.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-019-REV2 · 1.1.0 · shipped

- **Tried:** A Lab job's dispatch may carry the voice staff chose (`voice: {provider, config, name, id}`), which replaces the roleplay's own speaker for that call; if it cannot start, the call falls back to the roleplay's voice and logs `session`/`voice`. Every roleplay now has its own default Google Chirp 3 HD en-IN speaker, no two the same, and the session tells the screen which voice is speaking (`hello.voice`). Barge-in needs `AGENT_MIN_INTERRUPTION_WORDS` words, as on the main engine.
- **Because:** Staff want to hear a roleplay in another voice without a release, and two characters with the same voice sounded like one person. A cough or a single "mm" cut the character off mid-sentence.
- **Expected:** Calls with a chosen voice speak in it; fewer replies are cut off by noise.
- **Result:** Waiting for runs: check that each roleplay's runs on its new pins match the runs before them on turns and endings (lab_compare_versions), and that cut-off replies (`turns`) go down.
- **Learned:** Nothing yet.

### ING-019-REV1 · 1.0.0 · unmeasured

- **Tried:** First version, built with the Lab.
- **Because:** Every roleplay gets it from the Lab.
- **Expected:** Roleplays run on it without code of their own for it.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.
