import { SESService } from 'src/aws/service/ses.service';
import { AppConfigService } from 'src/config/config.service';
import { RedisService } from 'src/redis/service/redis.service';

import { ProductUpdateSourceRepository } from '../../repository/product-update-source.repository';
import { ProductUpdateRepository } from '../../repository/product-update.repository';
import {
  ProductUpdateDigestService,
  escapeHtml,
} from '../product-update-digest.service';
import { ProductUpdateLivenessService } from '../product-update-liveness.service';

// 18:30 IST on 30 Sep = 13:00 UTC.
const IN_DIGEST_HOUR = new Date('2026-09-30T13:00:00Z');
const OUTSIDE_DIGEST_HOUR = new Date('2026-09-30T08:00:00Z');

const update = (overrides: Record<string, unknown>) => ({
  id: 'u1',
  title: 'Characters pause more naturally',
  summary:
    'Before replying, a character now takes a breath or says a short phrase.',
  teamNotes: '- On by default.\n- Voice agent only.',
  kind: 'improved',
  audience: 'public',
  surfaces: ['web_app', 'mobile_app'],
  area: 'Roleplays',
  confidence: 0.9,
  hidden: false,
  liveAt: new Date('2026-09-30T09:00:00Z'),
  decisionReason: null,
  sources: [
    {
      repo: 'ally-ai-learn',
      prNumber: null,
      prUrl: 'https://github.com/x/compare/a...b',
    },
  ],
  ...overrides,
});

