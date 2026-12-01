import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import * as request from 'supertest';
import { IS_PUBLIC_KEY } from 'src/auth/decorators/auth.metadata';
import { FEATURE_TOGGLE_KEY } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { TRUSTED_PROXY_HOPS } from 'src/common/constants/network.constants';
import { AppConfigService } from 'src/config/config.service';
import { RATE_LIMIT_KEY } from 'src/rate-limit/constants/rate.limit.constants';
import { registeredThrottlers } from 'src/rate-limit/rate-limit.throttlers';
import { HandbookFlagsAdminController } from '../handbook-flags-admin.controller';
import {
  HANDBOOK_PUBLIC_RATE_LIMITS,
  HandbookPublicController,
} from '../handbook-public.controller';
import { HandbookFlagsService } from '../../service/handbook-flags.service';
import { HandbookPublicService } from '../../service/handbook-public.service';

const OTP = { limit: 5, ttl: 600_000 };

describe('HandbookPublicController', () => {
  let app: INestApplication;
  const service = {
    frontDoor: jest.fn(),
    tree: jest.fn(),
    chapter: jest.fn(),
    search: jest.fn(),
    sitemap: jest.fn(),
    submitFeedback: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    service.frontDoor.mockResolvedValue({ slug: 'ai' });
    service.chapter.mockResolvedValue({ id: 'c1' });
    service.search.mockResolvedValue({ results: [] });
    service.sitemap.mockResolvedValue({ entries: [] });
    service.submitFeedback.mockResolvedValue(undefined);
    service.tree.mockResolvedValue({
      notModified: false,
      etag: 'W/"abc"',
      body: { nodes: [] },
    });
    const moduleRef = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot({ throttlers: registeredThrottlers(OTP) }),
      ],
      controllers: [HandbookPublicController],
      providers: [
        { provide: HandbookPublicService, useValue: service },
        // isLocal switches the guard off; this is how it runs everywhere else.
        { provide: AppConfigService, useValue: { isLocal: false } },
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    (app as NestExpressApplication).set('trust proxy', TRUSTED_PROXY_HOPS);
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    await app.init();
  });
  afterEach(async () => {
    await app?.close();
  });

  const base = '/api/v1/public/books/ai';
  const from = (ip: string) => ({ 'X-Forwarded-For': ip });

  it('is public and every route is rate limited', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, HandbookPublicController)).toBe(
      true,
    );
    const proto = HandbookPublicController.prototype as unknown as Record<
      string,
      () => void
    >;
    const handlers = Object.getOwnPropertyNames(proto).filter(
      (n) => n !== 'constructor',
    );
    expect(handlers.sort()).toEqual([
      'chapter',
      'feedback',
      'frontDoor',
      'search',
      'sitemap',
      'tree',
    ]);
    for (const name of handlers) {
      expect({
        name,
        limited: !!Reflect.getMetadata(RATE_LIMIT_KEY, proto[name]),
      }).toEqual({ name, limited: true });
    }
  });

  it('feedback is configured at 20 a minute, search at 30', () => {
    expect(HANDBOOK_PUBLIC_RATE_LIMITS.feedback).toMatchObject({
      LIMIT: 20,
      TTL_MS: 60_000,
    });
    expect(HANDBOOK_PUBLIC_RATE_LIMITS.search).toMatchObject({
      LIMIT: 30,
      TTL_MS: 60_000,
    });
  });

  it('answers 204 with no body to a valid note', async () => {
    const res = await request(app.getHttpServer())
      .post(`${base}/feedback`)
      .send({
        chapterId: '9f4d1e0a-5b0c-4a45-8f4e-0a1b2c3d4e5f',
        revision: 1,
        kind: 'unclear',
        text: 'hi',
      })
      .expect(204);
    expect(res.text).toBe('');
    expect(service.submitFeedback).toHaveBeenCalledWith(
      'ai',
      expect.objectContaining({ kind: 'unclear', text: 'hi' }),
    );
  });

  it.each([
    [{ chapterId: 'nope', revision: 1, kind: 'wrong' }],
    [
      {
        chapterId: '9f4d1e0a-5b0c-4a45-8f4e-0a1b2c3d4e5f',
        revision: 0,
        kind: 'wrong',
      },
    ],
    [
      {
        chapterId: '9f4d1e0a-5b0c-4a45-8f4e-0a1b2c3d4e5f',
        revision: 1.5,
        kind: 'wrong',
      },
    ],
    [
      {
        chapterId: '9f4d1e0a-5b0c-4a45-8f4e-0a1b2c3d4e5f',
        revision: 1,
        kind: 'spam',
      },
    ],
    [
      {
        chapterId: '9f4d1e0a-5b0c-4a45-8f4e-0a1b2c3d4e5f',
        revision: 1,
        kind: 'wrong',
        text: 5,
      },
    ],
    [
      {
        chapterId: '9f4d1e0a-5b0c-4a45-8f4e-0a1b2c3d4e5f',
        revision: 1,
        kind: 'wrong',
        text: 'x'.repeat(2001),
      },
    ],
  ])('rejects the invalid note %j with 400', async (body) => {
    await request(app.getHttpServer())
      .post(`${base}/feedback`)
      .send(body)
      .expect(400);
    expect(service.submitFeedback).not.toHaveBeenCalled();
  });

  it('refuses the 21st note from one address in a minute, and counts addresses separately', async () => {
    const note = {
      chapterId: '9f4d1e0a-5b0c-4a45-8f4e-0a1b2c3d4e5f',
      revision: 1,
      kind: 'wrong',
    };
    const post = (ip: string) =>
      request(app.getHttpServer())
        .post(`${base}/feedback`)
        .set(from(ip))
        .send(note);
    for (let n = 1; n <= 20; n++) await post('203.0.113.7').expect(204);
    const refused = await post('203.0.113.7').expect(429);
    expect(refused.headers['retry-after']).toBeDefined();
    expect(refused.body.message).toBe(
      HANDBOOK_PUBLIC_RATE_LIMITS.feedback.MESSAGE,
    );
    await post('203.0.113.8').expect(204);
    expect(service.submitFeedback).toHaveBeenCalledTimes(21);
  });

  it('refuses the 31st search from one address in a minute', async () => {
    const search = (ip: string) =>
      request(app.getHttpServer()).get(`${base}/search?q=models`).set(from(ip));
    for (let n = 1; n <= 30; n++) await search('203.0.113.9').expect(200);
    await search('203.0.113.9').expect(429);
    await search('203.0.113.10').expect(200);
  });

  it('the feedback route never reads the client address', async () => {
    await request(app.getHttpServer())
      .post(`${base}/feedback`)
      .set(from('198.51.100.23'))
      .send({
        chapterId: '9f4d1e0a-5b0c-4a45-8f4e-0a1b2c3d4e5f',
        revision: 1,
        kind: 'wrong',
      })
      .expect(204);
    expect(JSON.stringify(service.submitFeedback.mock.calls)).not.toContain(
      '198.51.100.23',
    );
  });

  describe('GET tree', () => {
    it('sends the ETag and a 60 second public cache', async () => {
      const res = await request(app.getHttpServer())
        .get(`${base}/tree`)
        .expect(200);
      expect(res.headers.etag).toBe('W/"abc"');
      expect(res.headers['cache-control']).toBe('public, max-age=60');
      expect(service.tree).toHaveBeenCalledWith('ai', undefined);
    });

    it('answers 304 with no body when the service says not modified, and passes If-None-Match on', async () => {
      service.tree.mockResolvedValue({ notModified: true, etag: 'W/"abc"' });
      const res = await request(app.getHttpServer())
        .get(`${base}/tree`)
        .set('If-None-Match', 'W/"abc"')
        .expect(304);
      expect(res.text).toBe('');
      expect(res.headers.etag).toBe('W/"abc"');
      expect(service.tree).toHaveBeenCalledWith('ai', 'W/"abc"');
    });
  });

  it('passes the wildcard path through as segments', async () => {
    await request(app.getHttpServer())
      .get(`${base}/chapters/found/models/learn`)
      .expect(200);
    expect(service.chapter).toHaveBeenCalledWith('ai', [
      'found',
      'models',
      'learn',
    ]);
  });

  it('passes q and limit straight to the service', async () => {
    await request(app.getHttpServer())
      .get(`${base}/search?q=how%20models&limit=7`)
      .expect(200);
    expect(service.search).toHaveBeenCalledWith('ai', 'how models', '7');
  });
});

