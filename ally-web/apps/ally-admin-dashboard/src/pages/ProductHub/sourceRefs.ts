/**
 * Chunk 10r: a Product Hub finding's `sourceRef` as people read it. A Context Library item
 * (`context:FP-0142`) reads "Context Library · FP-0142" and opens the item in the admin
 * Context Library (`/context-library?chunk=FP-0142`, ROUTES.CONTEXT_LIBRARY), never a raw ref.
 */
const CONTEXT_REF = /^context:\s*([A-Za-z]{2,4}-\d{1,6})\s*$/i;

export const contextCode = (ref: string | null | undefined): string | null => {
  const m = CONTEXT_REF.exec(String(ref ?? "").trim());
  return m ? m[1].toUpperCase() : null;
};

export interface SourceDisplay {
  label: string;
  href: string | null;
}

/** The label and link for a source: a Context Library ref wins over the researcher's label. */
export function sourceDisplay(
  ref: string | null | undefined,
  label: string | null | undefined,
): SourceDisplay | null {
  const code = contextCode(ref);
  if (code) return { label: `Context Library · ${code}`, href: `/context-library?chunk=${code}` };
  const shown = label || ref;
  if (!shown) return null;
  return { label: shown, href: ref && /^https?:\/\//.test(ref) ? ref : null };
}
