import { FeatureToggleKey } from "@constants";

import { hasFeature } from "./permissions";

/**
 * Whether the old Roadmap hands its pages to the Product Hub for Hub holders: Manual, Bugs, User
 * Interviews and Product updates redirect into the Hub and their tabs leave the old Roadmap
 * (chunks 10e, 10j, 10k, 10l).
 *
 * On since the cut-over (owner, 2026-12-28): a Hub holder adds ideas only in the Hub. People without
 * the Hub keep the old Roadmap as it was. Tests flip it to cover both states.
 */
export const oldRoadmapTakeover = { on: true };

/** True only when the switch is on and this person holds the Product Hub. */
export const hubTakesOverOldRoadmap = (features: readonly string[] | null | undefined): boolean =>
  oldRoadmapTakeover.on && hasFeature([...(features ?? [])], FeatureToggleKey.PRODUCT_HUB);

/**
 * The old Roadmap is closed to everyone (owner, 2026-12-30): its list, drafts, voting, measures and
 * New idea pages open the Hub, or say it moved to someone without the Hub; a link to one old draft
 * only reads; the sidebar entry is gone. ally-be refuses the same writes (`OldRoadmapClosed`). Its pages are deleted
 * once this has held for a while; until then this switch reopens them. Tests flip it to cover both.
 */
export const oldRoadmapClosed = { on: true };

/**
 * Whether the old Roadmap's list is closed to this person: they hold the Hub. Before it closed for
 * everyone, whoever runs the Hub's Settings kept it. Links to one old item open for everyone.
 */
export const hubClosesOldRoadmap = (features: readonly string[] | null | undefined): boolean =>
  hubTakesOverOldRoadmap(features) &&
  (oldRoadmapClosed.on ||
    !hasFeature([...(features ?? [])], FeatureToggleKey.PRODUCT_HUB_SETTINGS));

/**
 * The Strategy Agent and the PM Agent live in the Product Hub for its holders (owner, 2026-12-20):
 * their tabs leave the old Roadmap and `/roadmap/strategy` and `/roadmap/suggested` open the Hub.
 * Not behind `oldRoadmapTakeover`: their questions already moved to Decisions, so the old pages
 * would be a second place to decide.
 */
export const hubHoldsAgents = (features: readonly string[] | null | undefined): boolean =>
  hasFeature([...(features ?? [])], FeatureToggleKey.PRODUCT_HUB);
