/**
 * Whether screens draw in the new design system. Everyone gets it now (the per-user
 * `design_system_v2` toggle was promoted), so this is always true; the old look each adapter keeps
 * is for controls the library does not cover yet. Goes away with those fallbacks in the cleanup.
 */
export const useDesignSystemV2 = (): boolean => true;
