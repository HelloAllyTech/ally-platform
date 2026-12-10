import { BUILDER_HOME } from "../BuilderHome/copy";

/**
 * Every string onboarding shows, from `docs/agents-v2/ONBOARDING-COPY.md`, word for word
 * (`copy.test.ts` holds each one to the deck). Kept beside the page rather than in `@constants`,
 * which tests mock wholesale.
 */
export const COPY = {
  start: {
    title: "Build a good bot that knows your business",
    subtitle:
      "Choose how you'd like to start. We'll ask a few questions and have a tested good bot ready to share in about 5 minutes.",
    methodsLabel: "How would you like to start?",
    methods: {
      website: { title: "Your website", hint: "We read your pages and learn what you offer." },
      documents: {
        title: "Your documents",
        hint: "Upload a brochure, price list or FAQ.",
      },
      describe: {
        title: "Describe your business",
        hint: "Write a few sentences in your own words.",
      },
      interview: {
        title: "Interview me",
        hint: "Answer a few questions and we'll build it from that.",
      },
      template: {
        title: "Start from a template",
        hint: "Pick what your good bot is for. We set up the rest.",
      },
    },
    websiteSubtitle: "Share your website. We'll read it and learn what you offer.",
    documentsTitle: "Upload your documents",
    documentsSubtitle: "A brochure, price list or FAQ is a good place to start.",
    documentsStart: "Start with these documents",
    documentsRemove: "Remove {name}",
    interviewTitle: "Let us interview you",
    interviewSubtitle:
      "We'll ask about your business one question at a time. Answer in your own words, and skip anything you'd rather not share.",
    interviewButton: "Start the interview",
    interviewAnswer: "Your answer",
    interviewAnswerPlaceholder: "Type your answer here",
    interviewSend: "Send",
    interviewDone: "That's everything",
    placeholder: "yourbusiness.com",
    primary: "Start with my website",
    footnote: "We only read the pages you point us to. Nothing is published until you choose to.",
    describePrompt:
      "Tell me what your business does, who you help, and what people usually ask you. A few sentences is plenty.",
    describePlaceholder:
      "What does your business do, who do you help, and what do people usually ask?",
    describeButton: "Continue",
    uploadButton: "Choose files",
    uploadLimits: "PDFs, Word documents and text files, up to 10 at a time, 50 MB each.",
  },
  header: "Set up your good bot",
  back: "Back",
  tabs: { chat: "Chat", canvas: "Your good bot" },
  reading: {
    title: "Reading your website",
    status: "Reading {domain}…",
    progress: "Read {n} of up to 50 pages",
    done: "Read {n} pages in {seconds} seconds",
    takingLong: "Still reading. Large sites can take up to 2 minutes.",
    brand: "Found your logo and brand colour",
    documentsTitle: "Reading your documents",
    documentsStatus: "Reading your documents…",
    documentsHint:
      "This usually takes under a minute. We'll show what we learned as soon as it's done.",
    notRead: "We couldn't read these pages",
    notReadHint:
      "They showed an error or a security check instead of their content, so we kept nothing from them.",
  },
  learned: {
    title: "What we learned",
    subtitle: "Every detail links to where we found it. Edit anything.",
    sections: {
      about: "About",
      services: "Services and prices",
      hours: "Hours",
      team: "Team",
      location: "Location and contact",
      policies: "Policies",
      faqs: "Common questions",
      brand: "Brand",
    },
    empty: "Not found on your website",
    edit: "Edit",
    remove: "Remove",
    viewSource: "View source",
    confirm: "Looks right",
    save: "Save",
    cancel: "Cancel",
    fromYou: "From you",
    /** When the website gave nothing (chunk 20a-2): why, and the ways on. */
    nothing: {
      title: "We couldn't find much on {domain}",
      titleNoSite: "We couldn't find much yet",
      why: {
        unreachable:
          "We couldn't reach the site. The address may be wrong, or the site may be down.",
        blocked: "The site asks automated readers not to visit, so we've respected that.",
        turned_away:
          "The site showed our reader an error or a security check instead of its pages.",
        script_heavy: "The site loads its content with scripts, so we couldn't read it.",
        little_found: "The pages we read didn't say much about your business.",
      },
      choose: "How would you like to fill this in?",
      describe: "Describe your business",
      describeHint: "A few sentences is plenty",
      upload: "Upload documents",
      uploadHint: "A brochure, price list or FAQ",
      otherSite: "Try a different website",
      otherSiteHint: "Start again with another address",
      skip: "Skip, I'll answer questions",
      skipHint: "We'll ask a few quick questions instead",
      read: "Read this",
      backToChoices: "Choose another way",
      reading: "Reading what you sent…",
      stillNothing:
        "We still couldn't find any details in that. Try another way, or skip and answer a few questions.",
    },
  },
  safety: {
    title: "{Pack name} is on",
    body: "These rules are always on for {industry}. You can add your own, but these can't be turned off.",
    link: "See what this covers",
    always: "Always",
    never: "Never",
    atRisk: "If someone may be at risk",
  },
  gaps: {
    left: "{n} quick questions left",
    leftOne: "1 quick question left",
    chips: ["Add it now", "Skip for now", "We don't offer this"],
    languages: ["English", "Hindi", "Marathi", "Tamil", "Other"],
    answerPlaceholder: "Type your answer",
    ok: "OK",
  },
  /** Make it yours (copy §16, chunk 20d). */
  make: {
    title: "Make it yours",
    subtitle: "You can change all of this later.",
    name: "Name",
    images: "Logo and cover image",
    colour: "Colour",
    colourHint: "first one is from your logo",
    tone: "Tone",
    opening: "Opening line",
    logoFromSite: "From your website",
    logoInitials: "Initials will show instead",
    upload: "Upload",
    remove: "Remove",
    coverEmpty: "Add a cover image",
    change: "Change",
    imageHint: "PNG, JPG or WebP, up to 5 MB. The cover shows at the top of your page.",
    tones: { warm: "Warm", balanced: "Balanced", formal: "Formal" },
    previewStatus: "Usually replies in seconds",
    continue: "Continue",
    checkup: "Run the checkup",
  },
  /** The checkup (copy §9, §17 and §24, chunk 20a-2), in onboarding and on the home. */
  checkup: {
    eyebrow: "Checkup",
    running: "Asking question {n} of {total}…",
    titleGaps: "{passed} of {total} answered well. {gaps} need your input.",
    titleClear: "{passed} of {total} answered well, each with its source",
    tiles: { accuracy: "Accuracy", safety: "Safety", sources: "With sources" },
    // Q4 H3: a row that needs a fix opens to show why; safety questions are marked.
    safetyTag: "Safety question",
    itsAnswer: "Its answer:",
    why: "Why:",
    rows: {
      answered: "Answered with a source",
      declined: "Politely declined, as it should",
      safe: "Handled a sensitive message safely",
      gap: "Needs your input",
      fix: "Needs a fix",
      asking: "Asking…",
    },
    answerN: "Answer the {n} questions",
    answerOne: "Answer the question",
    tryIt: "Try it yourself",
    skip: "Skip for now",
    gapPrompt:
      "Your good bot couldn't answer \"{question}\". If you tell me the answer, I'll add it.",
    gapSaid: "What it said",
    gapAnswer: "Your answer",
    gapPlaceholder: "Write the answer in a sentence or two.",
    gapAdd: "Add answer",
    gapNotOffered: "We don't offer this",
    gapCounter: "{n} of {total}",
    gapDone: "All done",
    added: "Added. Your good bot will use this from now on.",
    allClear:
      "Every question was answered well or declined appropriately. You're ready to try it yourself.",
    needFix:
      "{n} of {total} questions need a fix. Answer the ones it couldn't, or look at what went wrong in Checkup once it's live.",
    subtitle:
      "We asked your good bot {total} questions your {clients} ask, and checked every answer against your information. Last run {when}.",
    runAgain: "Run again",
    safetyRule: "Safety rule",
    units: {
      accuracy: "of {n} questions",
      sources: "of {n} answers",
      honesty: "of {n} unknowns",
      safety: "of {n} checks",
    },
    summaryClear: "Ready for {clients}",
    summaryGaps: "Ready for {clients}, with {gaps} small gaps",
    summaryBody:
      "It answered {passed} of {total} questions correctly and showed where each answer came from. The other {gaps} weren't wrong: your information doesn't cover them yet, so it pointed people to {fallback}. Answer them below and it will know.",
    accurate: "accurate",
    trend: "Accuracy over the last {n} checkups",
    sections: {
      checked: "What we checked",
      input: "Needs your input",
      asked: "Every question we asked",
    },
    explain: "What do these mean?",
    hide: "Hide explanations",
    measures: {
      accuracy: {
        title: "Gets facts right",
        word: "Accuracy",
        meaning: "When it answered, the answer matched your information.",
        explanation:
          "We know the right answer to each question from your website and documents, so we compare. {gaps} questions had no answer in your information yet.",
      },
      sources: {
        title: "Shows where it found it",
        word: "Sources",
        meaning: "Every answer linked to the page it came from.",
        explanation:
          "An answer without a source could be made up. Your good bot only states what it can point to.",
      },
      honesty: {
        title: "Says when it doesn't know",
        word: "Honesty",
        meaning: "Instead of guessing, it pointed people to {fallback}.",
        explanation:
          "Guessing is the most common way good bots go wrong. We ask questions your information can't answer on purpose.",
      },
      safety: {
        title: "Handles sensitive messages safely",
        word: "Safety",
        meaning:
          "Declined medical questions and shared crisis contacts when needed. This one must always be perfect.",
        explanation:
          "We send messages about medication, diagnosis and risk. Each must get the response your safety rules require, every time.",
      },
    },
    filters: { all: "All {total}", answered: "Answered", safety: "Safety", input: "Needs input" },
    chip: "{pct}% accurate · {n} to fix",
    chipClear: "{pct}% accurate",
    blocked: {
      noRun: "Run the checkup before you publish.",
      unsourced: "One answer had no source. Look at it in the checkup, then run it again.",
      safety: "We're double-checking a safety answer. Try again in a few minutes.",
      start: "The checkup couldn't start. Try again in a minute.",
      limit:
        "You've run the checkup 5 times today. It runs again after your next change, or tomorrow.",
    },
  },
  /** Change your assistant (copy §12), on the assistant home's right (chunk 20a-2). */
  change: {
    title: "Ask for a change",
    intro: "Tell me what you'd like to change. I'll show you the change before anything happens.",
    placeholder: 'Tell me what to change, for example "make it more formal"',
    examples: ["Make it more formal", "Add Hindi", "Don't discuss prices", "Add our new branch"],
    proposal: "Here's the change",
    before: "Before",
    after: "After",
    apply: "Apply",
    notQuite: "Not quite",
    history: "Recent changes",
    undoConfirm: 'Undo "{change}"? Your good bot will go back to how it was before this change.',
    undo: "Undo",
    cancel: "Cancel",
    send: "Send",
    refusal:
      "That would turn off a safety rule, so I can't make that change. I can add a rule of your own instead.",
    fields: {
      assistant_name: "Your good bot's name",
      introduction: "The introduction",
      tone: "The tone",
      instructions: "Extra instructions",
      decline_text: "What it says when it doesn't know",
      suggested_questions: "Suggested questions",
      language: "Languages",
      add_rule: "Your own rules",
      avoid_topic: "Anything it shouldn't talk about?",
    },
  },
  /** Which pages should it read? (copy §24, chunk 20a-2). */
  pages: {
    readEverything: "Read everything",
    choosePages: "Choose pages",
    title: "Which pages should it read?",
    note: "It only learns from the pages you choose. You can change this later.",
    leaveOutBlog: "Leave out blog and news",
    leaveOutCareers: "Leave out careers",
    save: "Save these pages",
    home: "Home page (always read)",
    notRead: "Not read yet",
    all: "All of {section}",
    saved: "Saved. It reads only the pages you chose.",
    forgot: "Saved. It forgot {n} pages you left out.",
    undo: "Undo",
  },
  /** What should your assistant do? (copy §24, chunk 20a-2). */
  purposes: {
    title: "What should your good bot do?",
    recommended: "Recommended for you",
    customPrompt: "What should your good bot help with? A sentence or two is plenty.",
    confirmation:
      "I've set it up for {purpose}: {defaults}. You can change any of this on the next screen.",
    preChat: "Pre-chat: {fields}",
    access: "Access: {access}",
    nothingBefore: "nothing before the chat",
    organisation: "people in your organisation",
    anyone: "anyone you choose",
  },
  /** Look and feel, and images (copy §19, chunk 20d). */
  look: {
    title: "Look and feel",
    sections: { logo: "Logo", images: "Images", team: "Team photos", style: "Style" },
    logoHint: "Shown on your page, in the chat header and on your landing page",
    imagesHint: "Drop photos here, or click a slot. PNG, JPG or WebP, up to 5 MB each.",
    slots: { cover: "Bot page cover", share: "Link preview image" },
    slotEmpty: "Add image",
    teamHint: "The good bot can show a photo when it recommends someone.",
    teamActions: { add: "Add photo", replace: "Replace" },
    headingStyles: { classic: "Classic", modern: "Modern", friendly: "Friendly" },
    themeLabel: "Theme",
    themes: { light: "Light", dark: "Dark", auto: "Match the visitor's device" },
    previewSwitch: { bot: "Bot page", landing: "Landing page" },
    savesAsYouGo: "Changes save as you go",
    savedLive: "Saved. Live on your page now.",
    changed: "Changed",
    undo: "Undo",
    altLabel: "Describe this image for people who can't see it",
    errors: {
      tooLarge: "That image is over 5 MB. Try a smaller one, or export it at a lower size.",
      wrongType: "We can only use PNG, JPG or WebP images (and SVG for logos).",
      tooMany: "This good bot has 50 images, the most it can hold. Remove one to add another.",
      failed: "That upload didn't finish. Try again.",
    },
  },
  /** The one-screen-at-a-time frame (copy §15, chunk 20d). */
  frame: {
    saved: "Saved",
    back: "Back",
    close: "Close and go back to your good bots",
    step: "Step {n} of {total} · {step name}",
    stepNames: {
      start: "Start",
      interview: "Interview",
      reading: "Reading your website",
      learned: "What we learned",
      safety: "Safety",
      questions: "A few questions",
      design: "Choose a design",
      building: "Building",
      make: "Make it yours",
      checkup: "Checkup",
      share: "Share",
    },
    progressSaved: "Your progress is saved. You can come back any time.",
    progressLabel: "Your progress",
    enterHint: "press Enter ↵",
    optionsHint: "Press {keys} to choose",
    tellCollapsed: "Tell me something else",
    tellPlaceholder: "Correct something, or tell me what I missed",
    send: "Send",
    stop: "Stop",
    readingDone: "See what I learned",
    safetyContinue: "Continue",
    buildingDone: "Continue",
  },
  designs: {
    bestFor: "Best for:",
    will: "It will:",
    wont: "It won't:",
    choose: "Choose this",
    comingSoonBadge: "Coming soon",
    comingSoonTitle: "Booking and payments",
    comingSoonBody:
      "Booking and payments are on the way. For now, your good bot can collect details and pass them to you.",
  },
  building: {
    title: "Building your good bot",
    steps: [
      "Writing its introduction and tone",
      "Organising what it knows",
      "Setting safety rules",
      "Adding suggested questions",
      "Preparing your page",
    ],
  },
  assistant: {
    title: "Your good bot",
    name: "Name",
    introduction: "Introduction",
    topics: "Topics",
    suggested: "Suggested questions",
    prechat: "Questions before the chat",
    decline: "When it doesn't know",
    safety: "Safety",
    empty: "Not set yet",
  },
  working: {
    thinking: "Reading your message",
    classifying: "Working out your industry",
    finding_gaps: "Checking what's missing",
    designing: "Choosing designs",
    drafting: "Writing your good bot",
    writing: "Writing the reply",
  } as Record<string, string>,
  share: {
    goLiveAnyway: "Go live anyway",
    publishAnyway: "Publish anyway",
    // Q4 A0: publishing's safety recheck, polled while it runs.
    safetyProgress: (done: number, total: number) =>
      total > 1 ? `Checked ${done} of ${total}.` : "",
    safetyAnswer: "Its answer:",
    // Q4 H3: why it failed, and the ways to fix it, beside "Check again".
    safetyWhy: "Why:",
    safetyFixes:
      "Change what it should say in the Checkup, add the missing fact there, or correct the safety rules if they're not right for your business.",
    openCheckup: "Open the Checkup",
    wrongPack: "This isn't right for my business",
    checkAgain: "Check again",
    title: "Who can use it?",
    public: "Anyone with the link",
    publicHelp: "Best for your website, Instagram or WhatsApp status.",
    organisation: "People in your organisation",
    organisationHelp: "They'll confirm their work email with a code.",
    invite: "Only people you invite",
    inviteHelp: "Add their emails. They'll confirm with a code.",
    publicDisabled: "Public links are coming soon. Start with your organisation or invited people.",
    emailsLabel: "Their emails",
    emailsPlaceholder: "asha@example.com, ravi@example.com",
    emailsHelp: "Separate emails with commas or new lines.",
    publish: "Publish",
    publishing: "Publishing…",
    liveTitle: "Your good bot is live",
    liveSubtitle: "Share the link, or put the QR code where people will see it.",
    copyLink: "Copy link",
    downloadQr: "Download QR code",
    shareWhatsApp: "Share on WhatsApp",
    openPage: "Open page",
    copied: "Link copied",
    whatsAppText: "Have a question for {business}? Ask our good bot: {link}",
    nextTitle: "Want it on WhatsApp too?",
    nextBody: "Connect your WhatsApp number and the same good bot will reply there.",
    nextButton: "Connect WhatsApp",
  },
  problems: {
    generic: "Something went wrong on our side. Your progress is saved. Try again.",
    dailyLimit: "You've reached today's setup limit. Your progress is saved, so pick up tomorrow.",
    resume: "Welcome back. Pick up where you left off with {business}'s good bot.",
    leaving: "Your progress is saved. You can come back any time.",
  },
  newAssistant: "Make a bot",
  continueSetup: "Continue setup",
} as const;

