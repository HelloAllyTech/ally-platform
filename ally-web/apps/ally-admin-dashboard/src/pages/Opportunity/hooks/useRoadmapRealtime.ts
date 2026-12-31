export interface PresenceEntry {
  userId: number;
  name: string;
  kind: "viewing" | "typing";
  questionId?: string;
  at: number;
}
