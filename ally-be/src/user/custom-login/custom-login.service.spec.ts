import { BadRequestException } from '@nestjs/common';
import { AUDIT_EVENTS } from 'src/audit/constants/audit-event.constants';
import { CustomLoginService } from './custom-login.service';

const mockAuditLog = jest.fn();
jest.mock('src/audit/service/audit-logger.service', () => ({
  AuditLoggerService: {
    getInstance: jest.fn(() => ({
      log: (...args: unknown[]) => mockAuditLog(...args),
    })),
  },
}));

describe('CustomLoginService.create', () => {
  const input = { name: 'Asha', email: 'asha@example.com', tenantId: 't-1' };
  let userService: { createCustomLoginUser: jest.Mock };
  let service: CustomLoginService;

  beforeEach(() => {
    mockAuditLog.mockReset();
    userService = { createCustomLoginUser: jest.fn() };
    service = new CustomLoginService(
      {} as any,
      {} as any,
      {} as any,
      userService as any,
    );
  });

  it('creates the user and audits CUSTOM_LOGIN_CREATED', async () => {
    userService.createCustomLoginUser.mockResolvedValue({ id: 9, ...input });

    const result = await service.create(input, 1);

    expect(result.id).toBe(9);
    expect(userService.createCustomLoginUser).toHaveBeenCalledWith(input);
    expect(mockAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: AUDIT_EVENTS.CUSTOM_LOGIN_CREATED,
        userId: 1,
        details: { targetUserId: 9 },
      }),
    );
  });

  it('propagates a duplicate-email refusal without auditing', async () => {
    userService.createCustomLoginUser.mockRejectedValue(
      new BadRequestException('Email already registered'),
    );

    await expect(service.create(input, 1)).rejects.toThrow(
      'Email already registered',
    );
    expect(mockAuditLog).not.toHaveBeenCalled();
  });
});

describe('CustomLoginService.assign', () => {
  let users: { findOne: jest.Mock };
  let groups: {
    getUserGroupNames: jest.Mock;
    assignRole: jest.Mock;
    removeRole: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let service: CustomLoginService;

  beforeEach(() => {
    mockAuditLog.mockReset();
    users = { findOne: jest.fn() };
    groups = {
      getUserGroupNames: jest.fn().mockResolvedValue(['LEARNER']),
      assignRole: jest.fn(),
      removeRole: jest.fn(),
    };
    dataSource = { transaction: jest.fn().mockResolvedValue(undefined) };
    service = new CustomLoginService(
      users as any,
      groups as any,
      dataSource as any,
      {} as any,
    );
  });

  it('refuses a user with no organisation, because an unpinned admin reaches every organisation', async () => {
    users.findOne.mockResolvedValue({ id: 5, tenantId: null });

    await expect(service.assign(5, 1)).rejects.toThrow(BadRequestException);
    expect(groups.assignRole).not.toHaveBeenCalled();
  });

  it('makes them an Ally admin pinned to their organisation', async () => {
    users.findOne.mockResolvedValue({ id: 5, tenantId: 't-1' });

    await service.assign(5, 1);

    expect(groups.assignRole).toHaveBeenCalledWith({
      role: 'PLATFORM_ADMIN',
      userId: 5,
    });
    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
  });

  it('takes the role back if the organisation pin fails, leaving no unrestricted admin', async () => {
    users.findOne.mockResolvedValue({ id: 5, tenantId: 't-1' });
    dataSource.transaction.mockRejectedValue(new Error('db down'));

    await expect(service.assign(5, 1)).rejects.toThrow('db down');
    expect(groups.removeRole).toHaveBeenCalledWith({
      role: 'PLATFORM_ADMIN',
      userId: 5,
    });
  });
});
