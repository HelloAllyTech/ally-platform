import { TIME } from 'src/common/constants/time.constants';

/**
 * The account-request form on the Good Bots sign-in card: how long each answer may be, and the
 * limits that keep a public form from becoming a way to flood an inbox.
 *
 * Good Bots sign-in is invite-only, so someone with no account asks for one here and a person at
 * Ally reads the email. Two limits sit in front of that inbox:
 * - Per client address, through `@RateLimit`: a ceiling on one machine sending many requests.
 * - Per email address, in the service: the same person pressing Submit again is answered as
 *   received but not mailed again. Counted on the trimmed, lower-cased address.
 */
export const ACCOUNT_REQUEST = {
  MAX: {
    NAME: 100,
    EMAIL: 254,
    ORGANISATION: 150,
    JOB_TITLE: 100,
    WEBSITE: 200,
    PHONE: 30,
    ABOUT: 1000,
    INTEREST: 80,
    /** A field real people never see (a honeypot): anything in it marks the request as a bot's. */
    TRAP: 200,
  },
  PER_IP: { LIMIT: 5, TTL_MS: 60 * TIME.MINUTE_IN_MS },
  PER_EMAIL: { LIMIT: 3, WINDOW_SECONDS: TIME.DAY_IN_SECONDS },
} as const;

export const ACCOUNT_REQUEST_MESSAGES = {
  RATE_LIMITED:
    'Too many requests from this network. Please try again in a little while.',
  NOT_SENT: 'We could not send your request. Please try again later.',
} as const;
