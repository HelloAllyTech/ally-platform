import { SCRATCH } from "./groups";
import { STATIC_TILES } from "./staticTiles";

/**
 * What a signed-out visitor picked on the landing page (a template id, or Start from scratch), kept
 * across sign-in (a Google redirect or a reload included) so they arrive on the screen they chose.
 * Session storage: gone with the tab.
 */
const KEY = "ally.assistants.pendingStart";

const KNOWN: string[] = [SCRATCH, ...STATIC_TILES.map(t => t.id)];

export const rememberStart = (choice: string): void => {
  try {
    sessionStorage.setItem(KEY, choice);
  } catch {
    // Storage blocked: they land on the default screen after sign-in, which is safe.
  }
};

export const forgetStart = (): void => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to forget.
  }
};

/** The remembered choice, or null; anything that is not a known tile is ignored. */
export const pendingStart = (): string | null => {
  try {
    const value = sessionStorage.getItem(KEY);
    return value && KNOWN.includes(value) ? value : null;
  } catch {
    return null;
  }
};

/** Where to go after sign-in: New assistant with the choice made, carrying on to the next screen. */
export const startPath = (base: string, choice: string): string =>
  `${base}?${new URLSearchParams({ start: choice, go: "1" }).toString()}`;
