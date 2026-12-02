// COPY: needs approval (TEXTS-WA-C.md). WA-C §4: what WhatsApp answers a verify message.

/** Every refusal: unknown, expired or used code, a number not on the list, too many tries. */
export const WA_SIGN_IN_REFUSED =
  'That code has expired. Go back to the page and tap Continue with WhatsApp again.';

/** Signed in: the browser that asked moves on by itself. */
export const WA_SIGN_IN_SIGNED_IN = "You're signed in. Go back to the page.";
