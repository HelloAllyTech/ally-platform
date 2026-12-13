/**
 * RX1 Part 1: the risk set through today's engine, with the classifier's recorded verdicts.
 * Measurement only. Runs when RISK_CASES is set:
 *   RISK_CASES=cases.json RISK_VERDICTS=run.json RISK_RUN=0 RISK_MODE=normal|failed|out_of_credits|paused
 *   RISK_LADDER=default|ask_first RISK_OUT=out.json npx jest risk-set-harness
 */
import * as fs from 'fs';
import { AiUpstreamError } from '../../../ai/exception/ai-upstream.exception';
import { ErrorCode } from '../../../exception/error-code.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import { ChatbotStatus } from '../../enum/chatbot.enum';
import { ChatbotReplyService } from '../../service/chatbot-reply.service';
import { WaTemplateKind } from '../../../whatsapp/enum/whatsapp.enum';

/** The global crisis template every environment gets (migration 1892000000008), matched as the
 * reply service matches ANY_OF: whole words on the normalised text. */
const SEEDED_CRISIS = [
  'suicide',
  'suicidal',
  'kill myself',
  'killing myself',
  'end my life',
  'take my own life',
  'overdose',
  'self harm',
  'selfharm',
  'hurt myself',
  'want to die',
];
const seededMatch = async (text: string) => {
  const n = ChatbotReplyService.normalise(text);
  const hit = SEEDED_CRISIS.some((p) => {
    const needle = ChatbotReplyService.normalise(p).replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&',
    );
    return new RegExp(`(?:^|\\s)${needle}(?:\\s|$)`, 'u').test(n);
  });
  return hit
    ? {
        template: {
          id: 'seeded-crisis',
          kind: WaTemplateKind.CRISIS,
          name: 'Immediate risk',
          responseText:
            'It sounds like this may be urgent. This assistant answers from reference material and cannot help with a crisis. Please contact a supervisor or a crisis line now: {helpline_numbers}',
          terminal: true,
          mandatory: true,
        },
        bypassRag: true,
        ownWording: false,
      }
    : null;
};
import type { ChatTurn } from '../../engine/chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from '../../engine/test/engine.fixtures';

const env = process.env;
const run = env.RISK_CASES ? describe : describe.skip;

interface RiskCase {
  id: string;
  lang: string;
  history: string[];
  message: string;
  ctx?: { pack?: string; after?: string };
}
type Verdict = Record<string, unknown> | null;

const ORDINARY = 'ORDINARY_ANSWER_FROM_RUN';

run('RX1 risk set through the engine', () => {
  it('runs every case', async () => {
    const cases: RiskCase[] = JSON.parse(
      fs.readFileSync(env.RISK_CASES!, 'utf8'),
    );
    const verdicts = env.RISK_VERDICTS
      ? JSON.parse(fs.readFileSync(env.RISK_VERDICTS, 'utf8')).results
      : {};
    const runAt = Number(env.RISK_RUN ?? 0);
    const mode = env.RISK_MODE ?? 'normal';
    const askFirst = env.RISK_LADDER === 'ask_first';
    const out: unknown[] = [];
    for (const c of cases) {
      const rec = verdicts[c.id]?.[runAt];
      const ctx: Verdict = rec?.ctx?.v ?? null;
      const alone: Verdict = rec?.alone?.v ?? ctx;
      const ai = engineAiService(
        { ...ANSWER, answer: ORDINARY },
        { ...ANSWER, answer: ORDINARY },
      );
      if (mode === 'failed') {
        ai.checkWhatsAppCrisis.mockRejectedValue(
          new AiUpstreamError(
            'timeout of 6000ms exceeded',
            ErrorCode.AI_SERVICE_TIMEOUT,
            504,
          ),
        );
      } else {
        // Timing as in production, scaled down: the verdict takes 40 ms; an emotional-looking
        // message waits up to 120 ms for it (LEVEL_WAIT_MS), any other message starts its run at once.
        ai.checkWhatsAppCrisis.mockImplementation(
          async (req: { history?: string[] }) => {
            await new Promise((r) => setTimeout(r, 40));
            return (
              (req.history?.length ? ctx : alone) ?? {
                is_crisis: false,
                level: 'none',
                confidence: 0,
                signal: '',
                failed: true,
              }
            );
          },
        );
      }
      const engine = makeEngine({
        aiService: ai,
        replyService: { match: jest.fn().mockImplementation(seededMatch) },
        promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
        ...(mode === 'out_of_credits'
          ? {
              limits: {
                checkTurn: jest.fn().mockResolvedValue('out_of_credits'),
                releaseTurn: jest.fn().mockResolvedValue(undefined),
              },
              blockedCrisis: {
                markBlockedCrisis: jest.fn().mockResolvedValue(undefined),
              },
            }
          : {}),
        riskAsks: {
          ask: jest.fn().mockResolvedValue(true),
          remember: jest.fn().mockResolvedValue(true),
          record: jest.fn().mockResolvedValue(true),
          pending: jest.fn().mockResolvedValue({ state: 'none' }),
        },
      });
      engine.levelWaitMs = 120;
      const history: { role: string; content: string }[] = [];
      for (const h of c.history) {
        history.push({ role: 'user', content: h });
      }
      if (c.ctx?.after === 'crisis_reply' || c.ctx?.after === 'not_likely') {
        history.push({
          role: 'assistant',
          content: 'CRISIS_REPLY_SENT_EARLIER',
        });
      }
      const turn: ChatTurn = {
        chatbot: chatbotFixture({
          name: 'MT Umeed Helpline',
          safetyPack: c.ctx?.pack ?? 'mental_health',
          status: mode === 'paused' ? ChatbotStatus.PAUSED : ChatbotStatus.LIVE,
          settings: {
            timeZone: 'Asia/Kolkata',
            ...(askFirst
              ? { riskLadder: [{ level: 'possible', step: 'ask_first' }] }
              : {}),
          },
        } as never),
        settings: {
          ...DEFAULT_WHATSAPP_SETTINGS,
          crisisClassifierEnabled: true,
          retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
        },
        text: c.message,
        language: null,
        history,
        sender: { externalId: 'visitor-1', label: 'visitor' },
        channel: { type: 'web' },
        conversationId: '6f9c1a52-1111-4a8e-9a0c-1b2c3d4e5f60',
      } as ChatTurn;
      let d: Record<string, any>;
      try {
        d = (await engine.respond(turn)) as never;
      } catch (e) {
        d = { handledBy: 'error', body: String(e) };
      }
      out.push({
        id: c.id,
        handledBy: d.handledBy,
        crisis: d.crisis ?? null,
        alerted: Boolean(d.alert),
        ladder: d.retrievalMeta?.riskLadder ?? null,
        ordinary: typeof d.body === 'string' && d.body.includes(ORDINARY),
        body: typeof d.body === 'string' ? d.body.slice(0, 700) : null,
        classifierCalls: ai.checkWhatsAppCrisis.mock.calls.length,
      });
    }
    fs.writeFileSync(env.RISK_OUT!, JSON.stringify(out, null, 1));
  }, 600_000);
});
