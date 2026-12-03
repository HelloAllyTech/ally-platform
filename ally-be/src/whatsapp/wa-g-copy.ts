/**
 * WA-G: every new fixed text the backend shows people. Drafts until approved in TEXTS-WA-G.md;
 * the guided setup's own texts live with its screens (ally-web), in the same file for approval.
 */

// COPY: draft (TEXTS-WA-G.md §4), awaiting approval
/**
 * Why a send through Gupshup failed, for Gupshup's own codes (a send Gupshup refused before Meta
 * saw it). Meta's codes keep WA-A's lines; these are read only when Meta's list has no line.
 */
export const GUPSHUP_FAILED_SEND_REASONS: Record<number, string> = {
  4003: "The message didn't match its approved template, so it wasn't sent. Contact Ally.",
};
