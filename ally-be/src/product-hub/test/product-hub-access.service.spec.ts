import { ForbiddenException } from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { ProductHubAccessService } from '../service/product-hub-access.service';

describe('ProductHubAccessService', () => {
  const make = (held: string[]) => {
    const toggles = {
      hasToggle: jest.fn(async (_: number, key: string) => held.includes(key)),
      isPlatformTierAdmin: jest.fn(async (id: number) => id === 1),
    };
    return new ProductHubAccessService(toggles as never);
  };

  it('editing needs both the Hub and the Settings toggle', async () => {
    expect(await make([FeatureToggleKey.PRODUCT_HUB]).canEdit(1)).toBe(false);
    expect(await make([FeatureToggleKey.PRODUCT_HUB_SETTINGS]).canEdit(1)).toBe(
      false,
    );
    expect(
      await make([
        FeatureToggleKey.PRODUCT_HUB,
        FeatureToggleKey.PRODUCT_HUB_SETTINGS,
      ]).canEdit(1),
    ).toBe(true);
  });

  it('refuses an edit with a reason the reader can act on', async () => {
    await expect(
      make([FeatureToggleKey.PRODUCT_HUB]).assertEdit(1),
    ).rejects.toThrow(
      new ForbiddenException(
        "You can read the Hub's Settings but not change them. Ask the product owner to give you Settings access.",
      ),
    );
  });

  it('fails closed when the toggle lookup fails', async () => {
    const access = new ProductHubAccessService({
      hasToggle: jest.fn().mockRejectedValue(new Error('redis down')),
    } as never);
    expect(await access.canEdit(1)).toBe(false);
  });

  it('only platform admins can be named in Settings', async () => {
    const access = make([]);
    expect(await access.isEligiblePerson(1)).toBe(true);
    expect(await access.isEligiblePerson(2)).toBe(false);
  });
});
