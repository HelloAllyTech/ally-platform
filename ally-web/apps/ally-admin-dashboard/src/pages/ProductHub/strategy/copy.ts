/** Strategy in the Product Hub (board HubStrategy, 11 Dec). The views' own words are the old page's. */
export const strategyHubCopy = {
  heading: "Strategy",
  views: {
    questions: "Questions",
    strategy: "The strategy",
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
  goals: {
    product: "Product goals",
    productHelp: "The category an Opportunity is filed under.",
    weights: "Ranking weights only sort the old Roadmap's board, so they stay in its Settings.",
    weightsLink: "Open the old Roadmap's Settings",
  },
};
