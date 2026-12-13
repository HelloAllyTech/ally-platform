import { FEATURE_TOGGLE_KEY } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { RoleplayLabController } from '../roleplay-lab.controller';

const featureKeyOf = (handler: keyof RoleplayLabController) =>
  Reflect.getMetadata(
    FEATURE_TOGGLE_KEY,
    RoleplayLabController.prototype[handler],
  )?.featureKey;

describe('RoleplayLabController', () => {
  it.each(['roleplays', 'startSession'] as const)(
    '%s is gated by the Roleplay Lab toggle',
    (handler) => {
      expect(featureKeyOf(handler)).toBe(FeatureToggleKey.ROLEPLAY_LAB);
    },
  );

  it('wraps the catalog and passes the caller to the session', async () => {
    const lab = {
      catalog: jest.fn().mockResolvedValue([{ id: 'priya-exam-anxiety' }]),
      startSession: jest.fn().mockResolvedValue({ token: 'jwt' }),
    };
    const controller = new RoleplayLabController(lab as never);
    const user = { id: 7 } as never;

    await expect(controller.roleplays()).resolves.toEqual({
      roleplays: [{ id: 'priya-exam-anxiety' }],
    });
    await controller.startSession({ roleplayId: 'priya-exam-anxiety' }, user);
    expect(lab.startSession).toHaveBeenCalledWith(user, {
      roleplayId: 'priya-exam-anxiety',
    });
  });
});
