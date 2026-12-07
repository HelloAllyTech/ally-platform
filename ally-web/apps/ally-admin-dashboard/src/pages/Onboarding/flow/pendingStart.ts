import { GROUPS, SCRATCH } from "./groups";

/**
 * What a signed-out visitor picked on the landing page, kept across sign-in (a Google redirect or a
 * reload included) so they arrive on the screen they chose. Session storage: gone with the tab.
 */
const KEY = "ally.assistants.pendingStart";

const KNOWN: string[] = [...GROUPS.map(g => g.id), SCRATCH];

export const rememberStart = (group: string): void => {
  try {
    sessionStorage.setItem(KEY, group);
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

/** The remembered card, or null; anything not a real card is ignored. */
export const pendingStart = (): string | null => {
  try {
    const value = sessionStorage.getItem(KEY);
    return value && KNOWN.includes(value) ? value : null;
  } catch {
    return null;
  }
};

/**
 * Where to go after sign-in. A card with one example or Start from scratch goes straight on to the
 * next screen (`go`); a card with several lands on step 1 with it chosen, to pick "Closest to".
 */
export const startPath = (base: string, group: string): string => {
  // `number`, not the cards' literal lengths: no card has a single example today (NP1 gave each
  // several), but the rule stays for one that does.
  const examples: number = GROUPS.find(g => g.id === group)?.templates.length ?? 0;
  const one = examples === 1;
  const params = new URLSearchParams({ group });
  if (group === SCRATCH || one) params.set("go", "1");
  return `${base}?${params.toString()}`;
};
