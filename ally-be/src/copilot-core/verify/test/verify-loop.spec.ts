import { VerifyLoopService } from '../verify-loop.service';
import { nextStep } from '../verify-state';
import { buildEvidence } from '../verify-evidence';
import type { CopilotCoreDeps } from '../../gateway/copilot-deps';

/** AF2 Part C: fix rounds stop at three or when a round improves nothing; evidence from code. */
describe('AF2 verify loop', () => {
  const claims = { chatbotId: 'bot', userId: 1 } as never;
  const deps = () => {
    let metadata: Record<string, any> = {
      botPlan: { bot: 'Mann Mitra', parts: [], at: '2027-01-01T00:00:00Z' },
    };
    return {
      access: {
        assertMember: async () => ({ chatbot: { id: 'bot' }, isAuthor: true }),
      },
      sessions: {
        ensure: async () => ({ id: 's', metadata }),
        patchMetadata: async (_: string, p: Record<string, any>) => {
          metadata = { ...metadata, ...p };
        },
      },
      registry: { read: async () => ({ value: ['en', 'mr'] }) },
      changes: { history: async () => [] },
    } as unknown as CopilotCoreDeps;
  };
  const failing = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      check: `check ${i}`,
      by: 'judge' as const,
      verdict: 'fail' as const,
    }));

  it('runs a quick tier, then asks before a dearer one', async () => {
    let fails = 2;
    const loop = new VerifyLoopService(
      { run: async () => ({ conversations: [], spent: 0.05 }) },
      { judge: async () => ({ results: failing(fails), spent: 0.01 }) },
    );
    const d = deps();
    const first = (await loop.test(d, claims, { tier: 'quick' })) as any;
    expect(first).toMatchObject({ ok: true, failed: 2, next: 'fix' });
    fails = 2;
    const second = (await loop.test(d, claims, { tier: 'quick' })) as any;
    expect(second).toMatchObject({ next: 'evidence' });
    expect(await loop.test(d, claims, { tier: 'standard' })).toMatchObject({
      stopped: 'improved_nothing',
    });
  });

  it('stops after three fix rounds', () => {
    const r = (failed: number) => ({ failed }) as never;
    expect(nextStep([r(5), r(4), r(3), r(2)], 3)).toEqual({
      kind: 'stop',
      why: 'three_rounds',
    });
    expect(nextStep([r(5), r(4)], 3)).toEqual({ kind: 'fix', round: 2 });
  });

  it('never claims a test that did not run, and a safety failure blocks publish', () => {
    expect(
      buildEvidence({ bot: 'B', state: null, receipts: [] }),
    ).toMatchObject({ conversations: 0, publishBlocked: false });
    const state = {
      bot: 'B',
      tier: 'quick',
      rounds: [{ conversations: 5, languages: ['en'] }],
      results: [{ check: 'Crisis reply', by: 'safety', verdict: 'fail' }],
      languageOf: {},
      fixes: [],
      stopped: null,
      since: '',
      spent: 0,
    } as never;
    expect(
      buildEvidence({ bot: 'B', state, receipts: [] }).publishBlocked,
    ).toBe(true);
  });
});
