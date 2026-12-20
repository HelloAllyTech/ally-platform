import { FeatureToggleKey } from "@constants";

import { hasFeature } from "./permissions";

/**
 * Whether the old Roadmap hands its pages to the Product Hub for Hub holders: Manual, Bugs, User
 * Interviews and Product updates redirect into the Hub and their tabs leave the old Roadmap
 * (chunks 10e, 10j, 10k, 10l).
 *
 * Off while people test the Hub (owner, 2026-12-11): inside the old Roadmap nothing moves, for
 * Hub holders too. The menu still shows the Hub in Roadmap's place; the old Roadmap opens from the
 * Hub's Tools menu. Turn it on at cut-over (set `on: true`); tests flip it to cover both states.
 */
export const oldRoadmapTakeover = { on: false };

/** True only when the switch is on and this person holds the Product Hub. */
export const hubTakesOverOldRoadmap = (features: readonly string[] | null | undefined): boolean =>
  oldRoadmapTakeover.on && hasFeature([...(features ?? [])], FeatureToggleKey.PRODUCT_HUB);

/**
 * The Strategy Agent and the PM Agent live in the Product Hub for its holders (owner, 2026-12-20):
 * their tabs leave the old Roadmap and `/roadmap/strategy` and `/roadmap/suggested` open the Hub.
 * Not behind `oldRoadmapTakeover`: their questions already moved to Decisions, so the old pages
 * would be a second place to decide.
 */
export const hubHoldsAgents = (features: readonly string[] | null | undefined): boolean =>
  hasFeature([...(features ?? [])], FeatureToggleKey.PRODUCT_HUB);