describe('HandbookFlagsAdminController', () => {
  const proto = HandbookFlagsAdminController.prototype as unknown as Record<
    string,
    () => void
  >;

  it('every route needs the handbook toggle and none is public', () => {
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, HandbookFlagsAdminController),
    ).toBeUndefined();
    for (const name of ['list', 'update']) {
      const meta = Reflect.getMetadata(FEATURE_TOGGLE_KEY, proto[name]);
      expect(meta).toMatchObject({ featureKey: FeatureToggleKey.HANDBOOK });
    }
  });

  it('is mounted under the book, at flags', () => {
    expect(Reflect.getMetadata('path', HandbookFlagsAdminController)).toBe(
      'handbooks/:slug/flags',
    );
  });

  it('delegates list and patch to the service', async () => {
    const flags = {
      list: jest.fn().mockResolvedValue({ flags: [] }),
      setStatus: jest.fn().mockResolvedValue({ id: 'f' }),
    };
    const controller = new HandbookFlagsAdminController(
      flags as unknown as HandbookFlagsService,
    );
    await controller.list('ai', 'new');
    await controller.update('ai', 'f1', { status: 'seen' });
    expect(flags.list).toHaveBeenCalledWith('ai', 'new');
    expect(flags.setStatus).toHaveBeenCalledWith('ai', 'f1', 'seen');
  });
});
