/**
 * Wording for the assistant workspace (book plan P6). Sources, in order of weight:
 * - "stories": the Assistant Book Stories (F1, F2, C7, C9, C12) quote the words;
 * - "P0 copy": `plans/assistant-book/design-sprint/state-copy.md` (written for the design
 *   sessions, not yet tried with authors);
 * - lines marked `// COPY: needs approval` have no source and were written here.
 * The Context Library could not be searched for this phase (its MCP failed to connect).
 */

import type { AssistantLeverGroup } from "@types";

const n = (count: number, one: string, many: string) => (count === 1 ? one : many);

export const WS = {
  // COPY: needs approval
  region: "Good bot workspace",
  // Good Bots phase 3: the progress strip across the top. COPY: needs approval
  progress: {
    label: "Progress",
    steps: {
      purpose: "Purpose",
      people: "People",
      knowledge: "Knowledge",
      answers: "Answers",
      safety: "Safety",
      sessions: "Sessions",
      testing: "Testing",
      goLive: "Go live",
    },
    state: {
      done: "done",
      next: "next",
      blocks: "needed before going live",
      todo: "not yet",
      live: "live",
    },
    jump: (step: string) => `Go to ${step}`,
    // TE1 UI: the steps as one line in the Create screen's header. COPY: needs approval (TE1 UI)
    compact: {
      step: (step: string) => `Step: ${step}`,
      count: (done: number, total: number) => `${done} of ${total} done`,
      ready: "Ready to go live",
      live: "It's live",
      details: (list: string) => `Progress: ${list}`,
    },
  },
  panes: {
    // stories F1: "the form, the copilot and the test"
    form: "Form",
    copilot: "Copilot",
    test: "Test",
    // COPY: needs approval
    toggles: "Panes to show",
    // COPY: needs approval
    toggleHint: (label: string, open: boolean) => (open ? `Hide ${label}` : `Show ${label}`),
    // COPY: needs approval
    divider: (a: string, b: string) => `Resize ${a} and ${b}`,
    // COPY: needs approval
    share: (label: string, pct: number) => `${label} ${pct}%`,
    // COPY: needs approval
    lastPane: "At least one pane stays open.",
  },
  strip: {
    // COPY: needs approval
    label: "Form summary",
    // P0 copy, slim form strip
    essentials: (done: number, total: number) => `${done} of ${total} essentials done`,
    todo: (count: number) => `${count} ${n(count, "thing", "things")} left to add`,
    goLive: (count: number) => `Before you go live (${count})`,
    openForm: "Open form",
    // COPY: needs approval
    essentialsHint:
      "Essentials are what the good bot needs before it can answer well: what it is for, who it serves, its name, its language and something it knows. The list may change after the design sessions.",
    // COPY: needs approval
    goLiveDone: "Ready to go live",
    // COPY: needs approval
    openStep: (step: string) => `Open: ${step}`,
    // P0 copy, change chip
    chip: (label: string) => `${label} updated`,
    // COPY: needs approval
    chipsLabel: "Changed while the form was closed",
  },
  essentials: {
    // stories B3 (provisional until P5 and the design sessions)
    purpose: "What it is for",
    audience: "Who it serves",
    name: "Name",
    language: "Language",
    knowledge: "Something it knows",
  },
  goLiveItems: {
    // COPY: needs approval (the go-live screen's own wording lives in Onboarding/create/copy.ts)
    // COPY: needs approval (RX1 C5: was "Who it serves", the same as the interview's question)
    audience_age: "Age group",
    human_contact: "How people reach a person",
    purpose: "What it is for",
    safety_terms: "Accept the safety terms",
    crisis_check: "Check the crisis reply",
    // MD1: TEXTS-MD1.md, approved 4 Dec 2026.
    clinical_approval: "Clinical lead's approval",
    organisation_only: "Only your staff",
    pack_checks: "Must-pass questions",
    // SS1 S7. COPY: needs approval
    session_consent: "Consent for people under 18",
  } as Record<string, string>,
  head: {
    // stories C7
    history: "History",
    waiting: (count: number) => `Waiting to go live (${count})`,
    // COPY: needs approval
    close: "Close",
  },
  working: {
    // P0 copy, long-job step names
    reading: (title: string) => `Reading ${title}`,
    // COPY: needs approval
    label: "Working",
    // P0 copy
    more: (count: number) => ` and ${count} more`,
    // P0 copy, "You can leave"
    leave: "You can leave this page. We'll keep working and show “Ready” when it's done.",
  },
  form: {
    // COPY: needs approval
    label: "Good bot settings",
    /**
     * Good Bots phase 2: the lever catalogue's eight groups, each with the one question it answers.
     * The server sends them with the settings (ally-be `LEVER_GROUP_INFO`) and its words win; these
     * stand in until the settings load, and for a server that doesn't send them yet.
     */
    // COPY: needs approval. Every label and question in `groups`.
    groups: {
      about: { label: "About the bot", question: "Who is it, and who is it for?" },
      knowledge: { label: "Knowledge", question: "What does it know?" },
      answers: { label: "Answers", question: "How does it answer?" },
      conversations: { label: "Conversations", question: "What does a conversation look like?" },
      actions: { label: "Actions", question: "What can it do?" },
      safety_privacy: { label: "Safety and privacy", question: "How does it keep people safe?" },
      channels: { label: "Channels", question: "Where can people reach it?" },
      running: {
        label: "Running it",
        question: "Who runs it, what does it cost, and is it working?",
      },
    } as Record<AssistantLeverGroup, { label: string; question: string }>,
    // stories C6
    goLive: "Before you go live",
    // COPY: needs approval
    jump: "Form sections",
    // COPY: needs approval
    loading: "Loading the settings…",
    // COPY: needs approval
    loadFailed: "The settings didn't load.",
    // COPY: needs approval
    retry: "Try again",
    // stories G4
    waiting: "Waiting to go live",
    // COPY: needs approval
    stagedHint:
      "This good bot is live: a change here waits in “Waiting to go live” until you apply it.",
    // COPY: needs approval
    asksFirst: "Asks first",
    // COPY: needs approval
    asksFirstHint: "Safety and access changes need a confirm before they are saved.",
    // COPY: needs approval
    confirm: (label: string) =>
      `Change ${label.toLowerCase()}? This affects safety or who can use it.`,
    // COPY: needs approval. Good Bots phase 1: a reading level or model Ally set by hand.
    custom: "Custom",
    // COPY: needs approval. Good Bots phase 2: nothing set yet, so the suggestion is used.
    suggested: (why: string) => `Suggested from what it's for. ${why}`,
    // COPY: needs approval
    keepSuggested: "Keep this",
    // COPY: needs approval
    confirmYes: "Confirm",
    // COPY: needs approval
    confirmNo: "Cancel",
    // COPY: needs approval
    saving: "Saving…",
    // COPY: needs approval
    saved: "Saved",
    // P0 copy, save failed
    failed: "Couldn't save. Check your connection, then try again. Your text is still here.",
    // COPY: needs approval
    invalidJson:
      "That isn't valid. Check the brackets and quotes, or ask the copilot to change it.",
    // COPY: needs approval
    authorOnly: "Only an Author can change this.",
    // COPY: needs approval
    viewOnly: "You can read this but not change it.",
    // COPY: needs approval
    costLocked: "An Author has locked the cost settings.",
    // COPY: needs approval
    costLock: "Only Authors change cost settings",
    // COPY: needs approval
    costLockHint:
      "When on, Editors can't change the AI model, how much knowledge it reads per answer, or the spending and page limits. You and other Authors still can.",
    // COPY: needs approval
    advanced: "Advanced value",
    // COPY: needs approval
    advancedHint:
      "This setting has several parts. Edit it carefully, or ask the copilot to change it for you.",
    // COPY: needs approval
    lines: "One per line",
    // COPY: needs approval
    empty: "Not set",
  },
  held: {
    // stories C9: the copilot's change is held as a suggestion with Use and Dismiss
    // COPY: needs approval (sentence)
    heading: (who: string) => `${who} changed this while you were typing:`,
    copilot: "The copilot",
    // COPY: needs approval
    someone: "Someone",
    use: "Use",
    dismiss: "Dismiss",
    // COPY: needs approval
    kept: "Your text will replace that change when you save.",
    // COPY: needs approval
    changed: "Changed just now",
  },
  toast: {
    // stories C7: "Greeting updated. Undo"
    undo: "Undo",
    // COPY: needs approval
    undone: "Undone",
    // COPY: needs approval
    undoFailed: "That couldn't be undone. It may have changed since.",
  },
  history: {
    // stories C7
    title: "History",
    // P0 copy, empty state
    empty: "No changes yet. Changes you or the copilot make will show here, with Undo.",
    // COPY: needs approval
    loading: "Loading the history…",
    // COPY: needs approval
    failed: "The history didn't load.",
    filter: {
      // stories C7: "I can filter by source"
      label: "Show",
      all: "All",
      form: "Form",
      copilot: "Copilot",
      // COPY: needs approval
      knowledge: "Knowledge",
    },
    // stories C7
    undo: "Undo",
    restore: "Restore this version",
    liveNow: "Live now",
    waiting: "Waiting to go live",
    // COPY: needs approval
    undone: "Undone",
    // COPY: needs approval
    discarded: "Discarded",
    // COPY: needs approval
    by: (who: string) => who,
    // COPY: needs approval
    copilot: "Copilot",
    // COPY: needs approval
    someone: "Someone",
    // COPY: needs approval
    system: "Ally",
    // COPY: needs approval
    was: "Was",
    // COPY: needs approval
    now: "Now",
    // COPY: needs approval
    details: "Details",
    // COPY: needs approval
    failed409: "That couldn't be done. It may have changed since.",
    // AF3-M: the action log, the Copilot's changes and analyses across every bot you work on.
    allBots: {
      // COPY: needs approval
      filter: "Copilot · all your bots",
      // COPY: needs approval
      empty: "The Copilot hasn't changed or worked anything out on your bots yet.",
      // COPY: needs approval
      failed: "The Copilot's log didn't load.",
      // COPY: needs approval
      analysis: (bots: string[]) => `Worked out numbers from ${bots.join(", ")}`,
      // COPY: needs approval
      read: (name: string, rows: number) => `${name}: ${rows} ${n(rows, "row", "rows")}`,
      // COPY: needs approval
      gave: (numbers: number, tables: number, charts: number) =>
        [
          numbers ? `${numbers} ${n(numbers, "number", "numbers")}` : "",
          tables ? `${tables} ${n(tables, "table", "tables")}` : "",
          charts ? `${charts} ${n(charts, "chart", "charts")}` : "",
        ]
          .filter(Boolean)
          .join(", "),
      // COPY: needs approval
      didNotRun: "It didn't finish.",
      // COPY: needs approval
      receipt: "Receipt",
      // COPY: needs approval
      code: (sha: string) => `Code fingerprint ${sha}`,
      // COPY: needs approval
      undoThere: "Undo is on this change in that bot's History.",
      // XB-3 (approved)
      open: "Open",
    },
  },
  waiting: {
    // stories C7
    title: "Waiting to go live",
    applyAll: "Apply all",
    discard: "Discard",
    // P0 copy, empty state
    empty: "Nothing waiting. Changes that affect answers will wait here until you apply them.",
    // COPY: needs approval
    applied: (count: number) => `${count} ${n(count, "change", "changes")} applied.`,
    // COPY: needs approval
    notApplied: (field: string, code: string) =>
      code === "credits_required"
        ? `${field}: needs credits to apply.`
        : code === "cost_locked"
          ? `${field}: an Author has locked this.`
          : code === "changed_since"
            ? `${field}: changed somewhere else since, so it was left waiting. Discard it, or change it again.`
            : code === "set_by_ally"
              ? `${field}: set by Ally, so it was left waiting. Discard it.`
              : code === "lever_held"
                ? `${field}: left waiting with the rest of this setting, so it never goes live by halves.`
                : code === "book_regrouping"
                  ? `${field}: the knowledge is being reorganised. Apply again when that has finished.`
                  : `${field}: not applied.`,
    // COPY: needs approval
    failed: "Apply didn't finish. Nothing was lost; try again.",
    // COPY: needs approval
    knowledgeNote:
      "Passages the copilot adds wait here too. Passages you type in the knowledge book go live straight away.",
    passage: {
      // COPY: needs approval
      title: "New passage",
      // COPY: needs approval
      note: "Added by the copilot. People don't get it until you apply it. Your version in the test pane already uses it.",
      // COPY: needs approval. Names the knowledge in Apply's "not applied" line.
      sources: "New knowledge",
    },
    // COPY: needs approval
    yours: "Waiting",
    conflict: {
      // COPY: needs approval
      tag: "Changed since",
      // COPY: needs approval
      body: (now: string) =>
        `Someone saved this another way after you changed it. It now says: ${now}. Apply leaves it alone; discard yours, or change it again.`,
    },
  },
  preview: {
    // stories F2: "Greeting updated"
    changed: (summary: string) => summary,
    // COPY: needs approval
    dismiss: "Dismiss note",
  },
  home: {
    // COPY: needs approval
    tabs: "Copilot and history",
  },
  /** TE1 UI: a good bot's page as one shell; the side panel's names. */
  shell: {
    // The same words as the checklist's "Try it" (pages/AssistantHome/copy/checklist.ts).
    tryIt: "Try it",
    // TE1 UI: the bot page header's Edit, before Try it; it opens About the bot.
    // COPY: approved (TE1 UI, 11 Dec)
    edit: "Edit",
    // Copilot-first split: shows or hides the form between the Copilot and the preview.
    // COPY: proposed (copilot-first builder, 11 Dec)
    form: "Settings",
    preview: "Preview",
    // The drag line between the preview and the rest.
    // COPY: proposed (copilot-first builder, 11 Dec)
    resize: "Resize the preview",
    // One line beside each pane's heading: the Copilot edits the form, the form edits the bot,
    // the preview shows the bot. COPY: proposed (copilot-first builder, 11 Dec)
    hints: {
      preview: "the bot, as people meet it",
      form: "edits the bot",
      copilot: "edits the settings for you",
    },
    // COPY: proposed (copilot-first builder, 11 Dec)
    resizeForm: "Resize the settings",
    // The two header switches say what a click does. COPY: proposed (copilot-first builder, 11 Dec)
    toggle: {
      showCopilot: "Show Copilot",
      hideCopilot: "Hide Copilot",
      showSettings: "Show settings",
      hideSettings: "Hide settings",
      // FX15 F8: Settings opens in the Copilot's place. COPY: approved by Shehbaz 16 Dec
      backToCopilot: "Back to Copilot",
    },
    // The icon that opens the form's sections list.
    // COPY: proposed (copilot-first builder, 11 Dec)
    sections: "Jump to a section",
  },
  /** OX1 §1: the setup navigator and the centre switch (TEXTS-OX1 N7, N9, N11–N13, C1, H1–H7). */
  nav: {
    // COPY: approved (TE1 UI, 11 Dec)
    label: "Edit your bot",
    // The screens that aren't one of the eight groups (the groups' names come with the settings).
    sections: {
      // TEXTS-OX1 N7
      exactAnswers: "Exact answers",
      // COPY: needs approval (the gaps screen's title until F3's screen names it)
      gaps: "Questions it can't answer yet",
    } as Record<string, string>,
    // TEXTS-OX1 N9: screen-reader names for the state marks
    state: { done: "Done", needsYou: "Needs you", locked: "Locked" },
    // TEXTS-OX1 N11
    hide: "Hide setup",
    show: "Show setup",
    // TEXTS-OX1 N13
    menu: "Open setup menu",
    // TEXTS-OX1 N12
    tabs: { setup: "Setup", copilot: "Copilot", test: "Test" },
    // COPY: needs approval
    tabsLabel: "Workspace",
    // TEXTS-OX1 H2: the Exact answers screen's lead line (a group's lead is its question).
    leads: {
      exactAnswers:
        "It gives these word for word, and they always come before your website and documents. Never used for a crisis message.",
    } as Record<string, string>,
    // COPY: needs approval
    empty: "Nothing to set here yet.",
  },
  // TEXTS-OX1 C1
  mode: {
    copilot: "Copilot",
    hand: "Edit by hand",
    // COPY: needs approval
    label: "How to make changes",
  },
} as const;
