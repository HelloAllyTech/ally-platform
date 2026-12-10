import {
  useGetCharacterLibraryEnabledQuery,
  useGetFeatureTogglesQuery,
  useGetPermissionsQuery,
  useGetUserPreferencesQuery,
} from "@api";
import { OrgToggle, SIDEBAR_ITEMS } from "@constants";
import { deriveNavigationItems } from "@utils/navigation";

import { canReadPrefs } from "./canReadPrefs";

/**
 * Someone whose only way in is an assistant's team (chunk 6b, item 31): nothing in the admin
 * navigation but, at most, Assistants. They see their assistant and nothing else: no Sidebar, no
 * other page. `ready` is false until their permissions and switches are known, so an admin never
 * sees the Sidebar disappear while those load or can't be read.
 */
export function useAssistantOnly(): {
  ready: boolean;
  assistantOnly: boolean;
} {
  const permissions = useGetPermissionsQuery();
  const features = useGetFeatureTogglesQuery();
  // FX1 P9: not asked without the preference permission (an assistant's owner got a 403 here).
  const preferences = useGetUserPreferencesQuery(undefined, {
    skip: !canReadPrefs(permissions.data as string[] | undefined),
  });
  const characterLibrary = useGetCharacterLibraryEnabledQuery();
  // An answer, not just "not loading": while a query refetches after a failure RTK reports
  // neither loading nor error and has no data, and an empty permission list read as
  // assistant-only, so a reload during an outage sent everyone to Assistants (Hub audit #3).
  const ready =
    permissions.data !== undefined &&
    features.data !== undefined &&
    !permissions.isLoading &&
    !features.isLoading &&
    !permissions.isError &&
    !features.isError &&
    !preferences.isLoading;
  if (!ready) return { ready, assistantOnly: false };
  const items = deriveNavigationItems({
    permissions: permissions.data ?? [],
    features: features.data ?? [],
    savedOrder: preferences.data?.admin_sidebar_order,
    orgToggles: { [OrgToggle.CHARACTER_LIBRARY]: Boolean(characterLibrary.data) },
  });
  return {
    ready,
    assistantOnly: items.every(item => item.id === SIDEBAR_ITEMS.WHATSAPP_BOT),
  };
}
