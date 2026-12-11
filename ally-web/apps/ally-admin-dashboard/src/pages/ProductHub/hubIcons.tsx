import React from "react";

/** The Hub shell's line icons, drawn in one stroke style (boards HubOppInList, E · rail). */
const Line: React.FC<{ size?: number; width?: number; children: React.ReactNode }> = ({
  size = 18,
  width = 1.6,
  children,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={width}
    aria-hidden
  >
    {children}
  </svg>
);

export type HubIconKey =
  | "edits"
  | "ready"
  | "stuck"
  | "replies"
  | "home"
  | "newIdea"
  | "needsYou"
  | "interviews"
  | "bugs"
  | "updates"
  | "manual"
  | "strategy"
  | "roadmap"
  | "settings"
  | "menu"
  | "collapse"
  | "bell";

export const hubIcon: Record<HubIconKey, React.ReactNode> = {
  // A house: Home (canvas "Revamp · act first").
  home: (
    <Line>
      <path d="M4 11l8-7 8 7v9H4z" />
    </Line>
  ),
  newIdea: (
    <Line width={1.8}>
      <path d="M12 5v14M5 12h14" />
    </Line>
  ),
  needsYou: (
    <Line>
      <path d="M4 5h16v11H8l-4 4z" />
    </Line>
  ),
  // A pencil over a line: an edit to review (revamp R7).
  edits: (
    <Line>
      <path d="M4 20h16M6 16.5 15.5 7l2.5 2.5L8.5 19H6z" />
    </Line>
  ),
  // A circle with a tick: ready for its next step (revamp R8).
  ready: (
    <Line>
      <circle cx="12" cy="12" r="8" />
      <path d="m8.5 12.2 2.4 2.4 4.6-4.8" />
    </Line>
  ),
  // A clock: waiting too long in one stage (revamp R8).
  stuck: (
    <Line>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5V12l3 2" />
    </Line>
  ),
  // A speech bubble with a reply arrow: replies and mentions (revamp R7).
  replies: (
    <Line>
      <path d="M4 5h16v11H8l-4 4z" />
      <path d="M13 8.5 10 11l3 2.5M10 11h5" />
    </Line>
  ),
  // A person with lines of notes beside them (board HubInterviewNote).
  interviews: (
    <Line>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19c.8-3 3-4.6 5.5-4.6s4.7 1.6 5.5 4.6M15.5 6.5h5M15.5 10h5M17.5 13.5h3" />
    </Line>
  ),
  // A bug, drawn in the panel's stroke style (board HubBugs).
  bugs: (
    <Line>
      <rect x="7" y="7" width="10" height="13" rx="5" />
      <path d="M9 7.5a3 3 0 0 1 6 0M12 11v9M3 13h4M17 13h4M4 7l3 2M20 7l-3 2M4 20l3-2.5M20 20l-3-2.5" />
    </Line>
  ),
  // A page with a spark at its corner: what shipped (board HubUpdates).
  updates: (
    <Line>
      <path d="M5 4h9l5 5v11H5z" />
      <path d="M8.5 12.5h7M8.5 16h5M18.5 2.5v3M17 4h3" />
    </Line>
  ),
  // An open book (board HubManual).
  manual: (
    <Line>
      <path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13" />
    </Line>
  ),
  // A target: Strategy (board HubStrategy, 11 Dec).
  strategy: (
    <Line>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.6" />
    </Line>
  ),
  // Three columns: the Roadmap board (canvas "Revamp · act first").
  roadmap: (
    <Line>
      <rect x="3" y="4" width="5" height="16" />
      <rect x="10" y="4" width="5" height="10" />
      <rect x="17" y="4" width="4" height="13" />
    </Line>
  ),
  settings: (
    <Line>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
    </Line>
  ),
  menu: (
    <Line width={1.8}>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </Line>
  ),
  collapse: (
    <Line size={16} width={1.8}>
      <path d="M15 6l-6 6 6 6" />
    </Line>
  ),
  // Board F §2: missed updates.
  bell: (
    <Line>
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" />
    </Line>
  ),
};
