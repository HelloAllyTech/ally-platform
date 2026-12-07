import { CustomFieldEditPermission, CustomFieldValue } from "@types";

/**
 * Required custom fields (custom_field_definitions.required): an org can insist
 * on an answer, e.g. a Yes/No risk question, before a session summary or a new
 * note is finished. Answers autosave as they are given, so "required" is
 * enforced where the counsellor finishes: the summary's Save and the new-note
 * drawer's close. One set of rules, shared by both and by the field panel.
 */

/** No answer: nothing saved, an empty string, or an empty multi-select. */
export const isBlankAnswer = (value: string | null | undefined): boolean => {
  if (value == null) return true;
  const v = value.trim();
  return v === "" || v === "[]";
};

export interface FieldEditContext {
  /** The surface allows editing at all (permissions, ownership, mode). */
  canEdit: boolean;
  isAdmin: boolean;
  isCounsellor: boolean;
}

/** Whether this person may answer this field — the panel's own rule. */
export const canEditCustomField = (field: CustomFieldValue, ctx: FieldEditContext): boolean => {
  if (!ctx.canEdit) return false;
  if (field.editPermission === CustomFieldEditPermission.BOTH) return true;
  if (field.editPermission === CustomFieldEditPermission.ADMIN_ONLY) return ctx.isAdmin;
  if (field.editPermission === CustomFieldEditPermission.COUNSELLOR_ONLY) return ctx.isCounsellor;
  return false;
};

/**
 * Required fields this person could answer but hasn't. A required field they
 * can't edit never blocks them: someone else owns that answer.
 */
export const missingRequiredFields = (
  fields: CustomFieldValue[] | undefined,
  localValues: Record<string, string | null>,
  ctx: FieldEditContext,
): CustomFieldValue[] =>
  (fields ?? []).filter(field => {
    if (!field.required || !canEditCustomField(field, ctx)) return false;
    const value =
      field.fieldDefinitionId in localValues ? localValues[field.fieldDefinitionId] : field.value;
    return isBlankAnswer(value);
  });
