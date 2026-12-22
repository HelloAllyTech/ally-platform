import { createContext, useContext, useSyncExternalStore } from "react";

import * as ReactRedux from "react-redux";

// The toggle's own file, not the @constants barrel, and no @utils import: many suites mock those
// wholesale, and this hook sits under shared components (Button) that they render.
import { FeatureToggleKey } from "../constants/featureToggles";

// A suite that mocks `react-redux` wholesale has no ReactReduxContext; reading it would throw, so
// fall back to an empty context there (the toggle then reads as off).
const NO_STORE = createContext<{ store?: ReactRedux.ReactReduxContextValue["store"] } | null>(null);
const storeContext = (() => {
  try {
    return ReactRedux.ReactReduxContext ?? NO_STORE;
  } catch {
    return NO_STORE;
  }
})() as typeof NO_STORE;

/**
 * Whether this person sees migrated screens in the new design system (the per-user
 * `design_system_v2` toggle, Dark until promoted). A screen that has moved renders its new version
 * when this is true and its old one when false. Not loaded yet reads as false, so nobody gets the
 * new look by accident; a screen rendered without a store (a test) reads false too.
 */
export const useDesignSystemV2 = (): boolean => {
  const store = useContext(storeContext)?.store;
  const features = useSyncExternalStore(
    store ? store.subscribe : () => () => undefined,
    () => store?.getState().user?.features as string[] | undefined,
    () => undefined,
  );
  return Boolean(features?.includes(FeatureToggleKey.DESIGN_SYSTEM_V2));
};
