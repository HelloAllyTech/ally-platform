/**
 * DEV ONLY — which fixture scenario (if any) the Handbook reader is answering from.
 * Imported only from inside an `import.meta.env.DEV` branch; never shipped.
 *
 *   ?fixture            the synthetic handbook, a first-time visitor
 *   ?fixture=returning  same, with progress seeded: Continue, ticks, an Updated chapter
 *   ?fixture=hidden     the book is not live ("being prepared")
 *   ?fixture=slow       every answer takes 1.5 s (skeletons)
 *   ?fixture=flaky      chapters fail to load (inline retry)
 *   ?fixture=bump       the published version changes 8 s after load ("Handbook updated")
 *   ?fixture=off        back to the real API
 *
 * The choice is kept in sessionStorage so it survives client-side navigation,
 * which drops the query string.
 */
export type FixtureMode = "default" | "returning" | "hidden" | "slow" | "flaky" | "bump";

const KEY = "ally.book.fixture";
const MODES: FixtureMode[] = ["default", "returning", "hidden", "slow", "flaky", "bump"];

export const fixtureModeFromLocation = (): FixtureMode | null => {
  if (typeof window === "undefined") return null;
  try {
    const param = new URLSearchParams(window.location.search).get("fixture");
    if (param === "off") {
      window.sessionStorage.removeItem(KEY);
      return null;
    }
    if (param !== null) {
      const mode = (MODES as string[]).includes(param) ? (param as FixtureMode) : "default";
      window.sessionStorage.setItem(KEY, mode);
      return mode;
    }
    const saved = window.sessionStorage.getItem(KEY);
    if (saved && (MODES as string[]).includes(saved)) return saved as FixtureMode;
  } catch {
    // sessionStorage refused: fall through to the env switch.
  }
  return import.meta.env.VITE_HANDBOOK_FIXTURE ? "default" : null;
};
