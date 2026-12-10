/**
 * WA-B: the contract for every business-initiated WhatsApp message (chunk-wa-b.md).
 *
 * WA-C (campaigns) builds on these types. Change them only additively: new optional fields, new
 * union members. Never rename or remove one.
 *
 * Every message Ally starts (a confirmation, a reminder, a follow-up, a campaign) goes through one
 * `OutboundSender`. It checks at send time, in order: the use is switched on, the person has a
 * WhatsApp address, they haven't opted out, they opted in for this purpose, they weren't flagged
 * at risk in the last 24 hours, the 24-hour window (free text inside it, an approved template
 * outside it), quiet hours, credits and the number's daily limit. A skip is recorded with its
 * reason; nothing is sent without the right to send it.
 */

/** Why a business-initiated message is sent. Consent is recorded per purpose. */
export type OutboundPurpose =
  | 'reminder'
  | 'confirmation'
  | 'follow_up'
  | 'campaign'
  /**
   * SS1 S10: the one check-in a person asked for at the end of a guided session. Not in
   * `OUTBOUND_PURPOSES`: an owner never sets it on a contact; only the person's own yes records it.
   */
  | 'check_in'
  /**
   * Good Bots phase 5, the Follow-ups lever: a check-in the bot's owner set up, after a session
   * (`chatbot/follow-ups/follow-ups.ts`). Inside the 24-hour window only an opt-out stops its text;
   * outside it the template needs an opt-in for this purpose, like every other message. Not in
   * `OUTBOUND_PURPOSES` either.
   */
  | 'bot_check_in';

export const OUTBOUND_PURPOSES: readonly OutboundPurpose[] = [
  'reminder',
  'confirmation',
  'follow_up',
  'campaign',
];

/** Purposes about a person's own booking or request, as opposed to marketing. */
export const TRANSACTIONAL_PURPOSES: readonly OutboundPurpose[] = [
  'reminder',
  'confirmation',
  'follow_up',
];

/** A Meta message template, by name and language (Meta's own key), optionally Ally's row id. */
export interface TemplateRef {
  name: string;
  /** Meta's language code, e.g. `en`, `en_US`, `hi`. */
  language: string;
  /** `wa_message_templates.id`, when known. */
  id?: string;
}

/** A quick-reply button on a free-text message inside the window (sent as reply buttons). */
export interface OutboundButton {
  /** What the person sees, at most 20 characters (Meta's limit for reply buttons). */
  title: string;
  /** The id returned on a tap. */
  id: string;
}

export interface SendRequest {
  chatbotId: string;
  /** `chatbot_contacts.id`. The engine finds the WhatsApp address from it. */
  contactId: string;
  purpose: OutboundPurpose;
  /** Required outside the 24-hour window; inside it, `text` may be sent instead. */
  template?: TemplateRef;
  /**
   * Free text, sent only inside the 24-hour window. When both are given, the engine sends the
   * text inside the window and the template outside it.
   */
  text?: string;
  /**
   * The template's variables, by position (`"1"`, `"2"`, …) for the body, and the text's own
   * placeholders when `text` is used. Values are plain text.
   */
  variables?: Record<string, string>;
  /** Reply buttons for a free-text send inside the window. */
  buttons?: OutboundButton[];
  /**
   * A template's quick-reply buttons: the payload returned when each is tapped, in the
   * template's button order (an empty string leaves that button without one).
   */
  buttonPayloads?: string[];
  /**
   * One message per key, ever: a second request with the same key returns the first one's result
   * and never sends again. E.g. `reminder:<entryId>:<startsAt>`.
   */
  idempotencyKey: string;
  /** Not sent before this time. Quiet hours and the daily limit may move it later. */
  notBefore?: Date;
  /** The list entry this message is about (a booking, a callback request), when there is one. */
  entryId?: string;
  /** WA-C: the campaign this send belongs to. */
  campaignId?: string;
}

/** Why a message was not sent. Recorded on the send's row; shown to the owner in plain words. */
export type SkipReason =
  | 'switch_off'
  | 'no_whatsapp_address'
  | 'opted_out'
  | 'no_opt_in'
  | 'at_risk'
  | 'window_closed_no_template'
  | 'template_not_approved'
  | 'quiet_hours'
  | 'no_credits'
  | 'daily_limit'
  | 'duplicate'
  | 'confirmed_in_chat'
  | 'entry_changed'
  /** The owner blocked this number. */
  | 'blocked'
  /** WA-C: the owner cancelled the campaign before this send went. */
  | 'campaign_cancelled'
  /** Good Bots phase 5, a follow-up: the person wrote after it was scheduled, so it isn't needed. */
  | 'wrote_since'
  /**
   * Good Bots phase 5, a follow-up: the person was flagged at risk with this bot, and its owner
   * doesn't let a flagged chat resume (`crisisResumeRule` never, the default).
   */
  | 'crisis_hold'
  /** Good Bots phase 5, a follow-up: a person on the team has the chat, or it is waiting for one. */
  | 'with_a_person';

export type SendResult =
  | {
      status: 'sent';
      /** Meta's message id; delivery ticks arrive for it in `wa_message_statuses`. */
      providerMessageId: string;
      /** Meta's fee for this message, in micros of a US dollar (0 when free). */
      costEstimateMicros: number;
      sendId: string;
    }
  | {
      /** Waiting: due later (its `notBefore`, or moved by quiet hours or the daily limit). */
      status: 'queued';
      notBefore: Date;
      /** Why it was moved, when it was. */
      deferredFor?: Extract<SkipReason, 'quiet_hours' | 'daily_limit'>;
      sendId: string;
    }
  | {
      status: 'skipped';
      reason: SkipReason;
      sendId: string;
    }
  | {
      status: 'failed';
      /** Plain words for the owner (WA-A's `failedSendReason`). */
      reason: string;
      /** Meta's error code, when Meta refused it. */
      errorCode?: number;
      sendId: string;
    };

export interface OutboundSender {
  send(request: SendRequest): Promise<SendResult>;
}

/** Which list entries a segment covers: e.g. "booked for tomorrow" in `appointments`. */
export interface ListEntryFilter {
  /** `collections.key`, e.g. `appointments`, `registrations`, `shift_bookings`. */
  collectionKey: string;
  /** Entry statuses to include; default every status that isn't cancelled or withdrawn. */
  statuses?: string[];
  /** Entries starting on this day (`YYYY-MM-DD`, in the assistant's time zone). */
  startsOn?: string;
}

/** A group of an assistant's contacts. All given conditions must hold. */
export interface Segment {
  /** Contacts carrying every one of these tags. */
  tags?: string[];
  /** Contacts with an entry matching this filter. */
  listEntries?: ListEntryFilter;
  /** Contacts who wrote in the last N days. */
  lastChatWithinDays?: number;
  /** Contacts opted in for this purpose (and not opted out). */
  optedInFor?: OutboundPurpose;
}

/** A segment of one assistant's contacts. */
export interface ContactQuery extends Segment {
  chatbotId: string;
}
