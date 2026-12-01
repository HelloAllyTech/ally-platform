import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import * as request from 'supertest';
import { IS_PUBLIC_KEY } from 'src/auth/decorators/auth.metadata';
import { FEATURE_TOGGLE_KEY } from 'src/auth/decorators/feature-toggle.decorator';
import { PERMISSIONS_KEY } from 'src/auth/decorators/permissions.decorator';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { TRUSTED_PROXY_HOPS } from 'src/common/constants/network.constants';
import { AppConfigService } from 'src/config/config.service';
import { RATE_LIMIT_KEY } from 'src/rate-limit/constants/rate.limit.constants';
import { registeredThrottlers } from 'src/rate-limit/rate-limit.throttlers';
import { HANDBOOK_READER_RATE_LIMITS } from '../../constants/handbook-reader.constants';
import { HandbookReaderService } from '../../service/handbook-reader.service';
import { HandbookReaderController } from '../handbook-reader.controller';

const OTP = { limit: 5, ttl: 600_000 };
const C1 = '9f4d1e0a-5b0c-4a45-8f4e-0a1b2c3d4e5f';
const N1 = '2b1c3d4e-5f60-4a71-8b92-a3b4c5d6e7f8';

/** Stands in for the JWT guard: the caller is whoever `x-test-user` names, or nobody. */
class FakeJwtGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const id = Number(req.headers['x-test-user']);
    if (!id) throw new UnauthorizedException();
    req.user = { id, username: `u${id}`, tenantId: 't' };
    return true;
  }
}

