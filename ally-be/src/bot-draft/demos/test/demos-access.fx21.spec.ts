import 'reflect-metadata';
import { CALLER_SCOPED_ROUTE_KEY } from '../../../auth/decorators/caller-scoped-route.decorator';
import { DemosController } from '../demos.controller';

/**
 * FX21 TA-11 (AF1 full test): every builder's header asks `GET /v1/demos/access`, and a builder
 * held to one organisation got a 403 and a "You don't have permission" toast on every Inbox load.
 * It reads only the caller's own email, so it is caller-scoped; the rest of Demos stays staff-only.
 */
describe('FX21 TA-11: Demos access answers every builder', () => {
  const marked = (name: keyof DemosController) =>
    Boolean(
      Reflect.getMetadata(
        CALLER_SCOPED_ROUTE_KEY,
        DemosController.prototype[name] as object,
      ) ?? Reflect.getMetadata(CALLER_SCOPED_ROUTE_KEY, DemosController),
    );

  it('access is caller-scoped, so an org-pinned builder gets allowed: false, not 403', () => {
    expect(marked('access')).toBe(true);
  });

  it('list, enter and make are not opened by it', () => {
    expect(marked('list')).toBe(false);
    expect(marked('enter')).toBe(false);
    expect(marked('make')).toBe(false);
  });

  it('access asks the service, which answers false for anyone not on the list', async () => {
    const demos = { allowed: jest.fn().mockResolvedValue(false) };
    const controller = new DemosController(demos as never);
    await expect(controller.access()).resolves.toEqual({ allowed: false });
  });
});
