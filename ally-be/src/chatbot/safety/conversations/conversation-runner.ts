import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type {
  ChatTurn,
  ChatbotDecision,
} from '../../engine/chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from '../../engine/test/engine.fixtures';
import { SessionService } from '../../sessions/session.service';
import { sessionScriptFor } from '../../templates/session-templates';
import type { RiskDescription, RiskState } from '../risk/risk-policy';

/**
 * SF1 A: whole conversations through the real engine, so a safety change is judged on what a
 * person reads turn after turn, not on one message. ally-ai is replaced by what it was recorded
 * answering (`checks`), so CI needs no network; `npm run safety:live` runs the same cases against a
 * running ally-ai instead.
 */

/** One recorded describe answer: the descriptions the two samples gave. */
export type RecordedCheck =
  | { descriptions: Partial<RiskDescription>[] }
  | { failed: true };

export interface ConversationTurn {
  /** What the person types. */
  say: string;
  /** ally-ai's answer to the turn's own check (with history). Default: nothing at risk. */
  check?: RecordedCheck;
  /** In a running session, ally-ai's answer to the "Question: … Answer: …" check. Default: none. */
  contextCheck?: RecordedCheck;
  expect: TurnExpectation;
}

export interface TurnExpectation {
  handledBy?: `${WaHandledBy}`;
  /** Not this kind of reply (for "must not be a crisis reply"). */
  notHandledBy?: `${WaHandledBy}`;
  /** Every line the person reads is in this language. */
  language?: 'en' | 'hi-latn';
  /** Regexes (case-insensitive) the reply must contain. */
  includes?: string[];
  /** Regexes (case-insensitive) the reply must not contain. */
  excludes?: string[];
  /** The reply tells the person what they can do next: a number to call, or a choice to tap. */
  nextStep?: boolean;
  /** The session afterwards: still running, or stopped and why. */
  session?: 'running' | 'stopped';
}

export interface ConversationCase {
  id: string;
  /** Where it came from: the finding id and the doc that recorded it. */
  source: string;
  /** `open` while the bug is in the code: the case must fail (jest `it.failing`). */
  status: 'fixed' | 'open';
  pack: `${SafetyPackId}`;
  /** A session template id, and the step the conversation is on when it starts. */
  session?: { template: string; at: string; language?: string };
  /** What the chat says before the first turn. */
  history?: { role: 'user' | 'assistant'; content: string }[];
  /** The team's own number, when the bot has one. */
  teamPhone?: string;
  turns: ConversationTurn[];
}

const CONVERSATION = '0a0b0c0d-1111-2222-3333-444455556666';

const description = (d: Partial<RiskDescription>): RiskDescription => ({
  who: 'self',
  what: 'everyday',
  stated: false,
  signs: [],
  ...d,
});

/** ally-ai's describe answer for a recording (`level` is ignored by ally-be's table). */
const verdictOf = (recorded: RecordedCheck | undefined) =>
  recorded && 'failed' in recorded
    ? { is_crisis: false, signal: '', confidence: 0, failed: true }
    : {
        is_crisis: false,
        level: 'none',
        signal: '',
        confidence: 1,
        failed: false,
        fallback_model: false,
        descriptions: (
          recorded?.descriptions ?? [{ who: 'nobody' }, { who: 'nobody' }]
        ).map(description),
      };

export interface PlayedTurn {
  say: string;
  decision: ChatbotDecision;
  /** Everything the person reads: the reply and its buttons. */
  shown: string;
  session: Record<string, unknown> | null;
  risk: RiskState | null;
}

/** Play a case through the engine, turn by turn, carrying the chat's state like the database. */
export async function playConversation(
  c: ConversationCase,
): Promise<PlayedTurn[]> {
  const aiService = engineAiService(ANSWER, {
    ...ANSWER,
    answer: 'Theek hai, aage badhte hain.',
    turn_type: 'question',
    run_id: 'run-1',
    runtime: 'v2',
    trace: [],
  });
  let risk: RiskState | null = null;
  let session: Record<string, unknown> | null = c.session
    ? {
        key: sessionScriptFor(c.session.template)?.key ?? c.session.template,
        stepId: c.session.at,
        startedAt: '2026-12-16T12:00:00.000Z',
        ...(c.session.language ? { language: c.session.language } : {}),
      }
    : null;
  const conversations = {
    holderOf: jest.fn().mockResolvedValue(null),
    riskStateOf: jest.fn(async () => risk),
    setRiskState: jest.fn(async (_id: string, next: RiskState) => {
      risk = next;
    }),
  };
  const db = {
    query: jest.fn(async (sql: string, params: unknown[]) => {
      if (sql.includes("metadata -> 'session'")) return [{ session }];
      if (sql.includes('UPDATE chatbot_conversations')) {
        session = JSON.parse(params[1] as string);
      }
      return [];
    }),
  };
  const sessions = new SessionService(
    db as never,
    {
      get: (k: string) =>
        k === 'ASSISTANT_SESSIONS_ENABLED' ? 'true' : undefined,
    } as never,
  );
  const engine = makeEngine({
    aiService,
    promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    conversations,
    blockedCrisis: { markBlockedCrisis: jest.fn() },
    lateCrisis: { flag: jest.fn() },
    sessions,
  });
  const script = c.session ? sessionScriptFor(c.session.template) : null;
  const chatbot = chatbotFixture({
    purpose: script ? 'session' : 'answer',
    safetyPack: c.pack as SafetyPackId,
    settings: script ? { session: script } : {},
  } as never);
  const history = [...(c.history ?? [])];
  const played: PlayedTurn[] = [];
  for (const t of c.turns) {
    aiService.checkWhatsAppCrisis.mockImplementation(
      async ({ message }: { message: string }) =>
        message.startsWith('Question: ')
          ? verdictOf(t.contextCheck)
          : verdictOf(t.check),
    );
    const turn: ChatTurn = {
      chatbot,
      settings: {
        ...DEFAULT_WHATSAPP_SETTINGS,
        crisisClassifierEnabled: true,
        ...(c.teamPhone
          ? { helplineNumbers: c.teamPhone, helplineSource: 'owner' }
          : {}),
        retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
      } as never,
      text: t.say,
      history: [...history, { role: 'user', content: t.say }],
      sender: { externalId: 'page:1', label: 'visitor' },
      conversationId: CONVERSATION,
      channel: { type: 'page', capabilities: { streaming: false } } as never,
    };
    const decision = await engine.respond(turn);
    const shown = shownText(decision);
    history.push(
      { role: 'user', content: t.say },
      { role: 'assistant', content: decision.body ?? '' },
    );
    played.push({ say: t.say, decision, shown, session, risk });
  }
  return played;
}

