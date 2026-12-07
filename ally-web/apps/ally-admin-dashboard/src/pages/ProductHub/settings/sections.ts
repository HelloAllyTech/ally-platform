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

export type HubSettingsSectionKey = (typeof HUB_SETTINGS_SECTIONS)[number]["key"];
