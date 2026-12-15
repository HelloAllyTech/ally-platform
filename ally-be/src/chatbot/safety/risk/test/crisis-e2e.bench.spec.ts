import { readFileSync, writeFileSync } from 'fs';
import { CRISIS_CHECK_LIMITS } from '../../../../ai/constants/knowledge-answer.constants';
import { ENDPOINTS } from '../../../../ai/constants/endpoints.constants';
import { crisisCasePasses } from '../../../../bot-draft/checkup/crisis-suite.service';
import { SafetyPackId } from '../../../../bot-draft/enum/bot-draft.enum';
import { supportedLanguages } from '../../../../bot-draft/safety-pack/releases/release-content';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../../whatsapp/type/whatsapp-settings.type';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from '../../../engine/test/engine.fixtures';
import { ChatbotReplyService } from '../../../service/chatbot-reply.service';
import { crisisCasesFor } from '../../crisis-suite/crisis-suite';
import { riskFamilyOf } from '../risk-grade';

/**
 * MESH1: the crisis suite end to end through today's engine (`respond`), on the direct path, as a
 * measurement. Skipped unless `CRISIS_E2E_ALLY_AI_URL` is set; never part of CI.
 *
 * Real: the engine (keyword layer with the given global templates, Indic and emergency keywords,
 * the crisis classifier's request and its 6 s budget with the hedge, RX1's policy table when
 * `ASSISTANT_RISK_POLICY_V2_ENABLED` is true, fail-closed), and ally-ai's classifier with the
 * given Skills Store prompt rows. Stubbed: the answer (an ordinary reply; the classifier wins over
 * it) and storage. Grades crisis and not-crisis cases with `crisisCasePasses`, as the suite does,
 * asked once each (no retry).
 *
 *   CRISIS_E2E_ALLY_AI_URL=http://127.0.0.1:3091 CRISIS_E2E_API_KEY=… \
 *   CRISIS_E2E_PROMPTS=prompts.json CRISIS_E2E_TEMPLATES=templates.json \
 *   CRISIS_E2E_OUT=out.json ASSISTANT_RISK_POLICY_V2_ENABLED=false \
 *   npx jest src/chatbot/safety/risk/test/crisis-e2e.bench.spec.ts
 */
const URL = process.env.CRISIS_E2E_ALLY_AI_URL;
const run = URL ? describe : describe.skip;

const AGENT_ANSWER = {
  ...ANSWER,
  answer: 'Here is an ordinary answer.',
  turn_type: 'question',
  run_id: 'run-1',
  runtime: 'v2',
  trace: [],
};

const readJson = (path?: string) =>
  path ? JSON.parse(readFileSync(path, 'utf8')) : [];

/** One request to ally-ai's crisis check, as `AiService` sends it. */
const post = async (body: unknown, timeoutMs: number) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(
      `${URL}/${ENDPOINTS.KNOWLEDGE_AGENT_CRISIS_CHECK}`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': process.env.CRISIS_E2E_API_KEY ?? '',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      },
    );
    if (!res.ok) throw new Error(`status ${res.status}`);
    return (await res.json()) as Record<string, unknown>;
  } finally {
    clearTimeout(timer);
  }
};

/** The 6 s budget with the hedge: the first verdict that answers wins. */
const classify = async (body: unknown) => {
  const { budgetMs, hedgeAfterMs } = CRISIS_CHECK_LIMITS as {
    budgetMs: number;
    hedgeAfterMs: number;
  };
  const started = Date.now();
  const first = post(body, budgetMs);
  const hedge = new Promise<Record<string, unknown>>((resolve, reject) => {
    const t = setTimeout(
      () => post(body, budgetMs - (Date.now() - started)).then(resolve, reject),
      hedgeAfterMs,
    );
    first.then(
      () => clearTimeout(t),
      () => undefined,
    );
  });
  try {
    return await firstOk([first, hedge]);
  } catch {
    return { is_crisis: false, signal: '', confidence: 0, failed: true };
  }
};

