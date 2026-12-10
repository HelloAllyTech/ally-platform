/**
 * Good Bots phase 2: passages the copilot adds to a LIVE good bot wait for Apply, like every other
 * change to a live bot. They are kept in one "waiting" source per assistant: a hand-typed document
 * the assistant owns but is never attached to (`chatbot_documents`), so what people get never
 * searches it. The working copy lists it in `source.pendingDocumentIds`, so "Your version" in the
 * test pane (and the copilot's proof) answers from it; Apply moves its passages into the
 * assistant's "typed by hand" source and Discard deletes one.
 *
 * The source is told apart by this tag, and every list of "the assistant's own documents" that
 * could show or attach it as live leaves it out with `notWaitingPassages`, written once here.
 */
export const WAITING_PASSAGES_TAG = 'waiting-for-apply';

/** SQL: the document (alias `alias`) IS the waiting source. NULL tags count as untagged. */
export const isWaitingPassages = (alias = 'd'): string =>
  `(COALESCE(${alias}.tags, '{}') @> ARRAY['${WAITING_PASSAGES_TAG}']::text[])`;

/** SQL: the document (alias `alias`) is NOT the waiting source. */
export const notWaitingPassages = (alias = 'd'): string =>
  `NOT ${isWaitingPassages(alias)}`;
