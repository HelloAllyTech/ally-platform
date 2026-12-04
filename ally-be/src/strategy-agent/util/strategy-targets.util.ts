import { parse } from 'csv-parse/sync';
import { STRATEGY_TARGETS } from '../constants/strategy-agent.constants';
import { fenceScrub } from './strategy-fence.util';

/**
 * Target list import (chunk 12), pure so tests can cover it: read the CSV, find the name,
 * website and country columns, drop every column about people, and fold rows into
 * organisations. Nothing here touches the database.
 */

export interface TargetCsv {
  headers: string[];
  rows: Array<Record<string, string>>;
}

export interface TargetColumns {
  name: string;
  website: string | null;
  country: string | null;
  kept: string[];
  dropped: string[];
}

export interface TargetRow {
  name: string;
  nameKey: string;
  website: string | null;
  host: string | null;
  country: string | null;
  details: Record<string, string>;
}

/** A plain-words error the controller turns into a 400. */
export class TargetImportError extends Error {}

const ORG_HEADER =
  /^(organi[sz]ation|org|ngo|non ?profit|charity|company|institution|entity|account)s?( name)?$/i;
const NAME_HEADER = /^name$/i;
const WEBSITE_HEADER =
  /^(web ?site|url|web|homepage|home page|site|domain|link)( ?url)?$/i;
const COUNTRY_HEADER =
  /^(country|nation|country name|country of operation|hq country|headquarters country)$/i;

/**
 * Columns about people: any other "name" column (contact, staff, director), emails, phones,
 * social profiles, addresses, and roles that name a person (Director, CEO). Organisation-level
 * fields such as staff counts stay.
 */
const PEOPLE_HEADER =
  /\bname\b|e ?mail|phone|mobile|\bcell\b|\btel(ephone)?\b|whats ?app|\bfax\b|contact|person|people|surname|linked ?in|twitter|instagram|facebook|tiktok|youtube|social|address|street|\bzip\b|postcode|postal|birth|\bdob\b|gender|\bage\b|\bceo\b|director|founder|president|chair|manager|owner|head of|title|trustee|signatory|representative|\bpoc\b|\bspoc\b/i;

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE = /(\+?\d[\d\s().-]{7,}\d)/;
const PROFILE =
  /linkedin\.com\/in\/|facebook\.com\/(profile|people)|twitter\.com\/|x\.com\//i;

/** Read a CSV upload. Headers are trimmed and made unique; a missing header becomes "Column N". */
export function parseTargetCsv(buffer: Buffer): TargetCsv {
  if (!buffer?.length) throw new TargetImportError('The file is empty.');
  if (buffer.length > STRATEGY_TARGETS.MAX_FILE_BYTES) {
    throw new TargetImportError('The file is larger than 5 MB.');
  }
  let records: string[][];
  try {
    records = parse(buffer.toString('utf-8'), {
      bom: true,
      relax_column_count: true,
      relax_quotes: true,
      skip_empty_lines: true,
      trim: true,
    }) as string[][];
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new TargetImportError(
      `We couldn't read this file as CSV: ${reason.slice(0, 160)}`,
    );
  }
  if (records.length < 2) {
    throw new TargetImportError(
      'The file needs a header row and at least one organisation.',
    );
  }
  if (records.length - 1 > STRATEGY_TARGETS.MAX_ROWS) {
    throw new TargetImportError(
      `The file has ${records.length - 1} rows; one upload takes at most ${STRATEGY_TARGETS.MAX_ROWS}.`,
    );
  }
  const seen = new Map<string, number>();
  const headers = records[0].map((raw, i) => {
    const base =
      String(raw ?? '')
        .trim()
        .slice(0, 80) || `Column ${i + 1}`;
    const n = (seen.get(base.toLowerCase()) ?? 0) + 1;
    seen.set(base.toLowerCase(), n);
    return n === 1 ? base : `${base} (${n})`;
  });
  const rows = records.slice(1).map((cells) => {
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = String(cells[i] ?? '').trim();
    });
    return row;
  });
  return { headers, rows };
}

