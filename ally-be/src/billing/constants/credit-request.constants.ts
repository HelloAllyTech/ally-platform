import { TIME } from 'src/common/constants/time.constants';

/**
 * The "Request credits" form on a builder's Credits tab: one short message, emailed to Ally.
 * Nothing is stored. A signed-in person can send a few a day, so the inbox cannot be flooded.
 */
export const CREDIT_REQUEST = {
  MAX: { MESSAGE: 1000 },
  PER_USER: { LIMIT: 3, TTL_MS: TIME.DAY_IN_MS },
} as const;

export const CREDIT_REQUEST_MESSAGES = {
  RATE_LIMITED:
    'You have asked a few times today. Ally has your requests and will be in touch.',
  NOT_SENT: 'We could not send your request. Please try again later.',
} as const;
