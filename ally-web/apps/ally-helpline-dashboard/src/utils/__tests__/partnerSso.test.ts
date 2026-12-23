import { afterEach, describe, expect, it } from "vitest";

import { LOCAL_STORAGE_KEYS, SESSION_STORAGE_KEYS } from "@constants";

import {
  buildPartnerLoginUrl,
  loginPathAfterLogout,
  readLoginOrgCode,
  readPartnerOrg,
  rememberPartnerOrg,
  safeInAppPath,
} from "../partnerSso";

const setSearch = (search: string) => window.history.replaceState(null, "", `/${search}`);

describe("partnerSso utils", () => {
  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    setSearch("");
  });

  it("remembers a partner sign-in's org, and forgets it", () => {
    rememberPartnerOrg("partner-org");
    expect(readPartnerOrg()).toBe("partner-org");
    expect(localStorage.getItem(LOCAL_STORAGE_KEYS.PARTNER_SSO_ORG)).toBe("partner-org");
    rememberPartnerOrg(null);
    expect(readPartnerOrg()).toBeNull();
  });

  it("logs a partner sign-in out to the partner's login, anyone else to Ally's", () => {
    expect(loginPathAfterLogout()).toBe("/login");
    expect(loginPathAfterLogout(new URLSearchParams({ sessionExpired: "1" }))).toBe(
      "/login?sessionExpired=1",
    );
    rememberPartnerOrg("partner-org");
    expect(loginPathAfterLogout()).toBe("/login?org=partner-org");
    expect(loginPathAfterLogout(new URLSearchParams({ sessionExpired: "1" }))).toBe(
      "/login?sessionExpired=1&org=partner-org",
    );
  });

  it("reads the org code from the URL first, then the tab's stored code", () => {
    sessionStorage.setItem(SESSION_STORAGE_KEYS.LOGIN_ORG_CODE, "stored");
    setSearch("?org=imha");
    expect(readLoginOrgCode()).toBe("imha");
    setSearch("");
    expect(readLoginOrgCode()).toBe("stored");
    sessionStorage.clear();
    expect(readLoginOrgCode()).toBeNull();
  });

  it("falls back to this browser's partner sign-in, so every way back to login reaches the partner", () => {
    rememberPartnerOrg("imha");
    expect(readLoginOrgCode()).toBe("imha");
    sessionStorage.setItem(SESSION_STORAGE_KEYS.LOGIN_ORG_CODE, "stored");
    expect(readLoginOrgCode()).toBe("stored");
  });

  it("marks a logout the person chose, only for a partner sign-in", () => {
    expect(loginPathAfterLogout(undefined, { loggedOut: true })).toBe("/login");
    rememberPartnerOrg("imha");
    expect(loginPathAfterLogout(undefined, { loggedOut: true })).toBe(
      "/login?org=imha&loggedOut=1",
    );
  });

  it("only keeps in-app paths", () => {
    expect(safeInAppPath("/course/abc")).toBe("/course/abc");
    expect(safeInAppPath("//evil.com")).toBeNull();
    expect(safeInAppPath("/\\evil.com")).toBeNull();
    expect(safeInAppPath("https://evil.com")).toBeNull();
    expect(safeInAppPath("")).toBeNull();
    expect(safeInAppPath(undefined)).toBeNull();
  });

  it("adds return_to to the partner's login-start URL, keeping its own query", () => {
    const url = new URL(buildPartnerLoginUrl("https://portal.example.org/sso?x=1", "/course/42"));
    expect(url.origin + url.pathname).toBe("https://portal.example.org/sso");
    expect(url.searchParams.get("x")).toBe("1");
    expect(url.searchParams.get("return_to")).toBe("/course/42");
  });

  it("leaves return_to off when there is no destination (after a logout)", () => {
    const url = new URL(buildPartnerLoginUrl("https://portal.example.org/sso?x=1", null));
    expect(url.searchParams.has("return_to")).toBe(false);
    expect(url.searchParams.get("x")).toBe("1");
  });

  it("falls back to / when the destination is not an in-app path", () => {
    const url = new URL(buildPartnerLoginUrl("https://portal.example.org/sso", "//evil.com"));
    expect(url.searchParams.get("return_to")).toBe("/");
  });
});
