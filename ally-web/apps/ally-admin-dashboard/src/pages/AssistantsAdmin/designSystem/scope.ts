/**
 * Where the Good Bots design system applies. One list, read by the guard test
 * (`__tests__/designSystemGuard.test.ts`) and quoted by `docs/good-bots-design/design-system.md`.
 * A new Good Bots surface goes here the day it is created, so the guard covers it.
 *
 * Paths are relative to the admin app's `src/`. A trailing `/` means "everything under it"; without
 * one it is a single file (for a screen that shares its folder with Ally staff tooling).
 */
export const GOOD_BOTS_SURFACES: readonly string[] = [
  "components/v2/",
  "components/good-bots/",
  "components/context-citation/",
  "pages/AssistantHome/",
  "pages/AssistantInvite/",
  "pages/Credits/MyCredits.tsx",
  "pages/AssistantsAdmin/designSystem/",
  "pages/Onboarding/",
  "botPage/",
];

/** The only files allowed to hold raw colours, radii, shadows and font stacks: the tokens. */
export const TOKEN_FILES: readonly string[] = [
  "components/v2/core/tokens.css",
  "components/v2/core/fonts.css",
  // The public bot page's own copy of the visitor surface's tokens (the v2 core is being retired).
  "botPage/core.css",
  "botPage/look/fonts-base.css",
];
