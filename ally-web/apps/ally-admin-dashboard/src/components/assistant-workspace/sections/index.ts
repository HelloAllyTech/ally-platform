import type React from "react";

import type { GoLiveItem } from "@api";
import type { AssistantConfigGroup } from "@types";

import { ExactAnswersScreen } from "./ExactAnswersScreen";
import { GapsScreen } from "./GapsScreen";

import type { SectionScreenProps } from "./screenProps";

export type { SectionScreenProps } from "./screenProps";

/**
 * OX1 §1: the setup navigator's sections, in order (TEXTS-OX1 N7), and the screen each opens in
 * "Edit by hand". A section without its own screen yet shows the registry fields of its groups
 * (`SectionFallback`); a section's own screen (exact answers, gaps) is wired in here, in one place.
 */
export type WorkspaceSectionId =
  | "profile"
  | "exactAnswers"
  | "knowledge"
  | "skills"
  | "safety"
  | "channels"
  | "settings";

/** Screens opened from elsewhere than the navigator (the gaps card). */
export type WorkspaceScreenId = WorkspaceSectionId | "gaps";

export interface WorkspaceSection {
  id: WorkspaceSectionId;
  /** The registry groups whose fields the fallback form shows. */
  groups: AssistantConfigGroup[];
  /** Only these registry fields (exact answers is one field of the knowledge group). */
  fields?: string[];
  /** Never these registry fields (they have their own section). */
  omit?: string[];
  /** Go-live checklist items that make this section "Needs you" while not done. */
  checklist: GoLiveItem[];
  /** The crisis floor is Ally's: Safety always shows the lock (TEXTS-OX1 N9). */
  locked?: boolean;
}

export const WORKSPACE_SECTIONS: WorkspaceSection[] = [
  { id: "profile", groups: ["personality"], checklist: ["purpose", "human_contact"] },
  {
    id: "exactAnswers",
    groups: ["knowledge"],
    fields: ["exactAnswers"],
    checklist: [],
  },
  {
    id: "knowledge",
    groups: ["knowledge"],
    omit: ["exactAnswers"],
    checklist: ["clinical_approval"],
  },
  { id: "skills", groups: ["answering"], checklist: [] },
  {
    id: "safety",
    groups: ["safety"],
    checklist: ["audience_age", "safety_terms", "crisis_check", "pack_checks"],
    locked: true,
  },
  { id: "channels", groups: ["channels"], checklist: ["organisation_only"] },
  { id: "settings", groups: ["settings"], checklist: [] },
];

export const workspaceSection = (id: string): WorkspaceSection | undefined =>
  WORKSPACE_SECTIONS.find(s => s.id === id);

/**
 * Section id → its own screen, or null for the plain fallback (the section's registry fields).
 * Wire a screen in by replacing its null, e.g. `exactAnswers: ExactAnswersScreen`.
 */
export const SECTION_SCREENS: Record<
  WorkspaceScreenId,
  React.ComponentType<SectionScreenProps> | null
> = {
  profile: null,
  exactAnswers: ExactAnswersScreen,
  knowledge: null,
  skills: null,
  safety: null,
  channels: null,
  settings: null,
  gaps: GapsScreen,
};
