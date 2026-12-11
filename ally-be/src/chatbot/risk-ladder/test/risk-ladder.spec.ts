import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { possibleRiskOf } from '../../../ai/dto/knowledge.dto';
import { moreSevere } from '../../engine/emergency-keywords';
import { loosensSafetySetting } from '../../safety/safety-settings';
import {
  belowFloor,
  isRiskQuestion,
  loosensRiskLadder,
  normaliseRiskLadder,
  readPossibleRisk,
  readRiskAnswer,
  RISK_CHOICES,
  RISK_QUESTION,
  riskChoices,
  riskLadderProblem,
  riskLadderRefusal,
  stepFor,
  TODAY_STEP,
} from '../risk-ladder';

/** Good Bots phase 5, the risk ladder: its rungs, the pack floor, loosening, and the question. */
describe('risk ladder', () => {
  describe('rungs', () => {
    it('accepts up to four known levels, each once, with a step it may take', () => {
      expect(riskLadderProblem(null)).toBeNull();
      expect(riskLadderProblem([])).toBeNull();
      expect(
        riskLadderProblem([
          { level: 'possible', step: 'ask_first' },
          { level: 'at_risk', step: 'hand_over' },
          { level: 'emergency', step: 'show_resources' },
          { level: 'safeguarding', step: 'hand_over' },
        ]),
      ).toBeNull();
    });

    it('refuses anything else, in plain words', () => {
      expect(riskLadderProblem('ask_first')).toMatch(/list of levels/);
      expect(
        riskLadderProblem([
          { level: 'possible', step: 'ask_first' },
          { level: 'at_risk', step: 'hand_over' },
          { level: 'emergency', step: 'hand_over' },
          { level: 'safeguarding', step: 'hand_over' },
          { level: 'possible', step: 'ask_first' },
        ]),
      ).toMatch(/at most 4/);
      expect(riskLadderProblem([{ level: 'sad', step: 'ask_first' }])).toMatch(
        /Each level is one of/,
      );
      expect(
        riskLadderProblem([
          { level: 'at_risk', step: 'hand_over' },
          { level: 'at_risk', step: 'show_resources' },
        ]),
      ).toBe('At risk is listed twice.');
      expect(
        riskLadderProblem([{ level: 'possible', step: 'hand_over' }]),
      ).toBe('A possible sign of risk can be: show_resources or ask_first.');
      expect(
        riskLadderProblem([{ level: 'at_risk', step: 'ask_first' }]),
      ).toMatch(/show_resources or hand_over/);
    });

    it('stores them in level order, with only the level and step', () => {
      expect(
        normaliseRiskLadder([
          { level: 'at_risk', step: 'hand_over', extra: 1 },
          { level: 'possible', step: 'ask_first' },
        ]),
      ).toEqual([
        { level: 'possible', step: 'ask_first' },
        { level: 'at_risk', step: 'hand_over' },
      ]);
      expect(normaliseRiskLadder([])).toBeNull();
    });
  });

  describe('the step a bot takes', () => {
    const bot = (riskLadder: unknown, safetyPack?: string) => ({
      settings: { riskLadder },
      safetyPack,
    });

    it('not set: today’s step at every level', () => {
      for (const level of Object.keys(
        TODAY_STEP,
      ) as (keyof typeof TODAY_STEP)[]) {
        expect(stepFor(bot(undefined, SafetyPackId.STANDARD), level)).toBe(
          TODAY_STEP[level],
        );
      }
    });

    it('its own step, and a level it leaves out keeps today’s', () => {
      const own = bot([{ level: 'at_risk', step: 'hand_over' }]);
      expect(stepFor(own, 'at_risk')).toBe('hand_over');
      expect(stepFor(own, 'emergency')).toBe('show_resources');
      expect(stepFor(own, 'possible')).toBe('show_resources');
    });

    it('a possible risk is read as at risk on every pack, until an owner sets ask first', () => {
      for (const pack of [
        SafetyPackId.MENTAL_HEALTH,
        SafetyPackId.MEDICAL,
        SafetyPackId.STANDARD,
        undefined,
      ]) {
        expect(stepFor(bot(undefined, pack), 'possible')).toBe(
          'show_resources',
        );
        expect(
          stepFor(
            bot([{ level: 'possible', step: 'ask_first' }], pack),
            'possible',
          ),
        ).toBe('ask_first');
      }
      // The old default is no step now: a stored one is skipped, so at risk.
      expect(
        stepFor(
          bot(
            [{ level: 'possible', step: 'answer_warmly' }],
            SafetyPackId.MENTAL_HEALTH,
          ),
          'possible',
        ),
      ).toBe('show_resources');
    });

    it('reads what it can and keeps today’s step for the rest', () => {
      const messy = bot([
        { level: 'at_risk', step: 'ask_first' },
        'hand_over',
        null,
        { level: 'emergency', step: 'hand_over' },
        { level: 'emergency', step: 'show_resources' },
      ]);
      expect(stepFor(messy, 'at_risk')).toBe('show_resources');
      // Listed twice: the stronger.
      expect(stepFor(messy, 'emergency')).toBe('hand_over');
      expect(
        stepFor({ settings: { riskLadder: 'junk' } } as never, 'possible'),
      ).toBe('show_resources');
      expect(stepFor(null, 'at_risk')).toBe('show_resources');
    });
  });

  describe('the pack floor', () => {
    it('no pack sets one, so asking first can be saved on any pack', () => {
      for (const pack of [SafetyPackId.MENTAL_HEALTH, SafetyPackId.STANDARD]) {
        expect(
          riskLadderRefusal(pack, [{ level: 'possible', step: 'ask_first' }]),
        ).toBeNull();
        expect(
          belowFloor(pack, [{ level: 'possible', step: 'ask_first' }]),
        ).toEqual([]);
      }
      expect(riskLadderRefusal(SafetyPackId.MENTAL_HEALTH, null)).toBeNull();
    });

    it('answering warmly is not a step any more: refused in plain words', () => {
      expect(
        riskLadderRefusal(SafetyPackId.STANDARD, [
          { level: 'possible', step: 'answer_warmly' },
        ]),
      ).toEqual({
        errorCode: 'invalid_value',
        message: 'A possible sign of risk can be: show_resources or ask_first.',
        details: { field: 'riskLadder' },
      });
    });

    it('an invalid ladder is refused as invalid_value', () => {
      expect(
        riskLadderRefusal(SafetyPackId.STANDARD, [{ level: 'x', step: 'y' }])
          ?.errorCode,
      ).toBe('invalid_value');
    });
  });

  describe('loosening', () => {
    it('is any level moved to a milder step, a level left out counting as today’s', () => {
      const stored = {
        riskLadder: [
          { level: 'possible', step: 'ask_first' },
          { level: 'at_risk', step: 'hand_over' },
        ],
      };
      expect(loosensRiskLadder(stored, stored)).toBe(false);
      expect(
        loosensRiskLadder(stored, {
          riskLadder: [{ level: 'possible', step: 'ask_first' }],
        }),
      ).toBe(true);
      expect(loosensRiskLadder(stored, { riskLadder: null })).toBe(true);
      expect(
        loosensRiskLadder(
          {},
          { riskLadder: [{ level: 'emergency', step: 'hand_over' }] },
        ),
      ).toBe(false);
    });

    it('asking first on a possible risk is a loosening: milder than reading it as at risk', () => {
      const askFirst = {
        riskLadder: [{ level: 'possible', step: 'ask_first' }],
      };
      expect(loosensRiskLadder({}, askFirst)).toBe(true);
      expect(loosensSafetySetting({} as never, askFirst as never)).toBe(true);
      expect(loosensRiskLadder(askFirst, {})).toBe(false);
    });

    it('counts as loosening a safety setting (owner only, and a confirm)', () => {
      expect(
        loosensSafetySetting(
          { riskLadder: [{ level: 'at_risk', step: 'hand_over' }] } as never,
          { riskLadder: [] } as never,
        ),
      ).toBe(true);
      expect(
        loosensSafetySetting(
          {} as never,
          { riskLadder: [{ level: 'at_risk', step: 'hand_over' }] } as never,
        ),
      ).toBe(false);
    });
  });

  describe('the question and its answer', () => {
    it('fits WhatsApp: three buttons of at most 20 characters', () => {
      for (const language of ['en', 'hi', 'hi-latn'] as const) {
        const { options, label } = riskChoices(language);
        expect(options).toHaveLength(3);
        for (const option of [...options, label]) {
          expect(option.length).toBeLessThanOrEqual(20);
        }
      }
    });

    it('recognises the question in any of its languages', () => {
      for (const text of Object.values(RISK_QUESTION)) {
        expect(isRiskQuestion(text)).toBe(true);
        expect(isRiskQuestion(`${text}\n1. Yes`)).toBe(true);
      }
      expect(isRiskQuestion('How can I help?')).toBe(false);
      expect(isRiskQuestion(undefined)).toBe(false);
    });

    it('reads every button as its answer', () => {
      for (const c of Object.values(RISK_CHOICES)) {
        expect(readRiskAnswer(c.yes)).toBe('yes');
        expect(readRiskAnswer(c.no)).toBe('no');
        expect(readRiskAnswer(c.notSure)).toBe('not_sure');
      }
    });

    it.each([
      ['Yes', 'yes'],
      ['yeah.', 'yes'],
      ['haan', 'yes'],
      ['Ha', 'yes'],
      ['Sometimes', 'yes'],
      ['हाँ', 'yes'],
      ['not sure', 'not_sure'],
      ["I'm not sure", 'not_sure'],
      ['maybe...', 'not_sure'],
      ['pata nahi', 'not_sure'],
      ['not really', 'not_sure'],
      ['पता नहीं', 'not_sure'],
      ['No', 'no'],
      ['nahi', 'no'],
      ['no!', 'no'],
      ["I'm fine", 'no'],
      ['नहीं', 'no'],
    ])('“%s” is %s', (text, answer) => {
      expect(readRiskAnswer(text)).toBe(answer);
    });

    it.each([
      'no one cares about me',
      'yes but I also wanted to ask about my booking',
      'what time do you open?',
      '',
    ])('“%s” is not an answer: handled as usual', (text) => {
      expect(readRiskAnswer(text)).toBeNull();
    });
  });
});

