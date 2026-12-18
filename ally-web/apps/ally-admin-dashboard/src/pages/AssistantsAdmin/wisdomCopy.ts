/**
 * MESH5 §2e: Models & routing → Proposals (Ally staff). Texts W-1 to W-40 in
 * `docs/agents-v2/TEXTS-MESH5.md` §5.
 */
export const WISDOM_COPY = {
  lede: "Which model does best for each job, from the test bench and real use. Wisdom only proposes: Ally's default for a job changes when you approve, and only for bots still on Standard. Crisis and safety jobs are never here.",
  rule: (replies: number, accounts: number, days: number) =>
    `A number from real use shows only with at least ${replies} scored replies from at least ${accounts} accounts, over the last ${days} days. Below that you see "Not enough evidence yet" and the bench score alone.`,
  run: "Work out scores and proposals now",
  ran: (n: number) => (n === 1 ? "1 new proposal." : `${n} new proposals.`),
  failed: "That didn't work. Try again.",
  proposals: "Proposals",
  noProposals:
    "No proposals yet. One appears when Ally's own evidence says another model keeps quality for less, or does clearly better.",
  change: (job: string, from: string, to: string) => `${job}: ${from} → ${to}`,
  why: { cheaper: "Same quality, cheaper", better: "Better quality, no dearer" },
  expected: "Expected change",
  quality: (d: number) => `Quality ${d >= 0 ? "+" : "−"}${Math.abs(Math.round(d * 100))} points`,
  cost: (micros: number) =>
    `Cost per reply ${micros <= 0 ? "−" : "+"}$${(Math.abs(micros) / 1_000_000).toFixed(4)}`,
  speed: (ms: number) =>
    `Typical reply ${ms <= 0 ? "−" : "+"}${(Math.abs(ms) / 1000).toFixed(1)} s`,
  evidence: "Evidence",
  source: { live: "Real use", bench: "Test bench", public: "Public benchmark" } as const,
  bots: (n: number) =>
    n === 1
      ? "Would apply to 1 bot still on Standard."
      : `Would apply to ${n} bots still on Standard.`,
  rollbackPlan: (from: string) => `Roll back puts ${from} back as the default in one click.`,
  status: {
    open: "Waiting for a decision",
    snoozed: "Snoozed",
    approved: "Approved",
    rejected: "Rejected",
    rolled_back: "Rolled back",
  } as const,
  snoozedUntil: (date: string) => `until ${date}`,
  note: "Note (optional)",
  approve: "Approve",
  reject: "Reject",
  snooze: "Snooze 2 weeks",
  rollback: "Roll back",
  decisions: "Decisions",
  action: {
    approve: "Approved",
    reject: "Rejected",
    snooze: "Snoozed",
    rollback: "Rolled back",
  } as const,
  by: (id: number) => `by user ${id}`,
  scores: "Scores",
  byPrivacy: "Show by privacy level and language",
  job: "Job",
  model: "Model",
  from: "From",
  replies: "Scored replies",
  accounts: "Accounts",
  qualityCol: "Quality",
  costCol: "Cost per reply",
  speedCol: "Typical / slowest 5%",
  privacy: "Privacy",
  language: "Language",
  all: "All",
  notEnough: "Not enough evidence yet",
  noScores:
    "No scores yet. They are worked out each night from the call log and finished test bench runs.",
  benchmarks: "Public benchmarks",
  benchmarksLede:
    "Scores published by others. Always shown as a public benchmark with its name and date, and never enough alone to make a proposal.",
  benchName: "Benchmark name",
  benchDate: "Published on",
  benchModel: "Model",
  benchJob: "Kind of job",
  benchScore: "Score (0 to 1)",
  benchLink: "Link (https://…)",
  addBenchmark: "Add benchmark",
  remove: "Remove",
  publicLabel: (name: string, date: string) => `Public benchmark · ${name} · ${date}`,
  history: "Default model history",
  historyWhy: {
    manual: "Changed by hand",
    proposal: "Approved proposal",
    rollback: "Rolled back",
  } as const,
  codeDefault: "Code default",
} as const;
