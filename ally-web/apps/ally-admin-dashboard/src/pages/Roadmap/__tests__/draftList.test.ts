import { describe, expect, it } from "vitest";

import {
  DEFAULT_DRAFT_LIST,
  applyDraftList,
  draftAuthors,
  isDraftListNarrowed,
} from "../utils/draftList";

import type { RoadmapDraftRow } from "../../../types/roadmapV2Flow";

const row = (over: Partial<RoadmapDraftRow>): RoadmapDraftRow => ({
  code: "OPP-0001",
  title: "A draft",
  checksMet: 0,
  checksTotal: 8,
  updatedAt: "2026-11-01T00:00:00.000Z",
  archivedAt: null,
  author: { id: 7, name: "Me" },
  mine: true,
  ...over,
});

const ROWS = [
  row({
    code: "OPP-0001",
    title: "Score drop explainer",
    checksMet: 3,
    updatedAt: "2026-11-03T00:00:00.000Z",
  }),
  row({
    code: "OPP-0002",
    title: "Weekly leaderboard",
    checksMet: 8,
    updatedAt: "2026-11-01T00:00:00.000Z",
    author: { id: 9, name: "Ravi" },
    mine: false,
  }),
  row({
    code: "OPP-0003",
    title: "Annotated transcript",
    checksMet: 5,
    updatedAt: "2026-11-02T00:00:00.000Z",
    pendingTransfer: { id: "t1" } as never,
  }),
];

const codes = (rows: RoadmapDraftRow[]) => rows.map(r => r.code);

describe("the Drafts tab's Filter, Sort and Search", () => {
  it("sorts by last edit, newest first, until told otherwise", () => {
    expect(codes(applyDraftList(ROWS, DEFAULT_DRAFT_LIST))).toEqual([
      "OPP-0001",
      "OPP-0003",
      "OPP-0002",
    ]);
    expect(codes(applyDraftList(ROWS, { ...DEFAULT_DRAFT_LIST, sort: "editedOldest" }))).toEqual([
      "OPP-0002",
      "OPP-0003",
      "OPP-0001",
    ]);
    expect(codes(applyDraftList(ROWS, { ...DEFAULT_DRAFT_LIST, sort: "checks" }))).toEqual([
      "OPP-0002",
      "OPP-0003",
      "OPP-0001",
    ]);
    expect(codes(applyDraftList(ROWS, { ...DEFAULT_DRAFT_LIST, sort: "title" }))).toEqual([
      "OPP-0003",
      "OPP-0001",
      "OPP-0002",
    ]);
  });

  it("leaves the list it was given alone", () => {
    const before = codes(ROWS);
    applyDraftList(ROWS, { ...DEFAULT_DRAFT_LIST, sort: "title" });
    expect(codes(ROWS)).toEqual(before);
  });

  it("searches title, code (as stored or as shown) and author, every word having to match", () => {
    const search = (text: string) =>
      codes(applyDraftList(ROWS, { ...DEFAULT_DRAFT_LIST, search: text }));
    expect(search("leaderboard")).toEqual(["OPP-0002"]);
    expect(search("RAVI")).toEqual(["OPP-0002"]);
    expect(search("opp-0003")).toEqual(["OPP-0003"]);
    expect(search("0001")).toEqual(["OPP-0001"]);
    expect(search("score explainer")).toEqual(["OPP-0001"]);
    expect(search("score leaderboard")).toEqual([]);
    expect(search("   ")).toHaveLength(3);
  });

  it("filters by author, and by flags that all have to hold", () => {
    const filter = (f: Record<string, string[]>) =>
      codes(applyDraftList(ROWS, { ...DEFAULT_DRAFT_LIST, filter: f }));
    expect(filter({ author: ["9"] })).toEqual(["OPP-0002"]);
    expect(filter({ author: ["7", "9"] })).toHaveLength(3);
    expect(filter({ flags: ["mine"] })).toEqual(["OPP-0001", "OPP-0003"]);
    expect(filter({ flags: ["ready"] })).toEqual(["OPP-0002"]);
    expect(filter({ flags: ["handover"] })).toEqual(["OPP-0003"]);
    expect(filter({ flags: ["mine", "ready"] })).toEqual([]);
  });

  it("knows when the person has narrowed the list, and who the authors are", () => {
    expect(isDraftListNarrowed(DEFAULT_DRAFT_LIST)).toBe(false);
    expect(isDraftListNarrowed({ ...DEFAULT_DRAFT_LIST, search: " x " })).toBe(true);
    expect(isDraftListNarrowed({ ...DEFAULT_DRAFT_LIST, filter: { flags: ["mine"] } })).toBe(true);
    expect(isDraftListNarrowed({ ...DEFAULT_DRAFT_LIST, filter: { flags: [] } })).toBe(false);
    expect(draftAuthors(ROWS)).toEqual([
      { value: "7", label: "Me" },
      { value: "9", label: "Ravi" },
    ]);
  });
});
