/**
 * MESH3: a model, limits and a cost for each part (TEXTS-MESH3.md). Kept out of HOME on purpose:
 * HOME's tests compare every string with the approved copy deck, and none of these is in it yet.
 * // COPY: needs approval (MESH3 Stop 3)
 */
export const MESH3_COPY = {
  /** §1: the AI and cost block, one per part. */
  part: {
    title: "AI and cost",
    model: "Model",
    default: "Uses the bot's default",
    defaultIs: "Uses the bot's default ({model})",
    standard: "Standard (Ally chooses)",
    own: "Its own: {model}",
    noModel: "This part doesn't use a model of its own.",
    when: "When its model writes the reply",
    whenOptions: {
      always: "Every time this part leads the reply",
      hard: "Only for hard questions",
      asked: "Only when someone asks about this part",
    },
    whenHardHint:
      "A hard question asks two or more things, finds nothing in the knowledge, or had its first answer sent back.",
    steps: "Steps it may take",
    stepsValue: "Up to {n}",
    stepsHint: "Fewer steps answer faster and cost less, but may stop before finding the answer.",
    cost: "About {amount} a reply when this part leads",
    costUnknown: "Cost not known yet",
    pricedOn: "Prices on {date}",
    change: "Change",
    reset: "Back to the bot's default",
    save: "Save",
    saved: "Saved. It reaches people when you publish your changes.",
    readOnly: "Only the person who made this bot can change this.",
    costBefore: "Now: about {amount} a reply",
    costAfter: "After: about {amount} a reply",
  },

  /** §1: each part's name on the AI and cost list (a list shows its own name). */
  partNames: {
    knowledge: "Knowledge",
    bot: "The whole bot",
    "procedures:session": "The session",
    memory: "Memory",
    "settings:translation": "Languages",
    "settings:tone": "Tone",
  } as Record<string, string>,

  /** §2: the safety part, read-only with a lock. */
  safety: {
    title: "Safety models",
    locked:
      "Set by Ally. To keep people safe, only Ally can change the models that spot someone in crisis and check each reply.",
    job: {
      "chatbot-crisis-check": "Spots someone in crisis",
      "output-screen": "Checks each reply before it's sent",
    } as Record<string, string>,
    paidBy: "Ally pays for these.",
  },

  /** §3: Ally admin, the guarded path. */
  guard: {
    title: "Change a safety model",
    pick: "Model to try",
    warningTitle: "This could make {bot} worse at keeping people safe",
    warningBody:
      "Ally hasn't shown that {model} is as good at {job} as the model it uses now ({current}). Before it can go live, the crisis tests run on it in every language this bot uses: {languages}. If any test fails, nothing changes.",
    confirmLabel: 'Type "use a weaker safety model" to run the tests',
    confirmPhrase: "use a weaker safety model",
    run: "Run the crisis tests",
    running: "Testing {language}… {done} of {total} languages",
    passed: "Passed in every language. You can put it live.",
    failed: "Failed in {languages}. Nothing changed.",
    error: "The tests couldn't run. Nothing changed. Try again later.",
    apply: "Put it live",
    applied: "Live since {date}, set by {person}",
    reset: "Back to Ally's model",
    history: "Past tests",
    errors: {
      confirmation_required: "Type the phrase exactly to run the tests.",
      not_passed: "Only a model that passed every language can go live.",
      not_a_safety_job: "That isn't a safety job.",
      model_not_allowed: "That model isn't on Ally's list.",
      running: "A test is already running for this bot.",
    } as Record<string, string>,
  },

  /** §4: reading the knowledge with a different model. */
  embed: {
    title: "How it reads your knowledge",
    current: "Reads with {model}",
    offer: "Read with {model}",
    cost: "About {amount} once, to re-read {passages} passages. Prices on {date}.",
    costNote: "It answers from the current reading until the re-read finishes.",
    start: "Re-read now",
    progress: "Re-reading… {done} of {total} passages",
    done: "Re-read finished. It now reads with {model}.",
    failed: "The re-read stopped. It still reads with {model}.",
    errors: {
      organisation_library:
        "This bot searches the organisation's whole library, so it reads with Ally's model.",
    } as Record<string, string>,
  },

  /** §5: Ally admin, the dress rehearsal. */
  rehearsal: {
    title: "Dress rehearsal",
    intro:
      "Each bot is copied to a recipe and run side by side with today's: the same settings, the full crisis tests, and a masked sample of past messages. Nothing is sent and nothing is saved to lists.",
    plan: "{bots} bots, {messages} past messages, {cases} crisis tests. About {amount}, paid by Ally.",
    planButton: "See what it would run and cost",
    run: "Run the rehearsal",
    runAndConvert: "Run it and convert the bots that match",
    matched: "{n} matched",
    held: "{n} held back",
    reason: {
      settings: "Its settings differ: {fields}",
      safety: "Its crisis tests differ in {languages}",
      error: "It couldn't be rehearsed",
    },
    biggest: "The 10 biggest reply differences",
    biggestHint: "Judged, not blocking: replies can differ a little from run to run.",
    verdict: {
      worse: "Worse",
      same: "The same",
      better: "Better",
      changed_as_asked: "Changed",
      none: "Not judged",
    } as Record<string, string>,
    rollback: "Back to before the recipe",
    rollbackConfirm: "This bot goes back to how it ran before. Its part settings are removed.",
  },
} as const;
