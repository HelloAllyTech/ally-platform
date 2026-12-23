import { decisionRulesCopy, hubAgentCopy, hubCopy, hubModelsCopy } from "../copy";

/**
 * The Settings sections, in the order the left menu shows them. One list, so a new section is one
 * entry here plus its `<Route>` in HubSettings.tsx. "Old Roadmap" is chunk 03's dry run
 * (`OldRoadmap.tsx`).
 */
export const HUB_SETTINGS_SECTIONS = [
  { key: "people", label: hubCopy.settings.sections.people },
  // 12-22: the updates that used to sit under the tab bar's bell.
  { key: "notifications", label: hubCopy.settings.sections.notifications },
  // 12-23: replaces "Pieces & criteria" and "Types".
  { key: "decisions", label: decisionRulesCopy.title },
  // Chunk 13g: shown only to people who edit Settings (SettingsTabs).
  { key: "hub-agent", label: hubAgentCopy.settings.tab },
  // 12-17: shown only to people who edit Settings (SettingsTabs).
  { key: "models", label: hubModelsCopy.tab },
  { key: "old-roadmap", label: hubCopy.settings.sections.oldRoadmap },
] as const;
