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
    action: "Save this part", // S-40
    done: "Saved to Your parts. Names, numbers and links were taken out.", // S-41
    suggest: "Suggest to Ally", // S-42
    suggested: "Sent. Ally's team will look at it; nothing changes on your bot.", // S-43
  },
} as const;
