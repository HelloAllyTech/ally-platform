// COPY: needs approval (TEXTS-WA-C.md). Every new fixed text WA-C adds on the server.

/**
 * The owner's own words when they press "Send a test to my number": recorded as their opt-in for
 * campaigns on their own number (the button's wording, so the ledger shows what they agreed to).
 */
export const TEST_SEND_STATEMENT =
  'Send a test to my number: I asked for test campaign messages on my own number.';

/** The name a re-send to people who didn't read starts with. */
export const resendName = (name: string): string =>
  `${name} (not read)`.slice(0, 120);
