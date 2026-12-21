/**
 * MESH4: the copilot's model, cost and test cards, and the AI and cost block's Undo. Ids match
 * `docs/agents-v2/TEXTS-MESH4.md`. COPY: needs approval (MESH4 Stop 2). Kept out of HOME, as
 * MESH3's copy is: HOME's tests compare every string with HOME's own deck.
 */
export const MESH4_COPY = {
  options: {
    title: "Model options for {part}", // M-O1
    titleBot: "Model options for the whole bot", // M-O2
    now: "Now", // M-O3
    perReplyAndMonth: "{perReply} a reply · {perMonth} a month", // M-O4
    perReply: "{perReply} a reply", // M-O5
    basis: "Based on {n} replies in the last 30 days. Prices from {date}.", // M-O6
    tooFew: "Too few replies in the last 30 days to work out a month.", // M-O7
    bench: "Test bench: passed {score} of answer questions ({date})", // M-O8
    noBench: "No test-bench score yet", // M-O9
    unpriced: "No price for this model yet.", // M-O10
    notRouted: "Ally doesn't send this part's calls through model routing yet.", // M-O11
    tryIt: "Try it on past chats", // M-O12
  },
  costs: {
    title: "What it cost this month", // M-C2
    period: "{start} to {today}", // M-C3
    grouped: "Answering: knowledge, instructions, lists and sessions together", // M-C4
    biggest: "Biggest cost: {group}", // M-C5
    nothing: "Nothing spent yet this month.", // M-C6
    byPart: "By part", // M-C7
    byJob: "By job", // M-C8
  },
  preview: {
    title: "Cost before and after", // M-P1
    before: "Before", // M-P2
    after: "After", // M-P3
    sameModel: "Same model, new limits", // M-P4
    steps: "Up to {n} steps", // M-P5
    when: {
      always: "Its own model: always",
      hard: "Its own model: only for hard questions",
      asked: "Its own model: only when asked",
    } as Record<string, string>, // M-P6
  },
  test: {
    title: "Test on past chats", // M-T1
    compareTitle: "{a} and {b}, head to head", // M-T2
    sample: "Chats from the last 30 days, with personal details hidden. Nothing is sent or saved.", // M-T3
    plan: "This test uses {n} past chats and costs about {cost}, from this bot's credits.", // M-T4
    run: "Run it", // M-T5
    running: "Running on {n} chats…", // M-T6
    now: "Now", // M-T7
    withChange: "With the change", // M-T8
    verdict: {
      worse: "Some replies got worse.", // M-T9
      mixed: "Some replies got better and some got worse.", // M-T10
      better: "Better or the same on every chat.", // M-T11
      same: "No difference on these chats.", // M-T12
      none: "The replies couldn't be rated this time.", // M-T13
    } as Record<string, string>,
    counts: "{better} better · {same} the same · {worse} worse · {notRated} not rated", // M-T14
    spent: "Spent {cost} on the replies (from the call log, {date}).", // M-T15
    noChats: "No past chats to test on yet. The test-bench questions can be run instead.", // M-T16
    tooCostly: "This test would cost about {cost}, more than $1. Try fewer chats.", // M-T17
    failed: "The test stopped and nothing changed. Try again.", // M-T18
    question: "Question", // M-T19
  },
  header: {
    undo: "Undo to last published", // M-H1
    undone: "Back to the published settings. Publish to finish.", // M-H2
    nothing: "Already the same as what's published.", // M-H3
  },
  creatorOnly: "Only the person who created this good bot sees and changes its AI and costs.", // M-A1
} as const;
