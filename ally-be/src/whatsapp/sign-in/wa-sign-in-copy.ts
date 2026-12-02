// COPY: approved 2 Dec 2026 (TEXTS-WA-C.md). WA-C §4: what WhatsApp answers a verify message.
// English first, then Hindi on the next line (the person's language isn't known yet). The Hindi
// needs a native speaker's check, like the rest.

/** Every refusal: unknown, expired or used code, a number not on the list, too many tries. */
export const WA_SIGN_IN_REFUSED =
  "This code didn't work. Go back to the page and tap Continue with WhatsApp again.\n" +
  'यह कोड काम नहीं किया। पेज पर वापस जाएँ और फिर से "WhatsApp से आगे बढ़ें" दबाएँ।';

/** Signed in: the browser that asked moves on by itself. */
export const WA_SIGN_IN_SIGNED_IN =
  "You're signed in. Go back to the page.\n" +
  'आप साइन इन हो गए हैं। पेज पर वापस जाएँ।';
