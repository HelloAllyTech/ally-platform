import type { HubComposerKind } from "@api/productHubFrontDoor";

/** Home's capture control and notes (12-15). Kept apart from copy.ts so the words live together. */
export const captureCopy = {
  label: "What are you sharing?",
  kinds: {
    note: "Note",
    opportunity: "Opportunity",
    question: "Question",
    bug: "Bug",
  } satisfies Record<HubComposerKind, string>,
  placeholders: {
    note: "Write a note: something you saw, heard or thought",
    opportunity: "Describe a problem or opportunity. The Hub researches it, then interviews you",
    question: "Ask the Hub anything about the product",
    bug: "What's broken, and where?",
  } satisfies Record<HubComposerKind, string>,
  /** Under the box while Note is picked: what a note is, once. */
  noteHint: "Saved as it is. Notes can't be edited; post a new one to add to it.",
  saved: "Saved",
  open: "Open",
  note: {
    tag: "Note",
    back: "Home",
    by: (name: string | null, at: string, source: "typed" | "spoken") =>
      `${name ?? "You"} · ${at} · ${source === "spoken" ? "spoken" : "typed"}`,
    immutable: "Notes can't be changed. To add to this thought, post a new note.",
    withdraw: "Withdraw",
    withdrawing: "Withdrawing…",
    cancel: "Cancel",
    confirm: "Withdraw this note? It's hidden from Recent. Its words aren't changed.",
    withdrawn: "You withdrew this note. It's hidden, and its words weren't changed.",
    withdrawFailed: "Couldn't withdraw it. Try again.",
    loading: "Opening the note…",
    notFound: "We couldn't find that note.",
  },
} as const;
