import { ExecutionContext } from '@nestjs/common';
import {
  assertConfirmed,
  CONFIRMED_ACTION_KEY,
  ConfirmedActionGuard,
  confirmPlan,
  runConfirmed,
} from '../confirmed-action';

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    return (e as { response?: { errorCode?: string } }).response?.errorCode;
  }
  return undefined;
};

describe('FX17 A: ConfirmedAction', () => {
  it('accepts the plan’s own count and token, and nothing else', () => {
    const plan = confirmPlan('x.write', 'scope-1', 3);
    const ok = { confirm: 3, confirmToken: plan.token };
    expect(codeOf(() => assertConfirmed('x.write', 3, ok, 'scope-1'))).toBe(
      undefined,
    );
    expect(codeOf(() => assertConfirmed('x.write', 3, undefined))).toBe(
      'confirm_required',
    );
    expect(codeOf(() => assertConfirmed('x.write', 4, ok, 'scope-1'))).toBe(
      'confirm_mismatch',
    );
    // Another action, another scope, a forged token.
    expect(codeOf(() => assertConfirmed('y.write', 3, ok, 'scope-1'))).toBe(
      'confirm_token',
    );
    expect(codeOf(() => assertConfirmed('x.write', 3, ok, 'scope-2'))).toBe(
      'confirm_token',
    );
    expect(
      codeOf(() =>
        assertConfirmed(
          'x.write',
          3,
          { confirm: 3, confirmToken: `${Date.now() + 1e6}.abc` },
          'scope-1',
        ),
      ),
    ).toBe('confirm_token');
    // Too old.
    expect(
      codeOf(() =>
        assertConfirmed('x.write', 3, ok, 'scope-1', Date.now() + 31 * 60e3),
      ),
    ).toBe('confirm_expired');
  });

  it('runs the plan first, and writes only with its count and token', async () => {
    const write = jest.fn(async () => ({ n: 2 }));
    const base = {
      name: 'x.cutover',
      plan: async () => ({ n: 2 }),
      countOf: (r: { n: number }) => r.n,
      write,
    };
    const dry = await runConfirmed({
      ...base,
      dryRun: true,
      confirm: undefined,
    });
    expect(dry.confirm?.count).toBe(2);
    expect(write).not.toHaveBeenCalled();
    await expect(
      runConfirmed({ ...base, dryRun: false, confirm: { confirm: 2 } }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'confirm_token' }),
    });
    expect(write).not.toHaveBeenCalled();
    await runConfirmed({
      ...base,
      dryRun: false,
      confirm: { confirm: 2, confirmToken: dry.confirm!.token },
    });
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('the guard refuses a write without a count, and lets a dry run through', () => {
    const guard = new ConfirmedActionGuard();
    const handler = () => undefined;
    Reflect.defineMetadata(
      CONFIRMED_ACTION_KEY,
      { name: 'x', dryRunField: 'dryRun' },
      handler,
    );
    const ctx = (body: unknown, query: unknown = {}) =>
      ({
        getHandler: () => handler,
        switchToHttp: () => ({ getRequest: () => ({ body, query }) }),
      }) as unknown as ExecutionContext;
    expect(guard.canActivate(ctx({}))).toBe(true); // dry run by default
    expect(guard.canActivate(ctx({ dryRun: true }))).toBe(true);
    expect(codeOf(() => guard.canActivate(ctx({ dryRun: false })))).toBe(
      'confirm_required',
    );
    expect(codeOf(() => guard.canActivate(ctx({}, { dryRun: 'false' })))).toBe(
      'confirm_required',
    );
    expect(guard.canActivate(ctx({ dryRun: false, confirm: 0 }))).toBe(true);
  });
});
