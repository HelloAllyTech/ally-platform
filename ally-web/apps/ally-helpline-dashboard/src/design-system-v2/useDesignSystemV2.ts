/**
 * Whether the helpline draws its screens from the design-system library. Dark: the owner decided
 * the helpline gets no preview, so this stays `false` until they say yes, and flipping it is the
 * promotion step. A helpline user cannot hold the admin's per-person toggle (it is platform-admin
 * only), so this is a build-time switch rather than a toggle read.
 */
export const HELPLINE_DESIGN_SYSTEM_V2 = false;

export const useDesignSystemV2 = (): boolean => HELPLINE_DESIGN_SYSTEM_V2;
