import {
  Controller,
  ForbiddenException,
  Get,
  INestApplication,
  MiddlewareConsumer,
  Module,
  Param,
  Post,
  RequestMethod,
  VersioningType,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import type { PosthogQueryService } from 'src/ux-signals/service/posthog-query.service';
import { EndpointUsageMiddleware } from '../middleware/endpoint-usage.middleware';
import {
  CleanupEvidenceService,
  screenOf,
} from '../service/cleanup-evidence.service';
import { EndpointUsageService } from '../service/endpoint-usage.service';

@Controller('v1/things')
class ThingsController {
  @Get(':id')
  one(@Param('id') id: string) {
    return { id };
  }
  @Post('closed')
  closed() {
    throw new ForbiddenException();
  }
  @Get(':id/never')
  never() {
    return {};
  }
}

const query = jest.fn();

@Module({
  controllers: [ThingsController],
  providers: [
    EndpointUsageService,
    { provide: DataSource, useValue: { query } },
  ],
})
class ThingsModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(EndpointUsageMiddleware)
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}

describe('endpoint usage', () => {
  let app: INestApplication;
  let usage: EndpointUsageService;

  beforeEach(async () => {
    query.mockReset().mockResolvedValue([]);
    const ref = await Test.createTestingModule({
      imports: [ThingsModule],
    }).compile();
    app = ref.createNestApplication();
    // As main.ts sets it up.
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    await app.init();
    usage = app.get(EndpointUsageService);
  });
  afterEach(() => app.close());

  const saved = () =>
    query.mock.calls.map(([, [, methods, routes, hits, refused]]) =>
      (methods as string[]).map((m, i) => [m, routes[i], hits[i], refused[i]]),
    );

  it('counts by route template, refused calls included, and never an id or an unknown address', async () => {
    await request(app.getHttpServer()).get('/api/v1/things/secret-id?q=1');
    await request(app.getHttpServer()).get('/api/v1/things/other');
    await request(app.getHttpServer()).post('/api/v1/things/closed');
    await request(app.getHttpServer()).get('/api/v1/nothing/here');
    await usage.flush();
    expect(saved()).toEqual([
      [
        ['GET', '/v1/things/:id', 2, 0],
        ['POST', '/v1/things/closed', 1, 1],
      ],
    ]);
    expect(JSON.stringify(query.mock.calls)).not.toContain('secret-id');
  });

  it('writes nothing when nothing was called', async () => {
    await usage.flush();
    expect(query).not.toHaveBeenCalled();
  });

  it('keeps the counts when a write fails, and adds what came since', async () => {
    query.mockRejectedValueOnce(new Error('down'));
    usage.record('GET', '/v1/a', 200);
    await expect(usage.flush()).resolves.toBeUndefined();
    usage.record('GET', '/v1/a', 200);
    await usage.flush();
    expect(saved()[1]).toEqual([['GET', '/v1/a', 2, 0]]);
  });

  it('lists routes never called, or only refused, from what the app really serves', async () => {
    query
      .mockResolvedValueOnce([{ since: '2026-10-01', days: 90 }])
      .mockResolvedValueOnce([
        { method: 'GET', path: '/v1/things/:id', hits: 5, refused: 1 },
        { method: 'POST', path: '/v1/things/closed', hits: 3, refused: 3 },
      ]);
    const evidence = new CleanupEvidenceService(
      app.get(DataSource),
      app.get(HttpAdapterHost),
      { enabled: false } as PosthogQueryService,
    );
    await expect(evidence.endpoints(90, 0)).resolves.toEqual({
      measuredSince: '2026-10-01',
      daysMeasured: 90,
      windowDays: 90,
      totalRoutes: 3,
      groups: [
        {
          base: '/v1/things',
          total: 3,
          quiet: ['POST /closed (3 calls, 3 refused)', 'GET /:id/never'],
        },
      ],
    });
  });
});

describe('screens', () => {
  it('hides ids and tokens in an address', () => {
    expect(screenOf('/users/42/edit')).toBe('/users/:id/edit');
    expect(screenOf('/chat/0b7c9d1e-1111-4222-8333-444455556666')).toBe(
      '/chat/:id',
    );
    expect(screenOf('/invite/a@b.org')).toBe('/invite/:id');
  });

  it('adds up one screen, and leaves the talker page out', async () => {
    const posthog = {
      enabled: true,
      query: jest.fn().mockResolvedValue({
        columns: [],
        results: [
          ['admin', '/users/1', 2, '2026-12-01'],
          ['admin', '/users/2', 3, '2026-12-05'],
          ['help', '/talk/abc', 9, '2026-12-05'],
        ],
      }),
    } as unknown as PosthogQueryService;
    const evidence = new CleanupEvidenceService(
      {} as DataSource,
      {} as HttpAdapterHost,
      posthog,
    );
    expect((await evidence.screens(90)).screens).toEqual([
      {
        host: 'admin',
        path: '/users/:id',
        views: 5,
        lastOpened: '2026-12-05',
      },
    ]);
  });

  it('says it is unavailable, not empty, without PostHog', async () => {
    const evidence = new CleanupEvidenceService(
      {} as DataSource,
      {} as HttpAdapterHost,
      { enabled: false } as PosthogQueryService,
    );
    expect(await evidence.screens(90)).toMatchObject({ available: false });
  });
});
