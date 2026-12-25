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

  // Two reads: the roles with their people, then who does each job.
  const kept = (keepers: number[], hub: number[], editors = [7]) =>
    new ProductHubAccessService(
      {
        listEnabledHolderIds: jest.fn(async () => hub),
        hasToggle: jest.fn(async (id: number, key: string) =>
          key === FeatureToggleKey.PRODUCT_HUB
            ? hub.includes(id)
            : editors.includes(id),
        ),
      } as never,
      {
        query: jest.fn(async (sql: string) =>
          sql.includes('product_hub_job_holders')
            ? keepers.map((userId) => ({
                job: 'look_after_settings',
                roleId: null,
                userId,
                auto: null,
              }))
            : [],
        ),
      } as never,
    );

  it('Settings opens only for whoever looks after it, with the Hub on', async () => {
    const access = kept([1, 3], [1, 2, 7]);
    expect(await access.looksAfterSettings(1)).toBe(true);
    expect(await access.looksAfterSettings(2)).toBe(false);
    // The Hub is off for them.
    expect(await access.looksAfterSettings(3)).toBe(false);
    // The old Settings switch alone opens nothing now.
    expect(await access.looksAfterSettings(7)).toBe(false);
    await expect(access.assertSettings(1)).resolves.toBeUndefined();
    await expect(access.assertSettings(2)).rejects.toThrow(
      "You don't look after Settings",
    );
  });

  it('falls back to the Settings switch when nobody who can open the Hub looks after it', async () => {
    const access = kept([3], [1, 7]);
    expect(await access.looksAfterSettings(7)).toBe(true);
    expect(await access.looksAfterSettings(1)).toBe(false);
  });
});
