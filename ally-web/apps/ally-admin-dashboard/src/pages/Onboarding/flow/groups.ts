/**
 * UX3 Part 2, screen 1. The tiles are every template this account has, except for-profit ones
 * (`startList.ts`). These four groups are only the order they come in, the icon each gets, and the
 * group name saved with the choice (so onboarding numbers still read the same). Ids are ally-be's
 * template ids (`chatbot/templates/templates.ts`).
 */
/** The single-session templates, on the landing page too. */
const SINGLE_SESSIONS = [
  "ssi_small_steps",
  "ssi_be_kind",
  "ssi_worried_child",
  "ssi_you_can_change",
  "ssi_session_prep",
  "ssi_stress_can_help",
  "ssi_values",
  "ssi_reaching_out",
] as const;

export const GROUPS = [
  {
    id: "support",
    templates: [
      "helpline",
      "practice",
      "mh_directory",
      "support_groups",
      "carers",
      "waitlist",
      ...SINGLE_SESSIONS,
    ],
  },
  { id: "services", templates: ["services", "workshops"] },
  { id: "supporters", templates: ["supporters", "partners"] },
  // WP1: Team wellbeing pulse, check-ins for the organisation's own staff.
  { id: "team", templates: ["training", "handbook", "wellbeing_pulse"] },
] as const;

/**
 * SS1 S12: while guided sessions are on, the catalogue puts the single-session templates in its
 * `sessions` group. They then get their own icon and are saved as "sessions", and support goes
 * back to its six. Off, they stay in support, exactly as before.
 */
export const SESSIONS_GROUP = {
  id: "sessions",
  // Loneliness exists only while guided sessions are on, so it isn't on the landing page.
  templates: [...SINGLE_SESSIONS, "ssi_loneliness"],
} as const;

/** The choice on screen 1 that picks no template: a blank assistant. */
export const SCRATCH = "scratch";
