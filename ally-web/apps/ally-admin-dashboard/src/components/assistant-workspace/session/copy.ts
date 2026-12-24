/**
 * SS1 S11: the guided session's step editor and the always-read picker. No source yet: every
 * string is // COPY: needs approval. The Context Library couldn't be searched for this phase.
 */
export const SESSION_COPY = {
  none: "This good bot has no guided session.",
  start: "Write a guided session",
  startHint:
    "A guided session takes a person through a few steps in order, sent exactly as you write them. Ask the copilot to draft one with you, or start here.",
  title: "Title",
  language: "Language of the steps",
  // FX15 N10: what `{name}` reads as in the preview while the bot has no name (ally-be's words).
  unnamedOrg: "the organisation",
  // FX15 N10: under a step that uses {name}. COPY: approved by Shehbaz 16 Dec (FX15)
  nameBecomes: "{token} becomes “{org}” when it is sent, and follows a rename.",
  // FX15 N10: never a code. COPY: approved by Shehbaz 16 Dec (FX15)
  languageHint: "People writing in another language get the steps translated.",
  steps: "Steps",
  step: "Step {n}",
  kindOf: "Kind of step {n}",
  kinds: {
    say: "Say something",
    ask: "Ask a question",
    rating: "Ask for a rating, 1 to 5",
    plan: "Make a small plan",
    // COPY: needs approval
    practice: "Practise a conversation (role-play)",
    safety: "Where to get help (ends the session)",
  },
  kindHints: {
    say: "Told, not asked: it runs straight on to the next step.",
    ask: "The person answers in their own words, or taps one of your buttons.",
    rating: "Five buttons. Mark one rating “before” and one “after” to see the change in results.",
    plan: "The person names a small next step. A plan that could harm is asked again kindly.",
    // COPY: needs approval
    practice:
      "A short role-play, labelled as one: the good bot plays the other person for a few turns, then gives feedback and offers a retry with a new twist. Every line it says as the character is checked before it is sent.",
    safety: "Who to contact for more help. Exactly one, last.",
  },
  text: "What the person reads",
  choices: "Buttons, one per line (optional)",
  measure: "Compare in results",
  measures: { none: "No", before: "Before the session", after: "After the session" },
  fields: "The plan says",
  fieldNames: { what: "What", when: "When", where: "Where" },
  important: "A key message",
  importantHint: "Someone who stops early still gets the key messages, then where to get help.",
  up: "Move step {n} up",
  down: "Move step {n} down",
  remove: "Remove step {n}",
  add: "Add a step",
  checking: "Checking…",
  ready: "Ready to save.",
  problems: "Fix these before saving:",
  whole: "Session",
  save: "Save session",
  saving: "Saving…",
  saved: "Saved.",
  savedWaiting: "Saved. It waits for Apply, like any change on a live good bot.",
  discard: "Undo my edits",
  /** S-163: an edit left unsaved (another section, History) is kept for this tab and brought back. */
  restored: "Your unsaved edits are back. Save them, or undo them.",
  stale:
    "Someone changed the session while you were editing. Your edits are kept; save to replace theirs.",
  preview: "Preview",
  previewHint: "What a person sees, step by step.",
  signedOff: "Reviewed by {by} on {date}.",
  notSignedOff: "Not reviewed yet. You can go live without a review, but you'll be reminded.",
  signOff: "Mark as reviewed",
  signOffHint: "Owners only. Any change to the steps clears it.",
  signOffSaveFirst: "Save your edits before marking it reviewed.",
  // COPY: needs approval (RX1 D1): the Hindi and Hinglish versions Ally drafts.
  translations: {
    needsReader:
      "Hindi and Hinglish versions: drafted by Ally, they need a reader's check. People who write in Hindi or Hinglish get them already.",
    reviewed: "Hindi and Hinglish versions: checked by a reader.",
    stale:
      "If you change a step, these versions are no longer used: people get the steps as you wrote them until they're redone.",
  },
  failed: "That didn't save. Try again in a moment.",
  // COPY: needs approval (Good Bots phase 5, the practice step: every string in it). The setup
  // names the situation and the goal [LD-0052]; twists make a retry a new problem [LD-0043]; the
  // fields a practice step can't be saved without say so in their labels [FP-3278].
  practice: {
    setup: "The setup: the situation, and what the person wants to get done",
    setupHint:
      "One or two lines the person reads first, such as: Your manager has asked you to stay late again. You want to say no, kindly.",
    name: "Who the good bot plays (required)",
    nameHint: "What the person calls them, such as Ravi, your manager. Up to {n} characters.",
    brief: "Who they are and how they react (required)",
    briefHint:
      "In your own words, up to {n} characters. It is checked for safety when you save, and the good bot never plays anyone cruel.",
    difficulty: "How hard they make it",
    difficulties: {
      gentle: "Gentle: open and patient",
      realistic: "Realistic: some pushback",
      hard: "Hard: resists, but never cruel",
    },
    turns: "Turns the person gets",
    turnsOption: "{n} turns",
    turnsHint:
      "Each message the person sends is one turn. They can type HINT for a hint, END to finish early, or SKIP to leave the practice.",
    snags: "Twists for a retry, one per line (optional)",
    snagsHint:
      "Each Try again brings the next twist, such as: He says the deadline can't move. Leave it empty and the good bot brings its own. Up to {n}.",
    off: "Practice steps are switched off for now, so people skip this step and the session can't be saved with it. Remove it, or change its kind, to save.",
    preview: {
      label: "Role-play",
      summary: "{turns} turns with {name}. {difficulty}.",
      someone: "the other person",
      line: "[Role-play] {name}: …",
      feedback: "Then feedback: what worked, one thing to try, and one of their lines rewritten.",
      tryAgain: "Try again",
      continue: "Continue",
    },
  },
  alwaysRead: {
    hint: "Up to 3 documents read with every answer, for what it must always know, such as what the session is and where to get help.",
    none: "This good bot has no documents yet.",
    max: "Up to 3: untick one to choose another.",
    saved: "Saved.",
  },
} as const;
