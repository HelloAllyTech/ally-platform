import { decisionRulesCopy, hubAgentCopy, hubCopy, peopleCopy } from "../copy";

/**
 * The Settings sections, in the order the left menu shows them. One list, so a new section is one
 * entry here plus its `<Route>` in HubSettings.tsx. "Old Roadmap" is chunk 03's dry run
 * (`OldRoadmap.tsx`).
 */
export const HUB_SETTINGS_SECTIONS = [
  { key: "people", label: peopleCopy.title },
  // 12-23: replaces "Pieces & criteria" and "Types".
  { key: "decisions", label: decisionRulesCopy.title },
  // The Hub agent and the models: shown only to people who edit Settings (SettingsTabs).
  { key: "agent", label: hubAgentCopy.settings.pageTitle },
  { key: "old-roadmap", label: hubCopy.settings.sections.oldRoadmap },
] as const;
