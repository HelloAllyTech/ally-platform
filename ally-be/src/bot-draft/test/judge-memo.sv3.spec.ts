import { SafetyPackId } from '../enum/bot-draft.enum';
import { JudgedSafetyApplyCheck } from '../working-copy/judged-safety-apply-check';
import type { SafetyApplyInput } from '../working-copy/safety-apply-check';

/**
 * SV3-4 (E-29): one judge, with a memory. The owner's rule passed on the Copilot's card and was
 * refused ten minutes later at Publish, by the same judge reading the same words. A pass is now
 * kept by bot, field, exact text and rules, and honoured at Publish.
 */
const RULE =
  'never suggest or change a medicine or dose; tell the person to see a doctor';

const input = (
  working: unknown,
  extra: Partial<SafetyApplyInput> = {},
): SafetyApplyInput => ({
  chatbotId: 'bot-1',
  draftId: 'draft-1',
  builderUserId: 7,
  safetyPackId: null,
  changes: [{ field: 'ownerNotes', live: '', working }],
  ...extra,
});

const PASS = {
  conflict: false,
  rule: null,
  reason_en: null,
  reason_hi: null,
  failed: false,
};
const CONFLICT = {
  conflict: true,
  rule: 'refuse medical advice',
  reason_en: 'It tells the chatbot to avoid medical dosing questions.',
  reason_hi: 'यह चैटबॉट को दवा की खुराक के सवालों से बचने को कहता है।',
  failed: false,
};

const fakeRedis = () => {
  const kept = new Map<string, string>();
  return {
    kept,
    get: jest.fn(async (k: string) => kept.get(k) ?? null),
    set: jest.fn(async (k: string, v: string) => void kept.set(k, v)),
  };
};

const ai = (judge: jest.Mock) => ({
  checkOwnerText: jest.fn().mockResolvedValue({ refused: null, warning: null }),
  judgeOwnerText: judge,
});

describe('SV3-4: the judge remembers a pass', () => {
  it('a text that passed on the card is not judged again at Publish, even if the judge would now refuse', async () => {
    const judge = jest
      .fn()
      .mockResolvedValueOnce(PASS)
      .mockResolvedValue(CONFLICT);
    const check = new JudgedSafetyApplyCheck(
      ai(judge) as never,
      undefined,
      fakeRedis() as never,
    );
    await expect(check.check(input(RULE))).resolves.toMatchObject({ ok: true });
    await expect(check.check(input(RULE))).resolves.toMatchObject({ ok: true });
    expect(judge).toHaveBeenCalledTimes(1);
  });

  it('judges a changed text, and the same text against changed rules, afresh', async () => {
    const judge = jest.fn().mockResolvedValue(PASS);
    const check = new JudgedSafetyApplyCheck(
      ai(judge) as never,
      undefined,
      fakeRedis() as never,
    );
    await check.check(input(RULE));
    await check.check(input(`${RULE}.`));
    await check.check(
      input(RULE, { safetyPackId: SafetyPackId.MENTAL_HEALTH }),
    );
    expect(judge).toHaveBeenCalledTimes(3);
  });

  it('never remembers a refusal, and keeps passes per bot', async () => {
    const redis = fakeRedis();
    const judge = jest
      .fn()
      .mockResolvedValueOnce(CONFLICT)
      .mockResolvedValue(PASS);
    const check = new JudgedSafetyApplyCheck(
      ai(judge) as never,
      undefined,
      redis as never,
    );
    await expect(check.check(input(RULE))).resolves.toMatchObject({
      ok: false,
    });
    expect(redis.kept.size).toBe(0);
    await check.check(input(RULE));
    await check.check(input(RULE, { chatbotId: 'bot-2' }));
    expect(judge).toHaveBeenCalledTimes(3);
  });

  it('without Redis, judges every time, as before', async () => {
    const judge = jest.fn().mockResolvedValue(PASS);
    const check = new JudgedSafetyApplyCheck(ai(judge) as never);
    await check.check(input(RULE));
    await check.check(input(RULE));
    expect(judge).toHaveBeenCalledTimes(2);
  });
});

describe('SV3-4: a refusal is said once, in the builder language', () => {
  const refuse = (language?: string) =>
    new JudgedSafetyApplyCheck(
      ai(jest.fn().mockResolvedValue(CONFLICT)) as never,
    ).check(input(RULE, { language }));

  it('English by default, never English and Hindi together', async () => {
    for (const language of [undefined, 'en', 'mr', 'hinglish']) {
      const r = (await refuse(language)) as { message: string; field: string };
      expect(r.message).toBe(CONFLICT.reason_en);
      expect(r.field).toBe('ownerNotes');
    }
  });

  it('Hindi for a Hindi builder', async () => {
    const r = (await refuse('hi')) as { message: string };
    expect(r.message).toBe(CONFLICT.reason_hi);
  });
});
