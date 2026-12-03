import { RoadmapVotingAnalyticsService } from 'src/analytics/service/roadmap-voting-analytics.service';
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
  let roadmapVoting: { getRoadmapVoting: jest.Mock };
  let roadmapFeed: {
    recipients: jest.Mock;
    ideasThisWeek: jest.Mock;
    markSent: jest.Mock;
  };
  let pairs: {
    eligibleStaff: jest.Mock;
    pairsFor: jest.Mock;
    picksThisMonth: jest.Mock;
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
    // Sept 2026 so far: Bea 12, Asha 3, Cy and Dev with access but no votes.
    roadmapVoting = {
      getRoadmapVoting: jest.fn().mockResolvedValue({
        months: [
          {
            month: '2026-09-01',
            partial: true,
            votes: 15,
            voters: 2,
            eligible: 4,
            granted: 800,
            users: [
              { userId: 1, votes: 3, votesOnOthers: 3, granted: 200 },
              { userId: 2, votes: 12, votesOnOthers: 9, granted: 200 },
              { userId: 3, votes: 0, votesOnOthers: 0, granted: 200 },
              { userId: 4, votes: 0, votesOnOthers: 0, granted: 200 },
            ],
          },
        ],
        users: [
          { userId: 2, name: 'Bea' },
          { userId: 1, name: 'Asha' },
          { userId: 4, name: 'Dev' },
          { userId: 3, name: 'Cy' },
        ],
        accessRecordedFrom: '2026-09-01',
        computedAt: IN_DIGEST_HOUR.toISOString(),
      }),
    };
    roadmapFeed = {
      recipients: jest.fn().mockResolvedValue([]),
      ideasThisWeek: jest.fn().mockResolvedValue([]),
      markSent: jest.fn().mockResolvedValue(undefined),
    };
    pairs = {
      eligibleStaff: jest.fn().mockResolvedValue([]),
      pairsFor: jest.fn().mockResolvedValue([]),
      picksThisMonth: jest.fn().mockResolvedValue(new Map()),
    };
    service = new ProductUpdateDigestService(
      updateRepository as unknown as ProductUpdateRepository,
      sourceRepository as unknown as ProductUpdateSourceRepository,
      liveness as unknown as ProductUpdateLivenessService,
      sesService as unknown as SESService,
      config as unknown as AppConfigService,
      redis as unknown as RedisService,
      roadmapVoting as unknown as RoadmapVotingAnalyticsService,
      roadmapFeed as never,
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

  it("adds this month's roadmap votes by name: voters highest first", async () => {
    updateRepository.find
      .mockResolvedValueOnce([update({})])
      .mockResolvedValueOnce([]);

    await service.sendIfDue(IN_DIGEST_HOUR);

    const body: string = sesService.sendEmail.mock.calls[0][0].body;
    expect(body).toContain('Roadmap votes in September so far:');
    expect(body).toContain('Balance');
    expect(body).not.toContain('Voters voted others share');
    // Bea: 9 of 12 and Asha: 3 of 3 on colleagues' ideas
    expect(body).toContain('Most votes to other people&#39;s ideas');
    expect(body).not.toContain('admins have voted');
    expect(body.indexOf('Bea')).toBeLessThan(body.indexOf('Asha'));
    expect(body).not.toContain('Not voted yet');
    expect(body.indexOf('Roadmap votes in September')).toBeLessThan(
      body.indexOf('Live for customers'),
    );
    expect(body).not.toContain('analytics?tab=highlights');
  });

  it('still sends the digest when the roadmap votes cannot be read', async () => {
    updateRepository.find
      .mockResolvedValueOnce([update({})])
      .mockResolvedValueOnce([]);
    roadmapVoting.getRoadmapVoting.mockRejectedValue(new Error('db down'));

    expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('sent');
    expect(sesService.sendEmail.mock.calls[0][0].body).not.toContain(
      'Roadmap votes',
    );
  });

  it('never sends a digest for the roadmap votes alone', async () => {
    updateRepository.find.mockResolvedValue([]);

    expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('nothing-to-report');
    expect(roadmapVoting.getRoadmapVoting).not.toHaveBeenCalled();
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

  describe('daily pairs', () => {
    const idea = (id: string, n: string, title: string) => ({
      id,
      code: `OPP-${n}`,
      displayCode: `IDEA-${n}`,
      title,
      body: 'Why it matters, in one line.\nMore detail.',
      effort: 'm',
      productGoal: 'Learning',
      stage: 'new',
    });
    const beasPairs = [
      {
        pickId: 'p1',
        slot: 1,
        a: idea('o1', '0001', 'Phone sign-up'),
        b: idea('o2', '0002', '<Spend> cap'),
      },
      {
        pickId: 'p2',
        slot: 2,
        a: idea('o3', '0003', 'Transcript download'),
        b: idea('o4', '0004', 'Live nudges'),
      },
    ];

    beforeEach(() => {
      recipients.effective.mockResolvedValue(['team@example.com']);
      pairs.eligibleStaff.mockResolvedValue([
        { userId: 2, email: 'bea@example.com', name: 'Bea' },
        { userId: 5, email: 'eve@example.com', name: 'Eve' },
      ]);
      pairs.pairsFor.mockImplementation(async (userId: number) =>
        userId === 2 ? beasPairs : [],
      );
    });

    const emailTo = (address: string) =>
      sesService.sendEmail.mock.calls
        .map((call) => call[0])
        .find((email) => email.to[0] === address);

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
      expect(pairs.pairsFor).toHaveBeenCalledTimes(2);
      expect(pairs.pairsFor).toHaveBeenCalledWith(2, IN_DIGEST_HOUR);
      expect(pairs.pairsFor).toHaveBeenCalledWith(5, IN_DIGEST_HOUR);
    });

    it('gives each staff member their own pairs, every card linking to its pick page', async () => {
      updateRepository.find
        .mockResolvedValueOnce([update({})])
        .mockResolvedValueOnce([]);

      await service.sendIfDue(IN_DIGEST_HOUR);

      const bea = emailTo('bea@example.com');
      expect(bea.subject).toContain('1 live, 0 waiting · 2 picks for you');
      expect(bea.body).toContain('Which should we build first?');
      expect(bea.body).toContain(
        'href="https://admin.example.com/roadmap/pick/p1/o1"',
      );
      expect(bea.body).toContain(
        'href="https://admin.example.com/roadmap/pick/p1/o2"',
      );
      expect(bea.body).toContain('IDEA-0003');
      expect(bea.body).toContain('&lt;Spend&gt; cap');
      expect(bea.body).toContain('Medium · Learning');
      expect(bea.body).toContain('2 of 2');

      // Pairs sit after the stats and before the updates.
      const at = (text: string) => bea.body.indexOf(text);
      expect(at('Roadmap votes in September')).toBeLessThan(
        at('Which should we build first?'),
      );
      expect(at('Which should we build first?')).toBeLessThan(
        at('Live for customers'),
      );

      for (const address of ['team@example.com', 'eve@example.com']) {
        const email = emailTo(address);
        expect(email.subject).not.toContain('picks for you');
        expect(email.body).not.toContain('Which should we build first?');
      }
    });

    it('goes out on a day with no updates when someone has pairs', async () => {
      updateRepository.find.mockResolvedValue([]);

      expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('sent');
      expect(emailTo('bea@example.com').body).toContain(
        'Nothing new reached customers.',
      );
    });

    it('stays quiet when there are no updates and nobody has pairs', async () => {
      updateRepository.find.mockResolvedValue([]);
      pairs.pairsFor.mockResolvedValue([]);

      expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('nothing-to-report');
      expect(sesService.sendEmail).not.toHaveBeenCalled();
    });

    it('still emails someone whose pairs could not be made, just without them', async () => {
      updateRepository.find
        .mockResolvedValueOnce([update({})])
        .mockResolvedValueOnce([]);
      pairs.pairsFor.mockRejectedValue(new Error('db down'));

      expect(await service.sendIfDue(IN_DIGEST_HOUR)).toBe('sent');
      expect(emailTo('bea@example.com').body).not.toContain(
        'Which should we build first?',
      );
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

    it('leads the stats with picks this month: answered of sent, then votes', async () => {
      updateRepository.find
        .mockResolvedValueOnce([update({})])
        .mockResolvedValueOnce([]);
      // Cy picked 3 of 3 and cast no votes; Asha picked 2 of 3; Bea picked none.
      pairs.picksThisMonth.mockResolvedValue(
        new Map([
          [3, { sent: 3, picked: 3 }],
          [1, { sent: 3, picked: 2 }],
          [2, { sent: 3, picked: 0 }],
        ]),
      );

      await service.sendIfDue(IN_DIGEST_HOUR);

      const body: string = emailTo('team@example.com').body;
      expect(body).toContain('Pairs picked');
      expect(body).toContain('3 of 3');
      expect(body).toContain('2 of 3');
      expect(body).toContain('0 of 3');
      expect(body.indexOf('Cy')).toBeLessThan(body.indexOf('Asha'));
      expect(body.indexOf('Asha')).toBeLessThan(body.indexOf('Bea'));
      // Dev neither picked nor voted, so is left off.
      expect(body).not.toContain('Dev');
    });
  });

  it('escapes what it writes into the email', () => {
    expect(escapeHtml(`<b onclick="x">Tom & Jerry's</b>`)).toBe(
      '&lt;b onclick=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/b&gt;',
    );
  });
  describe('Your ideas this week (Roadmap v2)', () => {
    // Monday 5 Oct 2026, 18:30 IST.
    const MONDAY = new Date('2026-10-05T13:00:00Z');
    const ravi = { userId: 7, email: 'ravi@example.com', name: 'Ravi Kumar' };
    const news = {
      code: 'OPP-0388',
      title: 'Streak reminders <b>',
      stage: 'shipped',
      shippedAt: '2026-10-02T09:00:00.000Z',
      reviewed: null,
      comments: 2,
      planUpdates: 0,
    };

    it('sends only on Monday in the digest hour, in production', async () => {
      expect(await service.sendWeeklyIdeasIfDue(IN_DIGEST_HOUR)).toBe(
        'not-due',
      );
      config.productUpdates.digestAllowed = false;
      expect(await service.sendWeeklyIdeasIfDue(MONDAY)).toBe('not-production');
      config.productUpdates.digestAllowed = true;
      expect(sesService.sendEmail).not.toHaveBeenCalled();
    });

    it('emails each person who opted in about their own ideas, and stamps it', async () => {
      roadmapFeed.recipients.mockResolvedValue([ravi]);
      roadmapFeed.ideasThisWeek.mockResolvedValue([news]);

      expect(await service.sendWeeklyIdeasIfDue(MONDAY)).toEqual({
        sent: 1,
        skipped: 0,
        failed: 0,
      });
      // Nobody who has had one in the last six days.
      expect(roadmapFeed.recipients).toHaveBeenCalledWith(
        new Date(MONDAY.getTime() - 6 * 24 * 60 * 60 * 1000),
      );
      expect(roadmapFeed.ideasThisWeek).toHaveBeenCalledWith(
        7,
        new Date(MONDAY.getTime() - 7 * 24 * 60 * 60 * 1000),
      );
      const mail = sesService.sendEmail.mock.calls[0][0];
      expect(mail.to).toEqual(['ravi@example.com']);
      expect(mail.subject).toBe(
        'Your ideas this week · Mon 5 Oct — 1 shipped!',
      );
      expect(mail.body).toContain('Hi Ravi');
      expect(mail.body).toContain(
        'https://admin.example.com/roadmap/i/OPP-0388',
      );
      expect(mail.body).toContain('Shipped on 2 Oct!');
      expect(mail.body).toContain('2 new comments');
      expect(mail.body).toContain('Streak reminders &lt;b&gt;');
      expect(roadmapFeed.markSent).toHaveBeenCalledWith(7, MONDAY);
    });

    it('sends nothing to someone whose ideas had a quiet week', async () => {
      roadmapFeed.recipients.mockResolvedValue([ravi]);
      roadmapFeed.ideasThisWeek.mockResolvedValue([]);

      expect(await service.sendWeeklyIdeasIfDue(MONDAY)).toEqual({
        sent: 0,
        skipped: 1,
        failed: 0,
      });
      expect(sesService.sendEmail).not.toHaveBeenCalled();
      expect(roadmapFeed.markSent).not.toHaveBeenCalled();
    });

    it('runs once a Monday across pods', async () => {
      redis.acquireLock.mockResolvedValueOnce(false);
      expect(await service.sendWeeklyIdeasIfDue(MONDAY)).toBe('already-sent');
      expect(roadmapFeed.recipients).not.toHaveBeenCalled();
    });

    it('one failed email does not stop the rest', async () => {
      roadmapFeed.recipients.mockResolvedValue([
        ravi,
        { ...ravi, userId: 8, email: 'asha@example.com', name: 'Asha' },
      ]);
      roadmapFeed.ideasThisWeek.mockResolvedValue([news]);
      sesService.sendEmail
        .mockRejectedValueOnce(new Error('throttled'))
        .mockResolvedValueOnce(true);

      expect(await service.sendWeeklyIdeasIfDue(MONDAY)).toEqual({
        sent: 1,
        skipped: 0,
        failed: 1,
      });
      expect(roadmapFeed.markSent).toHaveBeenCalledTimes(1);
      expect(roadmapFeed.markSent).toHaveBeenCalledWith(8, MONDAY);
    });
  });
});
