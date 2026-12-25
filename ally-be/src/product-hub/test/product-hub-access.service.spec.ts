import { ForbiddenException } from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { ProductHubAccessService } from '../service/product-hub-access.service';

describe('ProductHubAccessService', () => {
  const make = (held: string[]) => {
    const toggles = {
      hasToggle: jest.fn(async (_: number, key: string) => held.includes(key)),
    };
    return new ProductHubAccessService(toggles as never, {} as never);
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
    const access = new ProductHubAccessService(
      {
        hasToggle: jest.fn().mockRejectedValue(new Error('redis down')),
      } as never,
      {} as never,
    );
    expect(await access.canEdit(1)).toBe(false);
  });

  it('offers active platform admins with Roadmap Manage, whether or not the Hub is on for them', async () => {
    const query = jest.fn(async () => [{ id: '1', name: 'Asha' }]);
    const hasToggle = jest.fn();
    const access = new ProductHubAccessService(
      { hasToggle } as never,
      { query } as never,
    );
    expect(await access.people()).toEqual([{ id: 1, name: 'Asha' }]);
    const [, params] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(params).toEqual([
      'ACTIVE',
      'PLATFORM_ADMIN',
      FeatureToggleKey.PRODUCT_ROADMAP_MANAGE,
    ]);
    expect(hasToggle).not.toHaveBeenCalled();
    expect(await access.isEligiblePerson(1)).toBe(true);
    expect(await access.isEligiblePerson(2)).toBe(false);
  });
});
