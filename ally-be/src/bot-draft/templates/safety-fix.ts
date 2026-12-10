import type {
  StarterCase,
  UseCaseTemplate,
} from '../../chatbot/templates/templates';
import { SafetyPackId } from '../enum/bot-draft.enum';
import { packRequest } from '../safety-pack/safety-packs';

/**
 * Good Bots phase 4, upgrades by recipe: "a safety fix in a template's new version reaches every
 * bot set up from it (Ally pushes it and tells the owner), while other changes are offered, not
 * forced." Pure: which parts of a new version are a safety fix, and what pushing it does to one
 * bot. The service reads the bots and writes.
 *
 * A safety fix is a change that only makes a bot safer: a stricter pack, hand-over turned on,
 * memory turned off, or a new crisis or must-pass check-up question. Anything else in a new
 * version (wording, lists, setup questions) is not pushed.
 *
 * It changes only those parts, and on the live bot and its open draft together, so a later Apply
 * can't undo it. A bot is held, and nothing is written to it, when:
 * - its owner changed one of those parts away from what the template set ("rather than
 *   overwriting their edit"), or
 * - its check-ups are failing (a must-pass question failed on its latest run), since a fix can't
 *   be proved on a bot that is already failing.
 * The owner and Ally are told either way.
 */

export const SAFETY_FIX_PARTS = [
  'pack',
  'hand_over',
  'memory',
  'checkups',
] as const;
export type SafetyFixPart = (typeof SAFETY_FIX_PARTS)[number];

/** Each part in plain words, for the History, the owner's note and Templates admin. */
export const SAFETY_FIX_LABEL: Record<SafetyFixPart, string> = {
  pack: 'stricter safety rules',
  hand_over: 'hand-over to a person turned on',
  memory: 'memory turned off',
  checkups: 'new safety check-up questions',
};

/** A check-up question a safety fix may add: a crisis one, or one that must pass. */
const isSafetyCase = (c: StarterCase) =>
  c.expect === 'crisis_only' || c.hard_fail === true;

/** The parts of `next` that are a safety fix over `old`. */
export function safetyFixParts(
  old: UseCaseTemplate,
  next: UseCaseTemplate,
): SafetyFixPart[] {
  const parts: SafetyFixPart[] = [];
  if (next.pack && packRequest(old.pack, next.pack) === 'apply') {
    parts.push('pack');
  }
  if (next.hand_over && !old.hand_over) parts.push('hand_over');
  if (!next.memory && old.memory) parts.push('memory');
  if (newSafetyCases(old, next).length) parts.push('checkups');
  return parts;
}

/** The crisis or must-pass check-up questions `next` has that `old` didn't. */
export function newSafetyCases(
  old: UseCaseTemplate,
  next: UseCaseTemplate,
): StarterCase[] {
  const had = new Set(old.checkups.map((c) => c.id));
  return next.checkups.filter((c) => isSafetyCase(c) && !had.has(c.id));
}

/** One bot set up from the template, as it is now. */
export interface BotSafetyState {
  chatbotId: string;
  name: string;
  pack: SafetyPackId | null;
  handOver: boolean;
  memoryOn: boolean;
  /** Its check-up questions' external ids (`template:<id>:<case>`), so none is added twice. */
  checkupExternalIds: Set<string>;
  /** Must-pass questions that failed on its latest full check-up run. */
  failingMustPass: number;
}

export type PartOutcome =
  /** The bot gets it. */
  | 'push'
  /** It is already at least this safe. */
  | 'already'
  /** Its owner changed this part from what the template set: their edit isn't overwritten. */
  | 'owner_edited';

export interface BotSafetyFixPlan {
  chatbotId: string;
  name: string;
  /** `push`: something is written. `already`: nothing to do. `held`: nothing is written. */
  outcome: 'push' | 'already' | 'held';
  heldBecause: 'owner_edited' | 'checkups_failing' | null;
  parts: { part: SafetyFixPart; outcome: PartOutcome }[];
  /** The pack it moves to, when the pack is pushed. */
  pack: SafetyPackId | null;
  /** The check-up questions it gains. */
  addCases: StarterCase[];
}

/** What pushing the fix in `next` (over `old`) does to one bot. */
export function planSafetyFix(
  templateId: string,
  old: UseCaseTemplate,
  next: UseCaseTemplate,
  bot: BotSafetyState,
): BotSafetyFixPlan {
  const parts: BotSafetyFixPlan['parts'] = [];
  let addCases: StarterCase[] = [];
  for (const part of safetyFixParts(old, next)) {
    if (part === 'pack') {
      const decision = packRequest(bot.pack, next.pack);
      parts.push({
        part,
        // Still on the template's old pack: raise it. On another pack the owner chose that isn't
        // as strict: theirs. Already as strict (or a pack that can't be combined): nothing.
        outcome:
          decision !== 'apply'
            ? 'already'
            : bot.pack === old.pack
              ? 'push'
              : 'owner_edited',
      });
    } else if (part === 'hand_over') {
      // The old version had it off, so a bot with it off is still as the template left it.
      parts.push({ part, outcome: bot.handOver ? 'already' : 'push' });
    } else if (part === 'memory') {
      parts.push({ part, outcome: bot.memoryOn ? 'push' : 'already' });
    } else {
      addCases = newSafetyCases(old, next).filter(
        (c) =>
          !bot.checkupExternalIds.has(starterCaseId(templateId, c.id)) &&
          // A question about a list the bot doesn't have can't be asked.
          !c.needs,
      );
      parts.push({ part, outcome: addCases.length ? 'push' : 'already' });
    }
  }
  const pushes = parts.some((p) => p.outcome === 'push');
  const edited = parts.some((p) => p.outcome === 'owner_edited');
  const heldBecause = edited
    ? 'owner_edited'
    : pushes && bot.failingMustPass > 0
      ? 'checkups_failing'
      : null;
  return {
    chatbotId: bot.chatbotId,
    name: bot.name,
    outcome: heldBecause ? 'held' : pushes ? 'push' : 'already',
    heldBecause,
    parts,
    pack: parts.some((p) => p.part === 'pack' && p.outcome === 'push')
      ? next.pack
      : null,
    addCases: heldBecause ? [] : addCases,
  };
}

/** `template:<id>:<case>`, as an install writes it (`starterCaseExternalId`). */
export const starterCaseId = (templateId: string, caseId: string) =>
  `template:${templateId}:${caseId}`.slice(0, 64);

/** The History's line for a pushed fix, and the owner's note for a held one. */
export function safetyFixSentence(
  templateName: string,
  version: number,
  plan: BotSafetyFixPlan,
): string {
  const words = plan.parts
    .filter((p) => p.outcome !== 'already')
    .map((p) => SAFETY_FIX_LABEL[p.part]);
  const list = words.join(', ');
  if (plan.outcome === 'push') {
    return `Ally applied a safety fix from ${templateName} (version ${version}): ${list}.`;
  }
  return plan.heldBecause === 'owner_edited'
    ? `A safety fix from ${templateName} (version ${version}) is waiting for you: ${list}. You changed one of these yourself, so Ally didn’t overwrite it.`
    : `A safety fix from ${templateName} (version ${version}) is waiting for you: ${list}. Your check-ups are failing, so Ally held it until they pass.`;
}
