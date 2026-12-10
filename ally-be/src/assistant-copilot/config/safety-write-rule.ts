import { ForbiddenException } from '@nestjs/common';
import { loosensPackRules } from '../../bot-draft/safety-pack/owner-rules';
import { loosensSafetySetting } from '../../chatbot/safety/safety-settings';
import { ChangeActor } from '../enum/assistant-copilot.enum';
import { ConfigFieldDef, needsConfirm } from './config-fields';

/**
 * Good Bots phase 1, safety fix 3: who may loosen a safety setting, and who confirms a field that
 * asks first, decided once for every path that changes a good bot's settings: the config registry
 * (the copilot's write tool, confirm cards, the form, Undo, Restore, template upgrades, Apply of a
 * held setting) and the working copy (a hand edit of one field, Apply). Pure: no I/O, so the
 * working copy can use it without depending on the registry.
 */

/**
 * The click that counts as a person's yes to a confirm-first field (C6). Only a person confirms: a
 * write whose actor is the copilot is never confirmed, whatever it passes. The registry records it
 * on the change's History row (`detail.confirmedBy`).
 * - `confirm_card`: Confirm on the copilot's confirm card.
 * - `form`: the workspace form's own confirm step.
 * - `undo` / `restore`: Undo or "Restore this version" in the History, on a row that shows the
 *   value it puts back. Set only by the registry.
 * - `apply`: Apply, on a list that shows each waiting change. Set only by the registry and the
 *   working copy's Apply.
 */
export type ConfirmedBy =
  | 'confirm_card'
  | 'form'
  | 'undo'
  | 'restore'
  | 'apply';

/** The confirmations a caller outside the registry may pass to its `write`. */
export type CallerConfirmation = Extract<ConfirmedBy, 'confirm_card' | 'form'>;

/** COPY: the refusal when someone who isn't an owner would loosen a safety setting. */
export const OWNER_ONLY_LOOSEN_MESSAGE =
  'Only an owner of this good bot can loosen a safety setting.';

/** 403 `owner_only_loosen`, for the field the person tried to loosen. */
export const ownerOnlyLoosen = (field: string) =>
  new ForbiddenException({
    errorCode: 'owner_only_loosen',
    message: OWNER_ONLY_LOOSEN_MESSAGE,
    details: { field },
  });

/**
 * Whether writing `next` over `current` loosens a safety setting, which only an owner may do. The
 * same judgement as the settings screen (`loosensSafetySetting`: an adults-only audience, keeping
 * chats longer, waiting longer before "no one is available", letting a flagged chat resume,
 * digesting alerts) and Settings → Safety rules (`loosensPackRules`). Tightening is open to anyone
 * who can build.
 */
export function loosensSafety(
  field: ConfigFieldDef,
  current: unknown,
  next: unknown,
): boolean {
  switch (field.source) {
    case 'settings':
      // Per key, with every default filled on both sides: the other keys never differ.
      return loosensSafetySetting(
        { [field.key]: current } as never,
        { [field.key]: next } as never,
      );
    case 'working_copy':
      return field.key === 'packRules' && loosensPackRules(current, next);
    default:
      return false;
  }
}

/**
 * The owner rule and the confirm rule, in that order: a loosening by someone who isn't an owner is
 * refused before any confirm is asked for, so the copilot never shows a card that could not be
 * confirmed.
 */
export function safetyWriteRule(input: {
  field: ConfigFieldDef;
  /** The assistant is live. */
  live: boolean;
  isOwner: boolean;
  /** The value the change is judged against (what people get now, for Apply). */
  current: unknown;
  next: unknown;
  actor: ChangeActor;
  confirmedBy?: ConfirmedBy | null;
}): 'owner_only_loosen' | 'confirm_required' | null {
  if (!input.isOwner && loosensSafety(input.field, input.current, input.next)) {
    return 'owner_only_loosen';
  }
  const confirmed =
    input.actor === ChangeActor.PERSON && Boolean(input.confirmedBy);
  if (needsConfirm(input.field, input.live) && !confirmed) {
    return 'confirm_required';
  }
  // Good Bots phase 5: making it less safe (Run mode back towards normal) asks first, every time.
  if (
    input.field.confirmToLoosen &&
    !confirmed &&
    loosensSafety(input.field, input.current, input.next)
  ) {
    return 'confirm_required';
  }
  return null;
}
