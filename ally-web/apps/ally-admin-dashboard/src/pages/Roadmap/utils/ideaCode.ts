/**
 * An idea's code as people see it (US-04). The server stores and sends `OPP-0388`; every surface
 * shows `IDEA-0388`. Links, lookups and search take either form, so an `OPP-` link someone shared
 * keeps working. This is the ONE place the two forms meet on the frontend.
 */

const CODE_RE = /^(?:(?:idea|opp)-?)?0*(\d{1,9})$/i;

/** `OPP-0388` → `IDEA-0388`. Anything that isn't an idea code comes back unchanged. */
export const displayCode = <T extends string | null | undefined>(code: T): T => {
  if (typeof code !== "string") return code;
  const match = /^OPP-(\d+)$/i.exec(code.trim());
  return (match ? `IDEA-${match[1]}` : code) as T;
};

/**
 * What a person typed or a link carried (`IDEA-388`, `idea-0388`, `OPP-0388`, `388`), as the
 * stored form the API expects (`OPP-0388`). Null when it isn't an idea code.
 */
export const storedCode = (input: string | null | undefined): string | null => {
  if (!input) return null;
  const match = CODE_RE.exec(input.trim());
  return match ? `OPP-${match[1].padStart(4, "0")}` : null;
};

/** True when two codes name the same idea, whichever form either is in. */
export const sameCode = (a: string | null | undefined, b: string | null | undefined): boolean => {
  const x = storedCode(a);
  return x !== null && x === storedCode(b);
};

/** Replace every `OPP-nnnn` in a sentence with `IDEA-nnnn` (server-written notices, toasts). */
export const displayCodesIn = (text: string): string =>
  text.replace(/\bOPP-(\d{2,9})\b/g, "IDEA-$1");
