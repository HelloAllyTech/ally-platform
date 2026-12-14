import { BadRequestException } from '@nestjs/common';
import { ROLEPLAY_LAB_LIMITS } from '../../constants/roleplay-lab.constants';
import { RoleplayLabConversationService } from '../roleplay-lab-conversation.service';
import { parseCursor } from '../roleplay-lab-conversations';

const lines = (n: number, chars = 40) =>
  Array.from({ length: n }, (_, i) => ({
    seq: i + 1,
    t: i * 5,
    speaker: i % 2 ? 'player' : 'character',
    text: `${i + 1} `.padEnd(chars, 'x'),
    interrupted: false,
  }));

const aRow = (runNumber: number, over: Record<string, unknown> = {}) => ({
  id: `run-${runNumber}`,
  runNumber,
  roleplayCode: 'LAB-001',
  roleplayVersion: '0.2.1',
  startedAt: new Date('2026-12-10T10:00:00Z'),
  durationS: 100,
  endReason: 'roleplay_lab_closed_user_initiated',
  logReceivedAt: new Date('2026-12-10T10:02:00Z'),
  transcript: lines(6),
  activity: [
    { seq: 1, t: 6, agent: 'mind', kind: 'appraisal', text: 'ok', data: {} },
  ],
  trimmed: null,
  ...over,
});

/** A stand-in for the three repositories: `In(...)` filters by its values. */
const build = (rows = [aRow(15), aRow(14), aRow(12)]) => {
  const valuesOf = (op: unknown): unknown[] =>
    (op as { value?: unknown[] })?.value ?? [];
  const runs = {
    find: jest.fn(
      async (q: { where: { runNumber: unknown }; select?: string[] }) => {
        const wanted = valuesOf(q.where.runNumber);
        return rows.filter((r) => wanted.includes(r.runNumber));
      },
    ),
  };
  const feedback = {
    find: jest.fn(async (q: { where: { runId: unknown } }) =>
      [
        { runId: 'run-14', rating: 2, whatWorked: '', whatToChange: 'Slow' },
      ].filter((f) => valuesOf(q.where.runId).includes(f.runId)),
    ),
  };
  const comments = {
    find: jest.fn(async (q: { where: { runId: unknown } }) =>
      [
        { runId: 'run-15', startSeq: 2, endSeq: 2, quote: '2', body: 'Warm' },
      ].filter((c) => valuesOf(q.where.runId).includes(c.runId)),
    ),
  };
  const stats = {
    matching: jest.fn().mockResolvedValue({
      runs: rows.map((r) => ({ ...r })),
      window: { runs: rows.length, capped: false, max: 5000, since: null },
      feedback: new Map(),
    }),
  };
  const service = new RoleplayLabConversationService(
    runs as never,
    feedback as never,
    comments as never,
    stats as never,
  );
  return { service, runs, stats };
};

