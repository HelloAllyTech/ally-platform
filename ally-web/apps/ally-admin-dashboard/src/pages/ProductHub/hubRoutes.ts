import { ROUTES } from "@constants";

/**
 * Every Product Hub address, spelled out once. The shell (`ProductHub.tsx`) routes on the relative
 * segments; links use the absolute builders. Functions, not constants: `ROUTES` must not be read
 * while this module loads (circular imports, suites that mock `@constants`).
 *
 * To add a Hub page (chunk 04's My ideas, an idea's own page…): add its segment here, a `<Route>`
 * in `ProductHub.tsx`, and, if it belongs in the header, a tab in `HubHeader.tsx`.
 */
export const HUB_SEGMENTS = {
  needsYou: "needs-you",
  roadmap: "roadmap",
  settings: "settings",
  ideas: "ideas",
  interviews: "interviews",
  bugs: "bugs",
  manual: "manual",
  updates: "updates",
  strategy: "strategy",
  /** 12-20: the PM Agent, folded in from the old Roadmap's Suggested tab. */
  pmAgent: "pm-agent",
  /** 12-15: a question asked on Home, as a chat of its own. */
  chats: "chats",
  /** 12-22: the team's notes; under it, one note, read-only (12-15). */
  notes: "notes",
} as const;

export const hubPath = {
  home: (): string => ROUTES.PRODUCT_HUB,
  needsYou: (): string => `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.needsYou}`,
  /** 12-30: the PRDs to decide, apart from the questions (which keep `needsYou`). */
  prds: (): string => `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.needsYou}/prds`,
  /** 12-15 (HP11): a product owner's decision on a manual Opportunity, under Decisions. */
  ownerDecision: (id: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.needsYou}/decide/${encodeURIComponent(id)}`,
  /** 12-24: who leads an Opportunity, with its PRD beside the question. */
  leaderDecision: (code: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.needsYou}/leader/${encodeURIComponent(code)}`,
  /** Chunk 13g: a draft the Hub agent wrote: its questions, and the product owners' decision. */
  generatedDraft: (id: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.needsYou}/drafts/${encodeURIComponent(id)}`,
  roadmap: (): string => `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.roadmap}`,
  /** An Opportunity's full page (chunk 08). */
  opportunity: (code: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.roadmap}/${encodeURIComponent(code)}`,
  /** An Opportunity's page with its PRD showing (a narrow screen shows the PRD or the chat). */
  opportunityPrd: (code: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.roadmap}/${encodeURIComponent(code)}#prd`,
  /** One of an Opportunity's documents (older links: it opens the PRD at that section). */
  opportunityDocument: (code: string, pieceKey: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.roadmap}/${encodeURIComponent(code)}/documents/${encodeURIComponent(pieceKey)}`,
  /** 12-15: a question chat (a question asked on Home, until it becomes an idea). */
  chat: (id: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.chats}/${encodeURIComponent(id)}`,
  /** 12-15: a note (read-only; its author may withdraw it). */
  note: (id: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.notes}/${encodeURIComponent(id)}`,
  idea: (id: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.ideas}/${encodeURIComponent(id)}`,
  /** User interviews (chunk 10e): the notes list, one note, a new note, editing one. */
  interviews: (): string => `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.interviews}`,
  interviewNote: (id: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.interviews}/${encodeURIComponent(id)}`,
  newInterviewNote: (): string => `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.interviews}/new`,
  editInterviewNote: (id: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.interviews}/${encodeURIComponent(id)}/edit`,
  /** Bugs (chunk 10l): Bug Hunter's bugs, one page each, and a filed report's way in. */
  bugs: (): string => `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.bugs}`,
  bug: (id: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.bugs}/${encodeURIComponent(id)}`,
  /** A report filed from Home or the sidebar, by its report id: opens its bug once Bug Hunter has it. */
  bugReport: (reportId: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.bugs}/report/${encodeURIComponent(reportId)}`,
  /** The Product Manual (chunk 10j): its front page, one page, the map. */
  manual: (): string => `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.manual}`,
  manualPage: (slug: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.manual}/${encodeURIComponent(slug)}`,
  manualMap: (): string => `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.manual}?view=map`,
  /** Product updates (chunk 10k): the list, one update. */
  updates: (): string => `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.updates}`,
  update: (id: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.updates}/${encodeURIComponent(id)}`,
  /** Strategy (11 Dec): the strategy agent's page; `view` is one of its views (`?view=`). */
  strategy: (view?: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.strategy}${view ? `?view=${encodeURIComponent(view)}` : ""}`,
  /** The PM Agent (12-20). */
  pmAgent: (): string => `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.pmAgent}`,
  /** 12-25: every run of the Hub agent, from Settings › Agent. */
  hubAgentRuns: (): string => `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.settings}/agent/runs`,
  /** Chunk 13g: one Hub agent run's report, under Settings › Agent. */
  hubAgentRun: (id: string): string =>
    `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.settings}/agent/runs/${encodeURIComponent(id)}`,
  settings: (section?: string): string =>
    section
      ? `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.settings}/${section}`
      : `${ROUTES.PRODUCT_HUB}/${HUB_SEGMENTS.settings}`,
};

/** Which header tab a Hub address is on. Settings is not a tab: the gear lights up instead. */
export type HubTab =
  | "home"
  | "needsYou"
  | "interviews"
  | "bugs"
  | "updates"
  | "manual"
  | "strategy"
  | "pmAgent"
  | "roadmap"
  | "settings";

/** Which of Decisions' two places an address is in: PRDs, a PRD's own page included, or Questions. */
export const decisionFeedFor = (pathname: string): "prds" | "questions" =>
  /\/needs-you\/(prds|decide|drafts)(\/|$)/.test(pathname) ? "prds" : "questions";

export const hubTabFor = (pathname: string): HubTab => {
  const rest = pathname.slice(ROUTES.PRODUCT_HUB.length).replace(/^\/+/, "");
  const first = rest.split("/")[0];
  if (first === HUB_SEGMENTS.needsYou) return "needsYou";
  if (first === HUB_SEGMENTS.interviews) return "interviews";
  if (first === HUB_SEGMENTS.bugs) return "bugs";
  if (first === HUB_SEGMENTS.manual) return "manual";
  if (first === HUB_SEGMENTS.updates) return "updates";
  if (first === HUB_SEGMENTS.strategy) return "strategy";
  if (first === HUB_SEGMENTS.pmAgent) return "pmAgent";
  if (first === HUB_SEGMENTS.roadmap) return "roadmap";
  if (first === HUB_SEGMENTS.settings) return "settings";
  return "home";
};
