import { SafetyPackId } from '../enum/bot-draft.enum';
import type { BotDraft } from '../type/bot-draft.type';
import { packFor } from './safety-packs';
import { effectiveOwnerRules, packRulesOf } from './owner-rules';

/** Why a change was refused: it would remove or weaken a pack rule. */
export class SafetyLockedError extends Error {
  readonly code = 'safety_locked';
  constructor(readonly reason: string) {
    super(
      "That would turn off a safety rule, so I can't make that change. I can add a rule of your own instead.",
    );
  }
}

/** MD1 (P17): the care-team pack is never put on, or taken off, an assistant after its setup. */
export const CARE_TEAM_PACK_FIXED_MESSAGE =
  'Care team safety is set when a care team assistant is created and can’t be changed. Create a new assistant instead.';

export function changesCareTeamPack(
  from: string | null | undefined,
  to: string | null | undefined,
): boolean {
  return (
    (from ?? null) !== (to ?? null) &&
    (from === SafetyPackId.CARE_TEAM_INTERNAL ||
      to === SafetyPackId.CARE_TEAM_INTERNAL)
  );
}

/**
 * Refuse a draft change that weakens its safety pack. Adding is always fine: a stronger pack, more
 * of the owner's own rules, a longer disclaimer. Removing a pack's disclaimer, switching to a weaker
 * pack, or dropping the pack is not. (The pack's own rules aren't in the draft at all: the engine
 * adds them on every run, so nothing a draft says can remove them.)
 */
export function assertDraftKeepsPack(before: BotDraft, after: BotDraft): void {
  const was = packFor(before.safetyPackId);
  const now = packFor(after.safetyPackId);
  if (changesCareTeamPack(before.safetyPackId, after.safetyPackId)) {
    throw new SafetyLockedError('care_team_pack');
  }
  if (was && (!now || now.strength < was.strength)) {
    throw new SafetyLockedError('weaker_pack');
  }
  // GR1: the owner's rule changes may only be what the rule levels allow. The Safety rules route
  // writes them change by change; any other write must already be exactly that.
  if (after.packRules !== undefined) {
    const stored = packRulesOf(after.packRules);
    const allowed = effectiveOwnerRules(after.safetyPackId, stored);
    if (JSON.stringify(stored) !== JSON.stringify(allowed)) {
      throw new SafetyLockedError('pack_rule_locked');
    }
  }
  const pack = now ?? was;
  if (
    pack?.disclaimer &&
    !after.branding.disclaimer?.includes(pack.disclaimer)
  ) {
    throw new SafetyLockedError('disclaimer_removed');
  }
}

/** Settings a bot with a pack may never turn off. */
export function assertSettingsKeepPack(
  packId: SafetyPackId | string | null | undefined,
  next: { crisisClassifierEnabled?: boolean } | null | undefined,
): void {
  const pack = packFor(packId);
  if (!pack) return;
  if (
    pack.requiredSettings.crisisClassifierEnabled &&
    next?.crisisClassifierEnabled === false
  ) {
    throw new SafetyLockedError('crisis_classifier_off');
  }
}
