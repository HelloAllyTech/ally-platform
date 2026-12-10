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

/** How strong the evidence behind a template is, for its format (ally-be `TEMPLATE_EVIDENCE`). */
export type TemplateEvidence = "tested_as_is" | "tested_other_format" | "guidance" | "practice";

export const TEMPLATE_EVIDENCE: readonly TemplateEvidence[] = [
  "tested_as_is",
  "tested_other_format",
  "guidance",
  "practice",
];

export interface TemplateSource {
  title: string;
  /** https only. */
  url: string;
}

/** "About this template": the note staff write for builders (ally-be `TemplateAbout`). */
export interface TemplateAbout {
  what: string;
  who: string;
  how: string;
  science: string;
  evidence: TemplateEvidence;
  sources: TemplateSource[];
  limits: string;
  before_live: string;
}

/** A starter document a template installs as the good bot's own. */
export interface TemplateDocument {
  title: string;
  text: string;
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
  /** Null (or absent, from an older ally-be) when staff haven't written one. */
  about?: TemplateAbout | null;
  /** The starter documents it adds, titles only. */
  documents?: { title: string }[];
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
  /** Starter documents added (titles); one the good bot already had is left out. */
  documents?: string[];
  /** The levers the template presets, and what became of each. */
  levers?: TemplateLeverOutcome;
}

/** One lever a template presets, by its catalogue key and its label. */
export interface TemplateLeverName {
  key: string;
  label: string;
}

/** What an install did with the template's lever presets (ally-be `TemplateLeverOutcome`). */
export interface TemplateLeverOutcome {
  /** Written; each is in History with its Undo. */
  applied: TemplateLeverName[];
  /** Already set this way. */
  same: TemplateLeverName[];
  /** On a good bot that exists: its builder had set this, so it was kept. */
  kept: TemplateLeverName[];
  /** On a good bot that exists: a setting that asks first, offered and not written. */
  toConfirm: (TemplateLeverName & { field: string; value: unknown })[];
  /** Refused by the setting's own checks, in their words. */
  refused: (TemplateLeverName & { message: string })[];
  /** Not built yet: kept on the template until it is. */
  later: (TemplateLeverName & { phase: number | "later" })[];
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
