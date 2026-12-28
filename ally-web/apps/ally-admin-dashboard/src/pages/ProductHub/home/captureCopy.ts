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
  /** 12-18: Home's one box. The Hub reads what each message is. */
  auto: {
    placeholder: "Jot a quick note. Everyone on the roadmap will see it",
    hint: "The Hub works out whether it's a note, a question or a bug. You can change it after.",
    newOpportunity: "New Opportunity",
    newOpportunityHelp:
      "Starts an Opportunity from what's in the box: the Hub researches it, then interviews you, and a product owner decides it.",
    unsure: "Not sure what this is. What should the Hub do with it?",
    choices: {
      note: "Save as a note",
      question: "Ask the Hub",
      bug: "Report a bug",
    },
    wasQuestion: "This was a question",
    saveAsNote: "Save as a note",
  },
  /** Under the box while Note is picked: what a note is, once. */
  noteHint: "Saved as it is. Notes can't be edited; post a new one to add to it.",
  /** 12-22: notes are the team's, so the reply says who can read it. */
  saved: "Saved. Everyone in the Hub can read it.",
  open: "Open",
  note: {
    tag: "Note",
    back: "Home",
    /** An idea from the old Roadmap (12-28), copied in as its writer's note. */
    oldTag: "Old Roadmap",
    oldBy: (name: string | null, on: string) => `${name ?? "Someone"} · written ${on}`,
    oldOpen: (code: string) => `Open ${code}`,
    oldImmutable:
      "Copied in once from the old Roadmap, which hasn't changed. To add to it, post a new note.",
    /** 12-28: for product owners, when someone asks for their old idea. */
    move: {
      open: "Move to Roadmap",
      title: "Move to Roadmap",
      about: (code: string) =>
        `It goes straight to To build as ${code}, with its PRD if it has one. The old Roadmap doesn't change.`,
      who: "Who leads it?",
      pick: "Choose someone",
      cancel: "Cancel",
      go: "Move",
      moving: "Moving…",
      done: (code: string) => `Moved. ${code} is in To build.`,
      failed: "Couldn't move it. Try again.",
    },
    /** A plan saved from Claude Code (12-23), copied in from the private repository. */
    planTag: "Plan",
    by: (name: string | null, at: string, source: "typed" | "spoken" | "plan") =>
      `${name ?? "Someone"} · ${at} · ${
        source === "plan" ? "saved from Claude Code" : source === "spoken" ? "spoken" : "typed"
      }`,
    immutable: "Notes can't be changed. To add to this thought, post a new note.",
    planAbout:
      "This is the plan's summary, which is what the Hub agent reads. The whole plan stays in the private repository.",
    planOpen: "Open the whole plan",
    planImmutable:
      "Copied in once when the plan was saved. Changing the file later doesn't change this; save a new plan to add to it.",
    withdraw: "Withdraw",
    withdrawing: "Withdrawing…",
    cancel: "Cancel",
    confirm: "Withdraw this note? It's hidden from everyone. Its words aren't changed.",
    withdrawn: "You withdrew this note. It's hidden, and its words weren't changed.",
    withdrawFailed: "Couldn't withdraw it. Try again.",
    loading: "Opening the note…",
    notFound: "We couldn't find that note.",
  },
} as const;
