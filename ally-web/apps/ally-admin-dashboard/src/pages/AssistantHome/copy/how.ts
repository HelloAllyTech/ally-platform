/** How it works and Why this answer (chunk 20d-2, deck §25); part of `HOME`. */

export const HOW = {
  intro:
    "Everything your assistant follows, in the order it applies. You can edit the parts marked as yours.",
  locked:
    "Set by Ally to keep answers accurate and safe. You can add to safety rules, not remove them.",
  yours: "Yours",
  byAlly: "Set by Ally",
  showText: "Show exact text",
  hideText: "Hide exact text",
  editIn: "Edit in {section}",
  counter: "{n} of {max} characters",
  warning:
    "Saved. Your assistant still follows its safety and base rules first, so text that tries to override them has no effect.",
  unavailable: "We couldn't load this. Try again in a moment.",
  // UX2 (§7): an empty part says what goes there.
  none: "Nothing here yet. What you add in Edit shows up here.",
  layers: {
    base: {
      title: "Ally's base rules",
      summary:
        "Answer from your pages, say where each answer came from, never make things up, and say plainly when it doesn't know.",
    },
    safety: {
      title: "Safety rules",
      summary: "Always on for {pack}. Your own rules are added after Ally's.",
    },
    purpose: {
      title: "What it's for",
      summary: "Set by the purpose you chose: {purpose}. Change it by choosing another purpose.",
    },
    business: {
      title: "Business details",
      summary: "The name your assistant uses.",
    },
    tone: {
      title: "Tone and style",
      summary: "How it sounds.",
    },
    instructions: {
      title: "Your instructions",
      summary: "Anything else it should know or do. Safety and base rules always come first.",
    },
    avoid: {
      title: "Topics to avoid",
      summary: "Subjects it politely declines.",
    },
    search: {
      title: "How it finds answers",
      summary:
        "Searches your pages up to {searches} times a question and uses the best {passages} parts it finds, from {documents} documents.",
    },
  },
  /** What it can do with each list, under How it finds answers: "Leads: look up, add and change entries." */
  tools: {
    line: "{list}: {can} entries.",
    find: "look up",
    create: "add",
    update: "change",
  },
  // Q3-fast Part 2b: one plain sentence per list's playbook.
  playbooks: {
    booking:
      "Because you added {list}, your assistant finds free times, confirms the exact time and books it.",
    details:
      "Because you added {list}, your assistant offers to take people's details when it can't fully answer, and saves them once they share them.",
    orders:
      "Because you added {list}, your assistant looks up only the person's own entries and explains what their status means.",
    reference:
      "Because you added {list}, your assistant quotes it exactly as listed and never invents availability.",
  },
  packAny: "your kind of practice",
  purposeNone: "answering questions",
  instructionsLabel: "Anything else it should know or do",
  /** Where the business is (chunk 6b, copy §30). */
  timeZone: "Time zone",
  timeZoneHint:
    "Where your business is. Your lists' times, what your assistant calls today, and Repeat weekly use it.",
} as const;

export const WHY = {
  toggle: "Why this answer?",
  hide: "Hide",
  passages: "Where it looked",
  none: "It didn't use any of your pages for this.",
  time: "{s} s to answer",
  avoid: "Topics to avoid: {topic}",
  declined: "It said it didn't know.",
} as const;
