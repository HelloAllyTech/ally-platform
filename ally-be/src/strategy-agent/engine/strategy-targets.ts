import {
  StrategyTargetOrgType,
  StrategyTargetRegion,
  StrategyTargetResearchStatus,
  StrategyTargetSize,
  StrategyTargetTrains,
} from '../enum/strategy-agent.enum';
import type { StrategyTargetSource } from '../entity/strategy-target-org.entity';
import type { StrategySubmitTool } from '../service/strategy-llm.service';
import type { StrategyTargetFocus } from '../type/strategy-agent.type';
import { fenceScrub } from '../util/strategy-fence.util';

/**
 * Target organisations (chunk 12): the submit tools the sorter, the focus suggestion and the fit
 * researcher answer through, and the cleaners that turn their answers into safe values. A value a
 * model invents outside the enums becomes `other` / `unknown`, never an error.
 */

const ORG_TYPES = Object.values(StrategyTargetOrgType) as string[];
const REGIONS = Object.values(StrategyTargetRegion) as string[];
const SIZES = Object.values(StrategyTargetSize) as string[];
const TRAINS = Object.values(StrategyTargetTrains) as string[];

export const SORT_TOOL: StrategySubmitTool = {
  name: 'submit_tags',
  description: 'Submit the tags for every organisation in the batch.',
  input_schema: {
    type: 'object',
    properties: {
      orgs: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            index: { type: 'number' },
            orgType: { type: 'string', enum: ORG_TYPES },
            region: { type: 'string', enum: REGIONS },
            sizeBand: { type: 'string', enum: SIZES },
            trainsCounsellors: { type: 'string', enum: TRAINS },
            note: { type: 'string' },
          },
          required: [
            'index',
            'orgType',
            'region',
            'sizeBand',
            'trainsCounsellors',
          ],
        },
      },
    },
    required: ['orgs'],
  },
};

export const FOCUS_TOOL: StrategySubmitTool = {
  name: 'submit_focus',
  description: 'Submit the segment to research first and why.',
  input_schema: {
    type: 'object',
    properties: {
      orgType: { type: 'string', enum: ORG_TYPES },
      region: { type: 'string', enum: REGIONS },
      trainsCounsellors: { type: 'string', enum: TRAINS },
      reason: { type: 'string' },
    },
    required: ['reason'],
  },
};

export const FIT_TOOL_NAME = 'submit_fit';

export const FIT_TOOL = {
  name: FIT_TOOL_NAME,
  description:
    'Submit how well the organisation fits Ally, once, when you have checked enough.',
  input_schema: {
    type: 'object',
    properties: {
      found: {
        type: 'boolean',
        description:
          'false when the web had too little on this organisation to judge.',
      },
      fitScore: {
        type: 'number',
        description: '0 (no fit) to 100 (ideal client).',
      },
      note: {
        type: 'string',
        description:
          'Two to four sentences: what they do and why they do or do not fit.',
      },
      orgType: { type: 'string', enum: ORG_TYPES },
      sizeBand: { type: 'string', enum: SIZES },
      trainsCounsellors: { type: 'string', enum: TRAINS },
      sources: {
        type: 'array',
        items: {
          type: 'object',
          properties: { title: { type: 'string' }, url: { type: 'string' } },
          required: ['url'],
        },
      },
    },
    required: ['found', 'note'],
  },
};

const pick = <T extends string>(
  value: unknown,
  allowed: string[],
  fallback: T,
): T => (allowed.includes(String(value)) ? (String(value) as T) : fallback);

const text = (value: unknown, max: number) =>
  fenceScrub(String(value ?? ''))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

export interface StrategyTargetTags {
  orgType: StrategyTargetOrgType;
  region: StrategyTargetRegion;
  sizeBand: StrategyTargetSize;
  trainsCounsellors: StrategyTargetTrains;
  note: string | null;
}

export const UNKNOWN_TAGS: StrategyTargetTags = {
  orgType: StrategyTargetOrgType.OTHER,
  region: StrategyTargetRegion.UNKNOWN,
  sizeBand: StrategyTargetSize.UNKNOWN,
  trainsCounsellors: StrategyTargetTrains.UNKNOWN,
  note: null,
};

/** The sorter's answer → tags by batch index. Indexes outside the batch, and repeats, are ignored. */
export function cleanSortTags(
  raw: unknown,
  batchSize: number,
): Map<number, StrategyTargetTags> {
  const out = new Map<number, StrategyTargetTags>();
  const list = Array.isArray((raw as { orgs?: unknown })?.orgs)
    ? ((raw as { orgs: unknown[] }).orgs as Array<Record<string, unknown>>)
    : [];
  for (const item of list) {
    const index = Number(item?.index);
    if (!Number.isInteger(index) || index < 0 || index >= batchSize) continue;
    if (out.has(index)) continue;
    out.set(index, {
      orgType: pick(item.orgType, ORG_TYPES, StrategyTargetOrgType.OTHER),
      region: pick(item.region, REGIONS, StrategyTargetRegion.UNKNOWN),
      sizeBand: pick(item.sizeBand, SIZES, StrategyTargetSize.UNKNOWN),
      trainsCounsellors: pick(
        item.trainsCounsellors,
        TRAINS,
        StrategyTargetTrains.UNKNOWN,
      ),
      note: text(item.note, 300) || null,
    });
  }
  return out;
}

