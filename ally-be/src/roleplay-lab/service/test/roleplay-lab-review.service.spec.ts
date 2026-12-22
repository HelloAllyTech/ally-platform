import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { RoleplayLabReviewStatus } from '../../entity/roleplay-lab-review.entity';
import {
  caseTitles,
  reviewDetail,
  RoleplayLabReviewService,
  storyStamp,
} from '../roleplay-lab-review.service';

const user = { id: 7, username: 'ankita@helloally.ai', tenantId: 't1' };
const ID = '0b7f9a52-6d1e-4c3a-9f0e-2a1b3c4d5e6f';

const files = (over: Record<string, { text?: string }> = {}) => ({
  'roleplay.py': { text: 'RoleplayManifest(\n    version="0.1.2",\n)' },
  'STORY.json': {
    text: JSON.stringify({
      roleplay: 'LAB-012',
      storyVersion: '0.1',
      fingerprint: 'sha256:abc',
    }),
  },
  'cases.py': {
    text: [
      'Case(',
      '    id="LAB-012-T01",',
      '    title="Blamed, she goes quiet",',
      ')',
      'Case(',
      '    id="LAB-012-T02",',
      '    title=(',
      '        "Asked about safety, "',
      '        "she answers \\"honestly\\""',
      '    ),',
      ')',
    ].join('\n'),
  },
  'TESTS.json': {
    text: JSON.stringify({
      cases: [
        {
          id: 'LAB-012-T01',
          runs: 5,
          passes: 5,
          needed: 4,
          passed: true,
          failures: [],
          sample: { lines: [{ speaker: 'counselor', text: 'Hello' }] },
        },
        {
          id: 'LAB-012-T02',
          runs: 5,
          passes: 3,
          needed: 4,
          passed: false,
          failures: ['run 2: changed the subject'],
          sample: null,
        },
      ],
    }),
  },
  'SCORECARD.json': {
    text: JSON.stringify({
      passed: true,
      gap: 31.5,
      gapNeeded: 25,
      players: [
        {
          player: 'listener',
          name: 'The listener',
          role: 'good',
          average: 80,
          example: {
            score: 80,
            lines: [{ speaker: 'character', text: 'I feel lost.' }],
          },
        },
      ],
    }),
  },
  'persona.md': { text: '# Jayanthi' },
  ...over,
});

const reviewRow = (over: Record<string, unknown> = {}) => ({
  id: ID,
  buildId: 'abcd1234',
  roleplayId: 'jayanthi-after-loss',
  code: 'LAB-012',
  package: 'jayanthi_after_loss',
  title: 'Jayanthi, after the loss',
  status: RoleplayLabReviewStatus.WAITING,
  files: files(),
  sha256: 'f'.repeat(64),
  sizeBytes: 10,
  checkReport: '- PASS',
  costUsd: '12.5000',
  submittedBy: 'shubham@helloally.ai',
  submittedAt: new Date('2026-12-17T09:00:00Z'),
  decidedBy: null,
  decidedAt: null,
  reason: null,
  bundleVersion: null,
  ...over,
});

const setup = (row = reviewRow()) => {
  const reviews = {
    find: jest.fn().mockResolvedValue([row]),
    findOne: jest.fn().mockResolvedValue(row),
    update: jest.fn(),
    createQueryBuilder: jest.fn(() => {
      const query: Record<string, jest.Mock> = {
        getMany: jest.fn().mockResolvedValue([]),
      };
      for (const step of ['where', 'orderBy', 'take']) {
        query[step] = jest.fn(() => query);
      }
      return query;
    }),
  };
  const signoffs = { insert: jest.fn() };
  const manager = {
    getRepository: jest.fn((entity: { name: string }) =>
      entity.name === 'RoleplayLabSignoff' ? signoffs : reviews,
    ),
  };
  const dataSource = {
    transaction: jest.fn((work: (m: unknown) => unknown) => work(manager)),
  };
  const builds = {
    publishPacked: jest.fn().mockResolvedValue(3),
    sendBack: jest.fn().mockResolvedValue(true),
  };
  const failures = {
    record: jest.fn().mockResolvedValue({ ref: 'FAIL-41' }),
  };
  const service = new RoleplayLabReviewService(
    dataSource as never,
    builds as never,
    failures as never,
    reviews as never,
  );
  return { service, reviews, signoffs, builds, failures };
};

