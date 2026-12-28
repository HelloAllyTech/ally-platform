/**
 * The interview's words (book plan P5). Where a line comes from the P0 design-sprint copy it says
 * so (`plans/assistant-book/design-sprint/state-copy.md`, "SC §n"); where it comes from a story it
 * names the story. Lines with neither are marked `// COPY: needs approval`. All of it is
 * provisional until the real-author sessions (story G7) have been run and read.
 */
const n = (count: number, one: string, many: string) => (count === 1 ? one : many);

export const IV = {
  // SC §1
  start: {
    heading: "Create a good bot",
    templateTitle: "Start from a template",
    templateBody: "Pick a ready-made good bot and make it yours.",
    scratchTitle: "Start from scratch",
    scratchBody: "Answer a few questions and we'll set it up with you.",
    // Good Bots plan, phase 3 ("Set up with forms opens the form pane")
    formsTitle: "Set up with forms",
    // COPY: needs approval
    formsBody: "Fill in each part yourself. The copilot is beside you if you want it.",
    // COPY: needs approval (the busy state of a start card)
    starting: "Starting…",
    // COPY: needs approval (a start that failed: the reason, then one step)
    startFailed: "We couldn't start the interview. Try again in a moment.",
    // COPY: needs approval
    backToChoices: "Back to the two choices",
  },
  // COPY: needs approval (build in minutes, 25 Dec): a new bot opens in the builder.
  open: {
    preview: "Preview",
    previewSub: "the bot, as people meet it",
    previewEmpty: "Your good bot appears here as soon as you pick a start.",
    copilot: "Copilot",
    copilotSub: "sets it up with you",
    ask: "Let’s make your good bot. What should it do?",
    hint: "Pick one to start. You can change everything later.",
    all: "See all templates",
    blank: "Start blank",
    forms: "or set it up with forms",
  },
  // COPY: needs approval (TE1 UI) — the one progress line: "Step 2 of 5 · Who it serves"
  step: (position: number, total: number, label: string) =>
    `Step ${position} of ${total} · ${label}`,
  // COPY: needs approval (TE1 UI) — the progress line after the essentials
  deeperStep: (stage: string, label: string) => `${stage} · ${label}`,
  // COPY: needs approval (TE1 UI) — said once, under the steps, while the form is locked
  afterEssentials: "Then you'll see your bot and can try it.",
  // COPY: needs approval (TE1 UI) — the progress bar's accessible name
  progressLabel: (done: number, total: number) => `${done} of ${total} essentials done`,
  // COPY: needs approval (TE1 UI) — the answer's main button
  next: "Next",
  // COPY: needs approval (TE1 UI) — opens the copilot box in place of the answer box
  askCopilot: "Ask the copilot instead",
  // COPY: needs approval (TE1 UI) — closes it again
  answerHere: "Answer here instead",
  // SC §2
  stage: (stage: string, position: number, total: number, isEssentials: boolean) =>
    isEssentials ? `${stage} ${position} of ${total} · then: Going deeper` : `${stage}`,
  // Story B3: the position read before each question (spike Q3, "Question 3 of 5: …").
  announcePosition: (stage: string, position: number, total: number) =>
    `${stage}, question ${position} of ${total}: `,
  filledEmpty: "Your answers will fill in your good bot's setup as you go.",
  filledLabel: "Filled so far:",
  // COPY: needs approval (accessible name of the strip and of each item's change button)
  filledRegion: "What your answers have set",
  change: (label: string) => `Change: ${label}`,
  // COPY: needs approval
  changeShort: "Change",
  // SC §2
  somethingElse: "Something else…",
  suggest: "Suggest a few",
  skip: "Skip for now",
  skipHint: "Adds this to your to-do list",
  // Story B3 / the "you decide" reply in SC §2; the button itself:
  // COPY: needs approval
  youDecide: "You decide",
  // COPY: needs approval (on an essential: "I don't know yet" asks for suggestions, the form waits)
  dontKnow: "I don't know yet",
  // COPY: needs approval (the knowledge essential's "add later", story B3)
  addLater: "Add later",
  finish: "Finish for now",
  finishSummary: (set: string[], left: string[]) =>
    `Here's what's set: ${set.join(", ") || "nothing yet"}. Still to add: ${
      left.join(", ") || "nothing"
    }. You can come back to these any time.`,
  resume: "Resume interview",
  thinkingSr: "Copilot is writing",
  thinkingSlow: "Still thinking…",
  // SC §3
  locked: (left: number) => `The form opens once the 5 essentials are in. ${left} to go.`,
  ready: "Your good bot is ready to try.",
  tryNow: "Try it now",
  keepGoing: "Keep going",
  readyPhone: "Your good bot is ready. Try it here, or open this on a laptop to fine-tune it.",
  todo: (count: number) => `${count} ${n(count, "thing", "things")} left to add`,
  // SC §6
  aiDown:
    "The copilot isn't responding right now. Your answers are saved. You can carry on in the form, and the copilot will pick up when it's back.",
  aiDownBanner:
    "The copilot is unavailable, so you're working in the form. Nothing you've entered is lost.",
  creditsOut:
    "You've used all your credits, so the copilot can't reply. Your answers are saved and the form is open.",
  openForm: "Open the form",
  tryAgain: "Try the copilot again",
  notSent: "Not sent. Try again.",
  // COPY: needs approval (the composer under the card; the card has its own answer box)
  composerLabel: "Or tell the copilot something",
  // COPY: needs approval (the first message of a "make it yours" start, story A3)
  makeItYours: "Let's make it mine.",
  // COPY: needs approval (resuming a scratch interview whose last turn asked nothing)
  carryOn: "Let's carry on.",
  // COPY: needs approval (the interview page's region name)
  region: "Good bot interview",
  // COPY: needs approval (shown while the first question loads, story A2)
  loading: "Getting your first question…",
  // COPY: needs approval (a reply with no question in it: the next step)
  continueButton: "Continue",
  // COPY: needs approval (TE1 UI: Approve or No on the first draft card didn't go through)
  cardFailed: "That didn't go through. Try again.",
  knowledge: {
    // COPY: needs approval (the knowledge essential's three ways, story K2)
    heading: "Add something it knows",
    file: "Upload a document",
    site: "Add a website",
    siteLabel: "Website address",
    sitePlaceholder: "yourcharity.org",
    siteAdd: "Read this site",
    text: "Paste some text",
    textLabel: "Text it should know",
    textAdd: "Add this text",
    // COPY: needs approval
    textTitle: "Pasted text",
    // COPY: needs approval
    adding: "Adding…",
    // SC §6 (file too big uses the server's own words)
    failed: "Couldn't save. Check your connection, then try again. Your text is still here.",
  },
  // SC §4 (story B10)
  firstWin: {
    card: (title: string) => `I've read your ${title}. Try asking it something.`,
    cost: "Each question uses a little credit.",
    // COPY: TEXTS-FX21 E1, needs approval (TA-15: the count is passages, not pages)
    stillReading: (ready: number, total: number) =>
      `Still reading: ${ready} of ${total} passages. These questions use what's ready.`,
    wrong: "That's not right",
    wrongToCopilot:
      "Thanks. What should it have said? I can change the passage it used, add the missing fact, or add a rule.",
    skip: "Skip",
    // COPY: needs approval (button that writes the three questions; says before it spends)
    getQuestions: "Show me three questions",
    // COPY: needs approval
    writing: "Reading your document for questions…",
    // COPY: needs approval (no questions could be written: still let them ask)
    none: "I couldn't pick questions from it yet. Ask your own question instead.",
    // COPY: needs approval
    ownLabel: "Your own question",
    ask: "Ask",
    // COPY: needs approval (the answer panel)
    answerHeading: "Your good bot's answer",
    asking: "Asking your good bot…",
    // COPY: needs approval
    from: "From",
    // COPY: needs approval
    noSource: "It didn't point to a passage for this answer.",
    // SC §3 "Preview, no knowledge…" is for the preview; this is the waiting state here:
    // COPY: needs approval
    waiting:
      "Your document is still being read. The questions appear when the first part is ready.",
    // COPY: needs approval (the answer failed)
    answerFailed: "That question didn't get an answer. Try it again.",
  },
} as const;
