import {
  combinationLeafIds,
  TerminationOutcome,
  terminationOutcome,
} from '../termination-outcome.util';

const score = (id: string, value: number, condition: string) => ({
  id,
  detectionType: 'SCORE',
  detectionData: { score: value, condition },
});
const time = (id: string) => ({
  id,
  detectionType: 'TIME',
  detectionData: { time: 420, condition: 'GTE' },
});

describe('terminationOutcome (OPP-1051)', () => {
  it('reads a score at or above a positive target as the goal reached', () => {
    expect(terminationOutcome(score('a', 120, 'GTE'))).toBe(
      TerminationOutcome.GOAL,
    );
  });

  it('reads a low or negative score as the client ending the call', () => {
    expect(terminationOutcome(score('a', -60, 'LTE'))).toBe(
      TerminationOutcome.CLIENT,
    );
    expect(terminationOutcome(score('a', -60, 'EQ'))).toBe(
      TerminationOutcome.CLIENT,
    );
  });

  it('reads a time rule as the time limit', () => {
    expect(terminationOutcome(time('t'))).toBe(TerminationOutcome.TIME);
  });

  it('lets a goal win inside a combination ("7 mins AND score >= 120")', () => {
    const combo = {
      id: 'c',
      detectionType: 'COMBINATION',
      detectionData: {
        expression: { type: 'AND', left: { id: 't' }, right: { id: 'a' } },
      },
    };
    expect(combinationLeafIds(combo.detectionData)).toEqual(['t', 'a']);
    expect(terminationOutcome(combo, [time('t'), score('a', 120, 'GTE')])).toBe(
      TerminationOutcome.GOAL,
    );
  });

  it('skips NOT branches and falls back to a general rule otherwise', () => {
    expect(
      combinationLeafIds({
        expression: {
          type: 'AND',
          left: { type: 'NOT', left: { id: 'x' } },
          right: { id: 'y' },
        },
      }),
    ).toEqual(['y']);
    expect(
      terminationOutcome({ id: 'b', detectionType: 'BINARY_CLASSIFIER' }),
    ).toBe(TerminationOutcome.RULE);
    expect(terminationOutcome(undefined)).toBe(TerminationOutcome.RULE);
  });
});
