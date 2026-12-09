import { describe, expect, it } from "vitest";

import { FeatureToggleKey, Permissions, ROUTES, SIDEBAR_ITEMS } from "@constants";
import { deriveNavigationItems } from "@utils/navigation";

import { resolveRouteMeta } from "../../../routes/routeMeta";

/**
 * The owner's rule (docs/product-hub/CONTEXT.md, rules 8 and 9): with `product_hub` off, the admin
 * dashboard is exactly what it was. The toggle adds one sidebar entry and changes nothing else.
 */
describe("Product Hub visibility", () => {
  const everyOtherToggle = Object.values(FeatureToggleKey).filter(
    k => k !== FeatureToggleKey.PRODUCT_HUB && k !== FeatureToggleKey.PRODUCT_HUB_SETTINGS,
  );

  const cases: { name: string; permissions: string[]; features: string[]; roadmapV2?: boolean }[] =
    [
      { name: "nobody", permissions: [], features: [] },
      {
        name: "an admin with every permission and every other toggle",
        permissions: Object.values(Permissions),
        features: everyOtherToggle,
        roadmapV2: true,
      },
      {
        name: "a Roadmap owner with the Strategy Agent",
        permissions: [Permissions.VIEW_PRODUCT_ROADMAP, Permissions.SYSTEM_ACCESS],
        features: [FeatureToggleKey.PRODUCT_ROADMAP, FeatureToggleKey.STRATEGY_AGENT],
        roadmapV2: true,
      },
      {
        name: "someone holding only the Settings edit toggle",
        permissions: Object.values(Permissions),
        features: [...everyOtherToggle, FeatureToggleKey.PRODUCT_HUB_SETTINGS],
        roadmapV2: true,
      },
    ];

  it.each(cases)("shows no Product Hub entry to $name without the toggle", c => {
    const ids = deriveNavigationItems({ ...c, savedOrder: undefined }).map(i => i.id);
    expect(ids).not.toContain(SIDEBAR_ITEMS.PRODUCT_HUB);
  });

  it.each(cases)(
    "the toggle adds the one entry, in Roadmap's place, and leaves $name's sidebar otherwise as it was",
    c => {
      const without = deriveNavigationItems({ ...c, savedOrder: undefined });
      const withHub = deriveNavigationItems({
        ...c,
        features: [...c.features, FeatureToggleKey.PRODUCT_HUB],
        savedOrder: undefined,
      });
      const hub = withHub.filter(i => i.id === SIDEBAR_ITEMS.PRODUCT_HUB);
      expect(hub).toEqual([
        expect.objectContaining({
          path: ROUTES.PRODUCT_HUB,
          label: "Product Hub",
          section: "product",
        }),
      ]);
      // The menu switch (chunk 10a): the Hub stands in for Roadmap, whose old board stays one click
      // away inside the Hub; User Interviews moves into the Hub too (chunk 10e). Everything else:
      // the same items, labels, paths and order.
      const moved: string[] = [SIDEBAR_ITEMS.ROADMAP_V2, SIDEBAR_ITEMS.USER_INTERVIEWS];
      expect(withHub.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.ROADMAP_V2);
      expect(withHub.map(i => i.id)).not.toContain(SIDEBAR_ITEMS.USER_INTERVIEWS);
      expect(withHub.filter(i => i.id !== SIDEBAR_ITEMS.PRODUCT_HUB)).toEqual(
        without.filter(i => !moved.includes(i.id)),
      );
    },
  );

  it("keeps a saved sidebar order working with and without the entry", () => {
    const savedOrder = [SIDEBAR_ITEMS.PRODUCT_HUB, SIDEBAR_ITEMS.SETTINGS];
    const ids = deriveNavigationItems({
      permissions: Object.values(Permissions),
      features: everyOtherToggle,
      savedOrder,
    }).map(i => i.id);
    expect(ids).not.toContain(SIDEBAR_ITEMS.PRODUCT_HUB);
    expect(ids).toContain(SIDEBAR_ITEMS.SETTINGS);
  });

  it.each([
    ROUTES.PRODUCT_HUB,
    `${ROUTES.PRODUCT_HUB}/needs-you`,
    `${ROUTES.PRODUCT_HUB}/roadmap`,
    `${ROUTES.PRODUCT_HUB}/settings/people`,
  ])("knows %s as a full-bleed Product Hub page", path => {
    const meta = resolveRouteMeta(path);
    expect(meta.known).toBe(true);
    expect(meta.fullBleed).toBe(true);
    expect(meta.title).toBe("Product Hub");
  });
});
