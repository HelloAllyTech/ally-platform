import { describe, it, expect } from "vitest";

import {
  CustomFieldEditPermission,
  CustomFieldFillMode,
  CustomFieldType,
  CustomFieldValue,
} from "@types";

import { isBlankAnswer, missingRequiredFields } from "../requiredFields";

const field = (over: Partial<CustomFieldValue> = {}): CustomFieldValue => ({
  fieldDefinitionId: "cf-risk",
  name: "Ongoing Risk, Running Away",
  fieldType: CustomFieldType.BOOLEAN,
  sectionKey: "ongoingRisks",
  sectionLabel: "Ongoing Risks",
  editPermission: CustomFieldEditPermission.BOTH,
  fillMode: CustomFieldFillMode.MANUAL,
  displayOrder: 0,
  required: true,
  value: null,
  ...over,
});

const counsellor = { canEdit: true, isAdmin: false, isCounsellor: true };

describe("isBlankAnswer", () => {
  it("treats nothing saved, empty text and an empty multi-select as no answer", () => {
    expect(isBlankAnswer(null)).toBe(true);
    expect(isBlankAnswer(undefined)).toBe(true);
    expect(isBlankAnswer("  ")).toBe(true);
    expect(isBlankAnswer("[]")).toBe(true);
  });

  it("counts 'false' (an answered No) as an answer", () => {
    expect(isBlankAnswer("false")).toBe(false);
    expect(isBlankAnswer("true")).toBe(false);
  });
});

describe("missingRequiredFields", () => {
  it("lists a required field with no answer", () => {
    expect(missingRequiredFields([field()], {}, counsellor)).toHaveLength(1);
  });

  it("reads what the counsellor just picked over the stored value", () => {
    expect(missingRequiredFields([field()], { "cf-risk": "false" }, counsellor)).toEqual([]);
    expect(
      missingRequiredFields([field({ value: "true" })], { "cf-risk": null }, counsellor),
    ).toHaveLength(1);
  });

  it("ignores fields that aren't required", () => {
    expect(missingRequiredFields([field({ required: false })], {}, counsellor)).toEqual([]);
  });

  it("never blocks someone who can't answer the field", () => {
    const adminOnly = field({ editPermission: CustomFieldEditPermission.ADMIN_ONLY });
    expect(missingRequiredFields([adminOnly], {}, counsellor)).toEqual([]);
    expect(missingRequiredFields([field()], {}, { ...counsellor, canEdit: false })).toEqual([]);
  });
});
