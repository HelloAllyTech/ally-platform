import type { HttpAdapterHost } from '@nestjs/core';
import { DataSource } from 'typeorm';
import type { PosthogQueryService } from 'src/ux-signals/service/posthog-query.service';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { CleanupEvidenceService } from '../service/cleanup-evidence.service';
import { EndpointUsageService } from '../service/endpoint-usage.service';

describePg('code cleanup on Postgres', () => {
  let dataSource: DataSource;
  let evidence: CleanupEvidenceService;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
    await dataSource.query('TRUNCATE "endpoint_usage_daily"');
    evidence = new CleanupEvidenceService(
      dataSource,
      {
        httpAdapter: {
          getInstance: () => ({
            router: {
              stack: [
                { route: { path: '/api/v1/a/:id', methods: { get: true } } },
                { route: { path: '/api/v1/a/old', methods: { post: true } } },
              ],
            },
          }),
        },
      } as unknown as HttpAdapterHost,
      { enabled: false } as PosthogQueryService,
    );
  });
  afterAll(() => closeTestDataSource(dataSource));

  it('adds the counts of two replicas and reads them back', async () => {
    for (const replica of [1, 2]) {
      const usage = new EndpointUsageService(dataSource);
      for (let i = 0; i < replica; i++) usage.record('GET', '/v1/a/:id', 200);
      usage.record('POST', '/v1/a/old', 403);
      await usage.flush();
    }
    await expect(evidence.endpoints(90, 0)).resolves.toMatchObject({
      daysMeasured: 1,
      totalRoutes: 2,
      groups: [
        { base: '/v1/a', total: 2, quiet: ['POST /old (2 calls, 2 refused)'] },
      ],
    });
    // Three good calls is within a limit of three.
    expect((await evidence.endpoints(90, 3)).groups[0].quiet).toHaveLength(2);
  });

  it('reads table activity and toggles', async () => {
    expect((await evidence.tables()).unwritten).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ table: expect.any(String) }),
      ]),
    );
    expect((await evidence.toggles())[0]).toMatchObject({
      key: expect.any(String),
      peopleOn: expect.any(Number),
    });
  });
});
