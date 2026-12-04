import "@constants";
import { describe, expect, it } from "vitest";

import { formOf, validateStrategySettings } from "../components/SettingsView";
import { copy } from "../copy";
import {
  csvFileProblem,
  focusFormOf,
  focusLabel,
  focusOfForm,
  MAX_CSV_BYTES,
  pageRange,
  sameFocus,
} from "../targets";
import { settingsOf } from "./fixtures";

const t = copy.targets;

const fileOf = (name: string, type: string, size = 10) => {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
};

describe("target organisation helpers", () => {
  it("accepts a CSV by name or type and refuses anything else or too big", () => {
    expect(csvFileProblem(fileOf("orgs.csv", "text/csv"))).toBeNull();
    expect(csvFileProblem(fileOf("ORGS.CSV", ""))).toBeNull();
    // Windows sends Excel's type for a .csv.
    expect(csvFileProblem(fileOf("orgs", "application/vnd.ms-excel"))).toBeNull();
    expect(csvFileProblem(fileOf("orgs.pdf", "application/pdf"))).toBe(t.notCsv);
    expect(csvFileProblem(fileOf("orgs.csv", "text/csv", MAX_CSV_BYTES + 1))).toBe(t.tooBig);
    expect(csvFileProblem(fileOf("orgs.csv", "text/csv", MAX_CSV_BYTES))).toBeNull();
  });

  it("turns the picker into a focus, leaving Any out", () => {
    const form = focusFormOf({ orgType: "crisis_line", trainsCounsellors: "yes" });
    expect(form).toEqual({ orgType: "crisis_line", region: "", trainsCounsellors: "yes" });
    expect(focusOfForm(form)).toEqual({ orgType: "crisis_line", trainsCounsellors: "yes" });
    expect(focusOfForm(focusFormOf(null))).toEqual({});
  });

  it("compares focuses field by field, with null only equal to null", () => {
    expect(sameFocus({ region: "africa" }, { region: "africa", orgType: undefined })).toBe(true);
    expect(sameFocus({ region: "africa" }, { region: "europe" })).toBe(false);
    expect(sameFocus(null, undefined)).toBe(true);
    expect(sameFocus({}, null)).toBe(false);
  });

  it("names a focus in plain words", () => {
    expect(focusLabel(null)).toBe(t.focusAll);
    expect(focusLabel({})).toBe(t.focusAll);
    expect(
      focusLabel({ orgType: "crisis_line", region: "south_asia", trainsCounsellors: "yes" }),
    ).toBe(`${t.orgType.crisis_line} · ${t.region.south_asia} · ${t.trainsYes}`);
  });

  it("works out the rows on a page", () => {
    expect(pageRange(1, 50, 120)).toEqual({ from: 1, to: 50, pages: 3 });
    expect(pageRange(3, 50, 120)).toEqual({ from: 101, to: 120, pages: 3 });
    expect(pageRange(1, 50, 0)).toEqual({ from: 0, to: 0, pages: 1 });
  });
});

describe("settings: research share", () => {
  it("shows the share as a whole percentage and sends it back as a fraction", () => {
    const form = formOf(settingsOf({ targetResearchShare: 0.3 }));
    expect(form.researchShare).toBe("30");
    expect(validateStrategySettings(form).patch?.targetResearchShare).toBe(0.3);
  });

  it("defaults to 25% when the server sends no share", () => {
    const settings = settingsOf();
    delete (settings as Partial<typeof settings>).targetResearchShare;
    expect(formOf(settings).researchShare).toBe("25");
  });

  it("refuses a share outside 0 to 50 or with decimals", () => {
    const base = formOf(settingsOf());
    for (const bad of ["51", "-1", "12.5", ""]) {
      const { patch, errors } = validateStrategySettings({ ...base, researchShare: bad });
      expect(patch).toBeUndefined();
      expect(errors.researchShare).toBe(copy.settings.invalidShare);
    }
    expect(
      validateStrategySettings({ ...base, researchShare: "0" }).patch?.targetResearchShare,
    ).toBe(0);
    expect(
      validateStrategySettings({ ...base, researchShare: "50" }).patch?.targetResearchShare,
    ).toBe(0.5);
  });
});
