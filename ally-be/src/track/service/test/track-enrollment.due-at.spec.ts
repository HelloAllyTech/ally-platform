import { ExecutionManager } from 'src/common/execution/execution-manager';
import { TrackEnrollmentService } from '../track-enrollment.service';

jest.mock('src/logger/logger.service', () => ({
  LoggerService: {
    getInstance: jest.fn(() => ({
      error: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      debug: jest.fn(),
      log: jest.fn(),
    })),
  },
}));

/**
 * OPP-0916, first step: the learner sees their organisation's due date for a
 * course (OPP-1055's reminder setting), whether or not reminders are on.
 */
describe("TrackEnrollmentService — the learner's due date", () => {
  const trackRepository = {
    getTracksForLearner: jest.fn(),
    findCourseDueAt: jest.fn(),
  };
  const identity = (x: unknown) => x;
  const service = new TrackEnrollmentService(
    {} as any, // dataSource
    trackRepository as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {
      buildPublishedIndex: jest.fn().mockResolvedValue({ get: () => null }),
      localizeTrack: identity,
    } as any,
    {
      resolveUserCohortId: jest.fn().mockResolvedValue(null),
    } as any,
  );
  jest.spyOn(service as any, 'requireUserId').mockReturnValue(1);

  afterEach(() => jest.clearAllMocks());

  it('lists each course with its due date, or null', async () => {
    jest.spyOn(ExecutionManager, 'getTenantId').mockReturnValue('tenant-a');
    trackRepository.getTracksForLearner.mockResolvedValue({
      data: [
        { id: 't-1', title: 'A', dueAt: new Date('2027-01-15T18:29:59.000Z') },
        { id: 't-2', title: 'B', dueAt: null },
      ],
      count: 2,
    });
    const { data } = await service.getTracksForLearner({});
    expect(data.map((row: any) => row.dueAt)).toEqual([
      '2027-01-15T18:29:59.000Z',
      null,
    ]);
  });

  it("reads the detail's due date for the learner's own organisation", async () => {
    jest.spyOn(ExecutionManager, 'getTenantId').mockReturnValue('tenant-a');
    trackRepository.findCourseDueAt.mockResolvedValue(
      new Date('2027-01-15T18:29:59.000Z'),
    );
    await expect((service as any).findDueAt('t-1')).resolves.toBe(
      '2027-01-15T18:29:59.000Z',
    );
    expect(trackRepository.findCourseDueAt).toHaveBeenCalledWith(
      't-1',
      'tenant-a',
    );
  });

  it('has no due date without an organisation or a setting', async () => {
    jest.spyOn(ExecutionManager, 'getTenantId').mockReturnValue(undefined);
    await expect((service as any).findDueAt('t-1')).resolves.toBeNull();
    expect(trackRepository.findCourseDueAt).not.toHaveBeenCalled();

    jest.spyOn(ExecutionManager, 'getTenantId').mockReturnValue('tenant-a');
    trackRepository.findCourseDueAt.mockResolvedValue(null);
    await expect((service as any).findDueAt('t-1')).resolves.toBeNull();
  });
});
