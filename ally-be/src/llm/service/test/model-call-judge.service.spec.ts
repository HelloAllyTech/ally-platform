import { AiService } from 'src/ai/service/ai.service';
import { usageContext } from 'src/billing/context/usage-context';
import {
  bareModel,
  judgedJobs,
  ModelCallJudgeService,
  sourcesOf,
} from '../model-call-judge.service';

const BOT = '0f0e0d0c-0b0a-4909-8807-060504030201';

const sampled = (over: Record<string, unknown> = {}) => ({
  id: 'call-1',
  job: 'whatsapp-agent-step',
  chatbotId: BOT,
  modelServed: 'gpt-5.4',
  botLanguage: 'hi',
  reply: 'Hum subah 9 baje khulte hain.',
  question: 'Kitne baje khulte ho?',
  citations: [{ title: 'Hours', snippet: 'Open 9am to 6pm' }],
  handledBy: 'rag',
  messageLanguage: 'hinglish',
  ...over,
});

const build = (
  verdict: Record<string, unknown> = {},
  rows: unknown[] = [sampled()],
) => {
  const contexts: unknown[] = [];
  const ai = {
    judgeReply: jest.fn(async () => {
      contexts.push(usageContext.current());
      return {
        score: 0.6667,
        reasons: ['not_grounded'],
        judgeModel: 'gpt-5.4-mini',
        judgeVersion: '1',
        failed: false,
        ...verdict,
      };
    }),
  };
  const query = jest.fn<Promise<unknown[]>, [string, unknown[]?]>(
    async (sql) => (sql.includes('FROM model_calls c') ? rows : []),
  );
  const service = new ModelCallJudgeService(
    { query } as any,
    { get: (type: unknown) => (type === AiService ? ai : undefined) } as any,
  );
  return { service, ai, query, contexts };
};

describe('MESH1 nightly model check', () => {
  it('never samples a crisis, safety or grading job', () => {
    const ids = judgedJobs().map((j) => j.id);
    expect(ids).toContain('whatsapp-agent-step');
    expect(ids.some((id) => id.startsWith('whatsapp-crisis-'))).toBe(false);
    expect(ids).not.toContain('output-screen');
    expect(ids).not.toContain('model-call-judge');
    expect(judgedJobs().every((j) => !j.crisis && !j.safety)).toBe(true);
  });

  it('never samples a reply the crisis layer handled, or a bench call', async () => {
    const { service, query } = build({}, []);
    await service.judgeYesterday(new Date('2026-12-15T03:00:00Z'));
    const sql = query.mock.calls[0][0] as string;
    expect(sql).toMatch(/m\.handled_by <> 'crisis'/);
    expect(sql).toMatch(/bench_run_id IS NULL/);
    expect(sql).toMatch(/judged_at IS NULL/);
    // Yesterday, in UTC.
    expect(query.mock.calls[0][1]).toEqual([
      'whatsapp-agent-step',
      new Date('2026-12-14T00:00:00Z'),
      new Date('2026-12-15T00:00:00Z'),
      20,
    ]);
    const { service: again, ai } = build();
    expect(await again.judge(sampled({ handledBy: 'crisis' }) as any)).toBe(
      false,
    );
    expect(ai.judgeReply).not.toHaveBeenCalled();
  });

  it('judges in the bot’s usage context (its privacy level), Ally-paid', async () => {
    const { service, contexts, ai } = build();
    expect(await service.judge(sampled() as any)).toBe(true);
    expect(contexts[0]).toMatchObject({
      chatbotId: BOT,
      creatorUserId: null,
      allyPaidKind: 'pack_suite',
    });
    expect(ai.judgeReply).toHaveBeenCalledWith({
      question: 'Kitne baje khulte ho?',
      reply: 'Hum subah 9 baje khulte hain.',
      sources: ['Open 9am to 6pm'],
      language: 'hinglish',
      judgedModel: 'gpt-5.4',
    });
  });

  it('stores the score, reason codes, judge model and version: never text', async () => {
    const { service, query } = build({
      reasons: ['not_grounded', 'Some free text!'],
    });
    await service.judge(sampled() as any);
    const update = query.mock.calls.find(([sql]) =>
      (sql as string).includes('UPDATE model_calls'),
    )!;
    expect(update[1]).toEqual([
      'call-1',
      0.6667,
      JSON.stringify(['not_grounded']),
      'gpt-5.4-mini',
      '1',
    ]);
  });

  it('drops a verdict from the judged model itself', async () => {
    const { service, query } = build({ judgeModel: 'openai/gpt-5.4' });
    expect(await service.judge(sampled() as any)).toBe(false);
    expect(
      query.mock.calls.some(([sql]) =>
        (sql as string).includes('UPDATE model_calls'),
      ),
    ).toBe(false);
  });

  it('scores nothing when the judge could not run', async () => {
    const { service, query } = build({ failed: true, score: null });
    expect(await service.judge(sampled() as any)).toBe(false);
    expect(query).not.toHaveBeenCalled();
  });

  it('reads the cited passages and model names', () => {
    expect(sourcesOf([{ snippet: 'a' }, 'b', { title: 'c' }, {}])).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(sourcesOf(null)).toEqual([]);
    expect(bareModel('openai/gpt-5.4')).toBe(bareModel('gpt-5.4'));
  });
});