describe('RoleplayLabConversationService', () => {
  it('reads the runs given, in that order, with their comments and feedback', async () => {
    const { service } = build();
    const page = await service.read({
      refs: ['LAB-001-R14', 'LAB-001-R15', 'R14'],
    });
    expect(page.conversations.map((c) => c.ref)).toEqual([
      'LAB-001-R14',
      'LAB-001-R15',
    ]);
    expect(page.conversations[0].feedback).toEqual([
      { rating: 2, whatWorked: '', whatToChange: 'Slow' },
    ]);
    expect(page.conversations[1].lines[1].comments).toEqual([
      { quote: '2', comment: 'Warm' },
    ]);
    expect(page.conversations[0].lines).toHaveLength(6);
    expect(page.next).toBeNull();
  });

  it('says which refs it could not read, and why', async () => {
    const { service } = build([aRow(15), aRow(13, { logReceivedAt: null })]);
    const page = await service.read({
      refs: ['LAB-001-R15', 'LAB-001-R99', 'LAB-002-R15', 'LAB-001-R13'],
    });
    expect(page.conversations.map((c) => c.ref)).toEqual(['LAB-001-R15']);
    expect(page).toMatchObject({
      notFound: ['LAB-001-R99', 'LAB-002-R15'],
      noLog: ['LAB-001-R13'],
    });
  });

  it('refuses refs that are not refs, and too many of them', async () => {
    const { service } = build();
    await expect(service.read({ refs: ['Priya'] })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    const many = Array.from(
      { length: ROLEPLAY_LAB_LIMITS.CONVERSATION_REFS_MAX + 1 },
      (_, i) => `LAB-001-R${i + 1}`,
    );
    await expect(service.read({ refs: many })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('reads every run a filter matches, newest first, skipping runs without a log', async () => {
    const { service, stats } = build([
      aRow(15),
      aRow(14, { logReceivedAt: null }),
      aRow(12),
    ]);
    const filter = { code: 'LAB-001', secrets: 'none' as const };
    const page = await service.read({ filter });
    expect(stats.matching).toHaveBeenCalledWith(filter);
    expect(page.conversations.map((c) => c.ref)).toEqual([
      'LAB-001-R15',
      'LAB-001-R12',
    ]);
    expect(page).toMatchObject({ matched: 3, noLog: 1, window: { runs: 3 } });
  });

  it("reads practice runs when the filter asks, naming each one's player", async () => {
    const { service, stats, runs } = build([
      aRow(15, { practicePlayer: 'listener' }),
      aRow(14),
    ]);
    const filter = { code: 'LAB-001', players: 'all' as const };
    const page = await service.read({ filter });
    expect(stats.matching).toHaveBeenCalledWith(filter);
    expect(runs.find.mock.calls[0][0].select).toContain('practicePlayer');
    expect(page.conversations[0].practicePlayer).toBe('listener');
    expect(page.conversations[1]).not.toHaveProperty('practicePlayer');
  });

  it('pages by count, and goes on from the cursor', async () => {
    const { service } = build();
    const first = await service.read({ filter: {} }, { limit: 2 });
    expect(first.conversations.map((c) => c.ref)).toEqual([
      'LAB-001-R15',
      'LAB-001-R14',
    ]);
    expect(first.next).toBe('R12@1');
    const second = await service.read(
      { filter: {} },
      { limit: 2, cursor: first.next! },
    );
    expect(second.conversations.map((c) => c.ref)).toEqual(['LAB-001-R12']);
    expect(second.next).toBeNull();
  });

  it('splits a conversation too long for one answer, and loses no line', async () => {
    const chars = 400;
    const big = aRow(15, { transcript: lines(300, chars) });
    const { service } = build([big, aRow(14)]);
    const seen: number[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const page = await service.read({ filter: {} }, { cursor });
      pages += 1;
      const text = JSON.stringify(page);
      expect(text.length).toBeLessThanOrEqual(
        ROLEPLAY_LAB_LIMITS.MCP_ANSWER_CHARS_MAX,
      );
      for (const c of page.conversations) {
        if (c.ref === 'LAB-001-R15') seen.push(...c.lines.map((l) => l.seq));
      }
      cursor = page.next ?? undefined;
    } while (cursor && pages < 20);
    expect(pages).toBeGreaterThan(2);
    expect(seen).toEqual(Array.from({ length: 300 }, (_, i) => i + 1));
  });

  it('marks the parts of a split conversation, and keeps its feedback on the first', async () => {
    const big = aRow(14, { transcript: lines(300, 400) });
    const { service } = build([big]);
    const first = await service.read({ refs: ['LAB-001-R14'] });
    expect(first.conversations[0].part?.fromSeq).toBe(1);
    expect(first.conversations[0].feedback).toHaveLength(1);
    const cursor = parseCursor(first.next);
    expect(cursor?.runNumber).toBe(14);
    const second = await service.read(
      { refs: ['LAB-001-R14'] },
      { cursor: first.next! },
    );
    expect(second.conversations[0].part?.fromSeq).toBe(cursor?.seq);
    expect(second.conversations[0]).not.toHaveProperty('feedback');
  });

  it('starts a new conversation on the next page rather than splitting it', async () => {
    const { service } = build([
      aRow(15, { transcript: lines(70, 400) }),
      aRow(14, { transcript: lines(70, 400) }),
    ]);
    const first = await service.read({ filter: {} });
    expect(first.conversations.map((c) => c.ref)).toEqual(['LAB-001-R15']);
    expect(first.conversations[0]).not.toHaveProperty('part');
    expect(first.next).toBe('R14@1');
  });

  it('loads activity only when asked', async () => {
    const { service, runs } = build();
    await service.read({ refs: ['LAB-001-R15'] });
    expect(runs.find.mock.calls[1][0].select).not.toContain('activity');
    const page = await service.read(
      { refs: ['LAB-001-R15'] },
      { withActivity: true },
    );
    expect(runs.find.mock.calls[3][0].select).toContain('activity');
    expect(page.conversations[0].lines[1].then).toEqual([
      { t: 6, agent: 'mind', kind: 'appraisal', text: 'ok' },
    ]);
  });

  it('refuses a cursor it did not give', async () => {
    const { service } = build();
    await expect(
      service.read({ filter: {} }, { cursor: 'page 2' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.read({ refs: ['LAB-001-R15'] }, { cursor: 'R14@1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
