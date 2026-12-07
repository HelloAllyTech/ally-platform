/**
 * UX3 Part 2, screen 1. The tiles are every template this account has, except for-profit ones
 * (`startList.ts`). These four groups are only the order they come in, the icon each gets, and the
 * group name saved with the choice (so onboarding numbers still read the same). Ids are ally-be's
 * template ids (`chatbot/templates/templates.ts`).
 */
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
      "ssi_small_steps",
      "ssi_be_kind",
      "ssi_worried_child",
      "ssi_you_can_change",
      "ssi_session_prep",
      "ssi_stress_can_help",
      "ssi_values",
      "ssi_reaching_out",
    ],
  },
  { id: "services", templates: ["services", "workshops"] },
  { id: "supporters", templates: ["supporters", "partners"] },
  // WP1: Team wellbeing pulse, check-ins for the organisation's own staff.
  { id: "team", templates: ["training", "handbook", "wellbeing_pulse"] },
] as const;

/** The choice on screen 1 that picks no template: a blank assistant. */
export const SCRATCH = "scratch";
