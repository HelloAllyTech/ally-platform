import { describe, expect, it } from "vitest";

import type { ListRow } from "../roadmap/listModel";
import { NO_FILTERS, filterOptions } from "../roadmap/listModel";
import { pickerLabeller } from "../pickerLabels";

describe("pickerLabeller: people who share a name", () => {
  it("leaves unique names alone and tells same-name people apart by email", () => {
    const people = [
      { userId: 1, name: "Sandeep Malhotra", email: "sandeep@a.example" },
      { userId: 208, name: "Sandeep Malhotra", email: "sandeep@b.example" },
      { userId: 3, name: "Asha Rao", email: "asha@a.example" },
    ];
    const label = pickerLabeller(people);
    expect(people.map(label)).toEqual([
      "Sandeep Malhotra · sandeep@a.example",
      "Sandeep Malhotra · sandeep@b.example",
      "Asha Rao",
    ]);
  });

  it("falls back to the account id when the list carries no email", () => {
    const people = [
      { userId: 1, name: "Sandeep Malhotra" },
      { userId: 208, name: " sandeep malhotra " },
    ];
    const label = pickerLabeller(people);
    expect(label(people[0])).toBe("Sandeep Malhotra · #1");
    expect(label(people[1])).toBe("sandeep malhotra · #208");
  });

  it("counts one person listed twice once", () => {
    const people = [
      { userId: 1, name: "Sandeep Malhotra" },
      { userId: 1, name: "Sandeep Malhotra" },
    ];
    expect(pickerLabeller(people)(people[0])).toBe("Sandeep Malhotra");
  });

  it("uses the picker's own wording for a name", () => {
    const people = [
      { userId: 4, name: null },
      { userId: 5, name: null },
    ];
    const label = pickerLabeller(people, p => p.name ?? "Someone");
    expect(people.map(label)).toEqual(["Someone · #4", "Someone · #5"]);
  });
});

describe("Roadmap Leader filter", () => {
  it("tells two leaders with one name apart", () => {
    const row = (leader: string, leaderName: string) =>
      ({ kind: "opps", leader, leaderName }) as unknown as ListRow;
    const o = filterOptions(
      [row("u:1", "Sandeep Malhotra"), row("u:208", "Sandeep Malhotra"), row("u:3", "Asha Rao")],
      NO_FILTERS,
    );
    expect(o.leaders.map(x => x.label)).toEqual(
      expect.arrayContaining(["Asha Rao", "Sandeep Malhotra · #1", "Sandeep Malhotra · #208"]),
    );
  });
});
