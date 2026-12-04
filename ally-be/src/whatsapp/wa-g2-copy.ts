/**
 * WA-G2: every new fixed text the backend sends. Drafts until approved in TEXTS-WA-G2.md; the
 * setup's own texts live with its screens (ally-web, copy/waG2.ts).
 */

// COPY: draft (TEXTS-WA-G2.md), awaiting approval
/** Alerts to Ally admins (Slack). They name the assistant and the number, never a key. */
export const WA_G2_COPY = {
  secretExpiring:
    'WhatsApp: the Gupshup Customer Secret for "{assistant}" ({number}) expires on {date}. Ask the owner to replace it: the assistant → Share → WhatsApp → Replace the Gupshup key.',
  secretExpired:
    'WhatsApp: the Gupshup Customer Secret for "{assistant}" ({number}) expired on {date}. The number has stopped answering until the owner replaces it.',
};