describe('RoleplayLabReviewService', () => {
  it('lists waiting roleplays with their results in brief', async () => {
    const { service } = setup();
    const { waiting, decided } = await service.list();
    expect(decided).toEqual([]);
    expect(waiting[0]).toMatchObject({
      id: ID,
      code: 'LAB-012',
      costUsd: 12.5,
      tests: { passed: 1, total: 2, failing: ['LAB-012-T02'] },
      scorecard: { passed: true, gap: 31.5, gapNeeded: 25 },
    });
  });

  it('shows the reviewer each case with its title, and each practice call', () => {
    const detail = reviewDetail(reviewRow() as never);
    expect(detail.cases).toEqual([
      expect.objectContaining({
        id: 'LAB-012-T01',
        title: 'Blamed, she goes quiet',
        lines: [{ speaker: 'counselor', text: 'Hello' }],
      }),
      expect.objectContaining({
        id: 'LAB-012-T02',
        title: 'Asked about safety, she answers "honestly"',
        passed: false,
        failures: ['run 2: changed the subject'],
        lines: [],
      }),
    ]);
    expect(detail.players[0]).toMatchObject({
      name: 'The listener',
      example: { score: 80 },
    });
    expect(detail.persona).toBe('# Jayanthi');
  });

  it('approves: publishes the frozen files and signs off their story', async () => {
    const { service, builds, signoffs, reviews } = setup();
    await expect(service.approve(user as never, ID)).resolves.toEqual({
      roleplayId: 'jayanthi-after-loss',
      code: 'LAB-012',
      version: 3,
    });
    expect(builds.publishPacked).toHaveBeenCalledWith(
      expect.anything(),
      7,
      'abcd1234',
      expect.objectContaining({
        roleplayId: 'jayanthi-after-loss',
        files: files(),
        sha256: 'f'.repeat(64),
      }),
    );
    expect(signoffs.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        roleplayId: 'jayanthi-after-loss',
        version: '0.1.2',
        storyVersion: '0.1',
        storyFingerprint: 'sha256:abc',
        signedBy: 7,
      }),
    );
    expect(reviews.update).toHaveBeenCalledWith(
      { id: ID },
      expect.objectContaining({
        status: RoleplayLabReviewStatus.APPROVED,
        decidedByUserId: 7,
        bundleVersion: 3,
      }),
    );
  });

  it('publishes a roleplay with no story stamp unsigned, for Releases to sign', async () => {
    const { service, signoffs, builds } = setup(
      reviewRow({ files: files({ 'STORY.json': { text: '' } }) }),
    );
    await service.approve(user as never, ID);
    expect(builds.publishPacked).toHaveBeenCalled();
    expect(signoffs.insert).not.toHaveBeenCalled();
  });

  it('sends it back: reopens the build, tells its agent, records the failure', async () => {
    const { service, builds, failures, reviews } = setup();
    await expect(
      service.reject(user as never, ID, {
        reason: '  She tells the whole story in her first reply.  ',
        kind: 'opened_too_fast',
      }),
    ).resolves.toEqual({ messageSent: true, failure: 'FAIL-41' });
    expect(reviews.update).toHaveBeenCalledWith(
      { id: ID },
      expect.objectContaining({
        status: RoleplayLabReviewStatus.REJECTED,
        reason: 'She tells the whole story in her first reply.',
        failureKind: 'opened_too_fast',
      }),
    );
    expect(builds.sendBack).toHaveBeenCalledWith(
      'abcd1234',
      user,
      'She tells the whole story in her first reply.',
    );
    expect(failures.record).toHaveBeenCalledWith(
      {
        kind: 'opened_too_fast',
        source: 'review',
        sourceRef: ID,
        roleplayCode: 'LAB-012',
        roleplayVersion: '0.1.2',
        detail: 'She tells the whole story in her first reply.',
      },
      { userId: 7, keyId: null },
    );
  });

  it('keeps an unknown kind as "other", and the decision even if the store fails', async () => {
    const { service, failures } = setup();
    failures.record.mockRejectedValue(new Error('down'));
    await expect(
      service.reject(user as never, ID, {
        reason: 'The voice is far too formal.',
        kind: 'made_up',
      }),
    ).resolves.toEqual({ messageSent: true, failure: null });
    expect(failures.record.mock.calls[0][0].kind).toBe('other');
  });

  it('asks for a reason the builder can act on', async () => {
    const { service, builds } = setup();
    for (const reason of ['', 'bad', 'x'.repeat(2001)]) {
      await expect(
        service.reject(user as never, ID, { reason }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(builds.sendBack).not.toHaveBeenCalled();
  });

  it('decides a review once', async () => {
    const { service, builds } = setup(
      reviewRow({
        status: RoleplayLabReviewStatus.APPROVED,
        decidedBy: 'sandeep@helloally.ai',
      }),
    );
    await expect(service.approve(user as never, ID)).rejects.toThrow(
      'This roleplay was already approved by sandeep@helloally.ai.',
    );
    await expect(
      service.reject(user as never, ID, { reason: 'Too polished in tone.' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(builds.publishPacked).not.toHaveBeenCalled();
  });

  it('says plainly when there is no such review', async () => {
    const { service, reviews } = setup();
    reviews.findOne.mockResolvedValue(null);
    await expect(service.get(ID)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.get('not-a-uuid')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('reads the story stamp and case titles from the files', () => {
    expect(storyStamp(files() as never)).toEqual({
      version: '0.1.2',
      storyVersion: '0.1',
      fingerprint: 'sha256:abc',
    });
    expect(storyStamp({} as never)).toBeNull();
    expect(caseTitles(null).size).toBe(0);
  });
});
