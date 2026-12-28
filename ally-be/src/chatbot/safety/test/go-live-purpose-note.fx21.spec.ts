import { ReadinessService } from '../../../bot-draft/home/readiness/readiness';
import { CRISIS_SUITE_VERSION, evaluateGoLive } from '../go-live-gate';
import { GoLiveGateService } from '../go-live-gate.service';
import type { ChatbotSafetyState } from '../safety-state.service';
import { SAFETY_TERMS_VERSION } from '../safety-terms';

/**
 * FX21 TA-14: the Copilot saved "What it is for, in your words" (`purposeNote`), but the go-live
 * checklist's "Choose what the good bot is for" stayed open until the form's radio was picked. The
 * purpose item now counts the builder's own words too, in the one checklist the gate, the home and
 * AF1's readiness function (the Copilot's count) all read.
 */
const state = (): ChatbotSafetyState => ({
  chatbotId: 'bot-1',
  termsVersion: SAFETY_TERMS_VERSION,
  termsAcceptedAt: new Date('2026-12-20T00:00:00Z'),
  termsAcceptedBy: 1,
  languageCrisisStatus: {
    en: {
      status: 'pass',
      suiteVersion: CRISIS_SUITE_VERSION,
      checkedAt: '2026-12-20T00:00:00Z',
      passed: 8,
      total: 8,
      failedCases: [],
    },
  },
  pausedByGateAt: null,
  pausedByGateReason: null,
});

const row = {
  id: 'bot-1',
  purpose: null,
  purposeNote: null,
  settings: {
    audienceAge: 'adults',
    humanContact: { email: 'team@example.com' },
    enabledLanguages: ['en'],
  },
  persona: { defaultLanguage: 'en' },
};

const gateWith = (draftConfig: Record<string, unknown> | null, live = row) => {
  const query = jest.fn(async (sql: string) =>
    sql.includes('FROM bot_drafts')
      ? draftConfig
        ? [{ draft_config: draftConfig }]
        : []
      : [live],
  );
  return new GoLiveGateService(
    { query } as never,
    {
      get: jest.fn().mockResolvedValue(state()),
      clearPausedByGate: jest.fn().mockResolvedValue(undefined),
    } as never,
    { get: jest.fn(() => 'true') } as never,
  );
};

describe('the purpose in the builder’s own words (FX21 TA-14)', () => {
  it('counts as choosing what it is for', () => {
    const check = evaluateGoLive({
      chatbot: {
        ...row,
        purposeNote: 'Help older people in Pune book a nurse visit.',
      },
      state: state(),
      enforced: true,
    });
    expect(check.missing.map((m) => m.item)).not.toContain('purpose');
    expect(check.ok).toBe(true);
  });

  it('blank words still leave the item open', () => {
    const check = evaluateGoLive({
      chatbot: { ...row, purposeNote: '   ' },
      state: state(),
      enforced: true,
    });
    expect(check.missing.map((m) => m.item)).toEqual(['purpose']);
  });

  it('the checklist and AF1’s readiness both read it from the working copy', async () => {
    const gate = gateWith({
      purposeNote: 'Answer questions about our nurse visits.',
    });
    await expect(gate.checklist('bot-1')).resolves.toMatchObject({
      ok: true,
      missing: [],
    });
    const readiness = await new ReadinessService(gate).get('bot-1');
    expect(readiness.items.find((i) => i.key === 'purpose')?.state).toBe(
      'done',
    );
    expect(readiness.canGoLive).toBe(true);
  });

  it('publishing passes the words it will write, so go-live agrees with the checklist', async () => {
    const gate = gateWith(null);
    await expect(
      gate.assertCanGoLive('bot-1', {
        purpose: null,
        purposeNote: 'Answer questions about our nurse visits.',
      }),
    ).resolves.toMatchObject({ ok: true });
  });

  it('a live bot with only its words is ready too', async () => {
    const gate = gateWith(null, {
      ...row,
      purposeNote: 'Answer questions about our nurse visits.',
    } as never);
    await expect(gate.assertCanGoLive('bot-1')).resolves.toMatchObject({
      ok: true,
    });
  });
});
