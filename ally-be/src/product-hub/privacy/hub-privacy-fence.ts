import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { fenceScrub } from 'src/strategy-agent/util/strategy-fence.util';

/**
 * The Product Hub's data fence: every Hub text that leaves ally-be for a model (ally-ai's
 * agents, the Home classifier, a web search) passes through here first (owner, 12-16: no
 * end user's personal data reaches any model).
 *
 * - Emails, phone numbers and secrets: the shared fence (`fenceScrub`), as the gateway already
 *   applies to tool answers.
 * - End users' names: the full name of any account that is not the Ally team's becomes
 *   `[person]`. Ally team names stay: agents ask those people questions by name. A name is the
 *   team's when any account with it has a team email, so a team member's test account is not an
 *   end user.
 *
 * Only full names (two words or more) are matched, never a first name alone: a first name is
 * too often an ordinary word or a roleplay character's name. A first name on its own, or a
 * person with no account, is not caught here; that is the known gap.
 *
 * Cost: names are read once and kept in memory (refreshed every 10 minutes, never per call),
 * and matching looks up each run of 2 to 4 words in a set, so it scales with the text, not with
 * the number of users. Stored Hub text is never changed: only the copy a model reads.
 */
export const TEAM_EMAIL = /@helloally\.ai$/i;
const REFRESH_MS = 10 * 60 * 1000;
const MIN_NAME_CHARS = 6;
const MAX_NAME_WORDS = 4;
/** A word of a name: letters (any script), with inner apostrophes, dots or hyphens. */
const WORD = /[\p{L}\p{M}][\p{L}\p{M}'’.-]*/gu;
/** Request keys that carry tokens, addresses, prices or tool contracts, never Hub text. */
const STRUCTURAL_KEYS = new Set([
  'token',
  'runToken',
  'run_token',
  'gatewayUrl',
  'gateway_url',
  'prices',
  'tools',
  'role',
  'roles',
]);

export function normaliseName(name: string): string {
  return name.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** End users' full names, from accounts: every name with no team account behind it. */
export function endUserNames(
  rows: { name: string | null; email: string | null }[],
): Set<string> {
  const team = new Set<string>();
  const all = new Set<string>();
  for (const r of rows) {
    if (!r.name) continue;
    const n = normaliseName(r.name);
    if (TEAM_EMAIL.test(r.email ?? '')) team.add(n);
    else all.add(n);
  }
  const out = new Set<string>();
  for (const n of all) {
    const words = n.split(' ').length;
    if (
      !team.has(n) &&
      n.length >= MIN_NAME_CHARS &&
      words >= 2 &&
      words <= MAX_NAME_WORDS
    )
      out.add(n);
  }
  return out;
}

/** Replace every known end user's full name in `text` with `[person]`. */
export function scrubNames(text: string, names: ReadonlySet<string>): string {
  if (!text || !names.size) return text;
  const words = [...text.matchAll(WORD)].map((m) => {
    // A sentence's full stop or a closing quote is not part of the name.
    const word = m[0].replace(/[.’'-]+$/, '');
    return {
      start: m.index!,
      end: m.index! + word.length,
      word: word.toLowerCase(),
    };
  });
  const spans: [number, number][] = [];
  for (let i = 0; i < words.length; i++) {
    for (let n = Math.min(MAX_NAME_WORDS, words.length - i); n >= 2; n--) {
      let joined = true;
      let candidate = words[i].word;
      for (let k = 1; k < n; k++) {
        if (
          !/^\s+$/.test(text.slice(words[i + k - 1].end, words[i + k].start))
        ) {
          joined = false;
          break;
        }
        candidate += ` ${words[i + k].word}`;
      }
      // Only words separated by whitespace form a name ("Asha, Rao" is two words, not a name).
      if (!joined) continue;
      if (names.has(candidate)) {
        spans.push([words[i].start, words[i + n - 1].end]);
        i += n - 1;
        break;
      }
    }
  }
  if (!spans.length) return text;
  const parts: string[] = [];
  let last = 0;
  for (const [start, end] of spans) {
    parts.push(text.slice(last, start), '[person]');
    last = end;
  }
  parts.push(text.slice(last));
  return parts.join('');
}

@Injectable()
export class HubPrivacyFence implements OnModuleInit {
  private readonly logger = new Logger(HubPrivacyFence.name);
  private names: Set<string> = new Set();
  private loadedAt = 0;
  private loading: Promise<void> | null = null;

  constructor(private readonly db: DataSource) {}

  async onModuleInit(): Promise<void> {
    await this.ready();
  }

  /** Loads the names when missing or older than 10 minutes; a failure keeps the last set. */
  async ready(): Promise<void> {
    if (Date.now() - this.loadedAt < REFRESH_MS) return;
    this.loading ??= this.load().finally(() => (this.loading = null));
    await this.loading;
  }

  private async load(): Promise<void> {
    try {
      const rows: { name: string | null; email: string | null }[] =
        await this.db.query(
          `SELECT "name", "email" FROM "users" WHERE "name" IS NOT NULL`,
        );
      this.names = endUserNames(rows);
      this.loadedAt = Date.now();
    } catch (e) {
      // Emails and phones are still scrubbed; retry on the next call.
      this.logger.warn(
        `[PRODUCT_HUB_PRIVACY] could not load names: ${(e as Error)?.message}`,
      );
    }
  }

  /** One text: names first (so an email's local part never reads as a name), then the fence. */
  scrub(text: string): string {
    if (typeof text !== 'string' || !text) return text;
    return fenceScrub(scrubNames(text, this.names));
  }

  /** Every string in a JSON-like value, as a copy; structural keys (tokens, prompts) untouched. */
  scrubDeep<T>(value: T): T {
    const walk = (v: unknown): unknown => {
      if (typeof v === 'string') return this.scrub(v);
      if (v instanceof Date)
        return Number.isNaN(v.getTime()) ? null : v.toISOString();
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === 'object')
        return Object.fromEntries(
          Object.entries(v as Record<string, unknown>).map(([k, item]) => [
            k,
            STRUCTURAL_KEYS.has(k) ? item : walk(item),
          ]),
        );
      return v;
    };
    return walk(value) as T;
  }

  /** `scrubDeep` after making sure the names are loaded: for request bodies. */
  async scrubBody<T>(value: T): Promise<T> {
    await this.ready();
    return this.scrubDeep(value);
  }
}
