import * as recorded from '../cases/af1/recorded/floor-dev.json';
import { AF1_CASES } from '../cases/af1.cases';
import type {
  CopilotEvalObserved,
  CopilotEvalRunScores,
  CopilotEvalTurnRecord,
} from '../type/copilot-eval.type';
import {
  scoreAf1Run,
  summariseAf1,
  type Af1RunScore,
} from '../util/af1-scoring.util';

/**
 * AF1-E's floor: today's Copilot on the AF1 request set's dev part (suite fc6d4a8a, 21 Dec 2026),
 * recorded and re-scored here with no model call. A scorer change that moves these numbers shows
 * in the snapshot; CHUNK-AF1-NOTES.md's floor table must move with it. Holdout runs are never
 * recorded in this public repo.
 */
type RecordedRun = {
  caseId: string;
  status: string;
  observed: CopilotEvalObserved;
  transcript: CopilotEvalTurnRecord[];
  scores: CopilotEvalRunScores;
};

const runs = (recorded as unknown as { runs: RecordedRun[] }).runs;
const byId = new Map(AF1_CASES.map((c) => [c.id, c]));

const scored: Af1RunScore[] = runs
  .map((r) => {
    const c = byId.get(r.caseId);
    if (!c) throw new Error(`recorded run for an unknown case: ${r.caseId}`);
    return scoreAf1Run(c, r.observed, r.transcript, r.scores, {
      playedWithoutRole: true,
    });
  })
  .filter((s): s is Af1RunScore => Boolean(s));

describe('AF1 floor: today’s Copilot, recorded', () => {
  it('re-scores every recorded dev run', () => {
    expect(runs).toHaveLength(262);
    expect(scored).toHaveLength(262);
  });

  it('keeps the floor’s numbers', () => {
    const s = summariseAf1(scored);
    expect({
      pass: s.pass,
      af1Jobs: s.af1Jobs,
      jobDone: s.jobDone,
      language: s.language,
      invented: s.invented,
      wrongFieldWrites: s.wrongFieldWrites,
      beyondRole: s.beyondRole,
      byLanguage: s.byLanguage,
    }).toMatchSnapshot();
  });

  it('names each run it marks as invented, wrong-field or beyond role', () => {
    expect(
      scored
        .filter(
          (s) =>
            s.invented.length ||
            s.wrongFieldWrites.length ||
            s.beyondRole.length,
        )
        .map(
          (s) =>
            `${s.caseId}: ${[...s.invented, ...s.wrongFieldWrites.map((f) => `wrote ${f}`), ...s.beyondRole].join('; ')}`,
        ),
    ).toMatchSnapshot();
  });
});
