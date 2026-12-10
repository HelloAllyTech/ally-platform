/**
 * Where the Good Bots design system applies. One list, read by the guard test
 * (`__tests__/designSystemGuard.test.ts`) and quoted by `docs/good-bots-design/design-system.md`.
 * A new Good Bots surface goes here the day it is created, so the guard covers it.
 *
 * Paths are relative to the admin app's `src/`. A trailing `/` means "everything under it".
 */
export const GOOD_BOTS_SURFACES: readonly string[] = [
  "components/v2/",
  "components/assistant-only/",
  "components/assistant-workspace/",
  "components/assistant-interview/",
  "components/knowledge-book/",
  "pages/AssistantHome/",
  "pages/AssistantsAdmin/designSystem/",
  "pages/Onboarding/",
  "botPage/",
];

/** The only files allowed to hold raw colours, radii, shadows and font stacks: the tokens. */
export const TOKEN_FILES: readonly string[] = [
  "components/v2/core/tokens.css",
  "components/v2/core/fonts.css",
];
