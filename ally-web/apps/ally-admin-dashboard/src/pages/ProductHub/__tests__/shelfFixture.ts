import type { HubGeneratedDraft } from "@api/productHubGenerator";
import type {
  HubBet,
  HubDirectResult,
  HubMetric,
  HubOnePage,
  HubShelf,
  HubShelfItem,
  HubShelfMetric,
} from "@api/productHubShelf";

/** 12-29: an invented garden club, never real Hub content (the repository is public). */
export const metricFixture = (over: Partial<HubShelfMetric> = {}): HubShelfMetric => ({
  id: "m1",
  name: "Beds watered on time",
  unit: "%",
  direction: "up",
  how: "Beds watered by 9 am, from the watering log.",
  value: 40,
  measuredOn: "2027-01-04",
  ...over,
});

export const betFixture = (over: Partial<HubBet> = {}): HubBet => ({
  build: "a morning watering list",
  who: "garden volunteers",
  metricId: "m1",
  from: 40,
  to: 60,
  by: "2027-03-31",
  because: "volunteers say they forget which bed is theirs",
  becauseRefs: ["s1"],
  collect: "",
  ...over,
});

/** A bet on the number its own work moves: it promises none for the metric. */
export const directBetFixture = (over: Partial<HubDirectResult> = {}): HubBet =>
  betFixture({
    to: null,
    result: {
      what: "beds that nobody waters in a week",
      unit: "beds",
      better: "down",
      from: 6,
      to: 2,
      sourceRef: "s2",
      collect: "",
      ...over,
    },
  });

export const onePageFixture = (over: Partial<HubOnePage> = {}): HubOnePage => ({
  bet: betFixture(),
  objection: { text: "They could read the board.", answer: "The board is behind a locked gate." },
  effort: { size: "small", why: "One list and one message." },
  sees: ["A list of beds each morning", "A tick for each bed done"],
  check: {
    kind: "before_after",
    why: "There are too few volunteers for two groups.",
    how: "Compare four weeks before with four weeks after.",
  },
  critic: {
    model: "critic-model",
    believable: "Yes, small and direct.",
    objectionAnswered: "Yes, the gate is locked.",
    notBuilt: "Nothing like it exists.",
    checkable: "Yes, the log is daily.",
  },
  metric: metricFixture(),
  ...over,
});

export const prdFixture = (over: Partial<HubGeneratedDraft> = {}): HubGeneratedDraft =>
  ({
    id: "d1",
    title: "A morning watering list",
    summary: "",
    state: "with_owner",
    createdAt: "2027-01-05T06:00:00Z",
    waitingDecisionId: "dec1",
    canDecide: true,
    code: null,
    opportunityId: null,
    exploration: false,
    signalMix: null,
    prd: {
      summary: "Volunteers get a list.",
      problem: "Beds dry out in the first week of the month.",
      goal: "Every bed watered by nine.",
      openQuestions: "Do weekends count?",
    },
    claims: [{ section: "problem", text: "Six beds dried out", signalRefs: ["s2"] }],
    notMet: [],
    doubts: [{ check: "x", text: "Weekend volunteers may differ." }],
    miniPrd: {
      userStories: ["See my beds", "Tick a bed", "Swap a bed"],
      existing: ["A printed rota"],
      notIncluded: ["Automatic sprinklers"],
    },
    signals: [
      {
        ref: "s1",
        source: "notes",
        sourceRef: "note:1",
        seenAt: "2027-01-02T06:00:00Z",
        quote: null,
        note: { body: "I never know which bed is mine", authorName: "Asha" },
      },
      {
        ref: "s2",
        source: "analytics",
        sourceRef: "a:1",
        seenAt: "2027-01-03T06:00:00Z",
        quote: "6 of 10 beds missed a day",
        note: null,
      },
    ],
    questions: [],
    onePage: onePageFixture(),
    sentBackWith: null,
    ...over,
  }) as unknown as HubGeneratedDraft;

export const agentItem = (n = 1, over: Record<string, unknown> = {}): HubShelfItem =>
  ({
    kind: "agent",
    decisionId: `dec${n}`,
    draftId: `d${n}`,
    title: `Watering list ${n}`,
    summary: "",
    bet: betFixture(),
    metric: metricFixture(),
    effort: "small",
    check: "ab_test",
    since: "2027-01-05T06:00:00Z",
    sentBackWith: null,
    ...over,
  }) as HubShelfItem;

export const changeItem = (over: Record<string, unknown> = {}): HubShelfItem =>
  ({
    kind: "change",
    decisionId: "ch1",
    code: "OPP-0012",
    title: "A morning watering list",
    from: "Asha",
    since: "2027-01-07T06:00:00Z",
    why: "Half the beds are watered by staff.",
    changed: ["who", "goal", "size"],
    before: { bet: betFixture(), metric: metricFixture(), effort: "small" },
    bet: betFixture({ who: "garden staff", to: 50 }),
    metric: metricFixture(),
    effort: "large",
    check: "before_after",
    ...over,
  }) as HubShelfItem;

export const personItem: HubShelfItem = {
  kind: "person",
  decisionId: "dec9",
  ideaId: "idea9",
  title: "Lend tools for a week",
  summary: "Volunteers borrow tools instead of buying them.",
  from: "Ravi",
  since: "2027-01-06T06:00:00Z",
};

export const shelfFixture = (over: Partial<HubShelf> = {}): HubShelf => ({
  on: true,
  canDecide: true,
  places: 3,
  items: [agentItem(1), personItem],
  next: "writing",
  fellOut: [],
  ...over,
});

export const metricRow = (over: Partial<HubMetric> = {}): HubMetric => ({
  ...metricFixture(),
  goalId: null,
  goal: null,
  reading: null,
  readProblem: null,
  values: [
    { value: 40, measuredOn: "2027-01-04", byName: "Asha", auto: false },
    { value: 35, measuredOn: "2026-12-04", byName: null, auto: true },
  ],
  ...over,
});
