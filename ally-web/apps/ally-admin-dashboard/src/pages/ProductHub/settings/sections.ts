import type { HubSettingsTab } from "@api/productHub";

import { decisionRulesCopy, hubAgentCopy, peopleCopy } from "../copy";
import { metricsCopy } from "../shelf/copy";

/** 12-29: seen by everyone in the Hub once the shelf is on, changed by who looks after Settings. */
export const METRICS_SECTION = { key: "metrics", label: metricsCopy.title };

/**
 * Settings' own tabs, in order (12-25). Seen and changed only by whoever looks after Settings
 * (Settings › People); ally-be checks the same.
 */
export const HUB_SETTINGS_SECTIONS: { key: HubSettingsTab | "metrics"; label: string }[] = [
  { key: "people", label: peopleCopy.title },
  { key: "opportunities", label: decisionRulesCopy.title },
  { key: "agent", label: hubAgentCopy.settings.pageTitle },
  { key: "metrics", label: METRICS_SECTION.label },
];
