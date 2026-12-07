import type { ChatbotSettingsOverride } from '../type/chatbot.type';
import { CARE_TEAM_MAX_RETENTION_DAYS } from './care-team';

/**
 * MD1: what a care-team assistant keeps in `chatbots.settings.careTeam`.
 * - `clinicalLead`: from setup (T3). Their email is an alert recipient (D2).
 * - `procedure`: the supervisor and crisis procedure (T4), quoted after the client-risk line.
 * - `approval`: the clinical lead's approval of the documents (G1), with the documents it
 *   covered. Staff get answers only from those (D6); a document added later waits for the next.
 */
export interface CareTeamApproval {
  /** The clinical lead's name, as ticked. */
  name: string;
  /** When (ISO). */
  at: string;
  /** Who ticked it (a member of the assistant's team). */
  byUserId: number | null;
  documentIds: string[];
}

export interface CareTeamSettings {
  clinicalLead: { name: string; email: string | null } | null;
  procedure: string | null;
  approval: CareTeamApproval | null;
}

export function careTeamOf(settings: unknown): CareTeamSettings {
  const stored = (settings as { careTeam?: Partial<CareTeamSettings> } | null)
    ?.careTeam;
  const lead = stored?.clinicalLead;
  const approval = stored?.approval;
  return {
    clinicalLead:
      lead && typeof lead.name === 'string' && lead.name.trim()
        ? {
            name: lead.name.trim(),
            email: typeof lead.email === 'string' ? lead.email : null,
          }
        : null,
    procedure:
      typeof stored?.procedure === 'string' && stored.procedure.trim()
        ? stored.procedure.trim()
        : null,
    approval:
      approval &&
      typeof approval.name === 'string' &&
      Array.isArray(approval.documentIds)
        ? {
            name: approval.name,
            at: String(approval.at ?? ''),
            byUserId:
              typeof approval.byUserId === 'number' ? approval.byUserId : null,
            documentIds: approval.documentIds.filter(
              (id): id is string => typeof id === 'string',
            ),
          }
        : null,
  };
}

/**
 * The settings a care-team setup writes (template install): its own block, the clinical lead as
 * an alert recipient, adults only, memory off, 30 days at most. Never removes a recipient.
 */
export function careTeamSettings(
  settings: ChatbotSettingsOverride,
  answers: {
    clinicalLead: { name: string; email: string | null } | null;
    procedure: string | null;
  },
): Partial<ChatbotSettingsOverride> {
  const stored = settings as Record<string, unknown>;
  const policy = (stored.alertPolicy ?? {}) as {
    mode?: string;
    recipients?: string[];
  };
  const recipients = [
    ...new Set([
      ...(policy.recipients ?? []),
      ...(answers.clinicalLead?.email ? [answers.clinicalLead.email] : []),
    ]),
  ];
  const before = careTeamOf(settings);
  return {
    careTeam: {
      clinicalLead: answers.clinicalLead ?? before.clinicalLead,
      procedure: answers.procedure ?? before.procedure,
      approval: before.approval,
    },
    alertPolicy: {
      ...policy,
      mode: policy.mode === 'digest' ? 'digest' : 'immediate',
      ...(recipients.length ? { recipients } : {}),
    },
    audienceAge: 'adults',
    retentionDays: Math.min(
      typeof stored.retentionDays === 'number'
        ? stored.retentionDays
        : CARE_TEAM_MAX_RETENTION_DAYS,
      CARE_TEAM_MAX_RETENTION_DAYS,
    ),
    memory: {
      ...((stored.memory as Record<string, unknown> | undefined) ?? {}),
      on: false,
      notice: null,
    },
  } as unknown as Partial<ChatbotSettingsOverride>;
}

/** D6: the documents staff are answered from: those the clinical lead approved. */
export function approvedDocumentIds(
  settings: unknown,
  documentIds: string[],
): string[] {
  const approved = new Set(careTeamOf(settings).approval?.documentIds ?? []);
  return documentIds.filter((id) => approved.has(id));
}
