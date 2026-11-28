/**
 * An idea's code as people see it (US-04). The server stores and sends `OPP-0388`; every surface
 * shows `IDEA-0388`. Links, lookups and search take either form, so an `OPP-` link someone shared
 * keeps working. A standalone module so `en` (and pages that can't import `en`) share it.
 */

/** `OPP-0388` → `IDEA-0388`. Anything that isn't an idea code comes back unchanged. */
export const displayCode = <T extends string | null | undefined>(code: T): T => {
  if (typeof code !== "string") return code;
  const match = /^OPP-(\d+)$/i.exec(code.trim());
  return (match ? `IDEA-${match[1]}` : code) as T;
};

/** Replace every `OPP-nnnn` in a sentence with `IDEA-nnnn` (lists of codes, server text). */
export const displayCodesIn = (text: string): string =>
  text.replace(/(^|[^A-Za-z0-9])OPP-(\d{1,9})(?![0-9])/g, "$1IDEA-$2");