const norm = (header: string) =>
  header
    .toLowerCase()
    .replace(/[_\-./]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The share of a column's non-empty values (first 200) that look like contact details. */
function contactShare(rows: TargetCsv['rows'], header: string): number {
  let filled = 0;
  let contact = 0;
  for (const row of rows.slice(0, 200)) {
    const value = row[header];
    if (!value) continue;
    filled++;
    if (EMAIL.test(value) || PROFILE.test(value) || PHONE.test(value)) {
      contact++;
    }
  }
  return filled ? contact / filled : 0;
}

/**
 * Which column is which. The name column is an organisation-style header, or `Name` when
 * there is none; any other name column (a plain `Name` beside `Organisation`, `Contact name`)
 * is about a person and is dropped.
 */
export function classifyTargetColumns(csv: TargetCsv): TargetColumns {
  const headers = csv.headers;
  const orgHeader = headers.find((h) => ORG_HEADER.test(norm(h)));
  const name = orgHeader ?? headers.find((h) => NAME_HEADER.test(norm(h)));
  if (!name) {
    throw new TargetImportError(
      'Add a column called Organisation (or Name) with each organisation’s name.',
    );
  }
  const website =
    headers.find((h) => h !== name && WEBSITE_HEADER.test(norm(h))) ?? null;
  const country =
    headers.find((h) => h !== name && COUNTRY_HEADER.test(norm(h))) ?? null;
  const kept: string[] = [];
  const dropped: string[] = [];
  for (const h of headers) {
    if (h === name || h === website || h === country) continue;
    const people =
      PEOPLE_HEADER.test(norm(h)) || contactShare(csv.rows, h) >= 0.2;
    if (people) dropped.push(h);
    else if (kept.length < STRATEGY_TARGETS.MAX_DETAIL_COLUMNS) kept.push(h);
    else dropped.push(h);
  }
  return { name, website, country, kept, dropped };
}

/** The name folded for matching: no accents, lowercase, punctuation as spaces. */
export function foldTargetName(name: string): string {
  return String(name ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\u0080-￿]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

/** A website's host without `www.`, or null when it is not a usable web address. */
/**
 * Sites where many organisations share one host and differ only by path (social pages, link-in-bio
 * pages, Google Sites, link shorteners). Their host says nothing about which organisation it is,
 * so it is never used to match duplicates. A subdomain counts too (m.facebook.com).
 */
const SHARED_HOSTS = [
  'facebook.com',
  'fb.com',
  'fb.me',
  'instagram.com',
  'linkedin.com',
  'twitter.com',
  'x.com',
  'youtube.com',
  'youtu.be',
  'tiktok.com',
  'threads.net',
  'whatsapp.com',
  'wa.me',
  't.me',
  'google.com',
  'goo.gl',
  'forms.gle',
  'linktr.ee',
  'linkin.bio',
  'bio.link',
  'beacons.ai',
  'bit.ly',
  'tinyurl.com',
  't.co',
  'ow.ly',
];
/** Hosts shared only at the top level: their subdomains belong to one organisation each. */
const SHARED_EXACT_HOSTS = ['medium.com', 'substack.com', 'wordpress.com'];

/** A person's own profile page: never stored as an organisation's website. */
const PERSONAL_PROFILE =
  /linkedin\.com\/in\/|facebook\.com\/(profile|people)\b/i;

/** The lower-cased host of a web address, without `www.`; null when it is not one. */
function webHost(website: string | null | undefined): string | null {
  const raw = String(website ?? '').trim();
  if (!raw || /\s/.test(raw) || EMAIL.test(raw)) return null;
  try {
    const url = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`,
    );
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    return host.includes('.') ? host.slice(0, 255) : null;
  } catch {
    return null;
  }
}

/**
 * The host that identifies an organisation, used to match duplicates. Null for a shared host
 * (a Facebook page, a Linktree), where two different organisations would look the same.
 */
export function targetHost(website: string | null | undefined): string | null {
  const host = webHost(website);
  if (!host) return null;
  if (SHARED_EXACT_HOSTS.includes(host)) return null;
  if (SHARED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
    return null;
  }
  return host;
}

/** A website as a link: `https://` added when missing, null when it is not a web address. */
export function targetWebsite(
  website: string | null | undefined,
): string | null {
  const raw = String(website ?? '').trim();
  if (!webHost(raw) || PERSONAL_PROFILE.test(raw)) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.slice(0, 500);
}

const clean = (value: string | undefined, max: number) =>
  fenceScrub(String(value ?? ''))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/**
 * Rows → organisations. Rows without a name are skipped; two rows for the same organisation
 * (same website host, or same name in the same country) fold into one, the later filling gaps.
 */
export function buildTargetRows(
  csv: TargetCsv,
  columns: TargetColumns,
): { rows: TargetRow[]; skipped: number } {
  const out: TargetRow[] = [];
  const byHost = new Map<string, TargetRow>();
  const byName = new Map<string, TargetRow>();
  let skipped = 0;
  for (const raw of csv.rows) {
    const name = clean(raw[columns.name], 300);
    const nameKey = foldTargetName(name);
    if (!name || nameKey.length < 2) {
      skipped++;
      continue;
    }
    const websiteRaw = columns.website ? raw[columns.website] : null;
    const host = targetHost(websiteRaw);
    const country = columns.country
      ? clean(raw[columns.country], 100) || null
      : null;
    const details: Record<string, string> = {};
    for (const h of columns.kept) {
      const value = clean(raw[h], STRATEGY_TARGETS.MAX_DETAIL_CHARS);
      if (value) details[h] = value;
    }
    const row: TargetRow = {
      name,
      nameKey,
      website: targetWebsite(websiteRaw),
      host,
      country,
      details,
    };
    const nameMatchKey = `${nameKey}|${(country ?? '').toLowerCase()}`;
    const byNameMatch = byName.get(nameMatchKey);
    const existing =
      (host ? byHost.get(host) : undefined) ??
      (byNameMatch && sameTargetByName(byNameMatch, row)
        ? byNameMatch
        : undefined);
    if (existing) {
      mergeTargetRow(existing, row);
      if (existing.host) byHost.set(existing.host, existing);
      continue;
    }
    out.push(row);
    if (host) byHost.set(host, row);
    byName.set(nameMatchKey, row);
  }
  return { rows: out, skipped };
}

/** Fill the gaps in `into` from `from`; never overwrites a value already there. */
/**
 * Whether two rows with the same name and country are the same organisation: yes unless both
 * have their own website and the websites differ (two branches, or two different groups).
 */
export function sameTargetByName(
  a: { host?: string | null },
  b: { host?: string | null },
): boolean {
  return !a.host || !b.host || a.host === b.host;
}

type Mergeable = {
  website?: string | null;
  host?: string | null;
  country?: string | null;
  details: Record<string, string>;
};

export function mergeTargetRow(into: Mergeable, from: Mergeable): boolean {
  let changed = false;
  // A website of the organisation's own beats a shared page (a Facebook page) or none.
  if ((!into.website && from.website) || (!into.host && from.host)) {
    into.website = from.website;
    into.host = from.host;
    changed = true;
  }
  if (!into.country && from.country) {
    into.country = from.country;
    changed = true;
  }
  for (const [k, v] of Object.entries(from.details ?? {})) {
    if (!into.details[k] && v) {
      into.details[k] = v;
      changed = true;
    }
  }
  return changed;
}
