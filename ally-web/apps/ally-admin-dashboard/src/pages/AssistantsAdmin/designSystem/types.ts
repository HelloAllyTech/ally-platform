import type React from "react";

/**
 * Where an entry sits on the Components view. The first six hold the `components/v2` set; the last
 * five hold what Good Bots screens use that is not in it (see `shared.tsx`).
 */
export type ComponentGroup =
  | "Actions"
  | "Choices"
  | "Fields"
  | "Status & feedback"
  | "Content"
  | "Composites"
  | "Carbon & Tailwind"
  | "Home blocks"
  | "Lists, panels & help"
  | "Visitor page"
  | "Screen parts";

export interface ComponentEntry {
  name: string;
  group: ComponentGroup;
  /** What to import it from, as the code says it. */
  from: string;
  does: string;
  rule?: string;
  /** A live sample, or `null` when it needs the store, router or server and cannot run alone. */
  sample: React.FC | null;
  /** Where to see it, for an entry with no sample. */
  usedIn?: string;
  /**
   * Set on everything outside `components/v2`: the module the screens import it from, relative to
   * the admin app's `src/` (or the package name). `__tests__/coverage.test.ts` matches it against
   * what the Good Bots files actually import.
   */
  file?: string;
  /** Other modules the same component is imported through (a barrel and its source file). */
  alsoFiles?: string[];
}
