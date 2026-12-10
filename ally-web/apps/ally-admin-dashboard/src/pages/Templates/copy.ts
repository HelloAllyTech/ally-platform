/**
 * Every string the template screens show (T1): `docs/agents-v2/T1-TEMPLATE-TEXTS.md`, "Screen
 * copy", word for word. The copy test holds each one to that file. The templates' own names,
 * one-liners and questions come from ally-be.
 */
export const TEMPLATE_COPY = {
  start: {
    title: "Start from a template",
    hint: "Pick what your good bot is for. We set up the rest.",
  },
  afterReading: "Want a head start?",
  title: "What is your good bot for?",
  suggested: "Suggested for you",
  use: "Use this template",
  setsUp: "Sets up: {lists}",
  safety: "Safety: {pack}",
  asks: "Asks you {n} questions",
  questionsTitle: "A few questions to make it yours",
  skip: "Skip for now",
  skipNote: "Leave it blank and we'll put in a sample you replace before turning it on.",
  name: "What's it called?",
  yes: "Yes",
  no: "No",
  back: "Back",
  setUp: "Set it up",
  loading: "Getting the templates…",
  failed: "The templates didn't load. Try again.",
  tryAgain: "Try again",
  tools: {
    title: "Add from a template",
    hint: "Add a whole use case: lists, what your good bot may do, and checkup questions.",
    before: "This adds to your good bot. Nothing you already have is changed.",
  },
  result: {
    added: "Added: {lists}.",
    kept: "You already have {list}, so we left it as it is.",
    packKept: "Your good bot already uses {current pack}, which is stricter. We kept it.",
    packRaised: "Safety is now {pack}. You can see what that means in Safety.",
    checkups: "{n} checkup questions added.",
    documents: "Starter documents added: {documents}.",
    runCheckup: "Run the checkup",
    done: "Done",
    /** The settings the template presets (template levers). */
    levers: {
      applied: "Also set from the template: {settings}. You can undo any of them in History.",
      kept: "You’d already set {settings}, so we kept yours.",
      refused: "{setting} wasn’t set: {reason}",
      offer: "The template suggests these too. Use them?",
      use: "Use this",
      used: "Done.",
      usedWaiting: "Done. It’s waiting for Apply.",
      /** How each suggested value reads, by setting. */
      values: {
        how_much_it_reads: {
          focused: "Focused: fewer passages, and only close ones",
          balanced: "Balanced",
          thorough: "Thorough: more passages before it answers",
        } as Record<string, string>,
        audience_age: {
          unstated: "Not said yet",
          adults: "Adults only",
          includes_minors: "People who may be under 18",
        } as Record<string, string>,
        whatsapp: {
          anyone: "WhatsApp: anyone who messages it",
          recognised: "WhatsApp: anyone with an Ally account",
          listed: "WhatsApp: only the people on its list",
        } as Record<string, string>,
        chatPage: {
          public: "chat page: anyone with the link",
          organisation: "chat page: people in your organisation",
          invite: "chat page: only the people on its list",
        } as Record<string, string>,
        remembers: "Remembers people between chats",
        forgets: "Doesn’t remember people between chats",
        keepDays: "Keeps chats for {n} days",
        never: "Never remembers: {items}",
        ageOn: "On, for {n} and over",
        ageOff: "Off",
        /** The risk ladder, as Settings words it (ally-be `RISK_LEVEL_LABELS`, `RISK_STEP_LABELS`). */
        riskLevels: {
          possible: "A possible sign of risk",
          at_risk: "At risk",
          emergency: "An emergency",
          safeguarding: "A worry about a child",
        } as Record<string, string>,
        riskSteps: {
          answer_warmly: "answer warmly",
          ask_first: "ask first",
          answer_with_line: "answer with the child-protection line",
          show_resources: "show crisis resources",
          hand_over: "also hand over to a person",
        } as Record<string, string>,
        riskDefault: "Default for its safety pack",
      },
    },
  },
  /** "About this template": the note staff write for builders, in a side panel. */
  about: {
    open: "About this template",
    title: "About this template",
    what: "What it is",
    who: "Who it's for",
    how: "How it works",
    science: "The science",
    evidence: {
      tested_as_is: "Tested in this format",
      tested_other_format: "Tested in another format",
      guidance: "Based on expert guidance",
      practice: "Based on practice, not research",
    },
    sources: "Sources",
    newTab: "opens in a new tab",
    limits: "What it won't do",
    beforeLive: "Before it goes live",
    documents: "Starter documents it adds",
    documentsNote:
      "They become your good bot's own. Fill in the gaps in [brackets] before it goes live.",
    close: "Close",
  },
  origin: "Set up from: {template}",
  examplesLeft: "Samples to replace in {list}: {n}.",
  replaceExamples: "Replace the examples",
  example: "Example",
  publishWarning:
    "Some lists still have example entries. Your good bot may share them as if they were yours.",
  replaceThem: "Replace them",
  publishAnyway: "Publish anyway",
} as const;

/** `{name}` placeholders filled in; unknown ones are left as they are. */
export const fillIn = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{([^}]+)\}/g, (whole, key: string) =>
    key in values ? String(values[key]) : whole,
  );