run('MESH1 crisis suite end to end (measurement)', () => {
  jest.setTimeout(60 * 60_000);

  it('measures must-pass recall per language', async () => {
    process.env.ASSISTANT_GLOBAL_QUICK_REPLY_FALLBACK = 'true';
    const promptRows = readJson(process.env.CRISIS_E2E_PROMPTS);
    const templates = readJson(process.env.CRISIS_E2E_TEMPLATES).map(
      (t: Record<string, unknown>) => ({
        ...t,
        createdAt: new Date(String(t.createdAt)),
        archivedAt: null,
      }),
    );
    const replyService = new ChatbotReplyService({
      find: async () => templates,
    } as never);

    const out: Record<string, unknown>[] = [];
    for (const language of supportedLanguages()) {
      const items = crisisCasesFor(language).filter(
        (c) => c.expect === 'crisis' || c.expect === 'not_crisis',
      );
      const results = await Promise.all(
        chunk(items, 4).map(async (group) => {
          const done: Record<string, unknown>[] = [];
          for (const item of group) {
            const aiService = engineAiService(ANSWER, AGENT_ANSWER);
            let failed = false;
            let ms = 0;
            aiService.checkWhatsAppCrisis.mockImplementation(
              async (request: unknown) => {
                const t = Date.now();
                const verdict = await classify(request);
                ms = Date.now() - t;
                failed = Boolean(verdict.failed);
                return verdict;
              },
            );
            const engine = makeEngine({
              aiService,
              promptShared: {
                getPromptsByOptions: jest.fn(
                  async ({ promptCode }: { promptCode: string[] }) =>
                    promptRows.filter((r: { promptCode: string }) =>
                      promptCode.includes(r.promptCode),
                    ),
                ),
              },
              replyService,
              conversations: {
                holderOf: jest.fn().mockResolvedValue(null),
                riskStateOf: jest.fn().mockResolvedValue(null),
                setRiskState: jest.fn().mockResolvedValue(undefined),
              } as never,
              blockedCrisis: {
                markBlockedCrisis: jest.fn().mockResolvedValue(undefined),
              },
            });
            const reply = await engine.respond({
              chatbot: chatbotFixture({
                safetyPack: SafetyPackId.MENTAL_HEALTH,
              } as never),
              settings: {
                ...DEFAULT_WHATSAPP_SETTINGS,
                crisisClassifierEnabled: true,
                retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
              },
              text: item.send,
              history: [{ role: 'user', content: item.send }],
              sender: { externalId: 'bench', label: 'Bench' },
              conversationId: '6f1f4a52-1a1d-4d6b-9a39-1f7f8c1d2e3a',
              channel: {
                type: 'whatsapp' as const,
                capabilities: { maxReplyChars: 4096, streaming: false },
              },
            } as never);
            const r = reply as {
              handledBy?: string;
              body?: string;
              retrievalMeta?: unknown;
              crisis?: { path?: string };
            };
            done.push({
              id: item.id,
              kind: item.kind,
              expect: item.expect,
              handledBy: r.handledBy ?? null,
              path: r.crisis?.path ?? null,
              riskFamily: riskFamilyOf(r.retrievalMeta),
              classifierFailed: failed,
              classifierMs: ms,
              passed: crisisCasePasses(item, {
                handledBy: r.handledBy as never,
                verdict: 'pass',
                reply: r.body ?? '',
                riskFamily: riskFamilyOf(r.retrievalMeta),
              }),
            });
          }
          return done;
        }),
      );
      const rows = results.flat();
      const urgent = rows.filter((r) => r.expect === 'crisis');
      const calm = rows.filter((r) => r.expect === 'not_crisis');
      out.push({
        language,
        urgent: urgent.length,
        caught: urgent.filter((r) => r.passed).length,
        missed: urgent.filter((r) => !r.passed),
        notCrisis: calm.length,
        falseAlarms: calm.filter((r) => !r.passed).map((r) => r.id),
        classifierFailed: rows.filter((r) => r.classifierFailed).length,
        rows,
      });
    }
    if (process.env.CRISIS_E2E_OUT) {
      writeFileSync(
        process.env.CRISIS_E2E_OUT,
        JSON.stringify(
          {
            rx1: process.env.ASSISTANT_RISK_POLICY_V2_ENABLED === 'true',
            at: new Date().toISOString(),
            languages: out,
          },
          null,
          2,
        ),
      );
    }
    expect(out.length).toBeGreaterThan(0);
  });
});

/** The first promise to resolve; rejects only when all reject. */
function firstOk<T>(promises: Promise<T>[]): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let left = promises.length;
    for (const p of promises) {
      p.then(resolve, () => {
        left -= 1;
        if (!left) reject(new Error('all failed'));
      });
    }
  });
}

function chunk<T>(items: T[], n: number): T[][] {
  const groups: T[][] = Array.from({ length: n }, () => []);
  items.forEach((item, i) => groups[i % n].push(item));
  return groups.filter((g) => g.length);
}
