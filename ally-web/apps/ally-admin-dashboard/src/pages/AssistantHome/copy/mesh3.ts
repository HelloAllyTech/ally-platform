/**
 * MESH3: a model, limits and a cost for each part (TEXTS-MESH3.md). Kept out of HOME on purpose:
 * HOME's tests compare every string with HOME's own copy deck. Approved 16 Dec 2026 (MESH3 Stop 3).
 */
export const MESH3_COPY = {
  /** §1: the AI and cost block, one per part. */
  part: {
    title: "AI and cost",
    model: "Model",
    default: "Uses the bot's default",
    defaultIs: "Uses the bot's default ({model})",
    /** MESH3-FX D (TEXTS §7): a part that falls through to Ally's model for its job. */
    allyIs: "Ally's choice ({model})",
    /** MESH3-FX D (TEXTS §7): why its model can't be chosen now. */
    pickReason: {
      router_off: "Models can change once Ally turns on model routing.",
      not_routed: "This part doesn't go through model routing yet.",
      unpriced: "No price yet, so it can't be chosen.",
    } as Record<string, string>,
    /**
     * FX17 D5 (the brief's default decision): a model chosen while routing is off is saved and
     * waits. Approved by Shehbaz 17 Dec (TEXTS-FX17 D1).
     */
    waitsForRouting: "Takes effect when model routing is on.",
    /** MESH3-FX A/D: the block couldn't be read while its switch is on. */
    loadFailed: "Something went wrong on our side. Please try again.",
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
    // MESH5: a helper's own model row (H-3 to H-6).
    "helpers:fact_check": "Fact-checker",
    "helpers:translate": "Translator",
    "helpers:tone": "Tone polisher",
    "helpers:summarise": "Summariser",
  } as Record<string, string>,

  /** §2: the safety part, read-only with a lock. */
  safety: {
    title: "Safety models",
    locked:
      "Set by Ally. To keep people safe, only Ally can change the models that spot someone in crisis and check each reply.",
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
    /** MESH3-FX C (TEXTS-MESH3 §7, proposed). */
    notOverridable: "Ally can't change this safety model yet.",
    /**
     * FX17 D6 (CL-9): this screen is Ally staff's, so it names what to do, not "only Ally".
     * Approved by Shehbaz 17 Dec (TEXTS-FX17 D2, D3).
     */
    staffLede:
      "The models that spot someone in crisis and check each reply on this bot. To change one, pick a model: the crisis tests run in every language the bot uses, and nothing changes unless they all pass.",
    staffRouterOff: "Turn the router on in Models & routing to change this.",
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
    // S-168 (MESH3-FX B5, TEXTS-MESH3 approved): the button under a stopped re-read, and why it
    // stopped. `lease_expired` (its worker stopped) and `interrupted` read the same.
    retry: "Try again",
    reasons: {
      documents_failed: "Some documents couldn't be read.",
      lease_expired: "It was interrupted before it finished.",
      interrupted: "It was interrupted before it finished.",
      error: "Something went wrong on our side.",
    } as Record<string, string>,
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
    // MESH3-FX E (TEXTS §7): plurals from the counts ("1 bot", "0 past messages").
    plan: "{bots}, {messages}, {crisis}. About {amount}, paid by Ally.",
    count: {
      bots: { one: "{n} bot", other: "{n} bots" },
      messages: { one: "{n} past message", other: "{n} past messages" },
      crisis: { one: "{n} crisis test", other: "{n} crisis tests" },
    },
    crisisTests: "Crisis tests: {passed} of {run} passed",
    replies: "Replies compared: {compared}. Skipped: {skipped}",
    cost: "It cost {amount}",
    costUnknown: "Cost not known yet",
    planButton: "See what it would run and cost",
    run: "Run the rehearsal",
    // FX17 A (T17-1): conversion is its own step on a finished report, behind the bulk dialog.
    // TEXTS-FX17 §A, approved by Shehbaz 17 Dec.
    convert: { one: "Convert the bot that matched", other: "Convert the {n} bots that matched" },
    convertTitle: "Convert the bots that matched?",
    convertWhat:
      "Each bot's settings move into a recipe that runs exactly as it does today. You can take any of them back with Back to before the recipe.",
    convertDone: "Converted {n}. Left as they were: {skipped} (changed since the rehearsal).",
    convertMoved: "These bots changed since the rehearsal. Run it again first.",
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
