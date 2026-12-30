import type { CampaignStatus } from "@api";

import type { StatusTone } from "../../ui/StatusTag";

/** WA-C: each campaign status's colour, one set for the list and a campaign's own view. */
export const CAMPAIGN_TONE: Record<CampaignStatus, StatusTone> = {
  draft: "neutral",
  scheduled: "new",
  sending: "new",
  paused: "stopped",
  done: "done",
  cancelled: "neutral",
};
