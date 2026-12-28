import { LOCAL_STORAGE_KEYS, ROUTES, SESSION_STORAGE_KEYS } from "@constants";

/**
 * Partner single sign-on, browser side (ally-be docs/partner-sso.md).
 *
 * An organisation whose partner runs its own login shares links with
 * `?org=<code>` (BrandingProvider keeps that code for the tab). A signed-out
 * visitor of such an org is sent to the partner's login-start URL with
 * `return_to=<Ally path>`, instead of Ally's own login. `/login?direct=1`
 * always shows Ally's own login.
 *
 * A browser that last signed in through a partner keeps that org (it survives
 * logout, so every way back to the login page, from any tab, goes to the
 * partner) until someone signs in through Ally's own login on it.
 */

/** Set on the login URL by an explicit logout: no `return_to` for the partner. */
export const LOGGED_OUT_PARAM = "loggedOut";

/** The org code from this URL, the one kept for the tab, or this browser's partner sign-in. */
export const readLoginOrgCode = (): string | null => {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("org")?.trim();
    if (fromUrl) return fromUrl;
    return sessionStorage.getItem(SESSION_STORAGE_KEYS.LOGIN_ORG_CODE) ?? readPartnerOrg();
  } catch {
    return null;
  }
};

/**
 * Remember the org of a partner sign-in on this browser, or forget it (null)
 * when someone signs in through Ally's own login.
 */
export const rememberPartnerOrg = (orgCode: string | null | undefined): void => {
  try {
    if (orgCode) localStorage.setItem(LOCAL_STORAGE_KEYS.PARTNER_SSO_ORG, orgCode);
    else localStorage.removeItem(LOCAL_STORAGE_KEYS.PARTNER_SSO_ORG);
  } catch {
    // Storage unavailable: logout falls back to Ally's own login.
  }
};

/** The org of the partner sign-in on this browser, if the session came from one. */
export const readPartnerOrg = (): string | null => {
  try {
    return localStorage.getItem(LOCAL_STORAGE_KEYS.PARTNER_SSO_ORG);
  } catch {
    return null;
  }
};

/**
 * The login path after a logout: `?org=<code>` for a partner sign-in, so
 * Login sends the person to the partner's own login page (Login falls back to
 * Ally's own sign-in when the org no longer uses partner sign-on).
 *
 * `loggedOut` marks a logout the person chose: the partner's login page then
 * gets no `return_to`, or it would sign them straight back in to Ally.
 * A session that expired keeps `return_to`, to carry on where they were.
 */
export const loginPathAfterLogout = (
  params?: URLSearchParams,
  { loggedOut = false }: { loggedOut?: boolean } = {},
): string => {
  const query = new URLSearchParams(params);
  const org = readPartnerOrg();
  if (org) query.set("org", org);
  if (loggedOut && org) query.set(LOGGED_OUT_PARAM, "1");
  const qs = query.toString();
  return qs ? `${ROUTES.LOGIN}?${qs}` : ROUTES.LOGIN;
};

/** Only an in-app path: never another site. */
export const safeInAppPath = (value: string | null | undefined): string | null => {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  return value;
};

/**
 * The partner's login-start URL with Ally's destination appended as
 * `return_to`; null leaves it off (after a logout).
 */
export const buildPartnerLoginUrl = (loginStartUrl: string, returnTo: string | null): string => {
  const url = new URL(loginStartUrl);
  if (returnTo !== null) url.searchParams.set("return_to", safeInAppPath(returnTo) ?? "/");
  return url.toString();
};
