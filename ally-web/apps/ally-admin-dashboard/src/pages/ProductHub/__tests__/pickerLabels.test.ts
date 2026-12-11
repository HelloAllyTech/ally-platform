import { describe, expect, it } from "vitest";

import type { ListRow } from "../roadmap/listModel";
import { DEFAULT_FILTERS, NO_FILTERS, filterOptions, filterRows } from "../roadmap/listModel";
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
  const row = (leader: string, leaderName: string, hubStage = "to_build") =>
    ({
      kind: "opps",
      leader,
      leaderName,
      hubStage,
      mine: false,
      waiting: false,
      type: null,
      area: null,
      plannedMonth: null,
      size: null,
    }) as unknown as ListRow;

  it("lists two accounts with one name once, and the option finds both (hub-fixes 12-10)", () => {
    const rows = [
      row("u:1", "Sandeep Malhotra"),
      row("u:208", "Sandeep Malhotra"),
      row("u:208", "Sandeep Malhotra"),
      row("u:3", "Asha Rao"),
    ];
    const o = filterOptions(rows, NO_FILTERS);
    const people = o.leaders.filter(x => x.value.startsWith("u:"));
    expect(people).toEqual([
      { value: "u:3", label: "Asha Rao" },
      { value: "u:1,208", label: "Sandeep Malhotra" },
    ]);
    expect(filterRows(rows, { ...NO_FILTERS, leaders: ["u:1,208"] })).toHaveLength(3);
    // A filter saved before the change (one id) still works.
    expect(filterRows(rows, { ...NO_FILTERS, leaders: ["u:208"] })).toHaveLength(2);
  });
});

describe("Opportunities list: Not pursuing and Archived (hub-fixes 12-10)", () => {
  const rows = (["to_build", "building", "released", "not_pursuing", "archived"] as const).map(
    st =>
      ({
        kind: "opps",
        hubStage: st,
        leader: "none",
        mine: false,
        waiting: false,
        type: null,
        area: null,
        plannedMonth: null,
        size: null,
      }) as unknown as ListRow,
  );

  it("are hidden with no stage picked (and after Clear)", () => {
    expect(filterRows(rows, NO_FILTERS).map(r => r.hubStage)).toEqual([
      "to_build",
      "building",
      "released",
    ]);
    expect(filterRows(rows, DEFAULT_FILTERS.opps).map(r => r.hubStage)).toEqual([
      "to_build",
      "building",
    ]);
  });

  it("show when the Stage filter picks them", () => {
    expect(filterRows(rows, { ...NO_FILTERS, stages: ["archived"] }).map(r => r.hubStage)).toEqual([
      "archived",
    ]);
    expect(
      filterRows(rows, { ...NO_FILTERS, stages: ["not_pursuing", "to_build"] }).map(
        r => r.hubStage,
      ),
    ).toEqual(["to_build", "not_pursuing"]);
  });
});
