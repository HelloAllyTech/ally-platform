/**
 * Keeps this process's GitHub code searches inside GitHub's code-search rate limit.
 *
 * GitHub allows an authenticated token about 10 code searches a minute, on a budget of its own
 * (`x-ratelimit-resource: code_search`) apart from the general REST limit. The agents that search
 * (Builder's interview, Bug Hunter, the Product Manual) send several in one step: the manual's daily
 * run on 2026-12-08 sent about ten at once, and 35 of its 40 failed searches were GitHub's 403 and
 * 429 rate-limit answers, each still costing the agent a lookup.
 *
 * So a search waits for a slot. The pacer allows `perMinute` starts in any 60 seconds (one under
 * GitHub's limit), and stops altogether until the reset GitHub announces when it says the budget is
 * spent: on any response with `x-ratelimit-remaining: 0`, or a 403/429 with `retry-after` or
 * `x-ratelimit-reset`. That second rule covers searches made by another process with the same token.
 * A search that would wait longer than `maxWaitMs` is not sent: the caller gets the wait back and
 * tells the model, which can read the files it already found instead.
 *
 * One pacer per process (`sharedCodeSearchPacer`): every module's reader shares the token.
 */

const WINDOW_MS = 60_000;
/** Added to a reset GitHub announces: its clock and ours are not the same clock. */
const RESET_MARGIN_MS = 1_000;
/** A rate-limit answer with no timing headers: wait out a whole window. */
const UNTIMED_BLOCK_MS = WINDOW_MS;

export type PacerSlot = { ok: true } | { ok: false; waitMs: number };

type HeaderBag = Record<string, unknown> | undefined | null;

export interface CodeSearchPacerOptions {
  perMinute: number;
  maxWaitMs: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export class GithubCodeSearchPacer {
  private starts: number[] = [];
  private blockedUntil = 0;
  /** Slots are handed out in arrival order: a waiting search keeps its place. */
  private queue: Promise<unknown> = Promise.resolve();
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: CodeSearchPacerOptions) {
    this.now = options.now ?? Date.now;
    this.sleep =
      options.sleep ??
      ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  /** Wait for a slot, or say how long it would have taken when that is longer than allowed. */
  acquire(): Promise<PacerSlot> {
    const arrivedAt = this.now();
    const slot = this.queue.then(() => this.take(arrivedAt));
    this.queue = slot.catch(() => undefined);
    return slot;
  }

  /**
   * What GitHub said about the budget, from any search response or rate-limit error. A spent budget
   * (remaining 0, or a 403/429 that is a rate limit) stops every search until the announced reset.
   */
  observe(headers: HeaderBag, status?: number): void {
    const now = this.now();
    const retryAfter = numberHeader(headers, 'retry-after');
    const remaining = numberHeader(headers, 'x-ratelimit-remaining');
    const reset = numberHeader(headers, 'x-ratelimit-reset');
    let until = 0;
    if (retryAfter !== null) {
      until = now + retryAfter * 1_000;
    } else if (remaining === 0 && reset !== null) {
      until = reset * 1_000 + RESET_MARGIN_MS;
    } else if (status === 429 || (status === 403 && remaining === 0)) {
      until = now + UNTIMED_BLOCK_MS;
    }
    if (until > this.blockedUntil) this.blockedUntil = until;
  }

  /** How long a search arriving now would wait (0 = it would go now). */
  waitFor(now: number = this.now()): number {
    this.starts = this.starts.filter((t) => t > now - WINDOW_MS);
    const windowWait =
      this.starts.length >= this.options.perMinute
        ? this.starts[this.starts.length - this.options.perMinute] +
          WINDOW_MS -
          now
        : 0;
    return Math.max(windowWait, this.blockedUntil - now, 0);
  }

  private async take(arrivedAt: number): Promise<PacerSlot> {
    const now = this.now();
    const wait = this.waitFor(now);
    // Time spent queued behind another waiting search counts against the allowance too; a search
    // that can go now goes, however long it queued.
    if (wait > 0 && now - arrivedAt + wait > this.options.maxWaitMs) {
      return { ok: false, waitMs: wait };
    }
    if (wait > 0) await this.sleep(wait);
    this.starts.push(this.now());
    return { ok: true };
  }
}

/** Whether a GitHub error is a rate-limit answer (403 only when GitHub says so). */
export function isRateLimitError(error: unknown): boolean {
  const response = (
    error as {
      response?: { status?: number; headers?: HeaderBag; data?: any };
    }
  )?.response;
  if (!response) return false;
  if (response.status === 429) return true;
  if (response.status !== 403) return false;
  const message = String(response.data?.message ?? '').toLowerCase();
  return (
    numberHeader(response.headers, 'x-ratelimit-remaining') === 0 ||
    numberHeader(response.headers, 'retry-after') !== null ||
    message.includes('rate limit')
  );
}

function numberHeader(headers: HeaderBag, name: string): number | null {
  if (!headers) return null;
  const raw =
    typeof (headers as { get?: unknown }).get === 'function'
      ? (headers as { get: (n: string) => unknown }).get(name)
      : headers[name];
  if (raw === undefined || raw === null || raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

/** GitHub's limit is 10 a minute; one spare for a search made outside the pacer. */
export const GITHUB_CODE_SEARCHES_PER_MINUTE = 9;
/**
 * The longest a search waits for a slot. Long enough to ride out most of a burst in a background
 * run, short enough for an interview a person is watching; past it the model is told to read the
 * files it already has.
 */
export const GITHUB_CODE_SEARCH_MAX_WAIT_MS = 20_000;

let shared: GithubCodeSearchPacer | null = null;

/** The process's pacer, made on first use (nothing runs at import). */
export function sharedCodeSearchPacer(): GithubCodeSearchPacer {
  shared ??= new GithubCodeSearchPacer({
    perMinute: GITHUB_CODE_SEARCHES_PER_MINUTE,
    maxWaitMs: GITHUB_CODE_SEARCH_MAX_WAIT_MS,
  });
  return shared;
}
