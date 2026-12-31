import { FeatureToggleKey } from "@constants";

import { hasFeature } from "./permissions";

/**
 * Whether this person holds the Product Hub. The old Roadmap closed on 2026-12-30 and its pages are
 * deleted: a Hub holder's old link opens the Hub page that replaced it, and anyone else reads that
 * it moved.
 */
export const holdsProductHub = (features: readonly string[] | null | undefined): boolean =>
  hasFeature([...(features ?? [])], FeatureToggleKey.PRODUCT_HUB);