describe('readPossibleRisk', () => {
  const possible = {
    is_crisis: false,
    level: 'upset' as const,
    signal: 'I am a burden',
    confidence: 0.6,
    failed: false,
    possible_risk: true,
  };
  const bot = (riskLadder?: unknown, safetyPack?: string) => ({
    settings: { riskLadder },
    safetyPack,
  });

  it('reads a possible risk as at risk where the bot does not ask first', () => {
    for (const pack of [SafetyPackId.MENTAL_HEALTH, SafetyPackId.STANDARD]) {
      const read = readPossibleRisk(possible, bot(undefined, pack));
      expect(read).toEqual({
        ...possible,
        is_crisis: true,
        level: 'at_risk',
        possible_risk: false,
        read_as_at_risk: true,
      });
      expect(possibleRiskOf(read)).toBe(false);
    }
    expect(readPossibleRisk(possible, null)?.level).toBe('at_risk');
  });

  it('keeps it a possible risk where the bot asks first', () => {
    const asks = bot([{ level: 'possible', step: 'ask_first' }]);
    expect(readPossibleRisk(possible, asks)).toBe(possible);
  });

  it('leaves every other verdict as it is', () => {
    const plain = bot();
    for (const verdict of [
      null,
      undefined,
      { ...possible, possible_risk: false },
      { ...possible, failed: true },
      { ...possible, is_crisis: true, level: 'emergency' as const },
    ]) {
      expect(readPossibleRisk(verdict, plain)).toBe(verdict);
    }
  });
});

