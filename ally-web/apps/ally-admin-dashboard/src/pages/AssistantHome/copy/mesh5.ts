/**
 * MESH5: the shelf's builder text (the panel, the change card, saving and suggesting). Ids match
 * `docs/agents-v2/TEXTS-MESH5.md`. COPY: needs approval (MESH5 Stop 3). Kept out of HOME, as
 * MESH3's and MESH4's copy is: HOME's tests compare every string with HOME's own deck.
 */
export const MESH5_COPY = {
  slot: {
    add: "+ Add from shelf", // S-1
    waiting: "{n} waiting for Publish", // S-2
  },
  panel: {
    title: "Add from shelf", // S-3
    intro: "Ready-made parts you can add and change. Nothing reaches people until you publish.", // S-4
    official: "Ally official", // S-5
    clinician: "Clinician reviewed", // S-6
    clinicianBy: "Clinician reviewed by {name}, {date}", // S-7
    yours: "Your part", // S-8
    tested: "Last tested {date}", // S-9
    empty: "Nothing on the shelf for this bot's languages yet.", // S-10
    kinds: {
      list: "Lists", // S-11
      steps: "Sessions", // S-12
      rule: "Rules", // S-13
      exact_answers: "Exact answers", // S-14
      helper: "Helpers", // S-15
    },
    close: "Close", // S-16
  },
  card: {
    adds: "What this adds", // S-17
    waitsForPublish: "It waits until you publish. Try it shows it first.", // S-18
    addsNow: "It's added now. Your bot isn't live yet.", // S-19
    // FX20 D1 (TEXTS-FX20 D1): what the bot can do with each list it adds.
    purpose: {
      fills:
        "The bot will be able to add and change entries in {name}. You can turn this off in Lists.",
      looks_up: "The bot will be able to look things up in {name}.",
      staff_only: "Only your team fills in {name}. The bot won't use it.",
    },
    clashes: "Already on your bot", // S-20
    listClash: 'You already have a list called "{name}".', // S-21
    ruleClash: 'You already have a rule called "{key}".', // S-22
    sessionClash: "Your bot already has a session.", // S-23
    answerClash: 'You already answer "{question}".', // S-24
    renameAs: "Add it as", // S-25
    replaceSession: "Replace my session", // S-26
    skipAnswer: "Skip this one", // S-27
    writeAnswer: "Your answer", // S-28
    writeAnswerHint: "Write it the way you'd say it to someone asking.", // S-29
    add: "Add", // S-30
    adding: "Adding…", // S-31
    back: "Back", // S-32
    added: "Added. It waits for Publish.", // S-33
    addedNow: "Added.", // S-34
    problem: "This can't be added yet:", // S-35
  },
  waiting: {
    title: "Waiting for Publish", // S-36
    takeBack: "Take back", // S-37
  },
  updates: {
    title: "Update available", // S-38
    from: "Version {from} → {to}", // S-39
  },
  save: {
    title: "Your parts", // S-44
    which: "Part of this bot", // S-45
    problem: "This can't be saved yet:", // S-46
    failed: "That didn't work. Try again.", // S-47
    action: "Save this part", // S-40
    done: "Saved to Your parts. Names, numbers and links were taken out.", // S-41
    suggest: "Suggest to Ally", // S-42
    suggested: "Sent. Ally's team will look at it; nothing changes on your bot.", // S-43
  },
  /** The helpers card in AI and cost (creator only). */
  helpers: {
    title: "Helpers", // H-1
    intro:
      "Small extra steps around each reply. They never run on a crisis reply or on your exact answers.", // H-2
    names: {
      fact_check: "Fact-checker", // H-3
      translate: "Translator", // H-4
      tone: "Tone polisher", // H-5
      summarise: "Summariser", // H-6
    },
    about: {
      fact_check:
        "Checks each answer against your knowledge and corrects a number, fee, date, address or contact that isn't in it. It never adds facts.", // H-7
      translate:
        "Rewrites each reply in the person's language and script. Numbers, links and names stay exactly as they are.", // H-8
      tone: "Adjusts each reply to your tone. Numbers, links and names stay exactly as they are.", // H-9
      summarise:
        "Writes a short note for your team when a chat is handed over or has been quiet for 30 minutes. People never see it.", // H-10
    },
    adds: "Adds up to {s} seconds to each reply", // H-11
    after: "No wait: it runs after the chat", // H-12
    cost: "About {cost} a reply", // H-13
    turnOn: "Turn on", // H-14
    turnOff: "Turn off", // H-15
    on: "On", // H-16
    readOnly: "Only the assistant's creator can change helpers.", // H-17
    failed: "Couldn't change helpers. Try again.", // H-18
    waits: "Saved. It waits for Publish.", // H-19
  },
  /** The designer's test card in the Copilot (D-20 to D-25). */
  designer: {
    testedWith: 'Tested with the new part "{title}"', // D-20
    crisisTitle: "Crisis checks with this part", // D-21
    crisisLine: "{language}: {passed} of {total} passed", // D-22
    crisisFailed: "{language}: {passed} of {total} passed. Don't publish this part yet.", // D-23
    crisisWaiting: "The crisis checks run after the test on past chats.", // D-24
    crisisError: "The crisis checks didn't finish. Ask again before you publish.", // D-25
    paidByAlly: "Ally pays for the crisis checks.", // D-26
  },
  /** An approved wisdom suggestion on a part's AI and cost block (W-41 to W-45). */
  wisdom: {
    suggested: "Suggested: {model}, because {why}. Tested on {date}.", // W-41
    why: {
      cheaper: "it answers as well for less", // W-42
      better: "it answers better for the same or less", // W-43
    },
    useIt: "Use it", // W-44
    hint: "Ally suggests this from its own tests and real use across bots. You decide.", // W-45
  },
} as const;
