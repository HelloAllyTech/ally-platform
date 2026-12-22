import { describe, expect, it } from "vitest";

import type { RoleplayLabBuildSummary, RoleplayLabRoleplay } from "@api";

import { buildMatches, matchesSearch, roleplayMatches } from "../labSearch";

const roleplay = {
  id: "meenakshi-retired",
  code: "LAB-043",
  title: "Meenakshi, retired Tamil teacher",
  summary: "Meenakshi, 61, calls from home in Madurai.",
} as RoleplayLabRoleplay;

const build = {
  id: "e8886f79",
  title: "Irfan, a night-shift security guard",
  createdBy: "shubham.bhoite+admin@example.com",
  createdAt: "2026-12-22T09:26:52.854Z",
  code: "LAB-044",
  roleplay: null,
  codeProblem: null,
} as RoleplayLabBuildSummary;

describe("matchesSearch", () => {
  it("matches everything when the search is empty or spaces", () => {
    expect(matchesSearch("", ["anything"])).toBe(true);
    expect(matchesSearch("   ", [])).toBe(true);
  });

  it("needs every word, in any order, ignoring case and accents", () => {
    expect(matchesSearch("TEACHER tamil", ["Retired Tamil teacher"])).toBe(true);
    expect(matchesSearch("Meenākshi", ["meenakshi"])).toBe(true);
    expect(matchesSearch("tamil nurse", ["Retired Tamil teacher"])).toBe(false);
  });

  it("skips missing fields", () => {
    expect(matchesSearch("lab-1", [null, undefined, "LAB-1"])).toBe(true);
  });
});

describe("roleplayMatches", () => {
  it("finds a roleplay by code, title, summary or id", () => {
    expect(roleplayMatches(roleplay, "lab-043")).toBe(true);
    expect(roleplayMatches(roleplay, "meenakshi")).toBe(true);
    expect(roleplayMatches(roleplay, "madurai")).toBe(true);
    expect(roleplayMatches(roleplay, "retired")).toBe(true);
    expect(roleplayMatches(roleplay, "irfan")).toBe(false);
  });
});

describe("buildMatches", () => {
  it("finds a build by title, its code or who started it", () => {
    expect(buildMatches(build, "security guard")).toBe(true);
    expect(buildMatches(build, "LAB-044")).toBe(true);
    expect(buildMatches(build, "shubham")).toBe(true);
    expect(buildMatches(build, "meenakshi")).toBe(false);
  });

  it("finds a build by its roleplay's code", () => {
    expect(
      buildMatches(
        { ...build, code: null, roleplay: { code: "LAB-031", package: "deepa" } },
        "lab-031",
      ),
    ).toBe(true);
  });

  it("does not match on the email's domain", () => {
    expect(buildMatches(build, "example.com")).toBe(false);
  });
});
