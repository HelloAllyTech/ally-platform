import { ForbiddenException } from '@nestjs/common';
import { BotPageAccess } from '../enum/bot-page.enum';
import { careTeamCheck } from './care-team';

/**
 * MD1 (P1–P4): a care-team assistant is for its organisation's own staff. Its bot page is
 * organisation-only, it is never public, it has no website bubble, no custom domain and no
 * WhatsApp number. Enforced in ally-be's services (and in `liveness` for anything saved another
 * way), not only by hiding the controls. Texts are `TEXTS-MD1.md`.
 */
export const CARE_TEAM_ACCESS_COPY = {
  organisationOnly:
    'A care team assistant is open only to staff of your organisation, so this can’t be changed.',
  noWhatsApp:
    'A care team assistant is for your staff only, so it can’t have a WhatsApp number.',
  noDomain:
    'A care team assistant is for your staff only, so it can’t have its own web address.',
} as const;

type Refusal = keyof typeof CARE_TEAM_ACCESS_COPY;

export function careTeamRefusal(reason: Refusal): ForbiddenException {
  return new ForbiddenException({
    errorCode: `care_team_${reason === 'organisationOnly' ? 'organisation_only' : reason === 'noWhatsApp' ? 'no_whatsapp' : 'no_domain'}`,
    message: CARE_TEAM_ACCESS_COPY[reason],
  });
}

/** P1/P2: the only page access a care-team assistant may have. */
export function assertCareTeamPageAccess(
  pack: string | null | undefined,
  access: BotPageAccess | string | null | undefined,
): void {
  if (
    careTeamCheck(pack, 'care.internal_only') &&
    access !== BotPageAccess.ORGANISATION
  ) {
    throw careTeamRefusal('organisationOnly');
  }
}

/** P4: a care-team assistant never gets a WhatsApp number (D3). */
export function assertCareTeamNoWhatsApp(
  pack: string | null | undefined,
): void {
  if (careTeamCheck(pack, 'care.internal_only'))
    throw careTeamRefusal('noWhatsApp');
}

/** P2: nor its own web address. */
export function assertCareTeamNoDomain(pack: string | null | undefined): void {
  if (careTeamCheck(pack, 'care.internal_only'))
    throw careTeamRefusal('noDomain');
}
