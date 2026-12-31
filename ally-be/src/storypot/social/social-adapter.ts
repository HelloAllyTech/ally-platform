/**
 * The one interface every social platform sits behind. Each platform is its own adapter
 * (`instagram`, `facebook`, `linkedin`), plus the test adapter that posts nowhere.
 *
 * Rules every adapter keeps:
 * - Official OAuth only. No adapter ever asks for, sees or stores a social media password.
 * - The fewest permissions that let it list the organisation's accounts and post a video.
 * - Tokens arrive here already decrypted, in memory, for one call. An adapter never logs a
 *   token and never puts one in an error.
 * - `publish` says honestly what it knows: posted, failed (nothing went out), or unknown.
 *   It never guesses. `check` asks the platform about an unknown post before anyone retries.
 */
export const STORYPOT_PLATFORMS = [
  'instagram',
  'facebook',
  'linkedin',
] as const;
export type StorypotPlatform = (typeof STORYPOT_PLATFORMS)[number];

export const PLATFORM_NAMES: Record<StorypotPlatform, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
};

/** What kind of account each platform accepts. Shown on screen, so people know before they try. */
export const PLATFORM_ACCOUNT_KINDS: Record<StorypotPlatform, string> = {
  instagram: 'Instagram professional account',
  facebook: 'Facebook Page',
  linkedin: 'LinkedIn company page',
};

export interface SocialTokens {
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: Date | null;
}

/** An account the person granted during OAuth, with its own token. */
export interface GrantedAccount {
  externalId: string;
  name: string;
  tokens: SocialTokens;
  scopes: string;
}

export interface PublishInput {
  tokens: SocialTokens;
  externalId: string;
  caption: string;
  /** The finished MP4. */
  video: {
    bytes: () => Promise<Buffer>;
    /** A short-lived public address of the same file, for platforms that fetch the video. */
    publicUrl: () => Promise<string>;
    durationMs: number;
  };
  /** A handle from an earlier attempt that got part-way, if any. */
  handle?: string | null;
  /** Called as soon as the platform gives something to ask about later. Saved at once. */
  onHandle: (handle: string) => Promise<void>;
}

export type PublishResult =
  | { status: 'posted'; externalId: string; permalink: string | null }
  /** Certain that nothing went out. `plain` is shown to the person. */
  | { status: 'failed'; plain: string; technical: string; reconnect?: boolean }
  /** The platform did not say. Never retried without `check` or a person. */
  | { status: 'unknown'; technical: string };

export type CheckResult =
  | { status: 'posted'; externalId: string; permalink: string | null }
  | { status: 'not_posted' }
  | { status: 'unknown' };

export interface StorypotSocialAdapter {
  readonly platform: StorypotPlatform;
  /** The permissions asked for, in the platform's own names. */
  readonly scopes: string[];
  /** Posts a platform allows per account in 24 hours (its own published limit). */
  readonly dailyLimit: number;
  readonly captionLimit: number;
  /** True when Ally's app details for this platform are configured. */
  configured(): boolean;
  /** Where to send the person to give permission. `state` is the one-time value. */
  authorizeUrl(state: string, redirectUri: string): string;
  /** Swaps the code from the callback for the accounts the person granted. */
  exchange(code: string, redirectUri: string): Promise<GrantedAccount[]>;
  /** New tokens before the old ones expire. `null`: the person must connect again. */
  refresh(tokens: SocialTokens): Promise<SocialTokens | null>;
  /** Tells the platform to forget the permission. Best effort. */
  revoke(tokens: SocialTokens): Promise<void>;
  publish(input: PublishInput): Promise<PublishResult>;
  check(input: {
    tokens: SocialTokens;
    externalId: string;
    handle: string | null;
  }): Promise<CheckResult>;
}

/** Thrown by the request helper. Carries the platform's status and codes, never a token. */
export class SocialApiError extends Error {
  constructor(
    readonly httpStatus: number,
    readonly code: string,
    readonly subcode: string,
    message: string,
    /** True when no response arrived at all, so the outcome is not known. */
    readonly noAnswer = false,
  ) {
    super(message);
    this.name = 'SocialApiError';
  }

  /** For staff. Status and the platform's own codes and words, with anything token-shaped removed. */
  technical(step: string): string {
    return `${step}: http ${this.httpStatus} code ${this.code}${this.subcode ? `/${this.subcode}` : ''} ${this.message}`.slice(
      0,
      400,
    );
  }
}

const scrub = (text: string) =>
  text.replace(/[A-Za-z0-9_\-|.]{40,}/g, '[removed]').slice(0, 200);

/**
 * One request to a platform. Tokens go in the header or body the caller builds; this helper
 * never logs a request, and reports an error by status and the platform's own code only.
 */
export async function socialCall<T>(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<{ body: T; headers: Headers }> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(init.timeoutMs ?? 30_000),
      redirect: 'error',
    });
  } catch (error) {
    throw new SocialApiError(0, 'no_answer', '', (error as Error).name, true);
  }
  let text: string;
  try {
    text = await response.text();
  } catch (error) {
    throw new SocialApiError(0, 'no_answer', '', (error as Error).name, true);
  }
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const outer = (body ?? {}) as Record<string, unknown>;
    const inner = (
      typeof outer.error === 'object' && outer.error ? outer.error : outer
    ) as Record<string, unknown>;
    throw new SocialApiError(
      response.status,
      String(
        inner.code ?? outer.serviceErrorCode ?? outer.error ?? response.status,
      ).slice(0, 60),
      String(inner.error_subcode ?? '').slice(0, 20),
      scrub(
        String(inner.message ?? outer.error_description ?? outer.message ?? ''),
      ),
    );
  }
  return { body: body as T, headers: response.headers };
}

export async function socialRequest<T>(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  return (await socialCall<T>(url, init)).body;
}

export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Turns an error from a step BEFORE the publish call into a result. Nothing can have gone
 * out yet, so even "no answer" is a plain failure that is safe to try again.
 */
export function failedBeforePublish(
  error: unknown,
  step: string,
  platformName: string,
): PublishResult {
  if (!(error instanceof SocialApiError)) {
    return {
      status: 'failed',
      plain: `Something went wrong before the video reached ${platformName}. Nothing was posted.`,
      technical: `${step}: ${(error as Error)?.name ?? 'error'}`,
    };
  }
  if (error.noAnswer) {
    return {
      status: 'failed',
      plain: `${platformName} did not answer. Nothing was posted. Try again in a few minutes.`,
      technical: error.technical(step),
    };
  }
  if (error.httpStatus === 401 || error.code === '190') {
    return {
      status: 'failed',
      plain: `${platformName} no longer lets us post to this account. An Owner needs to connect it again.`,
      technical: error.technical(step),
      reconnect: true,
    };
  }
  if (
    error.httpStatus === 429 ||
    ['4', '17', '32', '613', '80001', '80002'].includes(error.code)
  ) {
    return {
      status: 'failed',
      plain: `${platformName} is asking us to slow down. Nothing was posted. Try again later.`,
      technical: error.technical(step),
    };
  }
  return {
    status: 'failed',
    plain: `${platformName} did not accept the video. Nothing was posted.`,
    technical: error.technical(step),
  };
}
