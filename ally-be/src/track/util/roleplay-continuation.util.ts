import { BadRequestException } from '@nestjs/common';
import { TrackItemType } from '../type/track.type';

/**
 * IDEA-0845: the same roleplay placed at several spots in a course, each spot
 * picking up where the learner left off with that client.
 *
 * A roleplay course item keeps its per-spot settings in `track_items.content`
 * (unused for roleplays until now):
 * - `continuesEarlier`: this spot continues the nearest earlier spot of the same
 *   roleplay in the course. The client remembers that session, and the session
 *   starts at the beginning of the state it ended in.
 * - `openingLine`: the client's first line for this spot (instead of the
 *   roleplay's own opening lines).
 * - `endEventId` + `endMessage`: an event of the roleplay that ends this spot's
 *   session (the "session break"), with what the client says when it does.
 */
export interface RoleplaySpotContent {
  continuesEarlier?: boolean;
  openingLine?: string;
  endEventId?: string;
  /** The end event's name, kept for the course editor's display only. */
  endEventName?: string;
  endMessage?: string;
}

export const ROLEPLAY_SPOT_OPENING_LINE_MAX = 500;
export const ROLEPLAY_SPOT_END_MESSAGE_MAX = 500;

/** The spot settings of a roleplay item, or null when it has none. */
export function roleplaySpotContent(
  content: unknown,
): RoleplaySpotContent | null {
  if (!content || typeof content !== 'object' || Array.isArray(content)) {
    return null;
  }
  const c = content as Record<string, unknown>;
  const text = (v: unknown) =>
    typeof v === 'string' && v.trim() ? v.trim() : undefined;
  const spot: RoleplaySpotContent = {
    continuesEarlier: c.continuesEarlier === true || undefined,
    openingLine: text(c.openingLine),
    endEventId: text(c.endEventId),
    endMessage: text(c.endMessage),
  };
  return Object.values(spot).some((v) => v !== undefined) ? spot : null;
}

/** Save-time check of a roleplay item's spot settings. */
export function validateRoleplaySpotContent(
  content: unknown,
  title: string,
): void {
  if (content === undefined || content === null) return;
  if (typeof content !== 'object' || Array.isArray(content)) {
    throw new BadRequestException(
      `Roleplay component "${title}" has invalid settings.`,
    );
  }
  const c = content as Record<string, unknown>;
  const allowed = new Set([
    'continuesEarlier',
    'openingLine',
    'endEventId',
    'endEventName',
    'endMessage',
  ]);
  const unknown = Object.keys(c).filter((k) => !allowed.has(k));
  if (unknown.length) {
    throw new BadRequestException(
      `Roleplay component "${title}" has unknown settings: ${unknown.join(', ')}.`,
    );
  }
  if (
    c.continuesEarlier !== undefined &&
    typeof c.continuesEarlier !== 'boolean'
  ) {
    throw new BadRequestException(
      `Roleplay component "${title}": "continues earlier" must be on or off.`,
    );
  }
  for (const [key, max, label] of [
    ['openingLine', ROLEPLAY_SPOT_OPENING_LINE_MAX, 'opening line'],
    ['endMessage', ROLEPLAY_SPOT_END_MESSAGE_MAX, 'closing line'],
    ['endEventId', 100, 'end event'],
    ['endEventName', 200, 'end event name'],
  ] as const) {
    const v = c[key];
    if (v === undefined || v === null) continue;
    if (typeof v !== 'string') {
      throw new BadRequestException(
        `Roleplay component "${title}": the ${label} must be text.`,
      );
    }
    if (v.length > max) {
      throw new BadRequestException(
        `Roleplay component "${title}": the ${label} is longer than ${max} characters.`,
      );
    }
  }
  if (
    typeof c.endMessage === 'string' &&
    c.endMessage.trim() &&
    !c.endEventId
  ) {
    throw new BadRequestException(
      `Roleplay component "${title}": pick the event that ends the session, or clear its closing line.`,
    );
  }
}

interface OrderedItem {
  id: string;
  type: string;
  scenarioId?: number | null;
}

/**
 * The nearest earlier spot of the same roleplay, in course order (sections by
 * order, items by order within their section). Null for the first spot.
 */
export function findEarlierSpot<T extends OrderedItem>(
  orderedItems: T[],
  currentItemId: string,
): T | null {
  const index = orderedItems.findIndex((i) => i.id === currentItemId);
  if (index <= 0) return null;
  const current = orderedItems[index];
  if (current.type !== TrackItemType.ROLEPLAY || !current.scenarioId)
    return null;
  for (let i = index - 1; i >= 0; i--) {
    const prev = orderedItems[i];
    if (
      prev.type === TrackItemType.ROLEPLAY &&
      prev.scenarioId === current.scenarioId
    ) {
      return prev;
    }
  }
  return null;
}

interface StateBand {
  scoreLower?: unknown;
  scoreUpper?: unknown;
}

/**
 * Where a continuing session starts: the beginning of the state the earlier
 * session ended in. States are matched the way ally-ai-learn matches them
 * (`_resolve_simulation_state_by_score`: lower inclusive, upper exclusive,
 * clamped to the first/last state). Never below 0: a session that ended in a
 * state below the usual starting one (a rupture) resumes at the usual start.
 * 0 when the roleplay has no states or the earlier session has no score.
 */
export function resumeScore(states: unknown, endScore: unknown): number {
  const score = Number(endScore);
  if (!Number.isFinite(score) || !Array.isArray(states)) return 0;
  const bands = (states as StateBand[])
    .map((s) => ({
      lower: Number(s?.scoreLower),
      upper: Number(s?.scoreUpper),
    }))
    .filter((b) => Number.isFinite(b.lower) && Number.isFinite(b.upper))
    .sort((a, b) => a.lower - b.lower);
  if (!bands.length) return 0;
  const band =
    bands.find((b) => score >= b.lower && score < b.upper) ??
    (score < bands[0].lower ? bands[0] : bands[bands.length - 1]);
  return Math.max(0, Math.round(band.lower));
}
