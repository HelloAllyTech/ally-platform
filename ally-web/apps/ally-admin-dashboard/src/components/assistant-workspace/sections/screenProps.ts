/** What every section screen is given (OX1 §1). */
export interface SectionScreenProps {
  chatbotId: string;
  canEdit: boolean;
  live: boolean;
  /** The section's lead line (TEXTS-OX1 H1–H7), shown under the screen's heading. */
  lead?: string;
  /** Hand a question to the test column ("Try it"). */
  askTest: (question: string) => boolean;
  /** Send a message to the copilot (it proposes; nothing changes without Approve). */
  onAskCopilot?: (text: string) => void;
  /** Open another workspace screen (Exact answers → Questions it can't answer yet). */
  openScreen?: (id: "gaps" | "exactAnswers") => void;
}
