/** Use-case templates (Agents v2, T1), as ally-be's `TemplateService` sends them. */

/** MD1: `care_teams` holds the care-team assistant, in setup only. */
// SS1 S12: `sessions` only while guided sessions are on.
export type TemplateGroupId = "organisations" | "businesses" | "care_teams" | "sessions";

export interface TemplateSetupQuestion {
  key: string;
  ask: string;
  /** `phone`: one phone number, the helpline a crisis reply may give (TF1 round 2, S-1). */
  kind: "text" | "long_text" | "yes_no" | "choices" | "phone";
  choices?: string[];
  hint?: string;
}

export interface TemplateCard {
  id: string;
  group: TemplateGroupId;
  name: string;
  one_liner: string;
  for: string;
  /** A sign-in motif id for the organisation templates; an emoji for the business ones. */
  icon: string;
  purpose: string;
  /** The safety pack's name, when the template asks for one. */
  pack: string | null;
  hand_over: boolean;
  memory: boolean;
  lists: { key: string; name: string; optional: boolean; has: boolean }[];
  setup: TemplateSetupQuestion[];
  checkups: number;
  suggested: boolean;
}

export interface TemplateCatalogue {
  suggested: string | null;
  groups: { id: TemplateGroupId; name: string; templates: TemplateCard[] }[];
}

export type TemplateAnswer = string | boolean | string[];
export type TemplateAnswers = Record<string, TemplateAnswer>;

export type TemplatePackOutcome =
  | { outcome: "none" }
  | { outcome: "raised"; pack: string }
  | { outcome: "kept"; pack: string; asked: string }
  | { outcome: "cant_combine"; pack: string; asked: string; message: string };

export interface TemplateInstallResult {
  template: { id: string; name: string };
  added: string[];
  skipped: string[];
  pack: TemplatePackOutcome;
  checkups: number;
  examples: number;
  channels: string[] | null;
}

export interface TemplateOrigin {
  template: { id: string; name: string } | null;
  examples_left: { total: number; lists: { key: string; name: string; count: number }[] };
}

/** SS1 S10: the parts an upgrade may change, as the settings name them. */
export type TemplateUpgradePart =
  | "session"
  | "purpose"
  | "alwaysRead"
  | "instructions"
  | "introduction"
  | "tone"
  | "extraNever";

export interface TemplateUpgradeChange {
  part: TemplateUpgradePart;
  label: string;
  current: unknown;
  next: unknown;
  /** The owner changed it from the template's text: theirs to keep or replace. */
  edited: boolean;
}

export type TemplateUpgradeView =
  | { available: false; reason: "sessions_off" | "no_template" | "up_to_date" }
  | {
      available: true;
      template: { id: string; name: string };
      from: number;
      to: number;
      changes: TemplateUpgradeChange[];
      notes: string[];
      checkups: { add: number; pause: number };
    };

export type TemplateUpgradeChoices = Partial<Record<TemplateUpgradePart, "keep" | "new">>;

export interface TemplateUpgradeResult {
  upgraded: boolean;
  applied: { part: TemplateUpgradePart; label: string; eventId: string }[];
  kept: TemplateUpgradePart[];
  failed: { part: TemplateUpgradePart; label: string; message: string }[];
  checkups: { added: number; paused: number; runId: string | null };
  notes: string[];
}
