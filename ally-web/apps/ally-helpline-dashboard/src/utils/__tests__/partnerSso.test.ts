import { afterEach, describe, expect, it } from "vitest";

import { SESSION_STORAGE_KEYS } from "@constants";

import { buildPartnerLoginUrl, readLoginOrgCode, safeInAppPath } from "../partnerSso";

const setSearch = (search: string) => window.history.replaceState(null, "", `/${search}`);

describe("partnerSso utils", () => {
  afterEach(() => {
    sessionStorage.clear();
    setSearch("");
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

  it("falls back to / when the destination is not an in-app path", () => {
    const url = new URL(buildPartnerLoginUrl("https://portal.example.org/sso", "//evil.com"));
    expect(url.searchParams.get("return_to")).toBe("/");
  });
});
