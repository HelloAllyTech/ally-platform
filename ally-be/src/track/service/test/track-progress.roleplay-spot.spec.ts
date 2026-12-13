import { TrackProgressService } from '../track-progress.service';
import { TrackItemType } from '../../type/track.type';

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

/** IDEA-0845: the same roleplay placed at several course spots. */
describe('TrackProgressService.getRoleplaySpot', () => {
  const sectionRepo = { find: jest.fn() };
  const dataSource = { getRepository: jest.fn(() => sectionRepo) };
  const trackItemProgressRepository = { findOne: jest.fn(), find: jest.fn() };
  const trackItemRepository = { findOne: jest.fn(), find: jest.fn() };
  const service = new TrackProgressService(
    dataSource as any,
    {} as any,
    { emit: jest.fn() } as any,
    trackItemProgressRepository as any,
    trackItemRepository as any,
  );

  const rp = (
    id: string,
    sectionId: string,
    order: number,
    scenarioId: number,
    content?: unknown,
  ) => ({
    id,
    trackId: 't1',
    trackSectionId: sectionId,
    order,
    type: TrackItemType.ROLEPLAY,
    scenarioId,
    content,
  });

  const items = [
    rp('spot1', 's1', 1, 7),
    rp('other', 's1', 2, 9),
    rp('spot2', 's2', 1, 7, {
      continuesEarlier: true,
      openingLine: 'Hi again.',
      endEventId: 'e1',
      endMessage: 'See you next week.',
    }),
    rp('spot3', 's2', 2, 7, { openingLine: 'Last time.' }),
  ];

  const arrange = (currentItemId: string, earlierProgress: unknown) => {
    trackItemProgressRepository.findOne
      .mockResolvedValueOnce({
        id: 'tip-current',
        trackItemId: currentItemId,
        trackEnrollmentId: 'enr-1',
      })
      .mockResolvedValueOnce(earlierProgress);
    trackItemRepository.findOne.mockResolvedValue(
      items.find((i) => i.id === currentItemId),
    );
    sectionRepo.find.mockResolvedValue([
      { id: 's1', order: 1 },
      { id: 's2', order: 2 },
    ]);
    trackItemRepository.find.mockResolvedValue(items);
  };

  beforeEach(() => {
    jest.resetAllMocks();
    dataSource.getRepository.mockReturnValue(sectionRepo);
  });

  it('returns the spot settings and the learner progress on the earlier spot of the same roleplay', async () => {
    arrange('spot2', { id: 'tip-spot1' });
    const result = await service.getRoleplaySpot('tip-current');
    expect(result.spot).toEqual({
      continuesEarlier: true,
      openingLine: 'Hi again.',
      endEventId: 'e1',
      endMessage: 'See you next week.',
    });
    expect(result.earlierProgressId).toBe('tip-spot1');
    expect(trackItemProgressRepository.findOne).toHaveBeenLastCalledWith({
      where: { trackEnrollmentId: 'enr-1', trackItemId: 'spot1' },
    });
  });

  it('starts fresh when the learner never opened the earlier spot', async () => {
    arrange('spot2', null);
    const result = await service.getRoleplaySpot('tip-current');
    expect(result.earlierProgressId).toBeNull();
    expect(result.spot?.openingLine).toBe('Hi again.');
  });

  it('keeps a spot that does not continue on its own settings only', async () => {
    arrange('spot3', { id: 'unused' });
    const result = await service.getRoleplaySpot('tip-current');
    expect(result).toEqual({
      spot: { openingLine: 'Last time.' },
      earlierProgressId: null,
    });
    expect(trackItemRepository.find).not.toHaveBeenCalled();
  });

  it('is empty for a roleplay spot without settings', async () => {
    arrange('spot1', null);
    expect(await service.getRoleplaySpot('tip-current')).toEqual({
      spot: null,
      earlierProgressId: null,
    });
  });
});
