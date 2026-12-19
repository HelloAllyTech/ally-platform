import { join } from "node:path";

import { describe, it } from "vitest";

import { runDesignGuard } from "../../../../libs/design-system/guard/designGuard";
import { GOOD_BOTS_SURFACES, TOKEN_FILES } from "../pages/AssistantsAdmin/designSystem/scope";

/**
 * The admin design-system ratchet (rules and counting: `libs/design-system/guard/designGuard.ts`;
 * docs: `design-system/README.md`). Files that DEFINE the system are exempt and are owned by the
 * design-system owners (CODEOWNERS). There is no per-line escape hatch and the baseline only goes down.
 * Good Bots screens also have their own stricter guard until they are migrated.
 */
const EXEMPT: readonly string[] = [
  ...TOKEN_FILES,
  ...GOOD_BOTS_SURFACES,
  "styles.css",
  "design-system/",
  "assets/",
  "vite-env.d.ts",
];

describe("the admin design system", () => {
  it("is not bypassed more than the recorded baseline, and the baseline is tight", () => {
    runDesignGuard({
      srcRoot: join(__dirname, ".."),
      exempt: EXEMPT,
      baselineFile: join(__dirname, "adminBaseline.json"),
      appName: "admin",
      updateCommand: "UPDATE_DS_BASELINE=1 npx vitest run adminGuard",
    });
  });
});
