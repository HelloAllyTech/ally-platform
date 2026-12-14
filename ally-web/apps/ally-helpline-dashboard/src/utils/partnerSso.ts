import { SESSION_STORAGE_KEYS } from "@constants";

/**
 * Partner single sign-on, browser side (ally-be docs/partner-sso.md).
 *
 * An organisation whose partner runs its own login shares links with
 * `?org=<code>` (BrandingProvider keeps that code for the tab). A signed-out
 * visitor of such an org is sent to the partner's login-start URL with
 * `return_to=<Ally path>`, instead of Ally's own login. `/login?direct=1`
 * always shows Ally's own login.
 */

/** The org code from this URL, or the one kept for the tab. */
export const readLoginOrgCode = (): string | null => {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("org")?.trim();
    if (fromUrl) return fromUrl;
    return sessionStorage.getItem(SESSION_STORAGE_KEYS.LOGIN_ORG_CODE);
  } catch {
    return null;
  }
};

/** Only an in-app path: never another site. */
export const safeInAppPath = (value: string | null | undefined): string | null => {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  return value;
};

/** The partner's login-start URL with Ally's destination appended as `return_to`. */
export const buildPartnerLoginUrl = (loginStartUrl: string, returnTo: string): string => {
  const url = new URL(loginStartUrl);
  url.searchParams.set("return_to", safeInAppPath(returnTo) ?? "/");
  return url.toString();
};