describe('HandbookReaderController', () => {
  let app: INestApplication;
  const service = {
    getState: jest.fn(),
    syncState: jest.fn(),
    addBookmark: jest.fn(),
    removeBookmark: jest.fn(),
    listNotes: jest.fn(),
    createNote: jest.fn(),
    updateNote: jest.fn(),
    deleteNote: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    service.getState.mockResolvedValue({
      prefs: {},
      progress: {},
      bookmarks: [],
    });
    service.syncState.mockResolvedValue({
      prefs: {},
      progress: {},
      bookmarks: [],
    });
    service.listNotes.mockResolvedValue({ notes: [] });
    service.createNote.mockResolvedValue({ id: N1 });
    service.updateNote.mockResolvedValue({ id: N1 });
    const moduleRef = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot({ throttlers: registeredThrottlers(OTP) }),
      ],
      controllers: [HandbookReaderController],
      providers: [
        { provide: HandbookReaderService, useValue: service },
        { provide: AppConfigService, useValue: { isLocal: false } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(FakeJwtGuard)
      .compile();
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

  const base = '/api/v1/books/ai/me';
  const as = (user: number) => ({ 'x-test-user': String(user) });

  describe('who may call it', () => {
    it('needs a login, and only a login: no role, permission, admin toggle or public opt-out', () => {
      expect(
        Reflect.getMetadata(GUARDS_METADATA, HandbookReaderController),
      ).toEqual([JwtAuthGuard]);
      expect(
        Reflect.getMetadata(IS_PUBLIC_KEY, HandbookReaderController),
      ).toBeUndefined();
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, HandbookReaderController),
      ).toBeUndefined();
      const proto = HandbookReaderController.prototype as unknown as Record<
        string,
        () => void
      >;
      for (const name of Object.getOwnPropertyNames(proto).filter(
        (n) => n !== 'constructor',
      )) {
        expect(
          Reflect.getMetadata(FEATURE_TOGGLE_KEY, proto[name]),
        ).toBeUndefined();
        expect(
          Reflect.getMetadata(PERMISSIONS_KEY, proto[name]),
        ).toBeUndefined();
        expect(Reflect.getMetadata(IS_PUBLIC_KEY, proto[name])).toBeUndefined();
      }
    });

    it.each([
      ['get', '/state'],
      ['put', '/state'],
      ['put', `/bookmarks/${C1}`],
      ['delete', `/bookmarks/${C1}`],
      ['get', '/notes'],
      ['post', '/notes'],
      ['patch', `/notes/${N1}`],
      ['delete', `/notes/${N1}`],
    ] as const)(
      '%s %s answers 401 without a login and never reaches the service',
      async (method, path) => {
        await request(app.getHttpServer())
          [method](`${base}${path}`)
          .send({})
          .expect(401);
        for (const fn of Object.values(service))
          expect(fn).not.toHaveBeenCalled();
      },
    );

    it('every route is rate limited per signed-in reader, not per address', () => {
      const proto = HandbookReaderController.prototype as unknown as Record<
        string,
        () => void
      >;
      const handlers = Object.getOwnPropertyNames(proto).filter(
        (n) => n !== 'constructor',
      );
      expect(handlers.sort()).toEqual([
        'addBookmark',
        'createNote',
        'deleteNote',
        'notes',
        'removeBookmark',
        'state',
        'syncState',
        'updateNote',
      ]);
      for (const name of handlers) {
        expect(Reflect.getMetadata(RATE_LIMIT_KEY, proto[name])).toMatchObject({
          key: 'userId',
        });
      }
    });

    it('counts a reader against their own limit: one exhausted, another unaffected', async () => {
      const put = (user: number) =>
        request(app.getHttpServer())
          .put(`${base}/bookmarks/${C1}`)
          .set(as(user));
      for (let n = 1; n <= HANDBOOK_READER_RATE_LIMITS.write.LIMIT; n++) {
        await put(1).expect(204);
      }
      const refused = await put(1).expect(429);
      expect(refused.headers['retry-after']).toBeDefined();
      expect(refused.body.message).toBe(
        HANDBOOK_READER_RATE_LIMITS.write.MESSAGE,
      );
      await put(2).expect(204);
    });
  });

  describe('the caller is the token user', () => {
    it('GET /state passes the slug and the token user id', async () => {
      await request(app.getHttpServer())
        .get(`${base}/state`)
        .set(as(7))
        .expect(200);
      expect(service.getState).toHaveBeenCalledWith('ai', 7);
    });

    it('a user id in the body, query or path is never used', async () => {
      await request(app.getHttpServer())
        .put(`${base}/state`)
        .set(as(7))
        .send({ userId: 99, user_id: 99, bookmarks: [C1] })
        .expect(200);
      expect(service.syncState).toHaveBeenCalledWith(
        'ai',
        7,
        expect.anything(),
      );
      await request(app.getHttpServer())
        .post(`${base}/notes?userId=99`)
        .set(as(7))
        .send({
          userId: 99,
          chapterId: C1,
          revision: 1,
          kind: 'highlight',
          anchor: { exact: 'x' },
        })
        .expect(201);
      expect(service.createNote.mock.calls[0][1]).toBe(7);
    });
  });

  describe('shapes and status codes', () => {
    it('PUT /state answers 200 with the merged state', async () => {
      const res = await request(app.getHttpServer())
        .put(`${base}/state`)
        .set(as(1))
        .send({ prefs: { theme: 'dark' }, firstSync: true })
        .expect(200);
      expect(res.body).toEqual({ prefs: {}, progress: {}, bookmarks: [] });
    });

    it('bookmarks answer 204 with no body', async () => {
      const put = await request(app.getHttpServer())
        .put(`${base}/bookmarks/${C1}`)
        .set(as(1))
        .expect(204);
      expect(put.text).toBe('');
      await request(app.getHttpServer())
        .delete(`${base}/bookmarks/${C1}`)
        .set(as(1))
        .expect(204);
      expect(service.addBookmark).toHaveBeenCalledWith('ai', 1, C1);
      expect(service.removeBookmark).toHaveBeenCalledWith('ai', 1, C1);
    });

    it('POST /notes answers 201, PATCH 200, DELETE 204', async () => {
      await request(app.getHttpServer())
        .post(`${base}/notes`)
        .set(as(1))
        .send({
          chapterId: C1,
          revision: 2,
          kind: 'note',
          anchor: { exact: 'x' },
          body: 'hi',
        })
        .expect(201);
      await request(app.getHttpServer())
        .patch(`${base}/notes/${N1}`)
        .set(as(1))
        .send({ status: 'orphaned' })
        .expect(200);
      await request(app.getHttpServer())
        .delete(`${base}/notes/${N1}`)
        .set(as(1))
        .expect(204);
      expect(service.deleteNote).toHaveBeenCalledWith('ai', 1, N1);
    });

    it('GET /notes passes the optional chapter filter', async () => {
      await request(app.getHttpServer())
        .get(`${base}/notes`)
        .set(as(1))
        .expect(200);
      expect(service.listNotes).toHaveBeenLastCalledWith('ai', 1, undefined);
      await request(app.getHttpServer())
        .get(`${base}/notes?chapterId=${C1}`)
        .set(as(1))
        .expect(200);
      expect(service.listNotes).toHaveBeenLastCalledWith('ai', 1, C1);
    });
  });

  describe('validation', () => {
    it.each([
      ['put', '/bookmarks/not-a-uuid'],
      ['delete', '/bookmarks/not-a-uuid'],
      ['patch', '/notes/not-a-uuid'],
      ['delete', '/notes/not-a-uuid'],
      ['get', '/notes?chapterId=not-a-uuid'],
    ] as const)('%s %s is a 400', async (method, path) => {
      await request(app.getHttpServer())
        [method](`${base}${path}`)
        .set(as(1))
        .send({})
        .expect(400);
    });

    it.each([
      [
        {
          chapterId: 'nope',
          revision: 1,
          kind: 'note',
          anchor: { exact: 'x' },
          body: 'b',
        },
      ],
      [
        {
          chapterId: C1,
          revision: 0,
          kind: 'note',
          anchor: { exact: 'x' },
          body: 'b',
        },
      ],
      [
        {
          chapterId: C1,
          revision: 1.5,
          kind: 'note',
          anchor: { exact: 'x' },
          body: 'b',
        },
      ],
      [
        {
          chapterId: C1,
          revision: 1,
          kind: 'comment',
          anchor: { exact: 'x' },
          body: 'b',
        },
      ],
      [{ chapterId: C1, revision: 1, kind: 'note', body: 'b' }],
      [{ chapterId: C1, revision: 1, kind: 'note', anchor: 'x', body: 'b' }],
      [
        {
          chapterId: C1,
          revision: 1,
          kind: 'note',
          anchor: { exact: 'x' },
          body: 5,
        },
      ],
      [
        {
          chapterId: C1,
          revision: 1,
          kind: 'note',
          anchor: { exact: 'x' },
          body: 'x'.repeat(8001),
        },
      ],
    ])('refuses the note %j with 400', async (body) => {
      await request(app.getHttpServer())
        .post(`${base}/notes`)
        .set(as(1))
        .send(body)
        .expect(400);
      expect(service.createNote).not.toHaveBeenCalled();
    });

    it.each([
      [{ status: 'gone' }],
      [{ revision: 0 }],
      [{ body: 5 }],
      [{ anchor: 'x' }],
    ])('refuses the patch %j with 400', async (body) => {
      await request(app.getHttpServer())
        .patch(`${base}/notes/${N1}`)
        .set(as(1))
        .send(body)
        .expect(400);
      expect(service.updateNote).not.toHaveBeenCalled();
    });

    it.each([
      [{ prefs: 'dark' }],
      [{ progress: [] }],
      [{ firstSync: 'yes' }],
      [{ last: 'x' }],
    ])('refuses the state upload %j with 400', async (body) => {
      await request(app.getHttpServer())
        .put(`${base}/state`)
        .set(as(1))
        .send(body)
        .expect(400);
      expect(service.syncState).not.toHaveBeenCalled();
    });

    it('allows null to clear a note back to a highlight', async () => {
      await request(app.getHttpServer())
        .patch(`${base}/notes/${N1}`)
        .set(as(1))
        .send({ body: null })
        .expect(200);
      expect(service.updateNote.mock.calls[0][3].body).toBeNull();
    });
  });
});