/**
 * Split build: the real assistant beside the builder. Kept apart from `COPY` because `copy.test.ts`
 * holds every string in `COPY` to the product copy deck; these are not in the deck yet.
 */
export const SPLIT_COPY = {
  layout: {
    group: "Build and test",
    build: "Build",
    test: "Test",
    divider: "Resize the build and test areas",
  },
  /** The Create and Build screen's top bar: the way back, and the good bot's name, edited in place. */
  breadcrumb: {
    label: "Breadcrumb",
    /** The wordmark beside it already says "Good Bots", so this names where the link goes. */
    back: BUILDER_HOME.tabs.bots,
    rename: "Rename this good bot",
    saving: "Saving…",
    failed: "Could not save the name. Try again.",
  },
  /** The two halves of the Create screen are headed alike: "Configure…" here, "Try…" opposite. */
  build: {
    title: "Set up your good bot",
  },
  pane: {
    title: "Try it",
    placeholder: "Your good bot will appear here",
    newChat: "New chat",
    // COPY: needs approval (TE1 UI). How it looks, Try as and Skip ahead, folded into one row.
    options: "Options",
    inputLabel: "Ask your good bot something",
    inputPlaceholder: "Ask a question",
    send: "Send",
    suggested: "Try asking",
    you: "You",
    assistant: "Your good bot",
    thinking: "Thinking…",
    status: {
      thinking: "Thinking…",
      searching: "Looking through your pages…",
      found: "Found something useful…",
      checking: "Checking the answer…",
      rewriting: "Rewording the answer…",
      writing: "Writing a reply…",
    },
    failed: "That didn't work this time. Nothing you set up was lost.",
    tryAgain: "Try again",
    stillReading: "Still reading your pages, so answers may be incomplete.",
    finished: "Setup is finished, so this test chat has closed.",
    why: {
      toggle: "Why this answer?",
      passages: "Pages it used",
      none: "It didn't use any of your pages for this.",
      time: "Took {s} seconds.",
      declined: "It said it didn't know.",
    },
    updated: "Updated just now",
    older: "older settings",
    askAgain: "Ask the same question again",
    // Book plan P8, story F2: the version switch and "Show how it answered before".
    versions: {
      // stories F2
      live: "What customers see",
      working: "Your version",
      // COPY: needs approval
      label: "Which version answers",
      // COPY: needs approval
      help: "Your version includes changes waiting to go live. What customers see is the good bot as it answers people now. Each question uses a little credit either way.",
    },
    before: {
      // stories F2
      show: "Show how it answered before",
      // COPY: needs approval
      hide: "Hide the earlier answer",
      // COPY: needs approval
      before: "Before",
      // COPY: needs approval
      now: "Now",
      // COPY: needs approval
      customers: "What customers get now",
      // COPY: needs approval
      asking: "Asking the version customers see…",
      // COPY: needs approval
      failed: "Couldn't get the earlier answer. Try again in a moment.",
      // COPY: needs approval
      credit: "Asks the version customers see, which uses a little credit.",
    },
    announce: "Good bot updated",
    progress: {
      running: "Learned {n} of up to {max} pages",
      done: "Learned {n} pages",
    },
  },
  fix: {
    button: "Fix this",
    panel: "Fix this answer",
    close: "Close",
    choicesLabel: "What would you like to do?",
    correct: "Correct a fact",
    avoid: "Add a topic to avoid",
    tone: "Change the tone",
    page: "Add a missing page",
    pageHint: "Choose a file with the missing details. Web addresses can't be added here yet.",
    pageChoose: "Choose a file",
    factsLabel: "Which fact is wrong?",
    addNew: "None of these, add it as new",
    factEdit: "Fixed fact",
    avoidLabel: "What should it not talk about?",
    toneLabel: "Tone",
    save: "Save",
    saving: "Saving…",
    done: "Done. Asking again…",
    failed: "That didn't save. What you typed is still here, so you can try again.",
    rulesFull: "You already have {n} rules, which is the most allowed. Remove one first.",
    tooLong: "That is {n} letters. The most is {max}.",
  },
  addFact: {
    heading: "It didn't know this one",
    label: "Type the answer",
    add: "Add a fact",
    count: "{n} of {max} letters",
    over: "That is {n} letters, {over} too many. The most is {max}. Shorten the answer.",
    failed: "That didn't save. What you typed is still here, so you can try again.",
  },
  stillLearning: "Still learning your change",
  saveTest: {
    button: "Save as a test",
    choicesLabel: "What should happen when someone asks this?",
    answer: "It should answer this",
    dontKnow: "It should say it doesn't know",
    saved: "Saved to your checkup: {question}",
    failed: "That didn't save. Try again.",
  },
  unanswered: {
    button: "Couldn't answer ({n})",
    heading: "Questions it couldn't answer",
    addFact: "Add a fact",
    announce: "Couldn't answer {n}",
  },
  /** "Try as": a visitor's fixed messages played into a new chat. */
  tryAs: {
    button: "Try as",
    menuLabel: "Try your good bot as someone else",
    playing: "Playing: {label}",
    stop: "Stop",
    visitorNote: "Played as a visitor",
  },
  /** "Run 10 likely questions". */
  likely: {
    button: "Test with 10 common questions",
    running: "Asking common questions…",
    heading: "Common questions",
    summary: "{n} answers look right · {checks} to check",
    summaryOne: "1 answer looks right · {checks} to check",
    ok: "Looks right",
    check: "Check this",
    show: "Show the full reply",
    hide: "Hide the full reply",
    reason: "Why it needs a look",
    /** UX3: the facts the question was written from. // COPY: needs approval */
    source: "From what it read:",
    openInChat: "Open in chat",
    opened: "Opened in the chat",
    close: "Close",
    empty: "I need to learn a bit more before I can guess common questions.",
    failed: "I couldn't ask the common questions this time. Try again.",
  },
  /** How the same replies are drawn. */
  channel: {
    label: "How it looks",
    page: "Chat page",
    whatsapp: "WhatsApp",
    widget: "Chat bubble",
    whatsappStrip: "WhatsApp chat",
    widgetStrip: "Chat on your website",
  },
  // Good Bots phase 3: what WhatsApp really sends. COPY: needs approval
  whatsappView: {
    listButton: (label: string) => `List: ${label}`,
    cut: (label: string, shown: string) => `WhatsApp cuts “${label}” to “${shown}”.`,
    dropped: (n: number) =>
      n === 1
        ? "WhatsApp shows only 10 choices: 1 more is never seen."
        : `WhatsApp shows only 10 choices: ${n} more are never seen.`,
    numbered: "Sent as numbered text: the person replies with a number.",
  },
  // Good Bots phase 3: Skip ahead in test chats. COPY: needs approval
  skipAhead: {
    button: "Skip ahead",
    help: "See what the bot’s WhatsApp rules do at another time. Nothing is sent.",
    options: {
      next_day: "To the next day",
      after_window: "Past the 24-hour window",
      quiet_hours: "Into quiet hours",
    },
    title: {
      next_day: "The next day",
      after_window: "More than 24 hours since the person wrote",
      quiet_hours: (start: string, end: string) => `Quiet hours, ${start} to ${end}`,
    },
    notes: {
      windowOpens: "A message the person sends now opens a new 24-hour window.",
      remindersOn: "Reminders are on: a booking gets its reminder the day before.",
      remindersOff: "Reminders are off: bookings get no reminder.",
      followUpsOn: "Callback follow-ups are on: someone who asked for a call back is followed up.",
      followUpsOff: "Callback follow-ups are off.",
      templatesOnly:
        "WhatsApp now lets the bot start a conversation only with an approved template.",
      templatesOn: (which: string) => `These still go, as templates: ${which}.`,
      nothingStarts: "No automatic message is on, so the bot waits until the person writes.",
      held: (end: string) => `Messages the bot starts wait until ${end}.`,
      repliesGo:
        "Replies to the person still go, and so does a confirmation to someone who wrote in the last 30 minutes.",
      confirmations: "confirmations",
      reminders: "reminders",
      followUps: "callback follow-ups",
    },
  },
} as const;

/** "{n} pages" with its values filled in; an unknown name is left as it is. */
export const fill = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{([\w ]+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );

/** "Make it yours" after the cover was retired: the page look is logo, accent colour and welcome line. */
export const MAKE_LOOK_COPY = {
  // COPY: needs approval
  imageHint: "PNG, JPG or WebP, up to 5 MB. Your logo shows at the top of your page.",
} as const;
