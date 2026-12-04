/**
 * Ally admin → Learning: one home for building and running courses and roleplays.
 * New strings only. Every line below is new wording. // COPY: needs approval
 */
export const LEARNING_COPY = {
  title: "Ally Learning",
  subtitle:
    "Everything for the courses and roleplays your learners take, in one place: build them, keep their building blocks in order, and see how learners are doing.",
  viewsLabel: "Views in this section",
  noAccessTitle: "You don't have access to any part of Ally Learning",
  noAccessBody:
    "Each section needs the switch and permission its screen already needs. Ask a platform admin to give you the ones for courses, roleplays, the library or learners.",
  sections: {
    overview: {
      label: "Overview",
      purpose: "Start here. What needs you, and a shortcut to every common task.",
    },
    courses: {
      label: "Courses",
      purpose:
        "Build, review and publish the courses learners take, by hand or with Course Copilot.",
      tasks: ["Build a course with Course Copilot", "Edit or publish a course", "Assign a course"],
      views: {
        list: {
          label: "Courses",
          hint: "Every course, with its status. Open one to edit its items, completion rules and who it is assigned to.",
        },
        copilot: {
          label: "Course Copilot",
          hint: "Interview an agent about a course, approve its blueprint, and have it build a draft you can edit.",
        },
        tracks: {
          label: "Tracks (old)",
          hint: "The older track format, kept so existing tracks still open. New learning content is built as courses.",
        },
      },
    },
    roleplays: {
      label: "Roleplays",
      purpose:
        "The practice conversations learners have with an AI client, the cases behind them, and the events that score them.",
      views: {
        roleplays: {
          label: "Roleplays",
          hint: "Every roleplay. Build one with the roleplay agent or by hand, then preview, publish or archive it.",
        },
        cases: {
          label: "Cases",
          hint: "Client cases that several roleplays can share.",
        },
        events: {
          label: "Events",
          hint: "The things a learner does well or badly in a conversation, detected live and used to score it.",
        },
      },
    },
    library: {
      label: "Library",
      purpose:
        "What courses and roleplays are built from, kept in one place so they stay consistent.",
      views: {
        characters: {
          label: "Characters",
          hint: "The people learners talk to in roleplays: their story, personality and voice.",
        },
        competencies: {
          label: "Competencies",
          hint: "The skills roleplays and courses train, each with the behaviours that show it.",
        },
        components: {
          label: "Component Library",
          hint: "Ready-made course items (articles, quizzes, games) to reuse across courses.",
        },
      },
    },
    learners: {
      label: "Learners",
      purpose:
        "How learners are doing: their roleplay sessions, their debriefs and the badges they earn.",
      views: {
        logs: {
          label: "Roleplay logs",
          hint: "Every roleplay session across organisations, with its score and transcript. Preview runs are left out.",
        },
        debriefs: {
          label: "Debriefs",
          hint: "The coaching debriefs learners get after a roleplay, and the ones waiting for review.",
        },
        badges: {
          label: "Badges",
          hint: "The badges learners earn, and which organisations can award them.",
        },
      },
    },
  },
  overview: {
    attentionTitle: "What needs you",
    attentionHint: "Read live from Course Copilot. Each card opens the place to deal with it.",
    open: "Open",
    allClear: "All clear",
    blueprints: {
      some: (n: number) => `${n} course blueprint${n === 1 ? "" : "s"} waiting for approval`,
      none: "No blueprints waiting for approval",
      hint: "Course Copilot builds a course only after you approve its blueprint.",
    },
    failed: {
      some: (n: number) => `${n} course build${n === 1 ? "" : "s"} failed`,
      none: "No failed course builds",
      hint: "Open a failed build to see what went wrong and try again.",
    },
    drafts: {
      some: (n: number) => `${n} built course${n === 1 ? "" : "s"} not published yet`,
      none: "Every built course is published",
      hint: "Built by Course Copilot and ready to review, but learners can't see them yet.",
    },
    tasksTitle: "What do you want to do?",
    tasksHint: "Pick a job. It opens the right place.",
  },
  tasks: [
    {
      id: "copilot",
      label: "Build a course with Course Copilot",
      section: "courses",
      view: "copilot",
    },
    { id: "course", label: "Find, edit or publish a course", section: "courses" },
    { id: "roleplay", label: "Build or edit a roleplay", section: "roleplays" },
    { id: "event", label: "Add or change a scoring event", section: "roleplays", view: "events" },
    {
      id: "character",
      label: "Find or create a character",
      section: "library",
      view: "characters",
    },
    {
      id: "competency",
      label: "Edit a competency and its behaviours",
      section: "library",
      view: "competencies",
    },
    {
      id: "component",
      label: "Reuse a ready-made course item",
      section: "library",
      view: "components",
    },
    {
      id: "logs",
      label: "Look up a learner's roleplay sessions",
      section: "learners",
      view: "logs",
    },
    { id: "debrief", label: "Review debriefs", section: "learners", view: "debriefs" },
    { id: "badge", label: "Create or change a badge", section: "learners", view: "badges" },
  ] as { id: string; label: string; section: string; view?: string }[],
} as const;
