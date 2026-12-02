/**
 * UX2 (§3, P5): Your answers. Every line is new wording (TEXTS-UX2.md). // COPY: needs approval
 */
export const ANSWERS_COPY = {
  title: "Your answers",
  hint: "What you told us when you set it up from {template}, kept as you wrote it.",
  skipped: "Skipped",
  yes: "Yes",
  no: "No",
  became: {
    entries: "→ {n} entries in {list}",
    entriesOne: "→ 1 entry in {list}",
    not_turned: "Not turned into {list} yet.",
    addNow: "Add them now",
    fact: "→ added to What it knows",
    options: "→ {n} choices in {list}",
    field: "→ used in {list}",
    helpline: "→ given in crisis replies, once you confirm it in Settings",
    pack: "→ extra safety rules turned on",
    languages: "→ replies in {languages}",
    list: "→ {list} added",
  },
  change: "Change it",
  answerNow: "Answer it",
  /** No setup answers to show (an editor's How it answers would otherwise be blank). */
  empty: {
    noTemplate:
      "This assistant wasn't set up from a template, so there are no setup answers to show.",
    noAnswers: "{template} didn't ask any setup questions, so there are no answers to show.",
    failed: "We couldn't load your setup answers.",
    where:
      "Its greeting, tone, instructions and what it says when it doesn't know are all in Fine-tune.",
    openTune: "Open Fine-tune",
    retry: "Try again",
  },
  /** UX3 (U2): answering a skipped question here. */
  later: {
    placeholder: "Write your answer",
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    empty: "Write an answer first.",
    failed: "That didn't save. Try again.",
  },
  /** UX2 (§3, P5): turning an answer into entries, confirmed first. */
  rows: {
    turn: "Turn into {list}",
    reading: "Reading your answer…",
    found: "{n} entries for {list}. Check them, then add them.",
    foundOne: "1 entry for {list}. Check it, then add it.",
    guessed: "time guessed",
    refused: "{n} more couldn't be made: a detail was missing.",
    leftover: "Not turned into entries: “{text}”",
    add: "Add these {n}",
    addOne: "Add this one",
    adding: "Adding…",
    notNow: "Not now",
    none: "We couldn't turn this into {list}. It's kept in What it knows, and you can add them yourself.",
    failed: "That didn't work. Try again.",
  },
} as const;
