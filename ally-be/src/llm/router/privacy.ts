import { PrivacyLevel } from './router.types';

/**
 * MESH1: privacy levels per bot (Shehbaz, 14 Dec 2026).
 *
 * Strict by default for the packs whose conversations are the most sensitive:
 * Mental health, Young people (`minors`), Medical (`medical`, and `pharmacy`,
 * whose pack is also named "Medical safety") and Care team (`care_team_internal`).
 * Standard for every other bot. Open is never a default: it needs the builder to
 * accept a warning (MESH2's screen).
 */
export const STRICT_BY_DEFAULT_PACKS: readonly string[] = [
  'mental_health',
  'minors',
  'medical',
  'pharmacy',
  'care_team_internal',
];

/** The privacy level a bot with this safety pack starts with. */
export const defaultPrivacyForPack = (
  pack: string | null | undefined,
): PrivacyLevel =>
  pack && STRICT_BY_DEFAULT_PACKS.includes(pack)
    ? PrivacyLevel.STRICT
    : PrivacyLevel.STANDARD;

/**
 * The level after a pack change: it follows the new pack's default only when it
 * was still the old pack's default. A level someone set by hand never moves.
 */
export const privacyAfterPackChange = (
  current: PrivacyLevel,
  oldPack: string | null | undefined,
  newPack: string | null | undefined,
): PrivacyLevel =>
  current === defaultPrivacyForPack(oldPack)
    ? defaultPrivacyForPack(newPack)
    : current;

/**
 * OpenRouter's provider preferences for a level. Both fields can only tighten
 * the account's own settings, never loosen them. A request no provider can serve
 * under them fails (503); the router never retries it looser.
 */
export const openRouterProviderPrefs = (
  level: PrivacyLevel,
  /**
   * RO1 D: at Strict, the tags of the model's Strict providers. OpenRouter's `zdr` alone lets
   * an endpoint that keeps flagged requests for a safety review serve (M12-6), so Strict is
   * pinned to the endpoints that keep nothing. A Strict decision without a pin never routes.
   */
  strictTags?: readonly string[],
): Record<string, unknown> => {
  switch (level) {
    case PrivacyLevel.STRICT:
      return {
        zdr: true,
        data_collection: 'deny',
        ...(strictTags?.length ? { only: [...strictTags] } : {}),
      };
    case PrivacyLevel.STANDARD:
      return { data_collection: 'deny' };
    case PrivacyLevel.OPEN:
      return {};
    default: {
      const exhaustive: never = level;
      throw new Error(`Unknown privacy level: ${exhaustive as string}`);
    }
  }
};

/** A stored value as a level; anything unknown reads as Strict, the safe side. */
export const asPrivacyLevel = (value: unknown): PrivacyLevel =>
  Object.values(PrivacyLevel).includes(value as PrivacyLevel)
    ? (value as PrivacyLevel)
    : PrivacyLevel.STRICT;

/** RO1 D: the tags a Strict call to this model (OpenRouter's id) is pinned to, if any. */
export const strictTagsFor = (
  openRouterModel: string,
  strictProviders?: ReadonlyMap<string, ReadonlyArray<{ tag: string }>>,
): string[] | undefined => {
  const tags = strictProviders?.get(openRouterModel)?.map((p) => p.tag);
  return tags?.length ? tags : undefined;
};
