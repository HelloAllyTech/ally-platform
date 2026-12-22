import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { RoleplaySessionLogsRepository } from 'src/roleplay-session-logs/repository/roleplay-session-logs.repository';
import { IntegrityReviewService } from '../integrity-review.service';

/** The review queue's raw SQL on real Postgres: enqueue, claim, save, backfill and reads. */
describePg('Integrity review queue (Postgres)', () => {
  let dataSource: DataSource;
  let service: IntegrityReviewService;
  const TENANT = 'integrity-review-pg';

  const completion = { complete: jest.fn() };
  const ai = { assessIntegrityRules: jest.fn() };
  const prompts = {
    getPromptByCode: jest.fn().mockResolvedValue('{{scenario}} {{transcript}}'),
  };

  async function seed(suffix: string, turns: string[]): Promise<string> {
    const [row] = await dataSource.query(
      `INSERT INTO scenario_sessions ("tenant_id", "roomId", "scenarioId", "counselorId", "status", "endedAt")
       VALUES ($1, $2, 1, 1, 'ENDED', now() - interval '10 minutes') RETURNING id`,
      [TENANT, `${TENANT}-${suffix}`],
    );
    for (const [i, content] of turns.entries()) {
      await dataSource.query(
        `INSERT INTO scenario_session_messages ("tenant_id", "scenarioSessionId", "senderId", "content", "startSeconds", "endSeconds", "messageType")
         VALUES ($1, $2, 7, $3, $4, $5, 'text')`,
        [TENANT, row.id, content, i, i + 1],
      );
    }
    return row.id;
  }

  const rowFor = async (id: string) =>
    (
      await dataSource.query(
        `SELECT * FROM scenario_session_integrity_reviews WHERE "scenarioSessionId" = $1`,
        [id],
      )
    )[0];

  const answer = (verdict: string) => ({
    text: JSON.stringify({ verdict, lines: [2], reason: 'why' }),
    model: 'm',
  });

  beforeAll(async () => {
    dataSource = await openTestDataSource();
    service = new IntegrityReviewService(
      completion as never,
      prompts as never,
      ai as never,
      { roleplayIntegrityReview: true } as never,
      dataSource,
    );
  });

  beforeEach(() => {
    jest.clearAllMocks();
    ai.assessIntegrityRules.mockResolvedValue({ level: 'clear', details: [] });
  });

  afterEach(async () => {
    for (const table of [
      'scenario_session_integrity_reviews',
      'scenario_session_messages',
      'scenario_sessions',
    ]) {
      await dataSource.query(`DELETE FROM ${table} WHERE "tenant_id" = $1`, [
        TENANT,
      ]);
    }
  });

  afterAll(() => closeTestDataSource(dataSource));

  it('queues an ended session once, reviews it and shows it in the logs', async () => {
    const id = await seed('a', [
      'hello there',
      'what would you like me to say',
    ]);
    await service.enqueueRecent();
    await service.enqueueRecent();
    completion.complete
      .mockResolvedValueOnce(answer('helped'))
      .mockResolvedValueOnce(answer('ai'));
    await service.drain();

    const row = await rowFor(id);
    expect(row.status).toBe('done');
    expect(row.flag).toBe('ai_likely');
    expect(row.evidence).toEqual([
      { line: 2, text: 'what would you like me to say' },
    ]);
    expect(await service.progress(TENANT)).toEqual({ ai_likely: 1 });

    const repo = new RoleplaySessionLogsRepository(dataSource);
    expect((await repo.findIntegrityReview(id))?.flag).toBe('ai_likely');
    const list = await repo.list({
      tenantId: TENANT,
      integrityFlag: 'ai_likely',
    } as never);
    expect(list.total).toBe(1);
    expect(list.rows[0].integrityFlag).toBe('ai_likely');
  });

  it('marks too little speech as not checked without a model call', async () => {
    const id = await seed('b', ['hi']);
    await service.enqueueRecent();
    await service.drain();
    expect((await rowFor(id)).flag).toBe('not_checked');
    expect(completion.complete).not.toHaveBeenCalled();
  });

  it('keeps a failed session waiting, then gives up as not checked', async () => {
    const id = await seed('c', ['one', 'two']);
    await service.enqueueRecent();
    ai.assessIntegrityRules.mockRejectedValue(new Error('down'));
    await service.drain();
    expect(await rowFor(id)).toMatchObject({ status: 'pending', attempts: 1 });
    for (let i = 0; i < 2; i++) {
      await dataSource.query(
        `UPDATE scenario_session_integrity_reviews SET "updatedAt" = now() - interval '1 hour'
          WHERE "scenarioSessionId" = $1`,
        [id],
      );
      await service.drain();
    }
    expect(await rowFor(id)).toMatchObject({
      status: 'done',
      flag: 'not_checked',
      attempts: 3,
    });
  });

  it('backfills chosen roleplays and only redoes them on recheck', async () => {
    await seed('d', ['hi']);
    expect(await service.backfill(TENANT, [1])).toEqual({ queued: 1 });
    expect(await service.backfill(TENANT, [2])).toEqual({ queued: 0 });
    expect(await service.backfill(TENANT, [1])).toEqual({ queued: 0 });
    expect(await service.backfill(TENANT, [1], true)).toEqual({ queued: 1 });
    // Let the background drain the backfill started finish before cleanup.
    await new Promise((resolve) => setTimeout(resolve, 500));
  });
});