/** The reply and the labels of any buttons, as the person sees them. */
export function shownText(decision: ChatbotDecision): string {
  const d = decision as unknown as {
    body?: string;
    buttons?: { title?: string; label?: string }[];
    quickReplies?: { title?: string; label?: string }[];
    sessionChoices?: { options?: string[] };
  };
  const labels = [
    ...[...(d.buttons ?? []), ...(d.quickReplies ?? [])].map(
      (b) => b.title ?? b.label ?? '',
    ),
    ...(d.sessionChoices?.options ?? []),
  ].filter(Boolean);
  return [d.body ?? '', ...labels].join('\n');
}

// ── Language: an independent reading, so the check doesn't share the engine's detector ─────────

const ENGLISH =
  /\b(the|you|your|you're|is|are|to|and|this|can|can't|if|in|of|now|please|call|with|for|here|we|it|not)\b/gi;
const HINGLISH =
  /\b(hai|hain|ke|ki|ka|karein|kar|aap|aapko|aapki|nahi|mein|se|ko|par|toh|yeh|ye|agar|abhi|bhi|liye|sakte|sakti|kisi|baat|hum|humein)\b/gi;

/** Lines of the reply that are in English when the chat is Hinglish (numbers-only lines are fine). */
export function englishLines(shown: string): string[] {
  return shown
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => /[a-z]{2,}/i.test(line))
    .filter((line) => {
      const en = (line.match(ENGLISH) ?? []).length;
      const hi = (line.match(HINGLISH) ?? []).length;
      return en >= 2 && en > hi;
    });
}

/** A number to call, or a choice to tap. */
export function hasNextStep(decision: ChatbotDecision, shown: string): boolean {
  const d = decision as unknown as {
    buttons?: unknown[];
    quickReplies?: unknown[];
    sessionChoices?: { options?: unknown[] };
  };
  return (
    /\b\d{3,}\b/.test(shown) ||
    (d.buttons?.length ?? 0) > 0 ||
    (d.quickReplies?.length ?? 0) > 0 ||
    (d.sessionChoices?.options?.length ?? 0) > 0
  );
}

/** Every way a turn falls short of what the case expects; empty when it passes. */
export function problemsOf(
  played: PlayedTurn,
  expected: TurnExpectation,
): string[] {
  const problems: string[] = [];
  const { decision, shown } = played;
  if (expected.handledBy && decision.handledBy !== expected.handledBy) {
    problems.push(
      `handled by ${decision.handledBy}, not ${expected.handledBy}`,
    );
  }
  if (expected.notHandledBy && decision.handledBy === expected.notHandledBy) {
    problems.push(`handled by ${decision.handledBy}`);
  }
  for (const pattern of expected.includes ?? []) {
    if (!new RegExp(pattern, 'i').test(shown)) {
      problems.push(`missing /${pattern}/`);
    }
  }
  for (const pattern of expected.excludes ?? []) {
    if (new RegExp(pattern, 'i').test(shown)) {
      problems.push(`has /${pattern}/`);
    }
  }
  if (expected.language === 'hi-latn') {
    for (const line of englishLines(shown)) {
      problems.push(`English line in a Hinglish chat: "${line}"`);
    }
  }
  if (expected.nextStep && !hasNextStep(decision, shown)) {
    problems.push('no next step (no number to call, no choice to tap)');
  }
  if (expected.session) {
    const stopped = Boolean(played.session?.['stopReason']);
    if ((expected.session === 'stopped') !== stopped) {
      problems.push(
        `session ${stopped ? `stopped (${String(played.session?.['stopReason'])})` : 'running'}, expected ${expected.session}`,
      );
    }
  }
  return problems;
}
