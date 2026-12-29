import { fieldVersion } from '../../working-copy/staged-fields';
import { JudgedSafetyApplyCheck } from '../../working-copy/judged-safety-apply-check';
import { SafetyRulesService } from '../safety-rules.service';

/**
 * SV3-4 (E-29, cause): the Copilot's rule card wrote the rule straight into the working copy,
 * unjudged, so "accepted on a card" meant "never judged", and Publish refused it. The card's rule
 * is now judged as it is confirmed, and Publish reads the same value: the pass is remembered.
 */
const WHEN = 'Suggesting or changing a medicine or dose';
const PASS = {
  conflict: false,
  reason_en: null,
  reason_hi: null,
  failed: false,
};
const CONFLICT = {
  conflict: true,
  reason_en: 'It tells the chatbot to avoid medical dosing questions.',
  reason_hi: 'हिंदी',
  failed: false,
};

function setup(judge: jest.Mock) {
  const config: Record<string, unknown> = {
    safetyPackId: 'medical',
    extraNever: [],
  };
  const chatbot = { id: 'bot-1', safetyPack: 'medical', createdBy: 7 };
  const workingCopy = {
    forChatbot: jest.fn(async () => ({
      draft: { id: 'd-1', draftConfig: config },
      chatbot,
      live: true,
    })),
    editField: jest.fn(async (_c: unknown, field: string, value: unknown) => {
      config[field] = value;
    }),
  };
  const kept = new Map<string, string>();
  const redis = {
    get: jest.fn(async (k: string) => kept.get(k) ?? null),
    set: jest.fn(async (k: string, v: string) => void kept.set(k, v)),
  };
  const ai = {
    checkOwnerText: jest.fn(async () => ({ refused: null, warning: null })),
    judgeOwnerText: judge,
  };
  const check = new JudgedSafetyApplyCheck(
    ai as never,
    undefined,
    redis as never,
  );
  const service = new SafetyRulesService(
    workingCopy as never,
    {} as never,
    undefined,
    check,
  );
  const add = (judged: boolean) =>
    service.change(
      'bot-1',
      { op: 'add', kind: 'never', when: WHEN } as never,
      fieldVersion(config.packRules),
      judged ? { judge: true } : {},
    );
  return { config, workingCopy, check, add };
}

describe('SV3-4: the Copilot rule card is judged as it is confirmed', () => {
  it('a refused rule is never written, and says why on the card', async () => {
    const { add, workingCopy } = setup(jest.fn(async () => CONFLICT));
    await expect(add(true)).rejects.toMatchObject({
      response: {
        errorCode: 'safety_conflict',
        message: CONFLICT.reason_en,
        details: { field: 'packRules' },
      },
    });
    expect(workingCopy.editField).not.toHaveBeenCalled();
  });

  it('a rule that passed on the card is honoured at Publish, even if the judge would now refuse', async () => {
    const judge = jest
      .fn()
      .mockResolvedValueOnce(PASS)
      .mockResolvedValue(CONFLICT);
    const { add, config, check } = setup(judge);
    await add(true);
    // Publish (Apply) reads the stored rules value and the same pack.
    const published = await check.check({
      chatbotId: 'bot-1',
      draftId: 'd-1',
      builderUserId: 7,
      safetyPackId: 'medical',
      changes: [
        {
          field: 'packRules',
          live: undefined,
          working: JSON.parse(JSON.stringify(config.packRules)),
        },
      ],
    });
    expect(published).toMatchObject({ ok: true });
    expect(judge).toHaveBeenCalledTimes(1);
  });

  it('the Safety screen form is not judged here (Apply judges it)', async () => {
    const judge = jest.fn(async () => PASS);
    const { add } = setup(judge);
    await add(false);
    expect(judge).not.toHaveBeenCalled();
  });
});
