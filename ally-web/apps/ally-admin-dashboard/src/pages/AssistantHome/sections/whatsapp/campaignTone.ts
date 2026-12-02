import type { CampaignStatus } from "@api";
import type { StatusTone } from "@components/v2";

/** WA-C: each campaign status's colour, one set for the list and a campaign's own view. */
export const CAMPAIGN_TONE: Record<CampaignStatus, StatusTone> = {
  draft: "neutral",
  scheduled: "new",
  sending: "new",
  paused: "stopped",
  done: "done",
  cancelled: "neutral",
};
