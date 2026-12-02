import type { AskCopilot } from "@components/knowledge-book";
import type { AssistantHomeView, Chatbot } from "@types";

import type { PartId, SectionId } from "../sections";

/** What every section is given by the home. */
export interface SectionProps {
  bot: Chatbot;
  home: AssistantHomeView;
  /** Editors and owners change things; viewers see everything read-only. */
  canEdit: boolean;
  /** Owners also manage the team and channels, and can remove the assistant. */
  canManage: boolean;
  /** UX3 (U8): `block` scrolls to and highlights that block (`data-block`) once it's drawn. */
  go: (section: SectionId, part?: PartId, block?: string) => void;
  /** Opens Try it, with a question in the box when one is given (chunk 5b). */
  tryIt?: (question?: string) => void;
  /**
   * Opens the saved copilot with a knowledge passage attached (book P3/P4). Only when the copilot
   * is on and the person can build; absent, the book leaves its passage actions out.
   */
  askCopilot?: AskCopilot;
}