/** A focus from the owner or the agent, with anything outside the enums dropped. */
export function cleanTargetFocus(raw: unknown): StrategyTargetFocus | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const focus: StrategyTargetFocus = {};
  if (ORG_TYPES.includes(String(value.orgType))) {
    focus.orgType = value.orgType as StrategyTargetOrgType;
  }
  if (
    REGIONS.includes(String(value.region)) &&
    value.region !== StrategyTargetRegion.UNKNOWN
  ) {
    focus.region = value.region as StrategyTargetRegion;
  }
  if (TRAINS.includes(String(value.trainsCounsellors))) {
    focus.trainsCounsellors = value.trainsCounsellors as StrategyTargetTrains;
  }
  return Object.keys(focus).length ? focus : null;
}

export interface StrategyTargetFit {
  status: StrategyTargetResearchStatus;
  fitScore: number | null;
  note: string;
  sources: StrategyTargetSource[];
  orgType?: StrategyTargetOrgType;
  sizeBand?: StrategyTargetSize;
  trainsCounsellors?: StrategyTargetTrains;
}

/** A web address a person can open: http(s) only, no credentials, at most 500 characters. */
export function safeSourceUrl(value: unknown): string | null {
  const raw = String(value ?? '').trim();
  if (!raw || raw.length > 500) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** The researcher's answer → what is stored. A score only when the web had enough to judge. */
export function cleanTargetFit(raw: unknown): StrategyTargetFit {
  const value = (raw ?? {}) as Record<string, unknown>;
  const found = value.found !== false;
  const score = Number(value.fitScore);
  const sources: StrategyTargetSource[] = [];
  const seen = new Set<string>();
  for (const s of Array.isArray(value.sources) ? value.sources : []) {
    const url = safeSourceUrl((s as { url?: unknown })?.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    sources.push({
      url,
      title:
        text((s as { title?: unknown })?.title, 160) || new URL(url).hostname,
    });
    if (sources.length >= 6) break;
  }
  const fit: StrategyTargetFit = {
    status: found
      ? StrategyTargetResearchStatus.DONE
      : StrategyTargetResearchStatus.NOT_FOUND,
    fitScore:
      found && Number.isFinite(score)
        ? Math.round(Math.min(100, Math.max(0, score)))
        : null,
    note: text(value.note, 1200),
    sources,
  };
  if (ORG_TYPES.includes(String(value.orgType))) {
    fit.orgType = value.orgType as StrategyTargetOrgType;
  }
  if (SIZES.includes(String(value.sizeBand))) {
    fit.sizeBand = value.sizeBand as StrategyTargetSize;
  }
  if (TRAINS.includes(String(value.trainsCounsellors))) {
    fit.trainsCounsellors = value.trainsCounsellors as StrategyTargetTrains;
  }
  return fit;
}

/** The order research takes within the focus: those that train counsellors, then the larger. */
export const RESEARCH_ORDER_SQL = `
  CASE "trainsCounsellors" WHEN 'yes' THEN 0 WHEN 'unknown' THEN 1 ELSE 2 END,
  CASE "sizeBand" WHEN 'large' THEN 0 WHEN 'medium' THEN 1 WHEN 'small' THEN 2 ELSE 3 END,
  "nameKey"`;

/** SQL conditions for a focus, with its parameters numbered from `start`. */
export function focusWhere(
  focus: StrategyTargetFocus | null | undefined,
  start = 1,
): { sql: string; params: string[] } {
  const parts: string[] = [];
  const params: string[] = [];
  const add = (column: string, value: string | undefined) => {
    if (!value) return;
    params.push(value);
    parts.push(`"${column}" = $${start + params.length - 1}`);
  };
  add('orgType', focus?.orgType);
  add('region', focus?.region);
  add('trainsCounsellors', focus?.trainsCounsellors);
  return { sql: parts.length ? parts.join(' AND ') : 'TRUE', params };
}

/** Whether an organisation's tags fall inside a focus. No focus matches nothing. */
export function inTargetFocus(
  org: {
    orgType?: string | null;
    region?: string | null;
    trainsCounsellors?: string | null;
  },
  focus: StrategyTargetFocus | null | undefined,
): boolean {
  if (!focus || !Object.keys(focus).length) return false;
  return (
    (!focus.orgType || org.orgType === focus.orgType) &&
    (!focus.region || org.region === focus.region) &&
    (!focus.trainsCounsellors ||
      org.trainsCounsellors === focus.trainsCounsellors)
  );
}
