import { join } from "node:path";

import { describe, it } from "vitest";

import { runDesignGuard } from "../../../../libs/design-system/guard/designGuard";

/**
 * The admin design-system ratchet (rules and counting: `libs/design-system/guard/designGuard.ts`;
 * docs: `design-system/README.md`). Files that DEFINE the system are exempt and are owned by the
 * design-system owners (CODEOWNERS). There is no per-line escape hatch and no baseline: the admin
 * paid off its debt, so a single bypass fails. Good Bots screens are admin screens like any other:
 * there is no second guard and no ratchet.
 */
const EXEMPT: readonly string[] = [
  // The public bot page's own copy of the visitor surface's tokens and fonts (plain CSS, no Tailwind).
  "botPage/core.css",
  "botPage/look/fonts-base.css",
  "styles.css",
  "design-system/",
  "assets/",
  "vite-env.d.ts",
];

describe("the admin design system", () => {
  it("is not bypassed at all", () => {
    runDesignGuard({
      srcRoot: join(__dirname, ".."),
      exempt: EXEMPT,
      appName: "admin",
    });
  });
});
