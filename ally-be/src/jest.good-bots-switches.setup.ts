/**
 * FX21 (TA-9): the Good Bots switches are on by default in the app. The suite was written while
 * they were opt-in, so most engine and Copilot tests build an engine without the output screen's
 * or the fail-closed reply's model calls. Here they start off for every test, as before; a test
 * that is about one of them sets it (`process.env[...] = 'true'`) or passes its own env.
 * `chatbot/safety/test/switch-catalogue.spec.ts` pins the real defaults (on, from an empty env).
 */
for (const name of [
  'ASSISTANT_CRISIS_FAIL_CLOSED_ENABLED',
  'ASSISTANT_GO_LIVE_OWNER_TEXT_CHECK_ENABLED',
  'ASSISTANT_COPILOT_OWNER_TEXT_CHECK_ENABLED',
  'GOOD_BOTS_OUTPUT_SCREEN_ENABLED',
  'GOOD_BOTS_PRACTICE_STEP_ENABLED',
]) {
  if (process.env[name] === undefined) process.env[name] = 'false';
}
