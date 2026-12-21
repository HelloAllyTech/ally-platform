import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { AiUpstreamError } from 'src/ai/exception/ai-upstream.exception';
import { RoleplayLabBuildStatus } from '../../entity/roleplay-lab-build.entity';
import { RoleplayLabBundleStatus } from '../../entity/roleplay-lab-bundle.entity';
import { RoleplayLabReviewStatus } from '../../entity/roleplay-lab-review.entity';
import {
  nextCode,
  personName,
  BUILDER_ON_TIMEOUT_MS,
  RoleplayLabBuildService,
  sentBackMessage,
  buildLabel,
} from '../roleplay-lab-build.service';

const user = { id: 7, username: 'ankita@helloally.ai', tenantId: 't1' };

const openRow = (over: Record<string, unknown> = {}) => ({
  id: 'abcd1234',
  title: 'A widow in Chennai',
  code: 'LAB-012',
  model: 'openai/gpt-5.5',
  status: RoleplayLabBuildStatus.OPEN,
  createdBy: 'ankita@helloally.ai',
  createdAt: new Date('2026-12-16T12:00:00Z'),
  roleplayId: null,
  turns: [],
  costUsd: '0',
  draftFiles: null,
  ...over,
});

const packed = (over: Record<string, unknown> = {}) => ({
  ok: true,
  problems: [],
  roleplayId: 'jayanthi-after-loss',
  code: 'LAB-012',
  package: 'jayanthi_after_loss',
  files: { 'roleplay.py': { text: 'x' } },
  sha256: 'f'.repeat(64),
  sizeBytes: 10,
  checkReport: '- PASS',
  ...over,
});

const setup = () => {
  const ai = { roleplayLabBuilds: jest.fn().mockResolvedValue({}) };
  const lab = {
    catalog: jest.fn().mockResolvedValue([
      { id: 'priya-exam-anxiety', code: 'LAB-001' },
      { id: 'rohit-after-the-accident', code: 'LAB-011' },
    ]),
  };
  const builds = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(openRow()),
    create: jest.fn((row) => row),
    insert: jest.fn().mockResolvedValue(undefined),
    save: jest.fn(async (row) => row),
    delete: jest.fn(),
    update: jest.fn(),
  };
  const bundles = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    update: jest.fn(),
    insert: jest.fn(),
  };
  const latest = { getMany: jest.fn().mockResolvedValue([]) };
  const query: Record<string, jest.Mock> = {};
  for (const step of ['select', 'where', 'orderBy']) {
    query[step] = jest.fn(() => ({ ...query, ...latest }));
  }
  const reviews = {
    create: jest.fn((row) => ({ id: 'review-1', ...row })),
    insert: jest.fn(),
    createQueryBuilder: jest.fn(() => ({ ...query, ...latest })),
  };
  builds.update.mockResolvedValue({ affected: 1 });
  const manager = {
    getRepository: jest.fn((entity: { name: string }) =>
      entity.name === 'RoleplayLabBundle'
        ? bundles
        : entity.name === 'RoleplayLabReview'
          ? reviews
          : builds,
    ),
  };
  const dataSource = {
    transaction: jest.fn((work: (m: unknown) => unknown) => work(manager)),
  };
  const service = new RoleplayLabBuildService(
    ai as never,
    lab as never,
    dataSource as never,
    builds as never,
    bundles as never,
    reviews as never,
  );
  return { ai, lab, builds, bundles, reviews, latest, manager, service };
};

const upstream = (status?: number) =>
  new AiUpstreamError('failed', 'UPSTREAM' as never, status);

