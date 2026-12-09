import { decisionLog } from '../opportunities/opportunities.rules';

/** Chunk 10h: the Product Hub screen audit's fixes that live in pure rules. */
describe('the Decision log reads every answer the case rests on (audit #7)', () => {
  const at = (day: number) => new Date(`2026-12-0${day}T10:00:00Z`);
  const q = (userId: number, answer: string, day: number) => ({
    userId,
    name: `P${userId}`,
    question: 'How do funders read scores?',
    answer,
    piece: 'Problem & evidence',
    at: at(day),
  });

  it('lists answers recorded as evidence when no interview question was answered', () => {
    const log = decisionLog(
      [],
      [
        q(2, 'Totals per batch, every quarter.', 8),
        q(1, 'From a spreadsheet.', 9),
      ],
    );
    expect(log.map((d) => [d.name, d.answer])).toEqual([
      ['P1', 'From a spreadsheet.'],
      ['P2', 'Totals per batch, every quarter.'],
    ]);
  });

  it('lists an answer once when the judge quoted an answered question', () => {
    const log = decisionLog(
      [q(2, 'Totals per batch, every quarter, from the dashboard.', 8)],
      [
        q(2, 'totals per batch, every quarter', 8),
        q(3, 'totals per batch, every quarter', 7),
      ],
    );
    expect(log.map((d) => d.name)).toEqual(['P2', 'P3']);
  });

  it('is empty only when nobody answered anything', () => {
    expect(decisionLog([], [])).toEqual([]);
  });
});