describe('ProductUpdateDigestService', () => {
  let updateRepository: { find: jest.Mock; update: jest.Mock; save: jest.Mock };
  let sesService: { sendEmail: jest.Mock };
  let redis: {
    acquireLock: jest.Mock;
    releaseLock: jest.Mock;
    get: jest.Mock;
    set: jest.Mock;
  };
  let config: {
    productUpdates: {
      digestHour: number;
      digestAllowed: boolean;
    };
    email: { sourceEmail: string };
    adminBaseUrl: string;
  };
  let recipients: { effective: jest.Mock };
  let pairs: {
    eligibleStaff: jest.Mock;
  };
  let service: ProductUpdateDigestService;

  beforeEach(() => {
    updateRepository = {
      find: jest.fn(),
      update: jest.fn().mockResolvedValue(undefined),
      save: jest.fn(async (rows) => rows),
    };
    sesService = { sendEmail: jest.fn().mockResolvedValue(true) };
    redis = {
      acquireLock: jest.fn().mockResolvedValue(true),
      releaseLock: jest.fn().mockResolvedValue(undefined),
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
    };
    recipients = {
      effective: jest.fn().mockResolvedValue(['team@example.com']),
    };
    config = {
      productUpdates: {
        digestHour: 18,
        digestAllowed: true,
      },
      email: { sourceEmail: 'no-reply@example.com' },
      adminBaseUrl: 'https://admin.example.com/',
    };
    const sourceRepository = {
      countNoiseSince: jest.fn().mockResolvedValue(7),
      countByStatus: jest.fn().mockResolvedValue({
        pending: 0,
        enriched: 2,
        consolidated: 10,
        noise: 7,
      }),
    };
    const liveness = {
      pendingDeployablesFor: jest
        .fn()
        .mockResolvedValue(new Map([['u2', ['ally-web:admin']]])),
    };
    pairs = {
      eligibleStaff: jest.fn().mockResolvedValue([]),
    };
    service = new ProductUpdateDigestService(
      updateRepository as unknown as ProductUpdateRepository,
      sourceRepository as unknown as ProductUpdateSourceRepository,
      liveness as unknown as ProductUpdateLivenessService,
      sesService as unknown as SESService,
      config as unknown as AppConfigService,
      redis as unknown as RedisService,
      recipients as never,
      pairs as never,
    );
  });

  it('never sends from a database that is not production, and never takes the lock', async () => {
    config.productUpdates.digestAllowed = false;

    expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('not-production');
    expect(redis.acquireLock).not.toHaveBeenCalled();
    expect(sesService.sendEmail).not.toHaveBeenCalled();
  });

  it('does nothing without recipients, or outside its business hour', async () => {
    recipients.effective.mockResolvedValue([]);
    expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('disabled');

    recipients.effective.mockResolvedValue(['team@example.com']);
    expect(await service.sendIfDue(OUTSIDE_DIGEST_HOUR)).toBe('not-due');
    expect(sesService.sendEmail).not.toHaveBeenCalled();
  });

  it('sends once a day: a second tick in the same hour finds the lock taken', async () => {
    redis.acquireLock.mockResolvedValueOnce(false);

    expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('already-sent');
  });

  it('stays quiet on a day with nothing to report', async () => {
    updateRepository.find.mockResolvedValue([]);

    expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('nothing-to-report');
    expect(sesService.sendEmail).not.toHaveBeenCalled();
  });

  it('reports what went live and what is waiting, then marks both announced', async () => {
    const live = update({});
    const waiting = update({
      id: 'u2',
      title: 'XP per minute chart',
      audience: 'internal',
      liveAt: null,
    });
    updateRepository.find
      .mockResolvedValueOnce([live])
      .mockResolvedValueOnce([waiting]);

    expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('sent');

    const email = sesService.sendEmail.mock.calls[0][0];
    expect(email.to).toEqual(['team@example.com']);
    expect(email.isHtml).toBe(true);
    expect(email.subject).toContain('1 live, 1 waiting');
    expect(email.body).toContain('Live for customers (1)');
    expect(email.body).toContain('waiting on the admin console');
    expect(email.body).toContain(
      '7 change(s) since the last digest were tests, docs, lint or version bumps.',
    );
    expect(email.body).toContain(
      'https://admin.example.com/product-updates?update=u1',
    );
    expect(live).toMatchObject({
      announcedLive: true,
      announcedAt: IN_DIGEST_HOUR,
    });
    expect(waiting).toMatchObject({ announcedAt: IN_DIGEST_HOUR });
  });

  it('frees the day for a retry when the email fails to send', async () => {
    updateRepository.find
      .mockResolvedValueOnce([update({})])
      .mockResolvedValueOnce([]);
    sesService.sendEmail.mockRejectedValue(new Error('SES down'));

    expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('failed');
    expect(redis.releaseLock).toHaveBeenCalledWith(
      'product-updates:digest:2026-09-30',
    );
  });

  it('carries only the updates: no roadmap votes or daily pairs', async () => {
    updateRepository.find
      .mockResolvedValueOnce([update({})])
      .mockResolvedValueOnce([]);

    await service.sendIfDue(IN_DIGEST_HOUR);

    const { body, subject } = sesService.sendEmail.mock.calls[0][0];
    expect(body).toContain('Live for customers');
    expect(body).not.toContain('Roadmap votes');
    expect(body).not.toContain('Which should we build first?');
    expect(subject).not.toContain('picks for you');
  });

  describe('weekdays only (IST)', () => {
    // Saturday 3 Oct 2026, 18:30 IST.
    const SATURDAY = new Date('2026-10-03T13:00:00Z');
    // Monday 5 Oct 2026, 18:30 IST.
    const MONDAY = new Date('2026-10-05T13:00:00Z');
    const HOUR = 60 * 60 * 1000;

    it('sends nothing on Saturday or Sunday, and never takes the lock', async () => {
      updateRepository.find.mockResolvedValue([update({})]);

      expect(await service.sendIfDue(SATURDAY)).toBe('weekend');
      expect(await service.sendIfDue(new Date('2026-10-04T13:00:00Z'))).toBe(
        'weekend',
      );
      expect(redis.acquireLock).not.toHaveBeenCalled();
      expect(sesService.sendEmail).not.toHaveBeenCalled();
    });

    it("reaches back over the weekend on Monday, so Saturday's updates are not lost", async () => {
      updateRepository.find.mockResolvedValue([]);

      await service.sendIfDue(MONDAY);
      const mondayCutoff = updateRepository.find.mock.calls[0][0].where.liveAt
        .value as Date;
      expect(MONDAY.getTime() - mondayCutoff.getTime()).toBe(84 * HOUR);

      updateRepository.find.mockClear();
      await service.sendIfDue(IN_DIGEST_HOUR);
      const midweekCutoff = updateRepository.find.mock.calls[0][0].where.liveAt
        .value as Date;
      expect(IN_DIGEST_HOUR.getTime() - midweekCutoff.getTime()).toBe(
        36 * HOUR,
      );
    });

    it('says when it goes out', async () => {
      updateRepository.find
        .mockResolvedValueOnce([update({})])
        .mockResolvedValueOnce([]);

      await service.sendIfDue(IN_DIGEST_HOUR);
      expect(sesService.sendEmail.mock.calls[0][0].body).toContain(
        'This email goes out at 6pm IST, Monday to Friday.',
      );
    });
  });

  describe('recipients', () => {
    beforeEach(() => {
      recipients.effective.mockResolvedValue(['team@example.com']);
      pairs.eligibleStaff.mockResolvedValue([
        { userId: 2, email: 'bea@example.com', name: 'Bea' },
        { userId: 5, email: 'eve@example.com', name: 'Eve' },
      ]);
    });

    it('sends one email per person: the list and every staff member, once each', async () => {
      recipients.effective.mockResolvedValue([
        'team@example.com',
        'BEA@example.com',
      ]);
      updateRepository.find
        .mockResolvedValueOnce([update({})])
        .mockResolvedValueOnce([]);

      expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('sent');

      const to = sesService.sendEmail.mock.calls.map((call) => call[0].to);
      expect(to).toEqual([
        ['team@example.com'],
        ['bea@example.com'],
        ['eve@example.com'],
      ]);
    });

    it('stays quiet when there are no updates', async () => {
      updateRepository.find.mockResolvedValue([]);

      expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('nothing-to-report');
      expect(sesService.sendEmail).not.toHaveBeenCalled();
    });

    it('falls back to the list when staff cannot be read', async () => {
      pairs.eligibleStaff.mockRejectedValue(new Error('db down'));
      updateRepository.find
        .mockResolvedValueOnce([update({})])
        .mockResolvedValueOnce([]);

      expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('sent');
      expect(sesService.sendEmail).toHaveBeenCalledTimes(1);
      expect(sesService.sendEmail.mock.calls[0][0].to).toEqual([
        'team@example.com',
      ]);
    });

    it('one failed email does not stop the rest, and the day counts as sent', async () => {
      updateRepository.find
        .mockResolvedValueOnce([update({})])
        .mockResolvedValueOnce([]);
      sesService.sendEmail
        .mockRejectedValueOnce(new Error('bounce'))
        .mockResolvedValue(true);

      expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('sent');
      expect(sesService.sendEmail).toHaveBeenCalledTimes(3);
      expect(redis.releaseLock).not.toHaveBeenCalled();
    });
  });

  it('escapes what it writes into the email', () => {
    expect(escapeHtml(`<b onclick="x">Tom & Jerry's</b>`)).toBe(
      '&lt;b onclick=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/b&gt;',
    );
  });
});
