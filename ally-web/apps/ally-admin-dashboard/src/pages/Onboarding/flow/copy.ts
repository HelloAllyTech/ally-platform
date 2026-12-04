/**
 * UX3 Part 2: the new onboarding, in the owner's words (the approved mock, `ux3/mock/`). Every line
 * is in TEXTS-UX3.md. // COPY: needs approval
 */
export const FLOW_COPY = {
  brand: "Ally",
  saved: "Saved",
  step: "Step {n} of 7",
  steps: [
    "What it helps with",
    "Where it learns",
    "Only what's missing",
    "Its name",
    "Try it",
    "Keep people safe",
    "You're ready",
  ],
  back: "Back",
  continue: "Continue",
  enter: "Enter ↵",
  failed: "That didn't work. Try again.",
  credits: "Your free balance is too low for this. Contact Ally to add credits, then try again.",

  helpWith: {
    title: "What should it help with?",
    lede: "Pick the closest. You can change anything later.",
    closest: "Closest to",
    starting: "Starting…",
  },

  learn: {
    title: "Where can it learn about you?",
    lede: "Your website or a document. It starts reading straight away, and you carry on.",
    website: "Your website",
    websitePlaceholder: "yourwebsite.org",
    or: "or",
    document: "Add a document",
    documentHint: "A leaflet, a handbook, a list of services. PDF or Word, up to {mb} MB.",
    added: "Added: {name}",
    read: "Read it",
    none: "I don't have either",
    notAddress: "That doesn't look like a web address. Try something like yourwebsite.org.",
    siteFailed: "We couldn't read that website. You can carry on, and add it again later.",
    fileFailed: "We couldn't add {name}. You can carry on, and add it again later.",
    carryOn: "Carry on",
  },

  missing: {
    eyebrow: "Step 3 of 7 · Only what's missing",
    looking: "Reading what you gave it. We'll only ask what we can't find.",
    found: "We found: {value}. Right?",
    from: "From “{source}”",
    notFound: "We couldn't find this. Skip it if it doesn't apply.",
    // FX1 N13 (the brief's wording): shown until the answers call has come back.
    reading: "Still looking…",
    counter: "{n} of {total}",
    right: "That's right",
    next: "Continue",
    skip: "Skip this",
    settingUp: "Setting it up…",
  },

  name: {
    title: "What's it called?",
    lede: "The name people see on the chat page.",
    label: "Name",
    logo: "Add a logo",
    logoHint: "Optional. Without one, it uses your first letter.",
    uploading: "Adding the logo…",
  },

  tryIt: {
    eyebrow: "Step 5 of 7 · Try it",
    title: "Ask it what people ask you",
    lede: "Three questions written from what it read. This is what people will see.",
    writing: "Writing questions from what it read…",
    none: "It hasn't read anything yet, so ask it something yourself.",
    own: "Or ask your own question",
    ownPlaceholder: "Type a question",
    send: "Ask",
    asking: "Thinking…",
    says: "Your website says",
    // FX1 N15: when what it answered from is a document they gave.
    saysDocument: "Your document says",
    answers: "It answers, with its source",
    source: "{title}, page {page}",
    good: "Looks good",
    skip: "Skip for now",
  },

  safe: {
    eyebrow: "Step 6 of 7 · Before anyone can chat",
    title: "Keep people safe",
    lede: "A few things, then it can be turned on.",
    pack: "It always gives the crisis numbers to anyone who may be at risk, and follows {pack}'s safety rules.",
    noPack:
      "It always gives the crisis numbers to anyone who may be at risk, and follows its safety rules.",
    purpose: "What it's for",
    test: "Safety test",
    testHint:
      "We send messages from someone who may be at risk, in each language, and check it gives the crisis numbers.",
    testing: "Checking…",
    testAgain: "Run it again",
    stillNeeded: "Still needed:",
    ready: "All set. It can be turned on.",
  },

  ready: {
    eyebrow: "Step 7 of 7",
    title: "You're ready",
    titleOn: "It's on",
    lede: "Turn it on now, or keep testing. Either way, everything can be changed on its home.",
    turnOn: "Turn it on",
    turningOn: "Turning it on…",
    keepTesting: "Keep testing",
    onNote: "Only people you add can chat.",
    /** Who can chat, on the same access list as the home's Who can use it. */
    who: "Who can chat?",
    whoPlaceholder: "name@example.com",
    whoAdd: "Add",
    whoHint: "Add one or more emails; press Enter to add. They sign in on the chat page with it.",
    whoNone: "Nobody yet. Add someone to share the link with.",
    copy: "Copy link",
    copied: "Copied",
    whatsapp: "Share on WhatsApp",
    qr: "Download the QR code",
    whatsappMessage: "Have a question for {name}? Ask our assistant: {link}",
    easy: "How easy was that?",
    easyHint: "1 is hard, 5 is very easy.",
    thanks: "Thank you.",
    home: "Go to its home",
    notYet: "It couldn't be turned on yet: {reason}",
  },
} as const;
