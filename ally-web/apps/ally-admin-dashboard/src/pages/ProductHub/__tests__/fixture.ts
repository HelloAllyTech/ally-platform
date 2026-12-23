import type { DecisionRules } from "@api/productHubDecisionRules";
import type { HubSettings } from "@api/productHub";

/** A small Settings answer in chunk 01's shape: two pieces, two types, one tag. Generic wording. */
export const hubSettingsFixture = (over: Partial<HubSettings> = {}): HubSettings => ({
  canEdit: true,
  general: {
    productOwner: { userId: 1, name: "Asha Rao" },
    ownerAssignsLeaders: false,
    reminderWorkingDays: 1,
    updatedAt: null,
    updatedBy: null,
  },
  decisions: [
    {
      key: "assign_leader",
      allowedRoles: ["idea_owner", "product_owner"],
      holder: { kind: "role", role: "idea_owner", person: null },
      backup: null,
      effectiveHolder: { kind: "role", role: "idea_owner", person: null },
      updatedAt: null,
      updatedBy: null,
    },
  ],
  expertise: [
    {
      id: "tag-product",
      key: "product",
      name: "Product",
      position: 0,
      archived: false,
      people: [{ userId: 1, name: "Asha Rao", areas: [], position: 0, isDefault: true }],
    },
  ],
  pieces: [
    {
      id: "piece-case",
      key: "opportunity_case",
      name: "Opportunity case",
      position: 0,
      agent: "idea",
      ideaOwnerAnswers: true,
      archived: false,
      defaultExpertiseTagIds: [],
      criteria: {
        version: 3,
        editedAt: "2026-12-04T10:00:00Z",
        editedBy: { userId: 1, name: "Asha Rao" },
        count: 2,
        items: [
          {
            key: "who_it_affects",
            label: "Names who it affects",
            check: "A named group of people, not everyone.",
            answeredBy: "idea_owner",
            expertiseTagId: null,
            evidenceRule: "answer",
            required: true,
            position: 0,
          },
          {
            key: "evidence",
            label: "Has evidence",
            check: "Two sources that agree.",
            answeredBy: "expertise",
            expertiseTagId: "tag-product",
            evidenceRule: "two_sources",
            required: false,
            position: 1,
          },
        ],
      },
      usedByTypes: [{ typeId: "type-feature", requirement: "required" }],
    },
    {
      id: "piece-prd",
      key: "prd",
      name: "PRD",
      position: 1,
      agent: "prd",
      ideaOwnerAnswers: false,
      archived: false,
      defaultExpertiseTagIds: ["tag-product"],
      criteria: { version: 1, editedAt: null, editedBy: null, count: 0, items: [] },
      usedByTypes: [{ typeId: "type-feature", requirement: "required_if_ui" }],
    },
  ],
  types: [
    { id: "type-feature", key: "feature", name: "Feature", position: 0, archived: false },
    { id: "type-bug", key: "bug", name: "Bug", position: 1, archived: false },
  ],
  matrix: {
    version: 2,
    editedAt: "2026-12-05T10:00:00Z",
    editedBy: { userId: 1, name: "Asha Rao" },
    cells: [
      { typeId: "type-feature", pieceId: "piece-case", requirement: "required" },
      { typeId: "type-feature", pieceId: "piece-prd", requirement: "required_if_ui" },
      { typeId: "type-bug", pieceId: "piece-case", requirement: "required" },
      { typeId: "type-bug", pieceId: "piece-prd", requirement: "not_used" },
    ],
  },
  ...over,
});

/** Settings › How things get decided (12-23). */
export const decisionRulesFixture: DecisionRules = {
  version: 3,
  isCurrent: true,
  savedAt: "2026-12-23T06:00:00.000Z",
  savedBy: { userId: 1, name: "Asha Rao" },
  manual: [
    { key: "clear_why", label: "Clear why", check: "Says why.", who: "person", required: true },
    { key: "outcome", label: "Says what changes", check: "What.", who: "agent", required: true },
    { key: "story", label: "Has a user story", check: "Who.", who: "agent", required: true },
  ],
  notes: [{ key: "clear_why", label: "Clear why", check: "Says why.", required: true }],
  limits: {
    evidenceMinSignals: 2,
    evidenceMinPersonNotes: 0,
    queueMax: 5,
    candidateCards: true,
  },
  definitions: {
    words: {
      note: { is: "Something noticed.", isNot: "A request." },
      theme: { is: "Several notes.", isNot: "A shared word." },
      idea: { is: "One person's view.", isNot: "A decision." },
      opportunity: { is: "A real problem.", isNot: "A feature." },
      bug: { is: "Broken now.", isNot: "Could be better." },
    },
    good: ["It matters.", "We believe it."],
    tooBig: "Two problems.",
    tooSmall: "One click.",
    examples: [],
  },
};

/** Settings › Agent as saved. */
export const hubAgentValues = {
  enabled: false,
  weekday: 1,
  hourIst: 9,
  maxDrafts: 5,
  queueMax: 5,
  monthlyUsd: 30,
  evidenceMinSignals: 2,
  evidenceMinPersonNotes: 1,
  explorationOneIn: 5,
  questionDays: 7,
  sources: {
    notes: true,
    pm_agent: true,
    bug_hunter: true,
    ux_signals: true,
    issue_reports: true,
    web: true,
  },
  runCapUsd: 7.5,
};
