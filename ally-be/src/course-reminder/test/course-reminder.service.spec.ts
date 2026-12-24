import { NotFoundException } from '@nestjs/common';
import { CourseReminderService } from '../service/course-reminder.service';

describe('CourseReminderService (OPP-1055)', () => {
  let settings: { find: jest.Mock; findOne: jest.Mock; save: jest.Mock };
  let optOuts: {
    findOne: jest.Mock;
    delete: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let insert: {
    insert: jest.Mock;
    values: jest.Mock;
    orIgnore: jest.Mock;
    execute: jest.Mock;
  };
  let dataSource: { query: jest.Mock };
  let service: CourseReminderService;

  beforeEach(() => {
    settings = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      save: jest.fn().mockImplementation(async (row) => row),
    };
    insert = {
      insert: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      orIgnore: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({}),
    };
    optOuts = {
      findOne: jest.fn().mockResolvedValue(null),
      delete: jest.fn().mockResolvedValue({}),
      createQueryBuilder: jest.fn().mockReturnValue(insert),
    };
    dataSource = { query: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
    service = new CourseReminderService(
      settings as never,
      optOuts as never,
      dataSource as never,
      {
        jwt: { accessToken: { secret: 'test-secret' } },
        publicApiBaseUrl: 'https://api.example',
      } as never,
    );
  });

  it('turns reminders on with a due date for an assigned course', async () => {
    const view = await service.updateForTenant(
      'tenant-1',
      'track-1',
      { enabled: true, dueAt: '2027-01-31T00:00:00.000Z' },
      5,
    );
    expect(view).toEqual({
      trackId: 'track-1',
      enabled: true,
      dueAt: '2027-01-31T00:00:00.000Z',
    });
    expect(settings.save).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'tenant-1', updatedBy: 5 }),
    );
  });

  it('keeps the due date when only the switch changes, and clears it on null', async () => {
    settings.findOne.mockResolvedValue({
      tenantId: 'tenant-1',
      trackId: 'track-1',
      enabled: true,
      dueAt: new Date('2027-01-31T00:00:00Z'),
    });
    expect(
      (
        await service.updateForTenant(
          'tenant-1',
          'track-1',
          { enabled: false },
          5,
        )
      ).dueAt,
    ).toBe('2027-01-31T00:00:00.000Z');
    expect(
      (
        await service.updateForTenant(
          'tenant-1',
          'track-1',
          { enabled: true, dueAt: null },
          5,
        )
      ).dueAt,
    ).toBeNull();
  });

  it("refuses a course that isn't assigned to the organisation", async () => {
    dataSource.query.mockResolvedValue([]);
    await expect(
      service.updateForTenant('tenant-1', 'track-x', { enabled: true }, 5),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(settings.save).not.toHaveBeenCalled();
  });

  it("the email's stop link works only with its own signature", async () => {
    const link = new URL(service.stopLink(7, 'track-1'));
    expect(link.pathname).toBe('/api/v1/course-reminders/public/stop');
    const params = Object.fromEntries(link.searchParams) as {
      u: string;
      c: string;
      s: string;
    };

    expect(await service.stopFromLink(params)).toBe(true);
    expect(insert.values).toHaveBeenCalledWith({
      userId: 7,
      trackId: 'track-1',
    });

    insert.values.mockClear();
    expect(await service.stopFromLink({ ...params, c: 'track-2' })).toBe(false);
    expect(await service.stopFromLink({ ...params, u: '8' })).toBe(false);
    expect(await service.stopFromLink({ ...params, s: 'nope' })).toBe(false);
    expect(insert.values).not.toHaveBeenCalled();
  });

  it('a learner can turn a course back on', async () => {
    await service.setOptOut(7, 'track-1', false);
    expect(optOuts.delete).toHaveBeenCalledWith({
      userId: 7,
      trackId: 'track-1',
    });
  });
});
