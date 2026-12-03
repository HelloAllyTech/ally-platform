import { Permissions } from "@constants";

/**
 * FX1 P9 (TF2): whether the user may read their stored preferences at all. An assistant's owner
 * has no such permission and got a 403 on every page; they aren't asked, and keep the default
 * nav order.
 */
export const canReadPrefs = (permissions: readonly string[] | null | undefined): boolean =>
  Boolean(permissions?.includes(Permissions.VIEW_USER_PREFERENCES));
