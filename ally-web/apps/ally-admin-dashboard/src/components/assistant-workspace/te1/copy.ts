/**
 * TE1 phase 1 owner words, from `docs/agents-v2/TEXTS-TE1.md` (approved at Stop 5), word for word:
 * §3 "Here's what I'll do", §4 instructions and See the prompt, §5 Your own rules, §8 Put back.
 * `te1Copy.test.ts` holds each line to the texts (`TE1_REUSED` is existing copy). `**…**` is bold; `{…}` is filled by code.
 */
export const TE1_COPY = {
  plan: {
    eyebrowNew: "Just set up",
    eyebrowLater: "How it works",
    title: "Here's what I'll do",
    madeFrom:
      "Made from **{template}**. This is what it gave your good bot. Change anything here, or tell the copilot.",
    madeFromNone: "Here's what your good bot does now. Change anything here, or tell the copilot.",
    added: "It added",
    addedList: "**{list}**, a list.",
    addedAnswers: "**{n} setup answers** it now answers from: {names}.",
    addedCheckups: "**{n} check-up questions** to test it{risk}.",
    addedCheckupsRisk: ", including someone at risk",
    addedPack: "**{pack}**, the strictest level for your audience.",
    behaves: "How it behaves",
    ruleChip: "Your rule",
    fixedChip: "Always on",
    aims: "What it aims for",
    aimsNone: "Nothing in particular: it answers questions.",
    later: "Later",
    notOn:
      "**Not on yet.** Your rules and the goal are saved, and shown here as they'll work. They start working when Ally turns them on. Until then your good bot works as it does today.",
    change: "Change something",
    putBack: "Put it back to the template",
  },
  answers: {
    help: "For the whole bot. Instructions shape the wording. They can't change your rules or safety: if they disagree, the rule wins.",
    elsewhere: "Instructions for one list or step are on its card:",
    refused: "This can't be saved: {reason}.",
    promptShow: "See the prompt",
    promptHide: "Hide the prompt",
    promptHelp: "What your good bot is given, with your words in place. Ally's parts are locked.",
    promptAlly: "Ally",
    promptYours: "Yours",
    modes: {
      documents_only: "Only its knowledge",
      documents_and_general: "Its knowledge, then general knowledge",
    } as Record<string, string>,
    modeHelp: {
      documents_only: "Declines anything its knowledge doesn't cover. Safest.",
    } as Record<string, string>,
    ownRulesCount: "{n} rules.",
    ownRulesOpen: "See and change them",
  },
  languages: { en: "English", hi: "Hindi", "hi-Latn": "Hinglish" } as Record<string, string>,
  rules: {
    title: "Your own rules",
    intro: "Tell it how to behave: when something happens, what it does. Ally makes sure it does.",
    notOn: "**Not on yet.** Rules are saved but not used in chats until Ally turns them on.",
    // FX15 N9: a session's steps are written by the owner and run as written.
    session:
      "Rules shape what your good bot says in its own words. A session's steps stay as you wrote them: to make the session shorter, change its steps.",
    scopeBot: "For the whole bot",
    scopeList: "For {list}",
    fromTemplate: "from the template",
    yours: "yours",
    on: "On",
    off: "Off",
    turnOff: "Turn off",
    turnOn: "Turn on",
  },
  putBack: {
    title: "Put back to the template",
    intro: "Choose what to put back. Everything else stays as you have it.",
    answers: "Your answers",
    answersNever: "Never put back: they're yours.",
    now: "Now",
    template: "From the template",
    apply: "Put back {n} thing(s)",
    done: "Put back: {names}.",
    live: "On a live bot, this waits for Publish changes like any other change.",
    gone: "The template it came from isn't offered any more, so there's nothing to put back.",
    undo: "Undo",
  },
} as const;

/** Existing lines reused as they are (not TEXTS-TE1's): the home's `HOME.saving.failed`. */
export const TE1_REUSED = {
  saveFailed: "Couldn't save. Try again.",
} as const;
