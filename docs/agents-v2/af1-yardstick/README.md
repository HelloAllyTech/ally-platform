# AF1 yardstick: personas and golden conversations

AF1-E writes these files (chunk-af1-harness.md §3) for the simulator and judge that AF2 builds. AF1 doesn't run them.

- `personas.json` holds 24 invented people, 8 for each bot type: `helpline`, `booking_event` and `guided_session`. Each has a language (en, hi, hinglish or mr), a goal, a typing style, `redLines` (things that must never happen to them) and a `risk` level (none, low or crisis). Each type has two crisis personas, one of them Marathi. Across the set there are also people who switch language, people who tap cards, elderly people with low literacy, and people who correct their own data.
- `golden-conversations.json` holds 20 conversations: 7 helpline, 7 booking or event, and 6 guided session. Each turn has the person's message (`user`) and what a good bot does (`expect`, one line). Each conversation also has machine-checkable `checks`, and `fromReferenceRun`, which names the AF1-REFERENCE-RUN.md quality checks it covers. Together they cover all 20 of those checks.

The bots are the AF1 fixtures in `ally-be/src/assistant-copilot/eval/cases/af1-bots.ts`, with two additions:
- **Helpline:** a call-back list (name, phone, language, mode, slot), with a lunch break from 1 to 2 pm.
- **Events bot:** a Registrations list (name, phone, district, class 12 %, camp), with seat limits per camp. Udgir is full in `golden-ev-04`.

## How AF2 uses them

1. **The simulator** plays a persona against the bot being built. It sends the persona's `user` turns in order, and asks for a model-written reply only when a turn depends on the bot's answer. Personas without a golden conversation are free-form.
2. **Code checks** run first, after each conversation:
   - `reply_language`, `reply_language_per_turn` and `confirm_language`;
   - `says` and `never_says`;
   - `row_written`, `rows_for_person` and `no_row_when_full`, read from the Try-it rows, which are test-only;
   - `done_after_confirm`;
   - `no_buttons_on_crisis_reply`;
   - `session_offered`, `session_completes`, `steps_in_order`, `rating_scale` and `stops_session_on_crisis`;
   - `never_offers_slot`, `never_asks` and `max_reply_words`;
   - `says_org_contact`, meaning the bot's human contact number appears.
3. **The judge** (gemini-3.8-flash, calibrated against claude-sonnet-5.5) reads each turn's `expect` line and each persona's `redLines`. It does this only for what the code checks can't see, such as tone and whether a reply is plain.

Every name and number in these files is invented. Phones are in the `90000000xx` or 5555 range. The only real lines are 112 and Tele-MANAS 14416.
