import type React from "react";

import type { GoLiveItem } from "@api";
import type { AssistantLeverGroup } from "@types";

import { toLeverGroup } from "../formGroups";
import { ExactAnswersScreen } from "./ExactAnswersScreen";
import { GapsScreen } from "./GapsScreen";

import type { SectionScreenProps } from "./screenProps";

export type { SectionScreenProps } from "./screenProps";

/**
 * OX1 §1, reshaped by Good Bots phase 2: the setup navigator's sections, in order, and the screen
 * each opens in "Edit by hand". The sections are the lever catalogue's eight groups, the same ones
 * the form shows, plus Exact answers, which is part of Knowledge with a screen of its own. A section
 * without its own screen shows its group's registry fields (`RegistryForm`); a section's own screen
 * (exact answers, gaps) is wired in here, in one place.
 */
export type WorkspaceSectionId = AssistantLeverGroup | "exactAnswers";

/** Screens opened from elsewhere than the navigator (the gaps card). */
export type WorkspaceScreenId = WorkspaceSectionId | "gaps";

export interface WorkspaceSection {
  id: WorkspaceSectionId;
  /** The group whose fields the form shows. */
  groups: AssistantLeverGroup[];
  /** Only these registry fields (exact answers is one field of the knowledge group). */
  fields?: string[];
  /** Never these registry fields (they have their own section). */
  omit?: string[];
  /** Go-live checklist items that make this section "Needs you" while not done. */
  checklist: GoLiveItem[];
  /** The crisis floor is Ally's: Safety always shows the lock (TEXTS-OX1 N9). */
  locked?: boolean;
  /** Part of another section, listed under it. */
  within?: WorkspaceSectionId;
}

export const WORKSPACE_SECTIONS: WorkspaceSection[] = [
  { id: "about", groups: ["about"], checklist: [] },
  {
    id: "knowledge",
    groups: ["knowledge"],
    omit: ["exactAnswers"],
    checklist: ["clinical_approval", "private_details"],
  },
  {
    id: "exactAnswers",
    groups: ["knowledge"],
    fields: ["exactAnswers"],
    checklist: [],
    within: "knowledge",
  },
  // What it is for is answered here; how people reach a person is under Actions.
  { id: "answers", groups: ["answers"], checklist: ["purpose"] },
  { id: "conversations", groups: ["conversations"], checklist: [] },
  { id: "actions", groups: ["actions"], checklist: ["human_contact"] },
  {
    id: "safety_privacy",
    groups: ["safety_privacy"],
    checklist: [
      "audience_age",
      "safety_terms",
      "crisis_check",
      "pack_checks",
      "safety_rules_match",
      "helplines_checked",
    ],
    locked: true,
  },
  { id: "channels", groups: ["channels"], checklist: ["organisation_only"] },
  { id: "running", groups: ["running"], checklist: [] },
];

export const workspaceSection = (id: string): WorkspaceSection | undefined =>
  WORKSPACE_SECTIONS.find(s => s.id === id);

/**
 * The screen a section id names, today's or an older one: the seven sections before the eight
 * groups (Profile, Skills, Safety, Settings …) and the registry's six groups land on the group that
 * now holds most of what they held. Null for an id that names nothing.
 */
export const screenIdOf = (id: string): WorkspaceScreenId | null => {
  if (id === "exactAnswers" || id === "gaps") return id;
  return toLeverGroup(id);
};

/**
 * Section id → its own screen, or null for the plain fallback (the section's registry fields).
 * Wire a screen in by replacing its null, e.g. `exactAnswers: ExactAnswersScreen`.
 */
export const SECTION_SCREENS: Record<
  WorkspaceScreenId,
  React.ComponentType<SectionScreenProps> | null
> = {
  about: null,
  knowledge: null,
  exactAnswers: ExactAnswersScreen,
  answers: null,
  conversations: null,
  actions: null,
  safety_privacy: null,
  channels: null,
  running: null,
  gaps: GapsScreen,
};

/**
 * RX1 C6: the section each of the copilot's guide screens (`GUIDE_SCREENS`, ally-be
 * refusals-and-guides.ts) opens. A screen with no section here (lists, contacts, campaigns) shows
 * its line without a button.
 */
const GUIDE_SCREEN_SECTIONS: Readonly<Record<string, WorkspaceSectionId>> = {
  safety: "safety_privacy",
  knowledge: "knowledge",
  knowledge_source: "knowledge",
  setup_answers: "answers",
  chat_page_address: "channels",
  consent_questions: "channels",
  chat_page_look: "channels",
  whatsapp: "channels",
  whatsapp_templates: "channels",
  budget: "running",
  support_access: "running",
  remove_or_archive: "running",
};

export const sectionForGuideScreen = (screen: string): WorkspaceSectionId | null =>
  GUIDE_SCREEN_SECTIONS[screen] ?? null;
