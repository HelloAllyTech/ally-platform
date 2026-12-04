/**
 * WA-G: a Gupshup API failure, shaped so WA-B's `classifyFailure` keeps its rules unchanged.
 *
 * Gupshup answers `{"status":"error","message":…}` with an HTTP status and no Meta error code, so
 * `response.status` carries the HTTP status (5xx and 429 retry, any other 4xx fails) and `code` is
 * never set. A timeout or dropped connection has no response at all, so it reads as "uncertain"
 * and is never sent again: Gupshup, like Meta, takes no idempotency key.
 *
 * The message goes to logs, the message row and the admin screen, so anything that looks like a
 * token is redacted before it is kept.
 */
export class GupshupError extends Error {
  readonly response?: { status: number };

  /** WA-G2: `secrets` are exact values (a self-serve API key looks like nothing else) to redact. */
  constructor(action: string, error: unknown, secrets: string[] = []) {
    const res = (
      error as {
        response?: {
          status?: number;
          data?: { message?: unknown; status?: unknown } | string;
        };
        message?: string;
      }
    )?.response;
    const data = res?.data;
    const said =
      typeof data === 'string'
        ? data
        : typeof data?.message === 'string'
          ? data.message
          : error instanceof Error
            ? error.message
            : 'unknown error';
    super(
      `Gupshup rejected ${action}` +
        (res?.status ? ` (HTTP ${res.status})` : '') +
        `: ${redactSecrets(redactExact(String(said), secrets).slice(0, 300))}`,
    );
    this.name = 'GupshupError';
    if (typeof res?.status === 'number') this.response = { status: res.status };
  }
}

/** App tokens (`sk_…`) and JWTs (partner and universal tokens) never reach a log or a row. */
export function redactSecrets(text: string): string {
  return text
    .replace(/\bsk_[A-Za-z0-9]{6,}/g, 'sk_…[redacted]')
    .replace(
      /\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)?/g,
      'eyJ…[redacted]',
    );
}

/** WA-G2: the exact values given, wherever they appear (before any cut, so none is half-kept). */
export function redactExact(text: string, secrets: string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (secret && secret.length >= 6)
      out = out.split(secret).join('[redacted]');
  }
  return out;
}
