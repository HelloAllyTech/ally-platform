import { DataSource } from 'typeorm';
import { DraftAnswersConnector } from '../generator/connectors/draft-answers.connector';
import { OrgUsageConnector } from '../generator/connectors/org-usage.connector';
import { QualityJudgesConnector } from '../generator/connectors/quality-judges.connector';
import { ShippedConnector } from '../generator/connectors/shipped.connector';
import { cleanSignal } from '../generator/signal-connectors';

/** Piece 7: each connector's own rules, on a fake database. The SQL itself: signal-connectors.pg.spec.ts. */
const db = (...answers: unknown[][]) => {
  const query = jest.fn();
  for (const a of answers) query.mockResolvedValueOnce(a);
  query.mockResolvedValue([]);
  return { query } as unknown as DataSource;
};
const NOW = new Date('2026-12-18T06:00:00Z');

describe('Hub generator signal connectors (piece 7)', () => {
  it('usage by organisation: only sharp moves on enough roleplays, largest first, one ref per org per week', async () => {
    const c = new OrgUsageConnector(
      db([
        { id: 't1', name: 'Steady', week: 50, prev: 48 },
        { id: 't2', name: 'Dropped', week: 6, prev: 40 },
        { id: 't3', name: 'Tiny', week: 1, prev: 5 },
        { id: 't4', name: 'Grew', week: 30, prev: 20 },
      ]),
    );
    const got = await c.read(new Date(0), 10, NOW);
    expect(got.map((s) => s.sourceRef)).toEqual([
      'org_usage:t2:2026-W51',
      'org_usage:t4:2026-W51',
    ]);
    expect(got[0].observed).toContain('Dropped completed 6 roleplays');
    expect(got[0].observed).toContain('(-85%)');
    for (const s of got) expect(cleanSignal(s, 'org_usage')).not.toBeNull();
  });

  it('quality judges: a language with too few sessions is not sent; a failing figure is skipped', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([
        { language: 'hi', n: 40, value: 0.12, prev: 0.04 },
        { language: 'ta', n: 5, value: 0.5, prev: 0.1 },
      ])
      .mockRejectedValueOnce(new Error('relation missing'))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { language: 'en', n: 90, value: 2400, prev: 2100 },
      ]);
    const c = new QualityJudgesConnector({ query } as unknown as DataSource);
    const got = await c.read(new Date(0), 10, NOW);
    expect(got.map((s) => s.sourceRef).sort()).toEqual([
      'judge:language:hi:2026-W51',
      'judge:latency:en:2026-W51',
    ]);
    const hi = got.find((s) => s.sourceRef.startsWith('judge:language'))!;
    expect(hi.observed).toContain('12% of judged roleplay turns');
    expect(hi.observed).toContain('against 4% the week before');
    expect(hi.rate).toBeCloseTo(0.12);
    const en = got.find((s) => s.sourceRef.startsWith('judge:latency'))!;
    expect(en.observed).toContain('2.4s');
    expect(en.rate).toBeNull();
  });

  it('what shipped and draft answers: newest first across their two tables, capped at the limit', async () => {
    const shipped = new ShippedConnector(
      db(
        [
          {
            id: 'u1',
            title: 'Hindi reports',
            summary: 's',
            area: 'Reports',
            at: '2026-12-10T00:00:00Z',
          },
        ],
        [
          {
            id: 'p1',
            title: 'Fix',
            repo: 'ally-be',
            prNumber: 7,
            at: '2026-12-12T00:00:00Z',
          },
          {
            id: 'p2',
            title: null,
            repo: 'ally-be',
            prNumber: 8,
            at: '2026-12-13T00:00:00Z',
          },
        ],
      ),
    );
    const s = await shipped.read(new Date(0), 1);
    expect(s.map((x) => x.sourceRef)).toEqual(['shipped:builder_pr:p1']);

    const answers = new DraftAnswersConnector(
      db(
        [
          {
            draftId: 'd1',
            questionId: 'q1',
            title: 'T',
            question: 'Q?',
            answer: 'A',
            userId: 3,
            at: '2026-12-11T00:00:00Z',
          },
        ],
        [
          {
            id: 'i1',
            question: 'Q2?',
            answer: 'B',
            userId: 4,
            at: '2026-12-14T00:00:00Z',
          },
        ],
      ),
    );
    const a = await answers.read(new Date(0), 5);
    expect(a.map((x) => [x.sourceRef, x.authorUserId])).toEqual([
      ['draft_answer:interview:i1', 4],
      ['draft_answer:d1:q1', 3],
    ]);
  });
});
