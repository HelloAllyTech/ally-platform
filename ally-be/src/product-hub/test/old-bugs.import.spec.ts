import { importOldBugs, readBugCodes } from '../old-roadmap/old-bugs.import';

const row = (code: string, over: Record<string, unknown> = {}) => ({
  id: `id-${code}`,
  code,
  type: 'bug',
  description: `The list is empty\nSeen on ${code}`,
  createdBy: 7,
  createdAt: new Date('2026-07-01T09:00:00Z'),
  surface: 'mobile',
  open: true,
  queued: false,
  ...over,
});

const db = (rows: unknown[], inserted: unknown[] = [{ id: 1 }]) => {
  const query = jest.fn(async (sql: string) =>
    sql.includes('INSERT') ? inserted : rows,
  );
  const inserts = () => query.mock.calls.filter(([s]) => s.includes('INSERT'));
  return { ds: { query } as never, inserts, query };
};

describe('old Roadmap bugs to Bug Hunter', () => {
  it('sends an open bug once, with who reported it and when', async () => {
    const d = db([row('OPP-0001')]);
    const r = await importOldBugs(d.ds, ['OPP-0001'], true);
    expect(r).toEqual({
      queued: [{ code: 'OPP-0001', title: 'The list is empty' }],
      leftBehind: [],
    });
    const [, params] = d.inserts()[0] as unknown as [string, unknown[]];
    expect(params.slice(0, 3)).toEqual([
      'reported:id-OPP-0001',
      'ally-mobile',
      'The list is empty',
    ]);
    expect(JSON.parse(params[4] as string)).toEqual({
      ref: 'id-OPP-0001',
      reporterUserId: 7,
    });
    expect(params[5]).toEqual(new Date('2026-07-01T09:00:00Z'));
    // The old Roadmap is only read.
    for (const [sql] of d.query.mock.calls)
      expect(sql).not.toMatch(/(UPDATE|INTO|DELETE FROM) "?roadmap_/);
  });

  it('leaves what is closed, not a bug, unknown or already there, and says why', async () => {
    const d = db([
      row('OPP-0001', { open: false }),
      row('OPP-0002', { type: 'idea' }),
      row('OPP-0003', { queued: true }),
    ]);
    const codes = ['OPP-0001', 'OPP-0002', 'OPP-0003', 'OPP-0004'];
    const r = await importOldBugs(d.ds, codes, true);
    expect(r.queued).toEqual([]);
    expect(r.leftBehind.map((l) => l.why)).toEqual([
      'closed on the old Roadmap',
      'not a bug',
      'already in Bug Hunter',
      'not on the old Roadmap',
    ]);
    expect(d.inserts()).toHaveLength(0);
  });

  it('writes nothing without apply, and does not count one another run got in first', async () => {
    const dry = db([row('OPP-0001')]);
    expect(
      (await importOldBugs(dry.ds, ['OPP-0001'], false)).queued,
    ).toHaveLength(1);
    expect(dry.inserts()).toHaveLength(0);
    const raced = db([row('OPP-0001')], []);
    const r = await importOldBugs(raced.ds, ['OPP-0001'], true);
    expect(r.queued).toEqual([]);
    expect(r.leftBehind).toEqual([
      { code: 'OPP-0001', why: 'already in Bug Hunter' },
    ]);
  });

  it('reads only a list of codes', () => {
    expect(readBugCodes(['OPP-0001', 'OPP-0001'])).toEqual(['OPP-0001']);
    expect(() => readBugCodes([])).toThrow();
    expect(() => readBugCodes(['x'])).toThrow('Not a code');
  });
});
