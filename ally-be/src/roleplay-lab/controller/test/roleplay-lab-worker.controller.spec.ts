import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ApiAuthGuard } from 'src/auth/guards/api-auth.guard';
import { RoleplayLabWorkerController } from '../roleplay-lab-worker.controller';

describe('RoleplayLabWorkerController', () => {
  it('takes the service API key', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, RoleplayLabWorkerController),
    ).toEqual([ApiAuthGuard]);
  });

  it("stores the worker's log on the run", async () => {
    const runs = {
      recordLog: jest.fn().mockResolvedValue({ ref: 'LAB-001-R12' }),
    };
    const controller = new RoleplayLabWorkerController(runs as never);
    const log = { roomName: 'lab-x' };
    await expect(controller.recordLog('id-1', log)).resolves.toEqual({
      ref: 'LAB-001-R12',
    });
    expect(runs.recordLog).toHaveBeenCalledWith('id-1', log);
  });
});
