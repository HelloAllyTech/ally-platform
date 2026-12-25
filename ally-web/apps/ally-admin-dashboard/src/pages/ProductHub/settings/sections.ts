import type { HubSettingsTab } from "@api/productHub";

import { decisionRulesCopy, hubAgentCopy, peopleCopy } from "../copy";

/**
 * Settings' own tabs, in order (12-25). Seen and changed only by whoever looks after Settings
 * (Settings › People); ally-be checks the same.
 */
export const HUB_SETTINGS_SECTIONS: { key: HubSettingsTab; label: string }[] = [
  { key: "people", label: peopleCopy.title },
  { key: "opportunities", label: decisionRulesCopy.title },
  { key: "agent", label: hubAgentCopy.settings.pageTitle },
];
