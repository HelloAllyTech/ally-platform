import {
  INestApplication,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuthGuard } from '@nestjs/passport';
import * as request from 'supertest';
import { FEATURE_TOGGLE_KEY } from 'src/auth/decorators/feature-toggle.decorator';
import { ORG_SCOPED_ROUTE_KEY } from 'src/auth/decorators/org-scoped-route.decorator';
import { FeatureToggleGuard } from 'src/auth/guards/feature-toggle.guard';
import { PermissionsGuard } from 'src/auth/guards/permissions.guard';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { LearnerDataAnalyticsController } from '../learner-data-analytics.controller';
import { LearnerDataAnalyticsService } from '../../service/learner-data-analytics.service';

describe('LearnerDataAnalyticsController', () => {
  let app: INestApplication;
  const service = {
    getLearnerExport: jest.fn(),
    getLearnerActivity: jest.fn(),
    getCourseSubmissions: jest.fn(),
    getCourseItem: jest.fn(),
    getQuizResponses: jest.fn(),
    getChatbotUsage: jest.fn(),
  };
  const allow = { canActivate: () => true };
  const UUID = '00000000-0000-4000-8000-0000000000d1';

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [LearnerDataAnalyticsController],
      providers: [{ provide: LearnerDataAnalyticsService, useValue: service }],
    })
      .overrideGuard(AuthGuard('jwt'))
      .useValue(allow)
      .overrideGuard(PermissionsGuard)
      .useValue(allow)
      .overrideGuard(FeatureToggleGuard)
      .useValue(allow)
      .compile();
    app = module.createNestApplication();
    // The same pipe main.ts installs.
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  describe('access', () => {
    it.each([
      'getLearners',
      'getLearnerActivity',
      'getCourseSubmissions',
      'getQuizResponses',
      'getChatbotUsage',
    ] as const)(
      '%s needs the Analytics toggle and is marked org-scoped',
      (handler) => {
        const fn = LearnerDataAnalyticsController.prototype[handler];
        expect(Reflect.getMetadata(FEATURE_TOGGLE_KEY, fn)).toMatchObject({
          featureKey: FeatureToggleKey.ANALYTICS,
        });
        expect(Reflect.getMetadata(ORG_SCOPED_ROUTE_KEY, fn)).toEqual({
          queryParam: 'tenantId',
        });
      },
    );
  });

  describe('GET /v1/analytics/learner-data/learners', () => {
    it('passes parsed paging and filters to the service', async () => {
      service.getLearnerExport.mockResolvedValue({ data: [], total: 0 });
      await request(app.getHttpServer())
        .get(
          '/v1/analytics/learner-data/learners?limit=25&offset=50&tenantId=org-1&search=ali',
        )
        .expect(200);
      expect(service.getLearnerExport).toHaveBeenCalledWith({
        limit: 25,
        offset: 50,
        tenantId: 'org-1',
        search: 'ali',
      });
    });

    it.each(['limit=0', 'limit=201', 'limit=abc', 'offset=-1'])(
      'rejects %s',
      async (qs) => {
        await request(app.getHttpServer())
          .get(`/v1/analytics/learner-data/learners?${qs}`)
          .expect(400);
        expect(service.getLearnerExport).not.toHaveBeenCalled();
      },
    );

    it('rejects a tenantId that is not a uuid or code', async () => {
      await request(app.getHttpServer())
        .get('/v1/analytics/learner-data/learners?tenantId=a%20b;drop')
        .expect(400);
    });
  });

  describe('GET /v1/analytics/learner-data/learners/:userId/activity', () => {
    it('parses the user id as a number', async () => {
      service.getLearnerActivity.mockResolvedValue({ learner: {} });
      await request(app.getHttpServer())
        .get(`/v1/analytics/learner-data/learners/42/activity?trackId=${UUID}`)
        .expect(200);
      expect(service.getLearnerActivity).toHaveBeenCalledWith(42, {
        trackId: UUID,
      });
    });

    it('rejects a non-numeric user id and a bad track id', async () => {
      await request(app.getHttpServer())
        .get('/v1/analytics/learner-data/learners/abc/activity')
        .expect(400);
      await request(app.getHttpServer())
        .get('/v1/analytics/learner-data/learners/1/activity?trackId=nope')
        .expect(400);
      await request(app.getHttpServer())
        .get('/v1/analytics/learner-data/learners/1/activity?limit=501')
        .expect(400);
    });

    it('answers 404 for an unknown learner', async () => {
      service.getLearnerActivity.mockRejectedValue(
        new NotFoundException('Learner 9 not found'),
      );
      await request(app.getHttpServer())
        .get('/v1/analytics/learner-data/learners/9/activity')
        .expect(404);
    });
  });

  describe('GET /v1/analytics/learner-data/courses/:trackId/submissions', () => {
    it('passes the filters on', async () => {
      service.getCourseSubmissions.mockResolvedValue({ data: [] });
      await request(app.getHttpServer())
        .get(
          `/v1/analytics/learner-data/courses/${UUID}/submissions?kind=journal&since=2026-12-01&limit=10`,
        )
        .expect(200);
      expect(service.getCourseSubmissions).toHaveBeenCalledWith(UUID, {
        kind: 'journal',
        since: '2026-12-01',
        limit: 10,
      });
    });

    it('rejects a course id that is not a uuid and an unknown kind', async () => {
      await request(app.getHttpServer())
        .get('/v1/analytics/learner-data/courses/12/submissions')
        .expect(400);
      await request(app.getHttpServer())
        .get(`/v1/analytics/learner-data/courses/${UUID}/submissions?kind=chat`)
        .expect(400);
      await request(app.getHttpServer())
        .get(
          `/v1/analytics/learner-data/courses/${UUID}/submissions?since=yesterday`,
        )
        .expect(400);
    });
  });

  describe('GET /v1/analytics/learner-data/courses/:trackId/items/:itemId', () => {
    const ITEM = '00000000-0000-4000-8000-0000000000e1';

    it('needs the Analytics toggle, and is not open to org-restricted admins', () => {
      const fn = LearnerDataAnalyticsController.prototype.getCourseItem;
      expect(Reflect.getMetadata(FEATURE_TOGGLE_KEY, fn)).toMatchObject({
        featureKey: FeatureToggleKey.ANALYTICS,
      });
      expect(Reflect.getMetadata(ORG_SCOPED_ROUTE_KEY, fn)).toBeUndefined();
    });

    it('passes both ids on, and rejects ones that are not uuids', async () => {
      service.getCourseItem.mockResolvedValue({ itemId: ITEM });
      await request(app.getHttpServer())
        .get(`/v1/analytics/learner-data/courses/${UUID}/items/${ITEM}`)
        .expect(200);
      expect(service.getCourseItem).toHaveBeenCalledWith(UUID, ITEM);
      await request(app.getHttpServer())
        .get(`/v1/analytics/learner-data/courses/${UUID}/items/7`)
        .expect(400);
    });

    it('answers 404 for an item that is not in the course', async () => {
      service.getCourseItem.mockRejectedValue(new NotFoundException('nope'));
      await request(app.getHttpServer())
        .get(`/v1/analytics/learner-data/courses/${UUID}/items/${ITEM}`)
        .expect(404);
    });
  });

  describe('GET /v1/analytics/learner-data/courses/:trackId/items/:itemId/responses', () => {
    const ITEM = '00000000-0000-4000-8000-0000000000e1';
    const url = `/v1/analytics/learner-data/courses/${UUID}/items/${ITEM}/responses`;

    it('passes the attempt choice, window and paging on', async () => {
      service.getQuizResponses.mockResolvedValue({ questions: [] });
      await request(app.getHttpServer())
        .get(`${url}?attempt=first&since=2026-12-01&tenantId=allen1&limit=20`)
        .expect(200);
      expect(service.getQuizResponses).toHaveBeenCalledWith(UUID, ITEM, {
        attempt: 'first',
        since: '2026-12-01',
        tenantId: 'allen1',
        limit: 20,
      });
    });

    it('rejects an unknown attempt choice, a bad date and an oversize page', async () => {
      await request(app.getHttpServer()).get(`${url}?attempt=best`).expect(400);
      await request(app.getHttpServer()).get(`${url}?since=lately`).expect(400);
      await request(app.getHttpServer()).get(`${url}?limit=500`).expect(400);
    });
  });

  describe('GET /v1/analytics/learner-data/chatbots/usage', () => {
    it('passes the window on', async () => {
      service.getChatbotUsage.mockResolvedValue({ data: [] });
      await request(app.getHttpServer())
        .get(
          '/v1/analytics/learner-data/chatbots/usage?from=2026-12-01&to=2026-12-20',
        )
        .expect(200);
      expect(service.getChatbotUsage).toHaveBeenCalledWith({
        from: '2026-12-01',
        to: '2026-12-20',
      });
    });

    it('rejects a date that is not a date', async () => {
      await request(app.getHttpServer())
        .get('/v1/analytics/learner-data/chatbots/usage?from=soon')
        .expect(400);
    });
  });
});
