/** Strategy in the Product Hub (board HubStrategy, 11 Dec). The views' own words are the old page's. */
export const strategyHubCopy = {
  heading: "Strategy",
  views: {
    questions: "Questions",
    strategy: "The strategy",
    plan: "Plan",
    targets: "Targets",
    goals: "Goals",
    settings: "Settings",
  },
  questionsWaiting: (n: number) =>
    n === 1 ? "1 question waiting on you" : `${n} questions waiting on you`,
  questionsMoved:
    "Strategy's questions are answered in Decisions now, one card at a time. Nothing is answered here any more.",
  openDecisions: "Open Decisions",
  notOpen: "Strategy isn't open to you. Ask the product owner if you need it.",
  loading: "Loading the strategy",
  plan: {
    help: "How the Hub agent reads the strategy now, the numbers it works towards, and what it chose to work on. Every PRD starts here.",
    none: "No plan yet. The agent writes the first one when it next looks for work.",
    made: (day: string) => `Written ${day}`,
    limits: "What it stays within",
    goals: "Goals",
    today: (value: string, day: string | null) =>
      day ? `Today: ${value} (${day})` : `Today: ${value}`,
    noNumber: "No number yet",
    nothingFor: "Nothing chosen for this goal now.",
    stage: {
      next: "Next in line",
      working: "Being worked out",
      proposed: "Waiting for a decision",
      yes: "Approved",
      ended: "Not going ahead",
    },
    team: "For the team, without building anything",
    learned: "Learned since the last plan",
    suggest: (text: string) => `Suggested: ${text}`,
    open: "Still to settle",
    openHelp: "Asked in Decisions. Until it is answered, the plan reads it this way.",
  },
  goals: {
    product: "Product goals",
    productHelp: "The category a PRD is filed under.",
    weights: "Ranking weights only sort the old Roadmap's board, so they stay in its Settings.",
    weightsLink: "Open the old Roadmap's Settings",
  },
};
