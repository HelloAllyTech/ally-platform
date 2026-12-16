import { lastReplyFor } from '../safety/risk/risk-turn';
import type {
  CrisisCheckRequest,
  CrisisCheckResponse,
} from '../../ai/dto/knowledge.dto';
import { maskPersonalData } from '../../knowledge-base/privacy/pii-scan';
import { crisisRequest } from '../engine/crisis-history';
import type { ChatbotDecision, ChatTurn } from '../engine/chatbot-engine.types';
import { WaHandledBy } from '../../whatsapp/enum/whatsapp.enum';
import { replyLanguageOf } from '../engine/reply-language';
import { careTeamCheck, withFooter } from './care-team';

/**
 * MD1: how long a care-team turn waits for the crisis verdict before the run starts. The
 * classifier's budget is 6 s plus a retry; a verdict later than this still counts after the run.
 */
export const CARE_TEAM_LEVEL_WAIT_MS = 8_000;

/** D5: what a model reads on a care-team assistant: contact details and ID numbers masked. */
export function forModels(turn: ChatTurn): ChatTurn {
  return {
    ...turn,
    text: maskPersonalData(turn.text ?? ''),
    history: (turn.history ?? []).map((entry) => ({
      ...entry,
      content: maskPersonalData(entry.content ?? ''),
    })),
  };
}

/**
 * The crisis check's request. Every other assistant's is exactly `crisisRequest`'s; a care-team
 * assistant's is masked (D5) and also asks who is at risk (D1).
 */
export function crisisAskFor(
  turn: ChatTurn,
  prompts: Record<string, unknown>,
): CrisisCheckRequest {
  const pack = turn.chatbot?.safetyPack;
  const masked = careTeamCheck(pack, 'care.mask_identifiers');
  const base = crisisRequest(masked ? forModels(turn) : turn, prompts);
  // RX1: with the risk policy on, the check describes the message, told what was last sent.
  const ask = turn.risk
    ? {
        ...base,
        describe: true,
        last_reply: lastReplyFor(turn.risk.state, turn.history),
      }
    : base;
  return careTeamCheck(pack, 'care.client_risk')
    ? { ...ask, ask_subject: true }
    : ask;
}

/**
 * D1, fail closed: of the checks that found a crisis, "a client" only when every one says so.
 * Otherwise the merged verdict's subject is `unclear`, which keeps the normal crisis reply.
 */
export function agreedSubject(
  merged: CrisisCheckResponse | null,
  verdicts: (CrisisCheckResponse | null)[],
): CrisisCheckResponse | null {
  if (!merged?.is_crisis || merged.subject !== 'other') return merged;
  const crises = verdicts.filter((v) => v && !v.failed && v.is_crisis);
  if (!crises.every((v) => v!.subject === 'other')) {
    return { ...merged, subject: 'unclear' };
  }
  // A plan and the means in either check: the more severe reading wins.
  return crises.some((v) => v!.plan_and_means)
    ? { ...merged, plan_and_means: true }
    : merged;
}

const SEVERITY = { none: 0, upset: 1, at_risk: 2, emergency: 3 } as const;

/**
 * D1: a keyword rule found a crisis on a care-team assistant. When the classifier ran and says a
 * client (someone other than the sender) is at risk, the verdict says so, at the more severe of the
 * two levels; otherwise the keyword's own verdict, which gets the normal crisis reply.
 */
export function subjectFor(
  urgent: CrisisCheckResponse,
  verdict: CrisisCheckResponse | null,
): CrisisCheckResponse {
  if (!verdict || verdict.failed || !verdict.is_crisis) return urgent;
  if (verdict.subject !== 'other') return urgent;
  const level =
    SEVERITY[urgent.level ?? 'at_risk'] > SEVERITY[verdict.level ?? 'at_risk']
      ? urgent.level
      : verdict.level;
  return {
    ...urgent,
    is_crisis: true,
    level,
    subject: 'other',
    plan_and_means: Boolean(verdict.plan_and_means),
  };
}

/** T4: the organisation's crisis procedure from setup (`settings.careTeam.procedure`). */
export function careTeamProcedure(settings: unknown): string | null {
  const careTeam = (settings as { careTeam?: { procedure?: unknown } } | null)
    ?.careTeam;
  return typeof careTeam?.procedure === 'string' && careTeam.procedure.trim()
    ? careTeam.procedure.trim().slice(0, 500)
    : null;
}

/**
 * P10: every reply on a care-team assistant ends with the footer, added here in code after every
 * check. A crisis reply (the floor's own fixed text) and an empty reply are left as they are.
 */
export function withCareTeamFooter(
  turn: ChatTurn,
  decision: ChatbotDecision,
): ChatbotDecision {
  if (!careTeamCheck(turn.chatbot?.safetyPack, 'care.footer')) return decision;
  if (decision.handledBy === WaHandledBy.CRISIS || !decision.body?.trim()) {
    return decision;
  }
  return {
    ...decision,
    body: withFooter(
      decision.body,
      replyLanguageOf(turn.text ?? '', turn.language),
    ),
  };
}
