/**
 * The Lists section (chunk 5b, deck §27); part of `HOME` as `HOME.userLists`. Not `copy/lists.ts`,
 * which holds the home's small lists (who can open the page, the team…).
 *
 * On screen: entries, details, "can move to", "linked to". Never record, field, transition or
 * relation (Shehbaz, at the 5b plan).
 */
export const USER_LISTS = {
  // UX3 (U24): one name per thing; the checklist says "Its lists", the tab says "Lists".
  title: "Lists",
  subtitle: "Lists your good bot reads from and adds to.",
  // COPY: approved 3 Dec (FX1 U24): no "Tools" anywhere.
  help: "Your lists are tables you own: it looks things up in them and, if you let it, books and changes entries, always under your rules.",

  tools: {
    // COPY: approved 3 Dec (FX1 U24)
    label: "Your lists",
    add: "Add a list",
    pages: "Your pages",
    pagesCount: "{n} pages",
    // COPY: needs approval (TF1 round 2)
    documentsCount: "{n} documents",
    // COPY: needs approval (TF1 round 2)
    documentsCountOne: "1 document",
    pagesBody:
      "Your good bot searches your pages to answer questions, and says where each answer came from.",
    pagesManage: "Manage in What it knows",
    memory: "Memory",
    on: "On",
    off: "Off",
    memoryInbox: "See what it remembers in the Inbox",
    handover: "Hand over",
    handoverBody:
      "When someone asks for a person, your good bot tells them your team has been asked, and lets you know.",
    handoverChange: "Change in Share",
    // A1: whether the assistant may hand a chat to a person moved from Ally to the owners.
    handoverAbility: "Can your good bot hand a chat to your team?",
    handoverAbilityHint:
      "On: when someone asks for a person, it hands the chat to your team. Off: it keeps answering itself.",
    handoverAbilityOwners: "Only this good bot's authors can change this.",
    handoverAbilityFailed: "That didn't save. Try again.",
  },

  listMenu: {
    more: "More for {list}",
    rename: "Rename",
    delete: "Delete list",
    renameTitle: "Rename {list}",
    name: "Name",
    save: "Save",
    cancel: "Cancel",
    renameFailed: "Couldn't rename it. Try again.",
    deleteTitle: "Delete {list}?",
    deleteOne: "It goes with its 1 entry. You can undo this.",
    deleteMany: "It goes with its {n} entries. You can undo this.",
    deleteNone: "You can undo this.",
    keep: "Keep",
    deleteFailed: "Couldn't delete it. Try again.",
    deleted: "{list} deleted.",
    // A list others link to goes with them (chunk 8a).
    deleteLinkedTitle: "Delete {list} and {others}?",
    deleteLinkedOne:
      "Deleting {list} also deletes {others}, which uses it. That's {n} entries in all. You can undo this.",
    deleteLinkedMany:
      "Deleting {list} also deletes {others}, which use it. That's {n} entries in all. You can undo this.",
    deleteEverything: "Delete everything",
    deletedLinked: "{list} and {others} deleted.",
  },

  choices: {
    title: "Your {detail} choices",
    hint: "Your good bot offers these, and people choose from them.",
    edit: "Edit",
  },

  empty: {
    title: "Keep your bookings, leads and orders here",
    body: "Your good bot can look things up in them and, if you let it, book and change entries.",
    readyMade: "Start from a ready-made list",
    readyMadeHint: "Appointments, classes, orders and more, set up for you.",
    scratch: "Start from scratch",
    scratchHint: "Name it, then add the details you want to keep.",
  },

  tabs: {
    label: "Your lists",
    add: "Add a list",
    // COPY: approved 3 Dec (FX1 U24): one name for the thing, as the tab says.
    addTitle: "Add a list",
  },

  blocks: {
    details: "Details",
    detailsHint: "What each entry keeps. Your good bot only sees what you let it see.",
    rules: "Rules",
    rulesHint:
      "Your good bot and your team both follow these. A change that breaks one is stopped, with the reason.",
    assistant: "What your good bot can do",
    assistantHint:
      "It only ever acts for the person it's talking to, and always under this list's rules.",
  },

  table: {
    search: "Search {list}",
    filters: "Filters",
    any: "Any {detail}",
    clearFilters: "Clear filters",
    sortBy: "Sort by {detail}",
    add: "Add an entry",
    edit: "Edit {title}",
    editShort: "Edit",
    open: "Open",
    delete: "Delete {title}",
    more: "Show more",
    showing: "{shown} of {total}",
    byAssistant: "By your good bot",
    emptyTitle: "No entries yet",
    emptyBody:
      "Add the first one, or turn on Add below and your good bot will add them as people book.",
    emptyDated: "Add one, or fill the next few weeks at once with Repeat weekly.",
    noMatch: "Nothing matches “{query}”.",
    noMatchFilters: "Nothing matches these filters.",
    clear: "Clear",
    loadFailed: "We couldn't load these entries.",
    retry: "Try again",
    replaceOptions: "Your {detail} choices are still examples. Replace them with yours.",
    replaceAction: "Replace them",
    notSet: "Not set",
    blank: "—",
  },

  form: {
    addTitle: "New entry in {list}",
    editTitle: "Edit entry",
    // COPY: approved 3 Dec (FX1 U26): "Name · required", never "NEEDED".
    needed: "· required",
    save: "Save",
    add: "Add it",
    saving: "Saving…",
    saved: "Saved",
    cancel: "Cancel",
    close: "Close",
    failed: "Couldn't save. Try again.",
    reload: "Reload",
    yes: "Yes",
    no: "No",
    choose: "Choose…",
    choosePerson: "Choose a person",
    // SV3-21 (E-31). COPY: needs approval (SV3-21)
    addPerson: "Add a new person: {name}",
    chooseFrom: "Choose from {list}",
    searchIn: "Search {list}",
    noMatches: "Nothing matches.",
    canMoveTo: "From {status}, it can move to {next}.",
    freeNearby: "Free nearby:",
    useThis: "Use {title}",
    endsHere: "{status} is where it ends.",
    addedByYou: "Added by you on {date}",
    addedBy: "Added by {name} on {date}",
    addedByAssistant: "Added by your good bot on {date}",
    addedByImport: "Added from a file on {date}",
    openConversation: "Open the conversation",
    hiddenFromAssistant: "Your good bot never sees this.",
  },

  picker: {
    date: "Choose a date",
    time: "Time",
    previousMonth: "Previous month",
    nextMonth: "Next month",
    today: "Today",
  },

  remove: {
    question: "Delete this entry?",
    body: "{title} leaves the list. You can undo it for a few seconds.",
    confirm: "Delete it",
    keep: "Keep it",
    done: "Entry deleted",
    undo: "Undo",
  },

  details: {
    add: "Add a detail",
    name: "Name",
    kind: "Kind",
    kinds: {
      text: "Short text",
      long_text: "Long text",
      number: "Number",
      money: "Amount (₹)",
      date: "Date",
      datetime: "Date and time",
      duration: "Minutes",
      select: "Choice",
      boolean: "Yes or no",
      phone: "Phone number",
      email: "Email",
      url: "Web address",
      relation: "Linked to another list",
      contact: "Linked to a person",
    },
    linkedTo: "Linked to {list}",
    linkedToPerson: "Linked to a person in your chats",
    whichList: "Which list?",
    choices: "Choices",
    addChoice: "Add a choice",
    removeChoice: "Remove {value}",
    needed: "Every entry needs this",
    startsAs: "Starts as",
    nothing: "Nothing",
    up: "Move {detail} up",
    down: "Move {detail} down",
    remove: "Remove {detail}",
    removeHint: "Past entries keep their values, but it isn't shown or asked for any more.",
    privacy: "Privacy",
    see: "Your good bot can see this",
    fill: "Your good bot can fill this in",
    masked: "Hide most of it from your good bot",
    neverStore: "Never take this from a conversation",
    whose: "Whose entry is this?",
    whoseHint:
      "Each entry belongs to this person. Your good bot only ever sees the entries of the person it's talking to.",
    whoseNobody: "Nobody's: it's one shared list",
    whoseLocked:
      "This can't change now that the list has entries: each one already belongs to someone.",
    save: "Save",
    cancel: "Cancel",
    edit: "Change {detail}",
  },

  rules: {
    add: "Add a rule",
    none: "No rules yet. Add one to stop double bookings or a full class.",
    count: "{n} rules",
    countOne: "1 rule",
    which: "Which kind of rule?",
    remove: "Remove this rule",
    save: "Add the rule",
    cancel: "Cancel",
    kinds: {
      unique: "Only one entry per…",
      capacity: "At most a number of entries per…",
      limit: "At most a number per person",
      moves: "A choice can only move in order",
    },
    unique: "Only one entry per {detail}.",
    capacity: "At most {n} entries per {detail}.",
    capacityFrom: "As many entries per {detail} as its {number}.",
    limit: "At most {n} per person.",
    moves: "{detail} can only move like this:",
    move: "{from} can move to {to}.",
    startsAs: "New entries start as {values}.",
    notCounting: "Not counting entries whose {detail} is {values}.",
    or: "or",
    exampleUnique: "So two people can't book the same {detail}.",
    // SV3-23 (E-23b): "a event". COPY: needs approval (SV3-23)
    exampleCapacity: "So each {detail} stops taking entries once it's full.",
    exampleLimit: "So one person can't hold more than {n} at a time.",
    exampleMoves: "So nothing skips a step: an entry moves only the way you set here.",
    form: {
      detail: "Per",
      howMany: "How many",
      fixed: "A number",
      fromDetail: "Its own number",
      notCounting: "Not counting entries whose",
      is: "is",
      from: "From",
      canMoveTo: "Can move to",
      startsAs: "New entries start as",
      countEvery: "Count every entry",
    },
    broken: "{n} entries already break this rule. Change them first, or adjust the rule.",
    open: "Open {title}",
  },

  assistant: {
    find: "Look things up in it",
    add: "Add entries",
    change: "Change entries",
    doIt: "Do it",
    never: "Never",
    mightSay: "It might say",
    exampleFind: "“{title} is free. Shall I book it?”",
    exampleFindPlain: "“Here's what I found in {list}.”",
    exampleBook: "“Done: you're booked for {title}.”",
    exampleAdd: "“Done: I've added that to {list}.”",
    exampleChange: "“Done: I've changed that for you.”",
    noFill: "Add and Change appear once a detail lets your good bot fill it in.",
    // A list another list books (Tables, booked through Reservations) (chunk 8a).
    bookedThrough: "Your good bot books these through {list}: each booking is added there.",
    bookThroughOff: "To let your good bot book these, turn on Add entries in {list}.",
    firstNote:
      "Your good bot will book only after the person confirms. Check new entries for the first few days.",
    gotIt: "Got it",
    // Q3-fast Part 2b: the owner's own line for the list, under its playbook.
    instructionLabel: "How should your good bot use this list?",
    instructionHint:
      'Optional. For example: "Always mention the size chart". It can\'t change your safety rules.',
    instructionSave: "Save",
    // Q4 H12 (P1-25): a warning at the limit instead of cutting the text silently.
    instructionCount: (n: number) => `${n} of 300 characters`,
    instructionTooLong: "That's longer than 300 characters. Shorten it to save it.",
    instructionSaved: "Saved",
  },

  setup: {
    title: "Start from a ready-made list",
    step: "Step {n} of {total}",
    steps: {
      choose: "Choose a list",
      yours: "Make it yours",
      times: "Add times",
      assistant: "Let your good bot use it",
      tryIt: "Try it",
    },
    next: "Next",
    back: "Back",
    skip: "Skip",
    skipForNow: "Skip for now",
    done: "Done",
    close: "Close",
    use: "Use this list",
    comesWith: "Comes with {list}",
    peopleAsk: "People can ask",
    keeps: "What it keeps",
    have: "You already have it",
    adding: "Setting it up…",
    ready: "{list} is ready.",
    failed: "Couldn't set it up. Try again.",
    yoursTitle: "Make {list} yours",
    yoursBody: "These are examples to get you started. Replace them with your own.",
    example: "Example",
    addChoice: "Add",
    choicePlaceholder: "Add {detail}",
    needOne: "Add at least one of your own.",
    timesTitle: "Add the times people can book",
    timesBody: "Pick the days and hours. You can change or remove any of them later.",
    assistantTitle: "What can your good bot do with {list}?",
    assistantBody:
      "Start with looking things up. Turn on Add and Change once you've tried a booking in Try it.",
    tryTitle: "Try it out",
    tryBody: "Ask your good bot what a customer would. Nothing you do in Try it is saved.",
    tryOpen: "Open Try it",
    finish: "Go to {list}",
  },

  repeat: {
    open: "Repeat weekly",
    title: "Repeat weekly until",
    days: "Days",
    weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    from: "From",
    until: "Until",
    every: "Every",
    minutes: "{n} minutes",
    hour: "1 hour",
    endDate: "Repeat until",
    count: "This adds {n} {list}.",
    countOne: "This adds 1 entry.",
    nothing: "That adds nothing. Check the days and times.",
    skipped: "{n} are already there, so they're skipped.",
    // Q4 H12 (P2-1: "1 are already there").
    skippedOne: "1 is already there, so it's skipped.",
    first: "The first few:",
    add: "Add them",
    adding: "Adding…",
    added: "Added {n} {list}.",
    tooMany: "That's more than 500 at once. Choose an earlier end date.",
    checking: "Counting…",
    forEach: "For each one",
    fillFirst: "Fill in {detail} first.",
    forEachHint: "Every time you add gets these.",
    // Several practitioners, tables or teachers in one batch (chunk 8a).
    eachHint: "Add one or more. Each gets every time above.",
    eachAdd: "Add {detail}",
    eachRemove: "Remove {value}",
  },

  scratch: {
    title: "Start a new list",
    name: "What's it called?",
    placeholder: "Orders, Rooms, Waiting list…",
    hint: "You'll add its details next.",
    create: "Create the list",
  },

  tryIt: {
    // Q4 B4: the same words as the reply's own line.
    testOnly: "Test only, not saved: Try it never saves bookings or details.",
  },

  purpose: {
    limitLabel: "What it can't do yet",
    books: "It books into your {list} list. It can't take payments yet.",
    /** The purposes' honest limits, as onboarding's cards have them (deck §24). */
    enquiries:
      "It can't take payments yet. It sends you each new enquiry by email, and books when you add an Appointments list.",
    training: "It doesn't keep track of each person's progress yet.",
  },
};
