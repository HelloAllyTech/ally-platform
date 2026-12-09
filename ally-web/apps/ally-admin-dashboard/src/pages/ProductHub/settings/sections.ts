import { hubCopy } from "../copy";

/**
 * The Settings sections, in the order the left menu shows them. One list, so a new section is one
 * entry here plus its `<Route>` in HubSettings.tsx. "Old Roadmap" is chunk 03's dry run
 * (`OldRoadmap.tsx`).
 */
export const HUB_SETTINGS_SECTIONS = [
  { key: "people", label: hubCopy.settings.sections.people },
  { key: "criteria", label: hubCopy.settings.sections.criteria },
  { key: "types", label: hubCopy.settings.sections.types },
  { key: "old-roadmap", label: hubCopy.settings.sections.oldRoadmap },
] as const;

/**
 * Tabs the canvas draws that have no page yet: shown where the board puts them (after Types),
 * disabled and marked Coming soon.
 */
export const HUB_SETTINGS_SOON = [
  { key: "agents", label: hubCopy.settings.sections.agents },
  { key: "budget", label: hubCopy.settings.sections.budget },
] as const;
