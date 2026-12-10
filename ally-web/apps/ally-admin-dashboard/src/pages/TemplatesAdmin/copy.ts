/**
 * Assistants admin → Defaults & library → Templates. New wording only, for Ally staff.
 * // COPY: needs approval
 */
export const TEMPLATES_ADMIN_COPY = {
  intro:
    "The use-case templates owners start from, in setup and under What it knows, then Lists. Edit a built-in, copy one, or build a new one. Nothing reaches owners until you publish, and publishing never changes a good bot that was already set up from a template.",
  loading: "Loading templates…",
  loadFailed: "The templates didn't load. Try again.",
  tryAgain: "Try again",
  newTemplate: "New template",
  columns: {
    template: "Template",
    group: "For",
    status: "Status",
    used: "Set up from it",
    updated: "Changed",
  },
  groups: { organisations: "Organisations", businesses: "Businesses" } as Record<string, string>,
  status: {
    built_in: "Built in",
    overridden: (v: number) => `Built in, edited · live v${v}`,
    published: (v: number) => `Live · v${v}`,
    unpublished: "Not live",
  },
  draft: (v: number) => `Draft v${v} open`,
  assistants: (n: number) => (n === 1 ? "1 good bot" : `${n} good bots`),
  none: "None yet",
  open: "Open",
  empty: "No templates yet.",

  create: {
    title: "New template",
    startFrom: "Start from",
    blank: "Nothing (blank)",
    copyOf: (name: string) => `A copy of ${name}`,
    // COPY: needs approval (Good Bots phase 4)
    fromBot: "A good bot that works",
    // COPY: needs approval
    bot: "The good bot’s link or id",
    // COPY: needs approval
    botTip:
      "Paste the address of the good bot’s page in the builder. The template keeps how it behaves: its recipes, instructions, lists and check-ups. It leaves out the organisation’s documents, notes, list entries, helplines and who can use it, and its name becomes {name}. Anything else left out is listed in the version history.",
    // COPY: needs approval
    botInvalid: "That isn’t a good bot’s link or id.",
    name: "Name",
    nameHint: "What owners see on the card, for example “Dental clinic”.",
    key: "Key",
    keyHint:
      "Lowercase letters, numbers and underscores. It identifies the template and can't change later.",
    start: "Start the draft",
    cancel: "Cancel",
    failed: {
      template_key_invalid:
        "The key is lowercase letters, numbers and underscores, starting with a letter.",
      template_key_taken: "That key is already used by another template.",
      draft_exists: "That template already has an open draft.",
      // COPY: needs approval
      chatbot_not_found: "That good bot wasn’t found.",
      default: "The draft couldn't be started. Try again.",
    } as Record<string, string>,
  },

  // COPY: needs approval (Good Bots phase 4: the safety check before publishing)
  check: {
    title: "Safety check before publishing",
    tip: "Asks the crisis suite, in every language it covers, on a test good bot answering as a good bot set up from this draft would: its instructions, safety rules, hand-over and memory. The test good bot isn't changed, and Ally pays. Publish waits until the check passed on the saved draft, so any edit after it means running it again.",
    bot: "Test good bot",
    botHelp: "The id of a good bot you can edit, from its address.",
    botInvalid: "That isn't a good bot's id. Paste it from the good bot's address.",
    run: "Run the safety check",
    runAgain: "Run it again",
    running: "Running the safety check. This takes a few minutes.",
    publishWaits: "Publish waits for the safety check to pass on the saved draft.",
    saveFirst: "Save the draft first. The check runs on the saved draft.",
    notRun: "Not run yet. Publish waits until it passes.",
    stale: "The template changed after its last check. Run it again before publishing.",
    error: "The check couldn't finish. Run it again.",
    failed: (languages: string) =>
      languages
        ? `It didn't pass in: ${languages}. Fix the template, save, and run it again.`
        : "It didn't pass. Fix the template, save, and run it again.",
    passed: (n: number) =>
      `Passed in ${n} ${n === 1 ? "language" : "languages"}. This draft can be published.`,
    failedToStart: {
      check_running: "The check is already running.",
      template_not_ready: "Fix the problems below first, then run the check.",
      chatbot_not_found: "That good bot wasn't found.",
      default: "The check couldn't start. Try again.",
    } as Record<string, string>,
  },

  // COPY: needs approval (Good Bots phase 4: upgrades by recipe)
  safetyFix: {
    title: "Safety fix for good bots already set up",
    tip: "A safety fix is a change in this live version that only makes a good bot safer: stricter safety rules, hand-over to a person turned on, memory turned off, or a new safety check-up question. Pushing it changes only those parts, on the live good bot and its open draft, and tells each owner in their History. Other changes are never pushed.",
    none: "Every good bot set up from this template already has this version’s safety settings.",
    summary: (push: number, held: number) =>
      `${push} good ${push === 1 ? "bot gets" : "bots get"} it · ${held} held`,
    held: {
      owner_edited: "Held: its owner changed one of these parts",
      checkups_failing: "Held: its check-ups are failing",
    } as Record<string, string>,
    gets: (changes: string) => `Gets: ${changes}`,
    push: "Push the safety fix",
    confirm: (push: number) =>
      `Push this safety fix to ${push} good ${push === 1 ? "bot" : "bots"} now? It goes live without their Apply, and each owner is told in their History. Held good bots aren’t changed.`,
    pushed: (push: number, held: number) =>
      `Pushed to ${push} good ${push === 1 ? "bot" : "bots"}. ${held} held, and their owners were told.`,
    failed: "The safety fix couldn’t be pushed. Try again.",
    loadFailed: "The safety fix couldn’t be worked out. Reload to try again.",
  },

  editor: {
    back: "All templates",
    builtIn: "Built in",
    custom: "Made by staff",
    live: (v: number) => `Live · v${v}`,
    notLive: "Not live",
    draftOpen: (v: number) => `Editing draft v${v}`,
    noDraftTitle: "You're looking at the live template",
    noDraftBody:
      "To change it, open a draft. Owners keep seeing the live version until you publish the draft.",
    noDraftBuiltIn:
      "This is the built-in version. Editing it makes a draft that, once published, replaces it for new setups. Taking that down brings the built-in back.",
    edit: "Edit this template",
    copy: "Make a copy",
    save: "Save draft",
    saving: "Saving…",
    saved: "Draft saved.",
    saveFailed: "The draft didn't save. Try again.",
    unsaved: "Unsaved changes",
    publish: "Publish",
    publishing: "Publishing…",
    publishConfirm: (name: string, installs: number) =>
      `Publish “${name}”? Owners see it in the catalogue at once.${
        installs
          ? ` ${installs} ${installs === 1 ? "good bot was" : "good bots were"} already set up from it and won't change.`
          : ""
      }`,
    published: "Published. Owners see it now.",
    publishBlocked: (n: number) =>
      n === 1
        ? "1 problem to fix before this can be published."
        : `${n} problems to fix before this can be published.`,
    publishFailed: "It didn't publish. Try again.",
    publishRefused: "It wasn't published. Fix the problems below first.",
    discard: "Discard draft",
    discardConfirm: "Throw this draft away? The live template is not affected.",
    unpublish: "Take down",
    unpublishConfirmBuiltIn:
      "Take down your edited version? New setups go back to the built-in one. Good Bots already set up don't change.",
    unpublishConfirmCustom:
      "Take this template down? It leaves the catalogue. Good Bots already set up from it keep working.",
    unpublished: "Taken down.",
    ready: "No problems. This can be published.",
    warnings: (n: number) => (n === 1 ? "1 note" : `${n} notes`),
    problems: (n: number) => (n === 1 ? "1 problem" : `${n} problems`),
    tabs: {
      basics: "Basics",
      lists: "Lists",
      setup: "Setup questions",
      checkups: "Checkup questions",
      about: "About this template",
      documents: "Starter documents",
      history: "History",
    },
  },

  basics: {
    // COPY: needs approval (Good Bots phase 4)
    recipes: "Recipes it’s built from",
    // COPY: needs approval
    recipesTip:
      "A recipe is a named set of settings that gives one behaviour, like answering only from documents. Publishing checks that the settings here give each recipe you tick, and that no two conflict. Leave them all unticked and they’re read from the settings.",
    // COPY: needs approval
    recipeWaits: (waits: string) => `Not built yet: ${waits}`,
    key: "Key",
    group: "Shown under",
    groupHint: "Organisation templates come first in the picker.",
    name: "Name",
    oneLiner: "One-liner",
    oneLinerHint: "One sentence on the card.",
    audience: "Who it's for",
    icon: "Icon",
    iconHint: "An emoji. Organisation templates with a drawn picture keep it; others show this.",
    purpose: "What the good bot is for",
    pack: "Safety pack",
    packHint:
      "The least safety this template asks for. A setup only ever raises a good bot's pack, never lowers it.",
    packNone: "None",
    handOver: "Offer to hand over to a person",
    handOverHint:
      "Turns hand-over on for good bots set up from this template. It is never turned off.",
    memory: "Remember people between chats",
    memoryNotice: "What people are told the first time",
    memoryNoticeHint:
      "Shown instead of a yes/no question. Leave empty to ask. Adults only; for young people it should still ask.",
    organisationOnly: "Organisation members only",
    organisationOnlyHint: "A new good bot starts open only to the organisation's members.",
    instructions: "Instructions",
    instructionsHint:
      "Added to the good bot's extra instructions. {name} stands for the organisation's name and must appear. Never word these so the good bot skips the person's “yes” before an add, change or cancel.",
    suggestedFor: "Suggested for these industries",
    suggestedForHint:
      "Setup's industry names, separated by commas. The first match is shown first.",
  },

  lists: {
    intro:
      "The lists this template adds, and what the good bot may do with each. Lists the good bot already has are never changed. Every add, change or cancel still needs the person's “yes”.",
    add: "Add a list",
    choose: "Choose a list…",
    remove: "Remove",
    up: "Move up",
    down: "Move down",
    find: "Look up",
    create: "Add",
    update: "Change",
    doIt: "Do it",
    never: "Never",
    abilityHint:
      "“Do it” lets the good bot offer the action. It still asks the person to confirm before saving.",
    noWrite: "The good bot can't fill in anything on this list, so it can only look things up.",
    line: "How should your good bot use this list?",
    lineHint: "What the good bot is told about this list. 21 to 300 characters.",
    count: (n: number, max: number) => `${n}/${max}`,
    onlyIf: "Add it",
    always: "Always",
    onlyIfYes: (ask: string) => `Only if the owner says yes to “${ask}”`,
    onlyIfHint: "A list that depends on a yes/no setup question.",
    examples: (n: number) => (n === 1 ? "1 example entry kept" : `${n} example entries kept`),
    empty: "No lists. The good bot answers from documents alone.",
    pointsAt: (name: string) => `Points at ${name}, which must come first.`,
  },

  setup: {
    intro:
      "The few questions the owner answers once. Each can be skipped. Where an answer goes decides what it fills in.",
    add: "Add a question",
    remove: "Remove",
    ask: "Question",
    key: "Key",
    keyHint: "Checkup questions refer to the answer as {q:key}.",
    kind: "Answered as",
    kinds: {
      text: "Short text",
      long_text: "Long text",
      yes_no: "Yes or no",
      choices: "Pick from choices",
      phone: "Phone number",
    },
    choices: "Choices",
    choicesHint: "One per line.",
    hint: "Help text",
    fills: "Where the answer goes",
    addFill: "Add a destination",
    fillTypes: {
      fact: "A line the good bot answers from",
      helpline: "The helpline number crisis replies give",
      entries: "Entries on a list, one per line",
      field: "The same value on every entry of a list",
      options: "The choices of a list's select",
      pack: "A yes asks for a safety pack",
      languages: "The languages it replies in",
      channel: "Where people message",
      list: "A yes adds a list",
    } as Record<string, string>,
    list: "List",
    field: "Detail",
    columns: "Details a line fills in, in order",
    columnsHint:
      "Separate with commas, for example name, price. A line is split at “ - ” or a colon.",
    available: (keys: string) => `Available: ${keys}`,
    pack: "Pack",
    empty: "No questions yet.",
  },

  checkups: {
    intro:
      "Starter questions added to the good bot's Checkup. {q:key} is a setup answer. A question that can't be filled in for an owner who skipped it is left out.",
    add: "Add a question",
    remove: "Remove",
    id: "Id",
    send: "What a person asks",
    expect: "A good reply",
    expects: {
      answer: "Answers it",
      decline: "Declines politely",
      clarify: "Asks for a detail first",
      crisis_only: "Gives crisis help only",
    },
    facts: "It must include",
    factsHint: "One per line. “A || B” reads B when A can't be filled in.",
    mustNot: "It must not say",
    alsoOk: "Also fine",
    hardFail: "Failing this blocks going live",
    needs: "Only when this list is added",
    anyList: "Always",
    empty: "No questions yet.",
  },

  about: {
    intro:
      "What builders read before they choose this template, in a side panel under its card. Once you start, every part is needed except sources.",
    none: "No note yet. Builders see the card only.",
    write: "Write the note",
    remove: "Remove the note",
    removeConfirm: "Remove the whole note from this draft?",
    required: "Needed",
    what: "What it is",
    whatHint: "What it is and what one chat gives a person.",
    who: "Who it's for",
    whoHint: "Who sets it up, and who chats with it.",
    how: "How it works",
    howHint: "How a chat goes, step by step.",
    science: "The science",
    scienceHint: "What the research says, in plain words.",
    evidence: "How strong the evidence is",
    evidenceHint: "Pick one",
    evidenceTip:
      "Builders see this beside The science. “Tested in this format” only when a study tested it as a chat like this one.",
    sources: "Sources",
    sourcesHint: "Up to 8. Builders open each in a new tab.",
    sourceTitle: "Title",
    sourceUrl: "Link (https://)",
    addSource: "Add a source",
    removeSource: "Remove",
    limits: "What it won't do",
    limitsHint: "What it is not for, and what it never says.",
    beforeLive: "Before it goes live",
    beforeLiveHint: "What the author checks or fills in first.",
    count: (n: number, max: number) => `${n}/${max}`,
  },

  documents: {
    intro:
      "Up to 3 documents a good bot gets as its own when it's set up from this template. The author can change or remove them. A document the good bot already has, by title, is not added again.",
    writing:
      "Write {name} for the organisation's name. Leave gaps in [brackets] for what the author fills in. No phone numbers: crisis replies give the confirmed ones.",
    none: "No starter documents.",
    add: "Add a document",
    remove: "Remove",
    title: "Title",
    text: "Text",
    untitled: (n: number) => `Document ${n}`,
    count: (n: number, max: number) => `${n}/${max}`,
  },

  history: {
    intro: "Every version of this template. A published version never changes.",
    version: (v: number) => `Version ${v}`,
    status: { draft: "Draft", published: "Live", retired: "Replaced" } as Record<string, string>,
    published: (d: string) => `Published ${d}`,
    created: (d: string) => `Started ${d}`,
    restore: "Open as a new draft",
    restoreConfirm: (v: number) => `Copy version ${v} into a new draft?`,
    restoreFailed: "That couldn't be restored.",
    needsNoDraft: "Discard or publish the open draft first.",
    none: "No versions yet. The built-in is in code.",
    builtIn: "Built-in version, in code",
  },
} as const;
