import type { TemplateCard, TemplateCatalogue } from "@types";

/**
 * UX3 Part 2, screen 1: four cards for nonprofits and social enterprises, each with a question people really ask, folding the examples
 * (templates) into what the owner recognises. A card with one example picks it; a card with several
 * asks "Closest to" on the same screen. Languages and Updates are tailoring, not starting points.
 * The ids are ally-be's template ids (`chatbot/templates/templates.ts`); one missing from the
 * catalogue is left out, and a card with none is not shown.
 */
export const GROUPS = [
  {
    id: "support",
    title: "People who need support",
    question: "“Is someone there to talk to tonight?”",
    // NP1: support groups, families and carers, and the waiting list. Then the single-session
    // templates: one short guided self-help session each (docs/agents-v2/SSI-RESEARCH.md).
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
  {
    id: "services",
    title: "People using your services",
    question: "“Is there a bed free tonight?”",
    // NP1: Workshops and events.
    templates: ["services", "workshops"],
  },
  {
    id: "supporters",
    title: "Donors and volunteers",
    question: "“Can I volunteer this Saturday?”",
    // NP1: Partners and funders.
    templates: ["supporters", "partners"],
  },
  {
    id: "team",
    title: "Your own team",
    question: "“How many leave days do I get?”",
    // WP1: Team wellbeing pulse, check-ins for the organisation's own staff.
    templates: ["training", "handbook", "wellbeing_pulse"],
  },
] as const;

/** The choice on screen 1 that picks no template: a blank assistant. */
export const SCRATCH = "scratch";

export type GroupId = (typeof GROUPS)[number]["id"];

export interface GroupView {
  id: GroupId;
  title: string;
  question: string;
  templates: TemplateCard[];
}

/** The cards as this account's catalogue has them. */
export const groupsOf = (catalogue: TemplateCatalogue | undefined): GroupView[] => {
  const all = new Map(
    (catalogue?.groups ?? []).flatMap(g => g.templates).map(t => [t.id, t] as const),
  );
  return GROUPS.map(g => ({
    id: g.id,
    title: g.title,
    question: g.question,
    templates: g.templates.map(id => all.get(id)).filter((t): t is TemplateCard => Boolean(t)),
  })).filter(g => g.templates.length > 0);
};

/** The example a choice picks: the one chip chosen, or the card's only one. */
export const templateOf = (
  group: GroupView | undefined,
  chosen: string | null | undefined,
): TemplateCard | null => {
  if (!group) return null;
  if (group.templates.length === 1) return group.templates[0];
  return group.templates.find(t => t.id === chosen) ?? null;
};
