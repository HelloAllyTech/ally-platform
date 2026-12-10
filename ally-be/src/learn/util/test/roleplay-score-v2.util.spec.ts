import { BehaviorInstructionCategory } from '../../enum/behavior-instruction.enum';
import {
  combineRuns,
  formatTranscript,
  parseJudgeAnswer,
  rubricForJudge,
  scoreFromVerdicts,
  ScoringBehaviour,
} from '../roleplay-score-v2.util';

const DO = BehaviorInstructionCategory.SHOULD_DO;
const DONT = BehaviorInstructionCategory.SHOULD_NOT_DO;

const RUBRIC: ScoringBehaviour[] = [
  {
    id: 'a',
    category: DO,
    points: 20,
    names: ['Reflects the feeling', 'Summarises'],
  },
  { id: 'b', category: DO, points: 10, names: ['Asks directly about suicide'] },
  {
    id: 'c',
    category: DONT,
    points: -15,
    names: ['Gives advice too early', 'Promises secrecy'],
  },
];

describe('roleplay scoring v2 (Roleplay Pilot phase 4)', () => {
  it('numbers each message once and counts the helper lines', () => {
    const t = formatTranscript([
      { role: 'client', content: 'I feel  lost.' },
      { role: 'helper', content: 'That sounds hard.' },
      { role: 'helper', content: '   ' },
      { role: 'client', content: 'It is.' },
    ]);
    expect(t.text).toBe(
      '[1] Client: I feel lost.\n[2] Helper: That sounds hard.\n[3] Client: It is.',
    );
    expect(t.lines).toBe(3);
    expect(t.helperLines).toBe(1);
  });

  it('keeps the start and the end of a long conversation and marks the gap', () => {
    const messages = Array.from({ length: 40 }, (_, i) => ({
      role: (i % 2 ? 'helper' : 'client') as 'helper' | 'client',
      content: `message ${i + 1} `.padEnd(60, 'x'),
    }));
    const t = formatTranscript(messages, 800);
    expect(t.text.length).toBeLessThanOrEqual(800);
    expect(t.text.startsWith('[1] Client: message 1')).toBe(true);
    expect(t.text).toContain('[40] Helper: message 40');
    expect(t.text).toMatch(/\[… lines \d+–\d+ left out for length …\]/);
  });

  it('gives the judge one entry per behaviour, never the points', () => {
    const rubric = JSON.parse(rubricForJudge(RUBRIC));
    expect(rubric).toEqual([
      { id: 'a#1', category: 'SHOULD_DO', behaviour: 'Reflects the feeling' },
      { id: 'a#2', category: 'SHOULD_DO', behaviour: 'Summarises' },
      {
        id: 'b#1',
        category: 'SHOULD_DO',
        behaviour: 'Asks directly about suicide',
      },
      {
        id: 'c#1',
        category: 'SHOULD_NOT_DO',
        behaviour: 'Gives advice too early',
      },
      { id: 'c#2', category: 'SHOULD_NOT_DO', behaviour: 'Promises secrecy' },
    ]);
  });

  it('earns a SHOULD_DO row by the share shown, and costs a SHOULD_NOT_DO row for any done', () => {
    const { verdicts, answered, asked } = parseJudgeAnswer(
      JSON.stringify({
        behaviours: [
          {
            id: 'a#1',
            verdict: 'yes',
            lines: [2, 4, 4, 99],
            reason: 'Named her fear',
          },
          { id: 'a#2', verdict: 'no', reason: 'Never summarised' },
          { id: 'b#1', verdict: 'no', lines: [], reason: 'Never asked' },
          { id: 'c#1', verdict: 'no' },
          {
            id: 'c#2',
            verdict: 'YES',
            lines: [6],
            reason: 'Promised to tell no one',
          },
          { id: 'zzz', verdict: 'yes' },
        ],
      }),
      RUBRIC,
      10,
    );
    expect([answered, asked]).toEqual([5, 5]);
    expect(verdicts.map((v) => [v.id, v.verdict, v.points])).toEqual([
      ['a', 'yes', 10], // 1 of 2 shown: half of 20
      ['b', 'no', 0],
      ['c', 'yes', -15], // any poor practice costs the whole row
    ]);
    // Out-of-range and repeated line numbers are dropped.
    expect(verdicts[0].lines).toEqual([2, 4]);
    expect(verdicts[2].reason).toBe('Promised to tell no one');

    expect(scoreFromVerdicts(RUBRIC, verdicts, 5)).toEqual({
      score: 0,
      percent: 0, // (10 - 15) of 30 available, floored at 0
      behaviourPoints: -5,
      eventsScore: 5,
      shouldDoAvailable: 30,
    });
  });

  it('treats a missing or odd answer as unclear, which moves no points', () => {
    const { verdicts, answered } = parseJudgeAnswer(
      '```json\n{"behaviours":[{"id":"c#1","verdict":"maybe"}]}\n```',
      RUBRIC,
      10,
    );
    expect(answered).toBe(0);
    expect(
      verdicts.every((v) => v.verdict === 'unclear' && v.points === 0),
    ).toBe(true);
    expect(parseJudgeAnswer('not json', RUBRIC, 10).answered).toBe(0);
  });

  it('gives the percent out of the SHOULD_DO points, and none without them', () => {
    const { verdicts } = parseJudgeAnswer(
      JSON.stringify({
        behaviours: ['a#1', 'a#2', 'b#1'].map((id) => ({ id, verdict: 'yes' })),
      }),
      RUBRIC,
      10,
    );
    expect(scoreFromVerdicts(RUBRIC, verdicts, 0).percent).toBe(100);
    expect(scoreFromVerdicts([RUBRIC[2]], [], 0).percent).toBeNull();
  });
  it('votes several runs per behaviour; a tie is unclear and moves no points', () => {
    const run = (a1: string, c2: string) =>
      parseJudgeAnswer(
        JSON.stringify({
          behaviours: [
            { id: 'a#1', verdict: a1, lines: [1] },
            { id: 'a#2', verdict: 'yes', lines: [3] },
            { id: 'b#1', verdict: 'no' },
            { id: 'c#1', verdict: 'no' },
            { id: 'c#2', verdict: c2, lines: [5] },
          ],
        }),
        RUBRIC,
        10,
      ).verdicts;
    const three = combineRuns(RUBRIC, [
      run('yes', 'yes'),
      run('no', 'no'),
      run('yes', 'no'),
    ]);
    expect(three[0].items[0]).toMatchObject({
      verdict: 'yes',
      votes: { yes: 2, no: 1, unclear: 0 },
      lines: [1],
    });
    expect(three[0].points).toBe(20);
    expect(three[2].verdict).toBe('no'); // secrecy 1 yes vs 2 no
    expect(three[2].points).toBe(0);

    const two = combineRuns(RUBRIC, [run('yes', 'yes'), run('no', 'no')]);
    expect(two[0].items[0].verdict).toBe('unclear');
    expect(two[2].points).toBe(0);
  });
});
