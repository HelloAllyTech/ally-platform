import { hubCopy } from "../copy";

/**
 * The Settings sections, in the order the left menu shows them. One list, so a new section is one
 * entry here plus its `<Route>` in HubSettings.tsx. "Old Roadmap" belongs to chunk 03: the link is
 * here, its screen is theirs to fill in (`HubSettings.tsx` shows a holding page until then).
 */
export const HUB_SETTINGS_SECTIONS = [
  { key: "people", label: hubCopy.settings.sections.people },
  { key: "criteria", label: hubCopy.settings.sections.criteria },
  { key: "types", label: hubCopy.settings.sections.types },
  { key: "old-roadmap", label: hubCopy.settings.sections.oldRoadmap },
] as const;

export type HubSettingsSectionKey = (typeof HUB_SETTINGS_SECTIONS)[number]["key"];
