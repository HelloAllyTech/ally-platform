import { describe, expect, it } from "vitest";

import type { CrmContact } from "@api";

import {
  NO_FILTERS,
  daysSince,
  filterContacts,
  hasActiveFilters,
  nextSort,
  sortContacts,
} from "../contactListView";

const make = (over: Partial<CrmContact> & { fullName: string }): CrmContact => ({
  id: over.fullName,
  organization: null,
  jobTitle: null,
  notes: null,
  relationshipManagerId: null,
  relationshipManagerName: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  lastLoggedOn: null,
  logCount: 0,
  ...over,
});

const NOW = new Date(2026, 10, 30); // 30 Nov 2026, local

const ada = make({
  fullName: "Ada",
  organization: "Zeta",
  relationshipManagerId: 7,
  relationshipManagerName: "Zed",
  lastLoggedOn: "2026-11-28",
});
const bob = make({ fullName: "bob", organization: "alpha", lastLoggedOn: "2026-09-01" });
const cy = make({ fullName: "Cy", relationshipManagerId: 8, relationshipManagerName: "Amy" });

describe("sortContacts", () => {
  it("sorts names case-insensitively, either way", () => {
    expect(
      sortContacts([cy, bob, ada], { key: "name", direction: "asc" }).map(c => c.fullName),
    ).toEqual(["Ada", "bob", "Cy"]);
    expect(
      sortContacts([ada, bob, cy], { key: "name", direction: "desc" }).map(c => c.fullName),
    ).toEqual(["Cy", "bob", "Ada"]);
  });

  it("keeps blank organizations last in both directions", () => {
    const asc = sortContacts([cy, ada, bob], { key: "organization", direction: "asc" });
    const desc = sortContacts([cy, ada, bob], { key: "organization", direction: "desc" });
    expect(asc.map(c => c.fullName)).toEqual(["bob", "Ada", "Cy"]);
    expect(desc.map(c => c.fullName)).toEqual(["Ada", "bob", "Cy"]);
  });

  it("treats never-logged as oldest, so oldest-first surfaces who went quiet", () => {
    const asc = sortContacts([ada, bob, cy], { key: "lastLogged", direction: "asc" });
    expect(asc.map(c => c.fullName)).toEqual(["Cy", "bob", "Ada"]);
    const desc = sortContacts([ada, bob, cy], { key: "lastLogged", direction: "desc" });
    expect(desc.map(c => c.fullName)).toEqual(["Ada", "bob", "Cy"]);
  });

  it("does not mutate the input", () => {
    const input = [cy, ada];
    sortContacts(input, { key: "name", direction: "asc" });
    expect(input.map(c => c.fullName)).toEqual(["Cy", "Ada"]);
  });
});

describe("filterContacts", () => {
  const all = [ada, bob, cy];

  it("filters by manager, including unassigned", () => {
    expect(filterContacts(all, { ...NO_FILTERS, manager: "7" }, NOW)).toEqual([ada]);
    expect(filterContacts(all, { ...NO_FILTERS, manager: "unassigned" }, NOW)).toEqual([bob]);
  });

  it("filters by how recently someone was logged", () => {
    expect(filterContacts(all, { ...NO_FILTERS, logged: "7d" }, NOW)).toEqual([ada]);
    expect(filterContacts(all, { ...NO_FILTERS, logged: "30d" }, NOW)).toEqual([ada]);
    expect(filterContacts(all, { ...NO_FILTERS, logged: "stale30" }, NOW)).toEqual([bob, cy]);
    expect(filterContacts(all, { ...NO_FILTERS, logged: "never" }, NOW)).toEqual([cy]);
  });

  it("combines filters", () => {
    expect(
      filterContacts(all, { manager: "unassigned", logged: "stale30" }, NOW).map(c => c.fullName),
    ).toEqual(["bob"]);
  });
});

describe("helpers", () => {
  it("counts whole calendar days", () => {
    expect(daysSince("2026-11-30", NOW)).toBe(0);
    expect(daysSince("2026-10-31", NOW)).toBe(30);
  });

  it("flips direction on the active column and resets on a new one", () => {
    expect(nextSort({ key: "name", direction: "asc" }, "name")).toEqual({
      key: "name",
      direction: "desc",
    });
    expect(nextSort({ key: "name", direction: "desc" }, "manager")).toEqual({
      key: "manager",
      direction: "asc",
    });
  });

  it("knows when filters are on", () => {
    expect(hasActiveFilters(NO_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...NO_FILTERS, logged: "never" })).toBe(true);
  });
});
