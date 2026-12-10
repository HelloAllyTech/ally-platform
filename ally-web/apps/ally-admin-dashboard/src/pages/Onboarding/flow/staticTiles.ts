import type { StartTile } from "./startList";

/** The landing page's tabs: one use case each. "all" is every template. */
export type LandingTab = "support" | "sessions" | "services" | "supporters" | "team";

/** A landing-page tile: what step 1 shows, plus what the landing page groups and sorts by. */
export interface LandingTile extends StartTile {
  tab: LandingTab;
  /** When the template joined the catalogue (ally-be `chatbot/templates`), for Newest and Oldest. */
  added: string;
  /**
   * Good bots made from it in production when this list was last copied (staff Templates admin,
   * `installs`, 8 Dec 2026), for Popular. A snapshot: the signed-out page can't ask for the count.
   */
  installs: number;
}

/**
 * The tiles on the signed-out landing page, which cannot ask for the catalogue. A copy of the
 * nonprofit templates' names and one-liners (ally-be `chatbot/templates`), in the order step 1 shows
 * them (the order ties keep when sorted). Inside the app the tiles come from the account's
 * catalogue, so this only needs to be close: a template missing here is still on step 1 once signed
 * in.
 */
export const STATIC_TILES: LandingTile[] = [
  {
    id: "helpline",
    name: "Helpline and crisis support",
    line: "Share your helpline details and safe next steps, at any hour.",
    tab: "support",
    added: "2026-11-20",
    installs: 8,
  },
  {
    id: "practice",
    name: "Mental-health helpline or practice",
    line: "Shares your therapists, fees and how to reach you. Safety comes first.",
    tab: "support",
    added: "2026-11-20",
    installs: 2,
  },
  {
    id: "mh_directory",
    name: "Mental health resource directory",
    line: "Help people find counsellors, helplines and support groups near them, on your website and WhatsApp.",
    tab: "support",
    added: "2026-12-07",
    installs: 0,
  },
  {
    id: "support_groups",
    name: "Peer support groups",
    line: "Helps people find a support group that fits them, and passes on a request to join.",
    tab: "support",
    added: "2026-12-07",
    installs: 0,
  },
  {
    id: "carers",
    name: "Family and carers’ support",
    line: "Answers families and carers from your guides, and tells them where to get support for themselves.",
    tab: "support",
    added: "2026-12-07",
    installs: 0,
  },
  {
    id: "waitlist",
    name: "First appointment and waiting list",
    line: "Explains how to get a first appointment and how long the wait is, and takes a request for one.",
    tab: "support",
    added: "2026-12-07",
    installs: 0,
  },
  {
    id: "ssi_small_steps",
    name: "Small steps for low mood",
    line: "A guided 15-minute session on WhatsApp or your website: people pick small actions that lift their mood and leave with a plan.",
    tab: "sessions",
    added: "2026-12-07",
    installs: 0,
  },
  {
    id: "ssi_be_kind",
    name: "Be kind to yourself",
    line: "A guided 15-minute session for hard days: people swap harsh self-talk for the words they’d give a friend, and plan for next time.",
    tab: "sessions",
    added: "2026-12-07",
    installs: 0,
  },
  {
    id: "ssi_worried_child",
    name: "For parents: helping a worried child",
    line: "A guided 15-minute session for parents and carers: how to support a worried child, and one small step to try this week.",
    tab: "sessions",
    added: "2026-12-07",
    installs: 0,
  },
  {
    id: "ssi_you_can_change",
    name: "You can change: a session for students",
    line: "A guided 15-minute session for students on how people grow and change, ending with advice they write for a younger student.",
    tab: "sessions",
    added: "2026-12-07",
    installs: 0,
  },
  {
    id: "ssi_session_prep",
    name: "Get ready for your session",
    line: "Tells people how your sessions work and helps them arrive knowing what they want from the one session they may have.",
    tab: "sessions",
    added: "2026-12-07",
    installs: 0,
  },
  {
    id: "ssi_stress_can_help",
    name: "Stress can help: a session for exams and deadlines",
    line: "A guided 15-minute session for students: how stress can help them rise to a challenge, ending with a plan for their next exam or deadline.",
    tab: "sessions",
    added: "2026-12-07",
    installs: 0,
  },
  {
    id: "ssi_values",
    name: "What matters to you",
    line: "A guided 15-minute session on WhatsApp or your website: people name what matters most to them, write why, and plan one step that fits it.",
    tab: "sessions",
    added: "2026-12-07",
    installs: 0,
  },
  {
    id: "ssi_reaching_out",
    name: "Talking to someone: a session about getting help",
    line: "A guided 15-minute session for people finding it hard to ask for help: who they could talk to, and a plan for the first message.",
    tab: "sessions",
    added: "2026-12-07",
    installs: 0,
  },
  {
    id: "services",
    name: "Services and eligibility",
    line: "Explain who can apply, what to bring and where to go, in plain words.",
    tab: "services",
    added: "2026-11-20",
    installs: 6,
  },
  {
    id: "workshops",
    name: "Workshops and events",
    line: "Tells people what’s on, who it’s for and what it costs, and registers them.",
    tab: "services",
    added: "2026-12-07",
    installs: 0,
  },
  {
    id: "supporters",
    name: "Donors and volunteers",
    line: "Handle giving, receipts and sign-ups without tying up your team.",
    tab: "supporters",
    added: "2026-11-20",
    installs: 3,
  },
  {
    id: "partners",
    name: "Partners and funders",
    line: "Answers funders, CSR teams and partners about your work and impact, and passes their enquiries to your team.",
    tab: "supporters",
    added: "2026-12-07",
    installs: 0,
  },
  {
    id: "training",
    name: "Staff and volunteer onboarding",
    line: "New teammates get answers from your own policies and guides.",
    tab: "team",
    added: "2026-11-20",
    installs: 0,
  },
  {
    id: "handbook",
    name: "Staff handbook",
    line: "Your team asks; it answers from your handbook.",
    tab: "team",
    added: "2026-11-20",
    installs: 1,
  },
  {
    id: "wellbeing_pulse",
    name: "Team wellbeing pulse",
    line: "Check in with frontline staff on WhatsApp and reply with one small, safe self-help tip.",
    tab: "team",
    added: "2026-12-05",
    installs: 1,
  },
  {
    id: "languages",
    name: "Reach more communities",
    line: "Meet people in the languages they speak, on the apps they already use.",
    tab: "services",
    added: "2026-11-20",
    installs: 0,
  },
  {
    id: "updates",
    name: "Campaigns and urgent updates",
    line: "Keep your community informed when things change fast.",
    tab: "services",
    added: "2026-11-20",
    installs: 0,
  },
];
