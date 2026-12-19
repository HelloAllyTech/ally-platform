/**
 * Ally admin → Assistants admin: Ally staff's one home for running the Assistants product.
 * New strings only, never inside `COPY`. Every line below is new wording. // COPY: needs approval
 */
export const ASSISTANTS_ADMIN_COPY = {
  title: "Good Bots admin",
  subtitle:
    "Everything Ally staff run for the Good Bots product, in one place: what builders have, what it costs, what keeps people safe, and how to launch and support it.",
  navLabel: "Sections",
  viewsLabel: "Views in this section",
  loadingAccess: "Checking your access…",
  /** FX2 §6: an owner who opens this page (no Ally admin permission at all). */
  notForYou: "This page is for the Ally team.",
  loadingSection: "Loading…",
  sections: {
    overview: {
      label: "Overview",
      purpose: "Start here. What needs you today, and a shortcut to every common task.",
    },
    credits: {
      label: "Builders & credits",
      purpose:
        "Every builder pays for building, testing and customer replies out of credits that only Ally staff grant.",
      tasks: [
        "Grant or adjust credits",
        "Move a chatbot's budget to another builder",
        "See each builder's balance, budgets and grant history",
        "Give every builder their starting credits",
      ],
    },
    pricing: {
      label: "Pricing & costs",
      purpose: "What the product costs Ally to run, and the prices behind it.",
      views: {
        costs: {
          label: "Costs",
          hint: "What AI and WhatsApp spend came to, by day, by chatbot and by customer, with alerts and an export.",
        },
        models: {
          label: "Model prices",
          hint: "Every AI model with its price per million tokens. A model with no price is costed at a pessimistic fallback and raises an alert.",
        },
        whatsapp: {
          label: "WhatsApp rates",
          hint: "Meta's per-message rates by country and category, used to cost WhatsApp conversations.",
        },
      },
    },
    // MESH1. COPY: needs approval.
    models: {
      label: "Models & routing",
      purpose:
        "Which AI model each Assistant job uses, which jobs go through OpenRouter, and how those calls are going.",
      tasks: [
        "See calls, failures, time and cost per job",
        "Change a job's model",
        "Set or replace the OpenRouter key",
        "Send every call direct in an emergency",
        "Compare routes on the test bench",
      ],
      views: {
        live: {
          label: "Live",
          hint: "Every Assistant model call from the call log, by job: how many, how many failed, how long they took and what they cost.",
        },
        map: {
          label: "Model map",
          hint: "The model each job uses and the one it falls back to. Crisis and safety jobs are shown but change only in code.",
        },
        list: {
          label: "Model list",
          hint: "The models you can map to a job, and the ones builders can pick for their own Assistant.",
        },
        key: {
          label: "OpenRouter key",
          hint: "The key every call through OpenRouter uses. Stored encrypted; only its last 4 characters are ever shown.",
        },
        emergency: {
          label: "Emergency switch",
          hint: "Send every Assistant call straight to its vendor, if OpenRouter is down or a key leaks.",
        },
        bench: {
          label: "Test bench",
          hint: "Run the crisis suite, answer checks and building checks through each route and compare them: crisis first, then quality, time and cost per job.",
        },
        proposals: {
          label: "Proposals",
          hint: "Which model does best for each job, from the test bench and real use. Approve, reject or snooze a proposed change to Ally's default; roll one back in one click.",
        },
        safetyModels: {
          label: "Safety models",
          hint: "Change the model behind one Assistant's crisis check or safety judges. Every change is checked with the crisis suite in each of its languages first.",
        },
        rehearsal: {
          label: "Dress rehearsal",
          hint: "Convert Assistants to the new per-part settings on copies first, and see what would change before anything goes live.",
        },
      },
    },
    safety: {
      label: "Safety",
      purpose:
        "Safety packs decide how every chatbot handles risk. A release goes live only after it passes the crisis check in every supported language.",
      tasks: [
        "Draft, test and release a pack",
        "Roll a pack back",
        "See which chatbots use which pack",
      ],
      note: {
        text: "The fixed crisis, STOP and HELP replies are reworded under",
        linkLabel: "Defaults & library → Quick replies",
      },
    },
    content: {
      label: "Defaults & library",
      purpose:
        "What every chatbot starts from, and the shared material they can draw on. Changing a default never overwrites what a builder has set themselves.",
      views: {
        settings: { label: "Starting settings" },
        replies: { label: "Quick replies" },
        library: {
          label: "Knowledge library",
          hint: "Shared documents any chatbot can draw on, including the curated pool.",
        },
        shelf: {
          label: "Shelf",
          hint: "Ready-made parts builders can add: seed them from the templates, sign off the ones that need a clinician, take one off.",
        },
        shelfSuggestions: {
          label: "Shelf suggestions",
          hint: "Parts builders offered to Ally. Accept one into the shelf, or decline it with a note.",
        },
        templates: {
          label: "Templates",
          hint: "The use-case templates owners start from. Edit a built-in, copy one, or build a new one, then publish it when it passes the checks.",
        },
        channels: {
          label: "Channels & numbers",
          hint: "Every WhatsApp number and which chatbot answers it.",
        },
      },
    },
    support: {
      label: "Support",
      purpose:
        "Find any builder's chatbot and open it read-only. Every search and every read is logged, and the owner can see who looked.",
      tasks: ["Search by chatbot name or owner", "Open a chatbot read-only"],
    },
    launch: {
      label: "Launch & data",
      purpose:
        "The few jobs that run outside this screen: kill switches, the launch order, and the data clean-ups that can't be undone.",
      views: {
        switches: {
          label: "Kill switches",
          hint: "Every feature can be turned off without a deploy. This is what each switch does and how to flip it.",
        },
        checklist: {
          label: "Launch checklist",
          hint: "The order to release and switch things on, with what to check at each step.",
        },
        // UX3 Part 2. // COPY: needs approval
        onboarding: {
          label: "How setup goes",
          hint: "The new onboarding: where people stop, time to a working answer and to on, and how easy it was.",
        },
        data: {
          label: "Data clean-up",
          hint: "Retention, memory deletion and the unpublish backfill. Always dry-run first.",
        },
      },
    },
  },
  overview: {
    attentionTitle: "Needs your attention",
    attentionHint: "Live from the product. Each card opens the place to fix it.",
    allClear: "All clear",
    open: "Open",
    credits: {
      out: (n: number) =>
        n === 1 ? "1 builder is out of credits" : `${n} builders are out of credits`,
      low: (n: number) => (n === 1 ? "1 builder is running low" : `${n} builders are running low`),
      ok: "Every builder has credits",
      hint: "Out means a free balance of zero: they can't build or test. Low is under $5.",
    },
    models: {
      some: (n: number) => (n === 1 ? "1 model has no price" : `${n} models have no price`),
      none: "Every model in use is priced",
      hint: "Usage on an unpriced model is costed at a pessimistic fallback.",
    },
    costs: {
      some: (n: number) => (n === 1 ? "1 cost alert" : `${n} cost alerts`),
      none: "No cost alerts",
      hint: "Spend spikes and per-conversation alerts from the Costs view.",
    },
    safety: {
      hintOn: "Every chatbot uses its pack's current release.",
      off: "Safety pack releases are switched off",
      on: (n: number) =>
        n === 1 ? "1 safety pack on a release" : `${n} safety packs on a release`,
      hint: "When off, every chatbot uses the packs written in code.",
    },
    numbersTitle: "This month so far",
    spendMonth: "AI and WhatsApp spend this month",
    spendToday: "Spent today",
    builders: "Builders with an account",
    tasksTitle: "What do you want to do?",
    tasksHint: "Pick a job. It opens the right place.",
    loadFailed: "Couldn't load this card.",
  },
  tasks: [
    { id: "grant", label: "Give a builder more credits", section: "credits" },
    { id: "transfer", label: "Move a chatbot's budget to another builder", section: "credits" },
    { id: "price", label: "Add or fix a model's price", section: "pricing", view: "models" },
    {
      id: "spend",
      label: "See what the product cost this month",
      section: "pricing",
      view: "costs",
    },
    { id: "pack", label: "Release or roll back a safety pack", section: "safety" },
    {
      id: "defaults",
      label: "Change what new chatbots start with",
      section: "content",
      view: "settings",
    },
    { id: "reply", label: "Reword a fixed or locked reply", section: "content", view: "replies" },
    {
      id: "library",
      label: "Add to the shared knowledge library",
      section: "content",
      view: "library",
    },
    {
      id: "templates",
      label: "Build or publish a use-case template",
      section: "content",
      view: "templates",
    },
    {
      id: "number",
      label: "Connect or move a WhatsApp number",
      section: "content",
      view: "channels",
    },
    { id: "look", label: "Look inside a builder's chatbot, read-only", section: "support" },
    {
      id: "switch",
      label: "Turn a feature off in an emergency",
      section: "launch",
      view: "switches",
    },
    { id: "launch", label: "Run the launch steps in order", section: "launch", view: "checklist" },
    {
      id: "retention",
      label: "Check or run the data retention sweep",
      section: "launch",
      view: "data",
    },
  ] as { id: string; label: string; section: string; view?: string }[],
  /** MESH5: the official shelf and builders' suggestions. // COPY: needs approval (MESH5 Stop 3) */
  shelf: {
    lede: "Parts every builder can add: lists, sessions, rules and exact answers made from Ally's templates. A part that touches health or young people waits for a clinician's sign-off before builders see it.",
    off: "The shelf is off. Turn on MESH_SHELF_ENABLED to use it.",
    seed: "Add the template parts the shelf doesn't have yet",
    seeded: "Parts added:",
    part: "Part",
    kind: "Kind",
    status: "Status",
    needsClinician: "needs a clinician",
    awaiting: "Awaiting review",
    published: "On the shelf",
    reviewedBy: "Clinician reviewed by",
    retired: "Taken off the shelf",
    draft: "Draft",
    signOff: "Sign off as clinician",
    retire: "Take off the shelf",
    failed: "That didn't work. Try again.",
    suggestionsLede:
      "Parts builders suggested. Names, numbers and links were taken out before they reached you. Accepting adds a copy to the official shelf; the builder's own part doesn't change.",
    noSuggestions: "No suggestions waiting.",
    note: "Why not (the builder sees this)",
    acceptClinician: "Accept, needs a clinician",
    accept: "Accept",
    decline: "Decline",
  },
} as const;
