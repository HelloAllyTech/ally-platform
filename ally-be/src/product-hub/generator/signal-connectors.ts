/**
 * Piece 7 (owner, 12-18): every source can start a theme. Each source other than notes has one
 * connector that turns what it holds into signals of one shape, packed into the weekly run's
 * inputs beside the notes (`signals` on the start body). ally-ai clusters over notes and signals
 * together, and ally-be's gate lets a draft cite only the refs it packed.
 *
 * A connector reads, in code, and never calls a model. It sends counts, rates and judge findings,
 * and the words of Ally staff (a question they asked the Hub, an answer they gave); never raw
 * end-user content (transcripts, helpline, CRM contacts, a reporter's details: Hub rule 2).
 */
import {
  HubAgentSource,
  SOURCE_REF_PREFIX,
  GENERATOR_LIMITS as L,
} from './generator.constants';

/** One signal, in the shape every source shares. */
export interface PackedSignal {
  source: HubAgentSource;
  /** `<prefix>:<id>`, the same every run for the same thing (a weekly aggregate carries its week). */
  sourceRef: string;
  /** What was observed, in plain words. */
  observed: string;
  seenAt: string;
  /** The product area, when the source knows it. */
  area?: string | null;
  count?: number | null;
  rate?: number | null;
  quote?: string | null;
  /** An Ally staff member who wrote it: they may be asked the draft's questions. */
  authorUserId?: number | null;
}

export interface SignalConnector {
  readonly source: HubAgentSource;
  /** Newest first, at most `limit`, seen since `since`. */
  read(since: Date, limit: number): Promise<PackedSignal[]>;
}

/** Every connector the module provides (a multi-provider list). */
export const HUB_SIGNAL_CONNECTORS = Symbol('HUB_SIGNAL_CONNECTORS');

const cut = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

const finite = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

/**
 * A connector's signal as it may leave ally-be, or null: its own source, a ref with its source's
 * prefix, some words and a time. Nothing else a connector returns is sent.
 */
export function cleanSignal(
  s: PackedSignal,
  source: HubAgentSource,
): PackedSignal | null {
  if (s.source !== source) return null;
  const prefix = (SOURCE_REF_PREFIX as Record<string, string>)[source];
  const sourceRef = cut(s.sourceRef, L.SOURCE_REF_MAX);
  if (!prefix || !sourceRef?.startsWith(`${prefix}:`)) return null;
  const observed = cut(s.observed, L.SIGNAL_OBSERVED_MAX);
  const seen = new Date(s.seenAt);
  if (!observed || Number.isNaN(seen.getTime())) return null;
  return {
    source,
    sourceRef,
    observed,
    seenAt: seen.toISOString(),
    area: cut(s.area, 120),
    count: finite(s.count),
    rate: finite(s.rate),
    quote: cut(s.quote, L.QUOTE_MAX),
    authorUserId:
      typeof s.authorUserId === 'number' && s.authorUserId > 0
        ? s.authorUserId
        : null,
  };
}

/** The ISO week a weekly aggregate belongs to, e.g. `2026-W51`, for its stable ref. */
export function isoWeek(at: Date): string {
  const d = new Date(
    Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()),
  );
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(
    ((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7,
  );
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
