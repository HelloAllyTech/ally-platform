/**
 * RX1 B8: the sources Try it shows under a reply, as the bot page shows them. The setup's own
 * documents ("What we learned", "Owner notes") and the "Typed by hand" source (hand-typed and
 * copilot passages) are never a source to show; ally-be's `INTERNAL_TITLES` is the same list.
 * RX1 B3: nor "Your answers" (the owner's exact answers), by that exact title only.
 * "Why this answer?" still lists every passage used.
 */
export const INTERNAL_SOURCE_TITLES =
  /^(?:(?:what we learned|owner notes|typed by hand)\b|your answers$)/i;

export const isInternalSource = (title: string | null | undefined): boolean =>
  INTERNAL_SOURCE_TITLES.test((title ?? "").trim());

export const citationsOf = (result: { citations: { document_title: string }[] }) =>
  result.citations
    .filter(c => !isInternalSource(c.document_title))
    .map(c => ({ title: c.document_title, url: null }));
