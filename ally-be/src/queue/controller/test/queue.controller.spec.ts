import { Test, TestingModule } from '@nestjs/testing';
import { PERMISSIONS_KEY } from 'src/auth/decorators/permissions.decorator';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { PermissionsService } from 'src/authorization/service/permissions.service';
import { QueueController } from '../queue.controller';
import { QueueService } from '../../service/queue.service';
import { QueueStatus } from 'src/common/constants/chat.constants';

describe('QueueController', () => {
  let controller: QueueController;
  let mockQueueService: any;

  const mockQueueStats = [
    {
      entryId: 1,
      clientId: 123,
      chatId: 456,
      priority: 5,
      waitStartTime: new Date('2024-01-01T10:00:00Z'),
      status: QueueStatus.WAITING,
    },
    {
      entryId: 2,
      clientId: 124,
      chatId: 457,
      priority: 3,
      waitStartTime: new Date('2024-01-01T11:00:00Z'),
      status: QueueStatus.MATCHED,
    },
  ];

  beforeEach(async () => {
    mockQueueService = {
      getStats: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [QueueController],
      providers: [
        { provide: QueueService, useValue: mockQueueService },
        // FX2 M22: the route's guard needs it; the guard itself is checked below by its metadata.
        { provide: PermissionsService, useValue: {} },
      ],
    }).compile();

    controller = module.get<QueueController>(QueueController);
  });

  it('FX2 M22: queue stats need a sign-in with system access', () => {
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, QueueController.prototype.getStats),
    ).toMatchObject({ permissions: [PERMISSIONS.SYSTEM_ACCESS] });
    // FX21 H2: and Ally staff only (an organisation-pinned admin is refused).
    const guards = (
      Reflect.getMetadata('__guards__', QueueController.prototype.getStats) as {
        name: string;
      }[]
    ).map((g) => g.name);
    expect(guards).toEqual(
      expect.arrayContaining(['PlatformAdminOnlyGuard', 'PermissionsGuard']),
    );
  });

  describe('getStats', () => {
    it('should return queue statistics', async () => {
      mockQueueService.getStats.mockResolvedValue(mockQueueStats);

      const result = await controller.getStats();

      expect(mockQueueService.getStats).toHaveBeenCalled();
      expect(result).toEqual(mockQueueStats);
    });
  });
});
