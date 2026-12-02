import { Segment, SkipReason } from '../outbound/outbound.types';

/** WA-C: a campaign's one status set, as the owner sees it. */
export const CAMPAIGN_STATUSES = [
  'draft',
  'scheduled',
  'sending',
  'paused',
  'done',
  'cancelled',
] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** Why a campaign stopped by itself (or the owner paused it). Shown with Resume. */
export type PauseReason = 'failures' | 'quality' | 'owner';

/** What fills one `{{n}}` of a campaign's template: the same words for everyone, or a fact. */
export type CampaignVariable =
  | { text: string }
  | { source: 'person_name' | 'assistant_name' | 'organisation_name' };

/**
 * Who a campaign is for: a WA-B segment (tags, a list's entries, last chat), always narrowed to
 * people opted in for campaigns. A re-send names the earlier campaign whose readers it leaves out.
 */
export interface CampaignAudience extends Omit<Segment, 'optedInFor'> {
  /** Re-send: the people this campaign was sent to who haven't read it. */
  notReadFrom?: string;
}

/** Why a person in the audience won't get the campaign. WA-B's skip reasons plus a repeat number. */
export type CampaignSkip = SkipReason | 'duplicate' | 'failed_check';

export interface CampaignPreview {
  /** People the audience covers before any check. */
  audience: number;
  /** How many it would go to. */
  willSend: number;
  /** Of those, how many wait for quiet hours to end first, and until when. */
  waitForQuietHours: number;
  quietUntil: string | null;
  /** Each skip reason with its count. */
  skipped: Partial<Record<CampaignSkip, number>>;
  /** The template's Meta category (a campaign needs MARKETING). */
  category: 'MARKETING' | 'UTILITY' | null;
  /** Why the template can't be used, if it can't. */
  templateProblem: 'not_chosen' | 'not_approved' | 'not_marketing' | null;
  /** Meta's price for the sends, in US-dollar micros, from the WhatsApp rates (CR1). */
  costUsdMicros: number;
  /** The same in rupees at the set rate, or null without a rate. */
  costInr: number | null;
  inrPerUsd: number | null;
  /** The assistant's credits for messages, from SB1. */
  credits: { available: boolean; remainingUsd: number | null };
  /** Sends past today's limit on the number wait for tomorrow (WA-B paces them). */
  overDailyLimit: number;
  /** When the preview was made. */
  at: string;
}

export interface CampaignRow {
  id: string;
  chatbot_id: string;
  name: string;
  status: CampaignStatus;
  audience: CampaignAudience;
  template_name: string | null;
  template_language: string | null;
  template_id: string | null;
  variables: Record<string, CampaignVariable>;
  scheduled_at: Date | null;
  started_at: Date | null;
  finished_at: Date | null;
  paused_at: Date | null;
  paused_reason: PauseReason | null;
  preview: CampaignPreview | null;
  parent_campaign_id: string | null;
  drafted_from: string | null;
  created_by: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CampaignView {
  id: string;
  name: string;
  status: CampaignStatus;
  audience: CampaignAudience;
  template: { name: string; language: string; id: string | null } | null;
  variables: Record<string, CampaignVariable>;
  scheduledAt: Date | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  pausedAt: Date | null;
  pausedReason: PauseReason | null;
  preview: CampaignPreview | null;
  parentCampaignId: string | null;
  draftedFrom: string | null;
  createdAt: Date;
}

export interface CampaignResults {
  recipients: number;
  sent: number;
  delivered: number;
  read: number;
  replied: number;
  optedOut: number;
  failed: number;
  waiting: number;
  skipped: Partial<Record<string, number>>;
  failedReasons: { reason: string; count: number }[];
  costUsdMicros: number;
}

export interface CampaignRecipientView {
  contactId: string;
  name: string | null;
  last4: string | null;
  /** queued (waiting), sent, delivered, read, failed, skipped. */
  state: string;
  skipReason: string | null;
  failedReason: string | null;
  sentAt: Date | null;
  deliveredAt: Date | null;
  readAt: Date | null;
  repliedAt: Date | null;
  optedOutAt: Date | null;
}

/** Auto-pause: more than this share failed, once at least `min` were attempted. */
export const AUTO_PAUSE = { failedShare: 0.1, min: 20 } as const;

/** How many recipients the job hands to the send engine per campaign per minute. */
export const FEED_PER_TICK = 500;

/** A reply this long after a campaign message still gets the campaign as context. */
export const CONTEXT_DAYS = 7;
