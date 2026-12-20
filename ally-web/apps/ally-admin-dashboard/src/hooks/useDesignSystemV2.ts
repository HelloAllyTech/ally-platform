import { useContext, useSyncExternalStore } from "react";

import { ReactReduxContext } from "react-redux";

import { FeatureToggleKey } from "@constants";
import { hasFeature } from "@utils/permissions";

/**
 * Whether this person sees migrated screens in the new design system (the per-user
 * `design_system_v2` toggle, Dark until promoted). A screen that has moved renders its new version
 * when this is true and its old one when false. Not loaded yet reads as false, so nobody gets the
 * new look by accident; a screen rendered without a store (a test) reads false too.
 */
export const useDesignSystemV2 = (): boolean => {
  const store = useContext(ReactReduxContext)?.store;
  const features = useSyncExternalStore(
    store ? store.subscribe : () => () => undefined,
    () => store?.getState().user?.features as string[] | undefined,
    () => undefined,
  );
  return hasFeature(features, FeatureToggleKey.DESIGN_SYSTEM_V2);
};
