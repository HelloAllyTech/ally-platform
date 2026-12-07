export enum WaMessageDirection {
  INBOUND = 'inbound',
  OUTBOUND = 'outbound',
}

/**
 * What produced the reply. This is the primary tuning signal for the whole bot: the ratio of
 * `rag` to `declined`, and of `template` to everything else, is what tells an admin whether the
 * corpus is thin or the keyword rules are swallowing real questions.
 */
export enum WaHandledBy {
  /** A keyword template matched (command, consent or FAQ). */
  TEMPLATE = 'template',
  /** A crisis template matched. Separate from TEMPLATE because it must be countable on its own. */
  CRISIS = 'crisis',
  /** The consent/disclaimer gate produced or prefixed the reply. */
  CONSENT = 'consent',
  /** Answered from the corpus. */
  RAG = 'rag',
  /** The corpus did not cover it — an honest "I don't have that". */
  DECLINED = 'declined',
  /** The agent asked a clarifying question instead of guessing. */
  CLARIFIED = 'clarified',
  /** Rate limited. */
  RATE_LIMITED = 'rate_limited',
  /** A video, sticker, location or contact card — nothing we can read. */
  UNSUPPORTED_MEDIA = 'unsupported_media',
  /** WA-A: a voice note that couldn't be transcribed or is over 2 minutes; asked to type it. */
  VOICE_FAILED = 'voice_failed',
  /** WA-A: an image or document with no words: kept for the team; "can't read files yet". */
  FILE_NOT_READ = 'file_not_read',
  /** WA-A: one of the assistant's own source documents, sent after its reply (`send_source_file`). */
  SOURCE_FILE = 'source_file',
  /** MM1: a file from the assistant's media library, sent after its reply (`send_media`). */
  MEDIA = 'media',
  /** WA-B: a message Ally started (a confirmation, a reminder, a follow-up), sent by `OutboundSender`. */
  OUTBOUND = 'outbound',
  /**
   * The number is not linked to an Ally account, so the corpus could not be scoped to an
   * organisation and no answer was attempted.
   *
   * Counted on its own rather than folded into DECLINED, because the two have opposite fixes and
   * look identical from a usage chart otherwise: DECLINED means the corpus is thin, this means a
   * real worker cannot get in and someone needs to add their number to their Ally profile.
   */
  UNIDENTIFIED = 'unidentified',
  /** Something failed and the fallback message went out. */
  ERROR = 'error',
  /**
   * BT1: a tap answered in code with no model call (a Confirm, Keep it, or a button that no longer
   * works). Counted on its own: it is neither an answer from the corpus nor a decline.
   */
  TAP = 'tap',
  /**
   * A team member's reply from the inbox (chunk 11a). Stored with the sender's id; the assistant
   * didn't write it.
   */
  HUMAN = 'human',
  /** The assistant told the visitor it has asked the team to join (chunk 11a). */
  HANDOVER = 'handover',
  /**
   * A team member has this chat, so the assistant didn't answer (chunk 11a). A decision only:
   * nothing is sent, and no reply row is stored.
   */
  HELD = 'held',
}

/**
 * How a contact came to be linked to an organisation.
 *
 * Recorded because the two have different trust and different failure modes. A MAPPING is a
 * deliberate human statement, made in the admin console and stored in `wa_phone_mappings`; a
 * PHONE match is derived from whatever happens to be on somebody's Ally profile, and can stop
 * matching the moment they edit it. When both exist and disagree, the mapping wins — and the
 * disagreement is surfaced in the mapping table rather than resolved silently.
 */
export enum WaIdentitySource {
  /** An admin mapped this number to an organisation. */
  MAPPING = 'mapping',
  /** Matched against a user's stored phone number. */
  PHONE = 'phone',
}

export enum WaMessageStatus {
  RECEIVED = 'received',
  QUEUED = 'queued',
  PROCESSING = 'processing',
  SENT = 'sent',
  /** WA-A §3: Meta reported it delivered to the person's phone. */
  DELIVERED = 'delivered',
  /** WA-A §3: Meta reported the person read it. */
  READ = 'read',
  FAILED = 'failed',
  /** Deliberately not replied to — opted out, blocked, or the bot is off. */
  DISCARDED = 'discarded',
}

export enum WaConsentStatus {
  /** First contact: the disclaimer has not been shown yet. */
  PENDING = 'pending',
  GRANTED = 'granted',
  OPTED_OUT = 'opted_out',
}

/**
 * The four kinds of keyword template, in one entity.
 *
 * One entity rather than four because they differ only in governance and priority, not in
 * mechanism — all four are "match the inbound text, reply with fixed wording". Four tables would
 * mean four matchers and four chances for the ordering between them to be wrong.
 */
export enum WaTemplateKind {
  /** Risk keywords. Short-circuits the LLM entirely and is terminal. */
  CRISIS = 'crisis',
  /** hi / help / menu — so the model never improvises the bot's own description. */
  COMMAND = 'command',
  /** STOP / START and the first-contact disclaimer. */
  CONSENT = 'consent',
  /** High-frequency questions answered with fixed wording, skipping retrieval. */
  FAQ = 'faq',
}

export enum WaTemplateMatchType {
  /** The whole normalised message equals a pattern. */
  EXACT = 'exact',
  /** A pattern appears anywhere in the message. */
  CONTAINS = 'contains',
  /** Any pattern matches as a whole word. Safer than CONTAINS for short risk words. */
  ANY_OF = 'any_of',
  /** A JavaScript regular expression source. */
  REGEX = 'regex',
}

/**
 * Why a question ended up in the unanswered queue.
 *
 * NO_HITS / BELOW_THRESHOLD are decided by a threshold before any LLM call; MODEL_DECLINED is the
 * model judging the retrieved passages insufficient. Keeping them apart is what makes the queue
 * actionable: a pile of BELOW_THRESHOLD means the floor is too high, a pile of MODEL_DECLINED means
 * retrieval is finding the wrong passages, and those have opposite fixes.
 */
export enum WaUnansweredReason {
  NO_HITS = 'no_hits',
  BELOW_THRESHOLD = 'below_threshold',
  MODEL_DECLINED = 'model_declined',
  ERROR = 'error',
  /** Assistants stage 5: two sources disagreed at answer time; an owner question. */
  CONFLICT = 'conflict',
}

export enum WaUnansweredStatus {
  OPEN = 'open',
  TRIAGED = 'triaged',
  ANSWERED = 'answered',
  DISMISSED = 'dismissed',
}

export enum WaBusinessNumberSource {
  /** An org admin pasted the ids and a System User token from their own Meta app. */
  MANUAL = 'manual',
  /** Connected through Meta Embedded Signup, onto Ally's own Meta app. */
  EMBEDDED_SIGNUP = 'embedded_signup',
  /** WA-G: connected through Gupshup's sign-up, on a Gupshup app (the guided setup). */
  GUPSHUP = 'gupshup',
}

export enum WaBusinessNumberStatus {
  /** Saved and checked against Meta, but Meta has not called our webhook yet. */
  AWAITING_WEBHOOK = 'awaiting_webhook',
  CONNECTED = 'connected',
  /** The last check against Meta failed; `lastError` says why. */
  ERROR = 'error',
}
