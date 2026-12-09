/**
 * Wording for the Exact answers and "Questions it can't answer yet" screens (OX1 §3–§4). IDs are
 * TEXTS-OX1.md's (E = exact answers, Q = gaps, Z = states). Lines marked `// COPY: needs approval`
 * are not in TEXTS-OX1 and were written here.
 */

const times = (n: number) => (n === 1 ? "once" : `${n} times`);

export const EA = {
  // E1–E19
  title: "Exact answers",
  add: "Add an exact answer",
  // COPY: needs approval (link from Exact answers to the gaps screen)
  openGaps: "See questions it can't answer yet",
  question: "Question",
  questionPlaceholder: "e.g. Do you accept insurance?",
  wordings: "Other ways people ask it",
  wordingsHint: "One per line. The copilot can suggest some.",
  suggestMore: "Suggest more",
  answerLabels: { en: "Answer (English)", hi: "हिंदी", "hi-latn": "Hinglish" } as const,
  tags: { en: "English", hi: "हिंदी", "hi-latn": "Hinglish" } as const,
  writeOtherTwo: "Write the other two for me",
  drafted: "Written for you. Check them before you publish.",
  useThis: "Use this answer",
  also: (wordings: string[]) => `Also: ${wordings.join(" · ")}`,
  save: "Save",
  cancel: "Cancel",
  delete: "Delete",
  // COPY: needs approval (E12 says "Edit" nowhere; the row needs an edit action)
  edit: "Edit",
  // E13, split into the dialog's title and consequence
  deleteTitle: "Delete this exact answer?",
  deleteConsequence:
    "People who ask it will get an answer from your website and documents instead.",
  empty:
    "No exact answers yet. Add the questions people ask most, and it will give your answer word for word.",
  duplicate: (question: string) => `That question is already an exact answer: "${question}".`,
  crisis:
    "This looks like a crisis or safety message. Those always get Ally's fixed crisis reply, so it can't be an exact answer.",
  // COPY: needs approval
  needsQuestionAndAnswer: "Write the question and the English answer first.",
  // COPY: needs approval
  draftFailed: "Suggestions aren't available right now. You can write them yourself.",
  // COPY: needs approval
  stale: "Someone else changed exact answers just now. We loaded their version; try again.",
  // COPY: needs approval
  saveFailed: "Couldn't save. Check your connection, then try again.",
  // COPY: needs approval
  drafting: "Writing…",
} as const;

export const GAPS = {
  title: "Questions it can't answer yet",
  intro:
    "From real chats, and ones people often ask good bots like yours. Add an answer once and it's used word for word.",
  asked: (n: number) => `Asked ${times(n)} in the last 30 days`,
  predicted: "Before launch · Often asked of good bots like yours",
  masked: "personal details hidden",
  addAnswer: "Add the answer",
  shouldNotAnswer: "It shouldn't answer this",
  dismiss: "Dismiss",
  whatShouldItSay: (question: string) => `What should it say to "${question}"?`,
  saveAsExact: "Save as exact answer",
  // COPY: needs approval
  askCopilot: "Ask the copilot instead",
  declined:
    "Got it. It will keep politely saying it can't help with this. I've added it to your test questions.",
  dismissed: "Dismissed.",
  undo: "Undo",
  empty: "Nothing waiting. When people ask something it can't answer, it shows up here.",
  answered: (n: number) => `That question is answered now. ${n} more it can't answer yet.`,
  // COPY: needs approval
  failed: "Couldn't do that. Check your connection, then try again.",
} as const;

export const STATES = {
  loadFailed:
    "Couldn't load your good bot. Check your connection, then try again. Nothing you saved is lost.",
  tryAgain: "Try again",
  viewOnly:
    "You can look at everything and test it. Only Authors and Editors can approve and publish changes.",
  waiting: "Saved. An Author or Editor needs to publish it before people see it.",
  saved: "Saved.",
  // COPY: needs approval
  loading: "Loading",
} as const;
