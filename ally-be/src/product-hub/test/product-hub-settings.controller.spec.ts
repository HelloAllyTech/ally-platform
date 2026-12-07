import { FEATURE_TOGGLE_KEY } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleGuard } from 'src/auth/guards/feature-toggle.guard';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { ProductHubSettingsController } from '../controller/product-hub-settings.controller';

describe('ProductHubSettingsController gating', () => {
  it('puts every route behind the PRODUCT_HUB toggle, with no alternate key', () => {
    const meta = Reflect.getMetadata(
      FEATURE_TOGGLE_KEY,
      ProductHubSettingsController,
    );
    expect(meta).toEqual(
      expect.objectContaining({
        featureKey: FeatureToggleKey.PRODUCT_HUB,
        alsoAllowedBy: undefined,
      }),
    );
    const guards: unknown[] = Reflect.getMetadata(
      '__guards__',
      ProductHubSettingsController,
    );
    expect(guards).toContain(FeatureToggleGuard);
  });

  it('no route overrides the class-level toggle', () => {
    const proto = ProductHubSettingsController.prototype as unknown as Record<
      string,
      unknown
    >;
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (name === 'constructor') continue;
      expect(
        Reflect.getMetadata(FEATURE_TOGGLE_KEY, proto[name] as object),
      ).toBeUndefined();
    }
  });
});
