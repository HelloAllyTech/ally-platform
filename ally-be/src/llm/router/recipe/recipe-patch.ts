import { BadRequestException } from '@nestjs/common';
import { BUILDER_MODEL_ALLOWLIST } from '../openrouter-model';
import { parseRecipe } from './recipe.types';
import { helpersOf } from './recipe.types';
import type { BotLimits, PartAi, Recipe } from './recipe.types';
import { RecipeViewService } from './recipe-view.service';

/**
 * FX17 F3 (T16-1): an edit to a bot's parts names only what changes, and everything it doesn't
 * name stays exactly as it was. The part screen's Save and the copilot both go through
 * `patchRecipe`, so neither can write the whole recipe from a copy that missed another change
 * waiting in the working copy.
 *
 * A patch is `{ parts?: { <ref>: { model?, when?, steps? } | null }, bot?: { time_s?, steps? } | null }`.
 * A key given sets it, a key given as null takes it away (the bot's default again), a part or
 * `bot` given as null takes all of it away. Keys and parts not given are kept.
 */
export interface RecipePatch {
  parts?: Record<string, Partial<Record<keyof PartAi, unknown>> | null>;
  bot?: Partial<Record<keyof BotLimits, unknown>> | null;
  /** MESH5: the whole helpers list (the shelf's helper card); null takes them all away. */
  helpers?: string[] | null;
}

const PART_KEYS: readonly (keyof PartAi)[] = ['model', 'when', 'steps'];
const BOT_KEYS: readonly (keyof BotLimits)[] = ['time_s', 'steps'];

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);

const notAPatch = () =>
  new BadRequestException({
    errorCode: 'invalid_value',
    message:
      'Name only the parts to change: { parts: { "<part>": { model?, when?, steps? } } }.',
  });

/** One part's or the bot's keys with a patch applied (null takes a key away). */
function patched<K extends string>(
  before: Record<string, unknown> | undefined,
  change: Record<string, unknown>,
  keys: readonly K[],
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(before ?? {}) };
  for (const key of keys) {
    if (!(key in change)) continue;
    if (change[key] === null || change[key] === undefined) delete out[key];
    else out[key] = change[key];
  }
  return out;
}

/**
 * `current` (the working copy's staged parts and limits) with `patch` applied. The parts the patch
 * names are checked strictly (a safety part, or a model not on the bot's list, refuses the edit);
 * the parts it doesn't name are kept as stored, even one whose model has since left the list
 * (Apply's lenient merge drops that, as before).
 */
export function patchRecipe(
  current: unknown,
  patch: unknown,
  allowlist: readonly string[] = BUILDER_MODEL_ALLOWLIST,
): Pick<Recipe, 'parts' | 'bot' | 'helpers'> {
  if (!isRecord(patch)) throw notAPatch();
  if (
    patch.helpers !== undefined &&
    patch.helpers !== null &&
    !Array.isArray(patch.helpers)
  ) {
    throw notAPatch();
  }
  if (patch.parts !== undefined && !isRecord(patch.parts)) throw notAPatch();
  if (patch.bot !== undefined && patch.bot !== null && !isRecord(patch.bot)) {
    throw notAPatch();
  }
  // As stored, so an untouched part stays byte for byte; safety is never the builder's.
  const stored = parseRecipe(current);
  const kept = {
    parts: Object.fromEntries(
      Object.entries(stored.parts).filter(([ref]) => !ref.startsWith('safety')),
    ) as Record<string, PartAi>,
    bot: stored.bot,
  };
  const parts: Record<string, PartAi> = { ...kept.parts };
  const touched: Record<string, Record<string, unknown>> = {};
  for (const [ref, change] of Object.entries(
    (patch.parts ?? {}) as Record<string, unknown>,
  )) {
    if (change !== null && !isRecord(change)) throw notAPatch();
    if (ref.startsWith('safety')) {
      // The strict check refuses it with `safety_locked`.
      RecipeViewService.builderValue({ parts: { [ref]: {} } }, allowlist);
    }
    delete parts[ref];
    if (change === null) continue;
    const next = patched(
      kept.parts[ref] as Record<string, unknown> | undefined,
      change,
      PART_KEYS,
    );
    if (Object.keys(next).length) touched[ref] = next;
  }
  if (Object.keys(touched).length) {
    Object.assign(
      parts,
      RecipeViewService.builderValue({ parts: touched }, allowlist).parts,
    );
  }
  let bot: BotLimits | undefined = kept.bot;
  if (patch.bot === null) bot = undefined;
  else if (isRecord(patch.bot)) {
    const next = RecipeViewService.builderValue(
      {
        parts: {},
        bot: patched(
          kept.bot as Record<string, unknown> | undefined,
          patch.bot,
          BOT_KEYS,
        ),
      },
      allowlist,
    ).bot;
    bot = next && Object.keys(next).length ? next : undefined;
  }
  // MESH5: kept as stored unless the patch names the list.
  const helpers =
    patch.helpers === undefined
      ? (stored.helpers ?? [])
      : helpersOf(patch.helpers);
  return {
    parts,
    ...(bot ? { bot } : {}),
    ...(helpers.length ? { helpers } : {}),
  };
}

/**
 * The patch that turns `before` into `after` (both whole staged values): only the parts and limit
 * keys that differ. A whole value from an older caller becomes the patch it meant.
 */
export function recipePatchBetween(
  before: unknown,
  after: unknown,
  allowlist: readonly string[] = BUILDER_MODEL_ALLOWLIST,
): RecipePatch {
  const a = RecipeViewService.builderValue(before, allowlist, true);
  const b = RecipeViewService.builderValue(after, allowlist, true);
  const parts: NonNullable<RecipePatch['parts']> = {};
  for (const ref of new Set([
    ...Object.keys(a.parts),
    ...Object.keys(b.parts),
  ])) {
    const x = (a.parts[ref] ?? {}) as Record<string, unknown>;
    const y = b.parts[ref] as Record<string, unknown> | undefined;
    if (!y) {
      parts[ref] = null;
      continue;
    }
    const change: Record<string, unknown> = {};
    for (const key of PART_KEYS) {
      if (x[key] !== y[key]) change[key] = y[key] ?? null;
    }
    if (Object.keys(change).length) parts[ref] = change;
  }
  const out: RecipePatch = {};
  if (Object.keys(parts).length) out.parts = parts;
  const xb = (a.bot ?? {}) as Record<string, unknown>;
  const yb = (b.bot ?? {}) as Record<string, unknown>;
  const bot: Record<string, unknown> = {};
  for (const key of BOT_KEYS) {
    if (xb[key] !== yb[key]) bot[key] = yb[key] ?? null;
  }
  if (Object.keys(bot).length) out.bot = bot;
  const ha = a.helpers ?? [];
  const hb = b.helpers ?? [];
  if (ha.join() !== hb.join()) out.helpers = hb.length ? hb : null;
  return out;
}
