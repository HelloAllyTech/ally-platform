import { join } from "node:path";

import { describe, it } from "vitest";

import { runDesignGuard } from "../../../../libs/design-system/guard/designGuard";

/**
 * The helpline design-system ratchet. Same rules and engine as the admin app
 * (`libs/design-system/guard/designGuard.ts`): counts bypasses per file, the baseline only goes down,
 * no escape comments. Files that define styling are exempt and owned by the design-system owners.
 */
const EXEMPT: readonly string[] = [
  "index.css",
  "carbon-claude.css",
  "styles/",
  "assets/",
  "design-system/",
  "vite-env.d.ts",
];

describe("the helpline design system", () => {
  it("is not bypassed more than the recorded baseline, and the baseline is tight", () => {
    runDesignGuard({
      srcRoot: join(__dirname, ".."),
      exempt: EXEMPT,
      baselineFile: join(__dirname, "helplineBaseline.json"),
      appName: "helpline",
      updateCommand: "UPDATE_DS_BASELINE=1 npx vitest run helplineGuard",
    });
  });
});