describe('RoleplayLabBuildService', () => {
  it('keeps the next free code for a new build, past built-in, built and published ones', async () => {
    const { ai, builds, bundles, service } = setup();
    builds.find.mockResolvedValue([{ code: 'LAB-012' }, { code: 'LAB-014' }]);
    bundles.find.mockResolvedValue([{ code: 'LAB-013' }]);
    ai.roleplayLabBuilds.mockResolvedValue({ model: 'google/gemini' });
    const made = await service.create(user, '  A farmer  ');
    const row = builds.insert.mock.calls[0][0];
    expect(row).toMatchObject({
      code: 'LAB-015',
      title: 'A farmer',
      createdByUserId: 7,
    });
    expect(row.id).toMatch(/^[a-f0-9]{8}$/);
    expect(ai.roleplayLabBuilds).toHaveBeenCalledWith('', 'post', {
      id: row.id,
      code: 'LAB-015',
      title: 'A farmer',
      createdBy: 'ankita@helloally.ai',
    });
    expect(made).toMatchObject({ code: 'LAB-015', model: 'google/gemini' });
  });

  it('takes the next code when another build took this one meanwhile', async () => {
    const { builds, service } = setup();
    builds.insert
      .mockRejectedValueOnce({ code: '23505' })
      .mockResolvedValueOnce(undefined);
    builds.find
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ code: 'LAB-012' }]);
    await service.create(user, 'x');
    expect(builds.insert.mock.calls.map((c) => c[0].code)).toEqual([
      'LAB-012',
      'LAB-013',
    ]);
  });

  it('asks the builder only whether it is on and its cheap states, briefly, and lists builds anyway', async () => {
    const { ai, builds, service } = setup();
    builds.find.mockResolvedValue([]);
    ai.roleplayLabBuilds.mockResolvedValueOnce({ on: true });
    expect(await service.list()).toEqual({ builds: [], builderOn: true });
    expect(ai.roleplayLabBuilds).toHaveBeenCalledWith(
      '/on',
      'get',
      undefined,
      BUILDER_ON_TIMEOUT_MS,
    );
    expect(BUILDER_ON_TIMEOUT_MS).toBeLessThanOrEqual(5_000);
    ai.roleplayLabBuilds.mockRejectedValueOnce(upstream(404));
    expect((await service.list()).builderOn).toBe(false);
    // No answer in time is not off: it may be restarting. The list still comes.
    builds.find.mockResolvedValue([openRow()]);
    ai.roleplayLabBuilds.mockRejectedValueOnce(upstream(502));
    const listed = await service.list();
    expect(listed.builderOn).toBeNull();
    expect(listed.builds).toHaveLength(1);
  });

  it('labels each build from what is kept here and what the builder last saw', async () => {
    const { ai, builds, service } = setup();
    builds.find.mockResolvedValue([
      openRow({ id: 'aaaa0001' }),
      openRow({ id: 'aaaa0002', turns: [{}] }),
      openRow({ id: 'aaaa0003', turns: [{}] }),
      openRow({ id: 'aaaa0004', turns: [{}] }),
      openRow({ id: 'aaaa0005', status: RoleplayLabBuildStatus.PUBLISHED }),
    ]);
    ai.roleplayLabBuilds.mockImplementation((path: string) =>
      Promise.resolve(
        path === '/states'
          ? {
              builds: {
                aaaa0002: { working: true, checkPassed: false },
                aaaa0003: { working: false, checkPassed: true },
                aaaa0004: { working: false, checkPassed: false },
              },
            }
          : { on: true },
      ),
    );
    const listed = await service.list();
    expect(ai.roleplayLabBuilds).toHaveBeenCalledWith(
      '/states',
      'get',
      undefined,
      BUILDER_ON_TIMEOUT_MS,
    );
    expect(listed.builds.map((b) => b.label)).toEqual([
      'not_started',
      'building',
      'ready',
      'waiting',
      'published',
    ]);
    // The builder not answering: only what is kept here.
    ai.roleplayLabBuilds.mockRejectedValue(upstream(502));
    expect((await service.list()).builds.map((b) => b.label)).toEqual([
      'not_started',
      null,
      null,
      null,
      'published',
    ]);
  });

  it('puts working before a passed check, and both before a review sent back', () => {
    const row = openRow({ turns: [{}] }) as never;
    const rejected = { status: RoleplayLabReviewStatus.REJECTED } as never;
    expect(buildLabel(row, rejected, { working: true })).toBe('building');
    expect(buildLabel(row, rejected, { checkPassed: true })).toBe('ready');
    expect(buildLabel(row, rejected, {})).toBe('sent_back');
    expect(buildLabel(row, rejected, null)).toBe('sent_back');
    const inReview = openRow({ status: RoleplayLabBuildStatus.IN_REVIEW });
    expect(buildLabel(inReview as never, undefined, { working: true })).toBe(
      'in_review',
    );
  });

  it('forgets a build the builder could not start', async () => {
    const { ai, builds, service } = setup();
    ai.roleplayLabBuilds.mockRejectedValue(upstream(500));
    await expect(service.create(user, 'x')).rejects.toBeInstanceOf(
      BadGatewayException,
    );
    expect(builds.delete).toHaveBeenCalledWith({
      id: builds.insert.mock.calls[0][0].id,
    });
  });

  it('keeps the chat and, once quiet, the draft files', async () => {
    const { ai, builds, service } = setup();
    ai.roleplayLabBuilds
      .mockResolvedValueOnce({
        busy: false,
        turns: [{ role: 'user' }, { role: 'assistant' }],
        costUsd: 1.5,
        roleplay: { code: 'LAB-012', package: 'jayanthi_after_loss' },
      })
      .mockResolvedValueOnce(packed());
    const read = await service.read('abcd1234');
    expect(ai.roleplayLabBuilds).toHaveBeenLastCalledWith(
      '/abcd1234/package',
      'post',
      { draft: true },
    );
    expect(builds.save).toHaveBeenCalledWith(
      expect.objectContaining({
        costUsd: '1.5',
        roleplayId: 'jayanthi-after-loss',
        draftFiles: { 'roleplay.py': { text: 'x' } },
      }),
    );
    expect(read).toMatchObject({ code: 'LAB-012', busy: false });
  });

  it('writes the build only when something in it changed, not on every read', async () => {
    const { ai, builds, service } = setup();
    const turns = [
      { role: 'user', text: 'hi' },
      { role: 'assistant', text: 'ok' },
    ];
    builds.findOne.mockResolvedValue(
      openRow({ turns, costUsd: '1.5', model: 'openai/gpt-5.5' }),
    );
    ai.roleplayLabBuilds.mockResolvedValue({
      busy: true,
      turns,
      costUsd: 1.5,
      model: 'openai/gpt-5.5',
    });
    await service.read('abcd1234');
    expect(builds.save).not.toHaveBeenCalled();
    // The last turn grew (a reply streaming in): kept.
    ai.roleplayLabBuilds.mockResolvedValue({
      busy: true,
      turns: [turns[0], { role: 'assistant', text: 'ok, and more' }],
      costUsd: 1.5,
      model: 'openai/gpt-5.5',
    });
    await service.read('abcd1234');
    expect(builds.save).toHaveBeenCalledTimes(1);
  });

  it('shows the kept copy when the builder is gone', async () => {
    const { ai, builds, service } = setup();
    builds.findOne.mockResolvedValue(openRow({ turns: [{ role: 'user' }] }));
    ai.roleplayLabBuilds.mockRejectedValue(upstream(503));
    await expect(service.read('abcd1234')).resolves.toMatchObject({
      offline: true,
      turns: [{ role: 'user' }],
    });
  });

  it('sends a build for review with its files frozen, and closes its chat', async () => {
    const { ai, builds, reviews, service } = setup();
    ai.roleplayLabBuilds.mockImplementation(async (path: string) =>
      path.endsWith('/package')
        ? packed()
        : { costUsd: 12.5, progress: { title: 'Jayanthi, after the loss' } },
    );
    await expect(service.submit(user, 'abcd1234')).resolves.toEqual({
      reviewId: 'review-1',
      code: 'LAB-012',
      roleplayId: 'jayanthi-after-loss',
    });
    expect(builds.update).toHaveBeenCalledWith(
      { id: 'abcd1234', status: RoleplayLabBuildStatus.OPEN },
      {
        status: RoleplayLabBuildStatus.IN_REVIEW,
        roleplayId: 'jayanthi-after-loss',
      },
    );
    expect(reviews.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        buildId: 'abcd1234',
        title: 'Jayanthi, after the loss',
        status: RoleplayLabReviewStatus.WAITING,
        files: { 'roleplay.py': { text: 'x' } },
        sha256: 'f'.repeat(64),
        costUsd: '12.5',
        submittedByUserId: 7,
      }),
    );
    builds.findOne.mockResolvedValue(
      openRow({ status: RoleplayLabBuildStatus.IN_REVIEW }),
    );
    await expect(service.say(user, 'abcd1234', 'hi')).rejects.toThrow(
      /waiting for review/,
    );
  });

  it('refuses to send what the builder will not vouch for', async () => {
    const cases: [Record<string, unknown>, unknown][] = [
      [
        { ok: false, problems: ['The check has not passed.'] },
        BadRequestException,
      ],
      [{ code: 'LAB-099' }, BadRequestException],
      [{ sizeBytes: 5 * 1024 * 1024 }, BadRequestException],
      [{ roleplayId: 'priya-exam-anxiety' }, ConflictException],
    ];
    for (const [over, error] of cases) {
      const { ai, reviews, service } = setup();
      ai.roleplayLabBuilds.mockResolvedValue(packed(over));
      await expect(service.submit(user, 'abcd1234')).rejects.toBeInstanceOf(
        error,
      );
      expect(reviews.insert).not.toHaveBeenCalled();
    }
    const { ai, bundles, reviews, service } = setup();
    ai.roleplayLabBuilds.mockResolvedValue(packed());
    bundles.findOne.mockResolvedValue({ version: 1, code: 'LAB-003' });
    await expect(service.submit(user, 'abcd1234')).rejects.toThrow(
      /already published as LAB-003/,
    );
    expect(reviews.insert).not.toHaveBeenCalled();
  });

  it('publishes the next version and retires the one before', async () => {
    const { bundles, builds, manager, service } = setup();
    bundles.find.mockResolvedValue([{ version: 2, code: 'LAB-012' }]);
    const { ok, problems, ...roleplay } = packed();
    void ok;
    void problems;
    await expect(
      service.publishPacked(manager as never, 7, 'abcd1234', roleplay as never),
    ).resolves.toBe(3);
    expect(bundles.update).toHaveBeenCalledWith(
      {
        roleplayId: 'jayanthi-after-loss',
        status: RoleplayLabBundleStatus.PUBLISHED,
      },
      { status: RoleplayLabBundleStatus.RETIRED },
    );
    expect(bundles.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        version: 3,
        status: RoleplayLabBundleStatus.PUBLISHED,
        buildId: 'abcd1234',
        publishedByUserId: 7,
      }),
    );
    expect(builds.update).toHaveBeenCalledWith(
      { id: 'abcd1234' },
      {
        status: RoleplayLabBuildStatus.PUBLISHED,
        roleplayId: 'jayanthi-after-loss',
      },
    );
    bundles.find.mockResolvedValue([{ version: 1, code: 'LAB-003' }]);
    await expect(
      service.publishPacked(manager as never, 7, 'abcd1234', roleplay as never),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('reopens a build sent back and passes the reason to its agent', async () => {
    const { ai, builds, service } = setup();
    await expect(
      service.sendBack('abcd1234', user, 'She opens up far too early.'),
    ).resolves.toBe(true);
    expect(builds.update).toHaveBeenCalledWith(
      { id: 'abcd1234', status: RoleplayLabBuildStatus.IN_REVIEW },
      { status: RoleplayLabBuildStatus.OPEN },
    );
    expect(ai.roleplayLabBuilds).toHaveBeenCalledWith(
      '/abcd1234/messages',
      'post',
      {
        text: sentBackMessage('ankita', 'She opens up far too early.'),
        person: 'ankita',
      },
    );
    ai.roleplayLabBuilds.mockRejectedValue(upstream(409));
    await expect(
      service.sendBack('abcd1234', user, 'She opens up far too early.'),
    ).resolves.toBe(false);
  });

  it('shows each build its latest review', async () => {
    const { builds: rows, latest, service } = setup();
    rows.find.mockResolvedValue([openRow()]);
    latest.getMany.mockResolvedValue([
      {
        id: 'r2',
        buildId: 'abcd1234',
        status: RoleplayLabReviewStatus.REJECTED,
        reason: 'Too polished.',
        decidedBy: 'ankita@helloally.ai',
        decidedAt: new Date('2026-12-17T10:00:00Z'),
      },
      { id: 'r1', buildId: 'abcd1234', status: 'approved' },
    ]);
    const { builds } = await service.list();
    expect(builds[0].review).toMatchObject({
      id: 'r2',
      status: 'rejected',
      reason: 'Too polished.',
    });
  });

  it('never sends an id that is not a build’s', async () => {
    const { ai, builds, service } = setup();
    for (const id of ['../etc', 'ABCD1234', 'abcd123', 'abcd1234/abort']) {
      await expect(service.read(id)).rejects.toBeInstanceOf(NotFoundException);
    }
    builds.findOne.mockResolvedValue(null);
    await expect(service.verify('abcd1234')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(ai.roleplayLabBuilds).not.toHaveBeenCalled();
  });

  it('relays messages with the person’s name', async () => {
    const { ai, service } = setup();
    await service.say(user, 'abcd1234', 'Use a few Tamil phrases');
    expect(ai.roleplayLabBuilds).toHaveBeenCalledWith(
      '/abcd1234/messages',
      'post',
      { text: 'Use a few Tamil phrases', person: 'ankita' },
    );
  });

  it('relays the roleplay so far, published builds included', async () => {
    const { ai, builds, service } = setup();
    builds.findOne.mockResolvedValueOnce({ ...openRow(), status: 'published' });
    ai.roleplayLabBuilds.mockResolvedValueOnce({ title: 'Meena, 42' });
    await expect(service.preview('abcd1234')).resolves.toEqual({
      title: 'Meena, 42',
    });
    expect(ai.roleplayLabBuilds).toHaveBeenCalledWith(
      '/abcd1234/preview',
      'get',
      undefined,
    );
  });

  it('says plainly when another build is working', async () => {
    const { ai, service } = setup();
    ai.roleplayLabBuilds.mockRejectedValueOnce(upstream(409));
    await expect(service.say(user, 'abcd1234', 'go on')).rejects.toThrow(
      'Another build is working right now',
    );
  });

  it('discards an open build even when the builder is down', async () => {
    const { ai, builds, service } = setup();
    ai.roleplayLabBuilds.mockRejectedValueOnce(upstream(502));
    await expect(service.discard('abcd1234')).resolves.toEqual({
      discarded: true,
    });
    expect(builds.update).toHaveBeenCalledWith(
      { id: expect.any(String) },
      { status: 'deleted' },
    );
  });

  it('keeps a build that is in review or published', async () => {
    const { builds, service } = setup();
    builds.findOne.mockResolvedValueOnce({ ...openRow(), status: 'in_review' });
    await expect(service.discard('abcd1234')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(builds.update).not.toHaveBeenCalled();
  });

  it('says what went wrong upstream in plain words', async () => {
    const { ai, service } = setup();
    ai.roleplayLabBuilds.mockRejectedValueOnce(upstream(422));
    await expect(service.abort('abcd1234')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('the next code', () => {
  it('counts past every code given, ignoring anything else', () => {
    expect(nextCode([])).toBe('LAB-001');
    expect(nextCode(['LAB-011', 'LAB-002', null, 'X-99', 'LAB-100'])).toBe(
      'LAB-101',
    );
  });
});

describe('personName', () => {
  it('is the login before the @', () => {
    expect(personName(user)).toBe('ankita');
    expect(personName({ ...user, username: '' })).toBe('a Lab user');
  });
});
