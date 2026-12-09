import * as fs from 'fs';
import * as path from 'path';
import {
  matchStep,
  parseExactAnswers,
} from 'src/chatbot/exact-answers/exact-answer';

/**
 * OX1 P5 swap evals in CI: the real matcher on every message, with the model check's recorded
 * answers for the borderline ones (no live calls). Refresh with scripts/ox1-p5-swaps.mjs.
 * Target: 0 wrong (an exact answer given where none should be, or the wrong one).
 */
const dir = path.resolve(
  __dirname,
  '../../../../docs/agents-v2/evals/ox1-copilot',
);
const spec = JSON.parse(
  fs.readFileSync(path.join(dir, 'p5-swaps.json'), 'utf8'),
);
const recorded = JSON.parse(
  fs.readFileSync(
    process.env.OX1_P5_RECORDING ?? path.join(dir, 'p5-recorded.json'),
    'utf8',
  ),
) as { borderline: Record<string, { item: string; modelSaid: boolean }> };
const items = parseExactAnswers(spec.items);

const outcome = (text: string): string | null => {
  const step = matchStep(text, items);
  if (step.kind === 'none') return null;
  if (step.kind === 'certain') return step.item.id;
  const said = recorded.borderline[text];
  // Not recorded: the live matcher would have asked the model; a missing answer is a "no".
  return said?.modelSaid && said.item === step.item.id ? step.item.id : null;
};

describe('OX1 P5 swap evals (recorded model)', () => {
  const rows = (spec.messages as { text: string; match: string | null }[]).map(
    (message) => ({ ...message, got: outcome(message.text) }),
  );

  it('never gives an exact answer to a swapped question (0 wrong)', () => {
    const wrong = rows.filter(
      (row) => row.got !== null && row.got !== row.match,
    );
    expect(wrong).toEqual([]);
  });

  it('every borderline message has a recorded model answer', () => {
    const missing = rows.filter(
      (row) =>
        matchStep(row.text, items).kind === 'borderline' &&
        !recorded.borderline[row.text],
    );
    expect(missing.map((row) => row.text)).toEqual([]);
  });
});
