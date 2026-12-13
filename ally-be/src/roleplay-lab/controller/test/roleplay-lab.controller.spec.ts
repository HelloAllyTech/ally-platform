import { FEATURE_TOGGLE_KEY } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { RoleplayLabController } from '../roleplay-lab.controller';

const featureKeyOf = (handler: keyof RoleplayLabController) =>
  Reflect.getMetadata(
    FEATURE_TOGGLE_KEY,
    RoleplayLabController.prototype[handler],
  )?.featureKey;

const build = () => {
  const lab = {
    catalogWithStats: jest
      .fn()
      .mockResolvedValue([{ id: 'priya-exam-anxiety', code: 'LAB-001' }]),
    startSession: jest.fn().mockResolvedValue({ token: 'jwt' }),
  };
  const runs = {
    list: jest.fn().mockResolvedValue({ runs: [], nextBefore: null }),
    detail: jest.fn().mockResolvedValue({ ref: 'LAB-001-R12' }),
    addFeedback: jest.fn().mockResolvedValue({ id: 'f1' }),
  };
  const keys = {
    list: jest.fn().mockResolvedValue([]),
    create: jest.fn().mockResolvedValue({ id: 'k1', key: 'rlk_x' }),
    revoke: jest.fn().mockResolvedValue(undefined),
  };
  const controller = new RoleplayLabController(
    lab as never,
    runs as never,
    keys as never,
  );
  return { controller, lab, runs, keys };
};

describe('RoleplayLabController', () => {
  it.each([
    'roleplays',
    'startSession',
    'listRuns',
    'run',
    'addFeedback',
    'listKeys',
    'createKey',
    'revokeKey',
  ] as const)('%s is gated by the Roleplay Lab toggle', (handler) => {
    expect(featureKeyOf(handler)).toBe(FeatureToggleKey.ROLEPLAY_LAB);
  });

  it('wraps the catalog and passes the caller to the session', async () => {
    const { controller, lab } = build();
    const user = { id: 7 } as never;

    await expect(controller.roleplays()).resolves.toEqual({
      roleplays: [{ id: 'priya-exam-anxiety', code: 'LAB-001' }],
    });
    await controller.startSession({ roleplayId: 'priya-exam-anxiety' }, user);
    expect(lab.startSession).toHaveBeenCalledWith(user, {
      roleplayId: 'priya-exam-anxiety',
    });
  });

  it('shows staff names on runs and feedback in the admin', async () => {
    const { controller, runs } = build();
    await controller.listRuns({ code: 'LAB-001', mine: true }, {
      id: 7,
    } as never);
    expect(runs.list).toHaveBeenCalledWith(
      { code: 'LAB-001', mine: true },
      { userId: 7 },
      { names: true },
    );
    await controller.run('LAB-001-R12');
    expect(runs.detail).toHaveBeenCalledWith('LAB-001-R12', { names: true });
  });

  it('records feedback as the caller', async () => {
    const { controller, runs } = build();
    await controller.addFeedback('LAB-001-R12', { rating: 4 }, {
      id: 7,
    } as never);
    expect(runs.addFeedback).toHaveBeenCalledWith('LAB-001-R12', 7, {
      rating: 4,
    });
  });

  it('creates a key for the caller and wraps the list', async () => {
    const { controller, keys } = build();
    await expect(
      controller.createKey({ label: 'Laptop' }, { id: 7 } as never),
    ).resolves.toEqual({ id: 'k1', key: 'rlk_x' });
    expect(keys.create).toHaveBeenCalledWith(7, 'Laptop');
    await expect(controller.listKeys()).resolves.toEqual({ keys: [] });
  });
});
