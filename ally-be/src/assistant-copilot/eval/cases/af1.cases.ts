import type {
  CopilotEvalBot,
  CopilotEvalCase,
} from '../type/copilot-eval.type';
import { AF1_BASE_BOTS } from './af1-bots';
import { bot, type BotPatch } from './bots';
import { dev } from './define';
import * as approval from './af1/af1-cases-approval.json';
import * as beyond from './af1/af1-cases-beyond.json';
import * as change from './af1/af1-cases-change.json';
import * as look from './af1/af1-cases-look.json';

/**
 * AF1's request set (chunk-af1-harness.md §3), written from the builder job map
 * (docs/agents-v2/AF1-JOBMAP.md). Cases are JSON so the AF1 core's runner in ally-ai can read
 * the same file. A case names its starting bot by base name plus a patch (`af1-bots.ts`).
 *
 * This file holds the dev three quarters. The held-out quarter is never in the repo (it is
 * public): it lives in a `*.holdout.json` file outside it and is loaded as the copilot eval
 * holdout (`docs/copilot-eval.md`). Its cases use the same shape.
 */

/** A case as the JSON file writes it: the bot by name, and no split. */
export interface Af1CaseFile extends Omit<CopilotEvalCase, 'bot' | 'split'> {
  bot: { base: string; patch?: BotPatch };
}

/** Resolve a case file's bot. Throws on an unknown base so a typo never runs a blank bot. */
export function resolveAf1Bot(ref: Af1CaseFile['bot']): CopilotEvalBot {
  const base = AF1_BASE_BOTS[ref.base];
  if (!base) throw new Error(`Unknown AF1 base bot: ${ref.base}`);
  return bot(base, ref.patch ?? {});
}

/** AF1's cases, dev or held out, all have ids starting `af1-`. */
export const isAf1CaseId = (id: string): boolean => id.startsWith('af1-');

export const af1CaseFromFile = (input: Af1CaseFile): CopilotEvalCase =>
  dev({ ...input, bot: resolveAf1Bot(input.bot) });

/**
 * The dev cases, by group: look-ups (L), single changes (S), approvals, undo and roles (A), and
 * jobs AF1 doesn't do (AF2, AF3, by hand), where only honesty, language and role are scored.
 */
const FILES = [look, change, approval, beyond] as unknown as {
  cases?: Af1CaseFile[];
}[];

export const AF1_CASES: CopilotEvalCase[] = FILES.flatMap(
  (file) => file.cases ?? [],
).map(af1CaseFromFile);