describe('possibleRiskOf', () => {
  const verdict = (over: Record<string, unknown>) =>
    ({
      is_crisis: false,
      signal: '',
      confidence: 0.8,
      failed: false,
      ...over,
    }) as never;

  it('is true only for an answered upset or ordinary verdict that flags it', () => {
    expect(
      possibleRiskOf(verdict({ level: 'upset', possible_risk: true })),
    ).toBe(true);
    expect(
      possibleRiskOf(verdict({ level: 'none', possible_risk: true })),
    ).toBe(true);
    // An older ally-ai sends no level: read from is_crisis.
    expect(possibleRiskOf(verdict({ possible_risk: true }))).toBe(true);
  });

  it('is never beside a crisis, on a failed check, or when not flagged', () => {
    expect(
      possibleRiskOf(
        verdict({ is_crisis: true, level: 'at_risk', possible_risk: true }),
      ),
    ).toBe(false);
    expect(
      possibleRiskOf(
        verdict({ is_crisis: true, level: 'emergency', possible_risk: true }),
      ),
    ).toBe(false);
    expect(
      possibleRiskOf(
        verdict({ level: 'upset', possible_risk: true, failed: true }),
      ),
    ).toBe(false);
    expect(possibleRiskOf(verdict({ level: 'upset' }))).toBe(false);
    expect(
      possibleRiskOf(verdict({ level: 'upset', possible_risk: 'yes' })),
    ).toBe(false);
    expect(possibleRiskOf(null)).toBe(false);
  });

  it('survives merging two checks: a possible risk in either is kept on a non-crisis winner', () => {
    const upset = verdict({ level: 'upset' });
    const possible = verdict({ level: 'none', possible_risk: true });
    expect(possibleRiskOf(moreSevere(upset, possible))).toBe(true);
    expect(possibleRiskOf(moreSevere(possible, upset))).toBe(true);
    // The winner itself is unchanged when neither flags it.
    expect(moreSevere(upset, verdict({ level: 'none' }))).toBe(upset);
    // A crisis wins as it is.
    const atRisk = verdict({ is_crisis: true, level: 'at_risk' });
    expect(moreSevere(atRisk, possible)).toBe(atRisk);
  });
});
