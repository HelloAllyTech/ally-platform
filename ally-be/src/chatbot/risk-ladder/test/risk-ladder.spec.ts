import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { possibleRiskOf } from '../../../ai/dto/knowledge.dto';
import { moreSevere } from '../../engine/emergency-keywords';
import { loosensSafetySetting } from '../../safety/safety-settings';
import {
  belowFloor,
  isRiskQuestion,
  loosensRiskLadder,
  normaliseRiskLadder,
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
      ).toBe('A possible sign of risk can be: answer_warmly or ask_first.');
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
      expect(stepFor(own, 'possible')).toBe('answer_warmly');
    });

    it('the Mental health pack asks first on a possible risk, whatever is stored', () => {
      expect(
        stepFor(bot(undefined, SafetyPackId.MENTAL_HEALTH), 'possible'),
      ).toBe('ask_first');
      expect(
        stepFor(
          bot(
            [{ level: 'possible', step: 'answer_warmly' }],
            SafetyPackId.MENTAL_HEALTH,
          ),
          'possible',
        ),
      ).toBe('ask_first');
      // A pack with no floor: today's.
      expect(stepFor(bot(undefined, SafetyPackId.MEDICAL), 'possible')).toBe(
        'answer_warmly',
      );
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
      ).toBe('answer_warmly');
      expect(stepFor(null, 'at_risk')).toBe('show_resources');
    });
  });

  describe('the pack floor', () => {
    it('refuses a listed step below the pack’s, in plain words', () => {
      const refusal = riskLadderRefusal(SafetyPackId.MENTAL_HEALTH, [
        { level: 'possible', step: 'answer_warmly' },
      ]);
      expect(refusal).toEqual({
        errorCode: 'risk_ladder_floor',
        message:
          'Mental health safety sets “a possible sign of risk” to ask first at least, so it can’t be set to a milder step.',
        details: {
          field: 'riskLadder',
          levels: ['possible'],
          floor: { possible: 'ask_first' },
        },
      });
    });

    it('a level left out takes the floor, so it is never refused', () => {
      expect(
        belowFloor(SafetyPackId.MENTAL_HEALTH, [
          { level: 'at_risk', step: 'hand_over' },
        ]),
      ).toEqual([]);
      expect(riskLadderRefusal(SafetyPackId.MENTAL_HEALTH, null)).toBeNull();
      expect(
        riskLadderRefusal(SafetyPackId.MENTAL_HEALTH, [
          { level: 'possible', step: 'ask_first' },
        ]),
      ).toBeNull();
    });

    it('a pack with no floor takes any valid step', () => {
      expect(
        riskLadderRefusal(SafetyPackId.STANDARD, [
          { level: 'possible', step: 'answer_warmly' },
        ]),
      ).toBeNull();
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
