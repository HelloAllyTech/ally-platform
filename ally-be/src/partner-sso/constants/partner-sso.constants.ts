import { UserRole } from 'src/common/constants/user.constants';

/** `aud` of a partner's login token (browser form POST). */
export const PARTNER_SSO_LOGIN_AUDIENCE = 'ally';
/** `aud` of a partner's server-to-server API token (logout, deactivate). */
export const PARTNER_SSO_API_AUDIENCE = 'ally-api';

export const PARTNER_SSO_ALGORITHMS = ['RS256', 'ES256'];

/** A login token lives at most this long (exp - iat). */
export const PARTNER_SSO_LOGIN_TOKEN_MAX_AGE_SECONDS = 60;
/** A partner API token lives at most this long (exp - iat). */
export const PARTNER_SSO_API_TOKEN_MAX_AGE_SECONDS = 300;
/** Allowed clock difference between the partner's servers and Ally's. */
export const PARTNER_SSO_CLOCK_TOLERANCE_SECONDS = 30;

/** One-time code the web app or mobile app swaps for an Ally session. */
export const PARTNER_SSO_EXCHANGE_CODE_TTL_SECONDS = 60;

export const PARTNER_SSO_MAX_PUBLIC_KEYS = 2;

/** Every account reached through partner SSO must hold this role… */
export const PARTNER_SSO_REQUIRED_ROLE = UserRole.LEARNER;
/** …and none of these. Admin accounts are never reachable through a partner. */
export const PARTNER_SSO_BLOCKED_ROLES: string[] = [
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
  UserRole.SUPER_DUPER_ADMIN,
  UserRole.MULTI_TENANT_ADMIN,
  UserRole.PLATFORM_ADMIN,
];

export const PARTNER_SSO_REDIS = {
  jti: (issuer: string, jti: string) => `partner-sso:jti:${issuer}:${jti}`,
  exchange: (codeHash: string) => `partner-sso:exchange:${codeHash}`,
};

/** Path on the web app that finishes a partner login. Also an app link for mobile. */
export const PARTNER_SSO_COMPLETE_PATH = '/auth/partner-sso/complete';

/**
 * Why a partner login was refused. Sent to the web app as `?error=<code>`, so
 * it can show a clear message; never carries personal data.
 */
export enum PartnerSsoError {
  NOT_ENABLED = 'not_enabled',
  INVALID_TOKEN = 'invalid_token',
  EXPIRED_TOKEN = 'expired_token',
  REPLAYED_TOKEN = 'replayed_token',
  /**
   * No longer sent: an email may now hold an account in several organisations
   * (docs/multi-org-login.md). Kept so a web app built before that still has
   * its message.
   */
  ACCOUNT_IN_OTHER_ORG = 'account_in_other_org',
  EXTERNAL_ID_CONFLICT = 'external_id_conflict',
  NO_ACCOUNT = 'no_account',
  ROLE_NOT_ALLOWED = 'role_not_allowed',
  USER_SUSPENDED = 'user_suspended',
  SERVER_ERROR = 'server_error',
}

export class PartnerSsoRefusal extends Error {
  constructor(
    readonly code: PartnerSsoError,
    readonly detail: string,
  ) {
    super(detail);
    this.name = 'PartnerSsoRefusal';
  }
}

/** Claims Ally reads from a verified login token. */
export interface PartnerSsoLoginClaims {
  sub: string;
  email: string;
  name?: string;
  returnTo?: string;
}

/**
 * A safe in-app destination: a path on the Ally web app, never another site.
 * Same rule as the login page's `returnTo`. Anything else becomes undefined.
 */
export const sanitizeReturnTo = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const v = value.trim();
  if (!v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\')) {
    return undefined;
  }
  if (v.length > 2000 || /[\u0000-\u001f]/.test(v)) return undefined;
  return v;
};
