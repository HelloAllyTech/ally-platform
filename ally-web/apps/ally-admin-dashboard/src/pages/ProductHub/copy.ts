import type {
  HubAgent,
  HubAnswerer,
  HubDecisionKey,
  HubDecisionRole,
  HubEvidenceRule,
  HubRequirement,
} from "@api/productHub";

/**
 * Every word the Product Hub shows, once. Plain words only: no system terms (toggle, version id,
 * matrix, enum values) reach a label. The Hub is owner-only while it is built, so this stays
 * English-only like the rest of the admin dashboard.
 */
export const hubCopy = {
  title: "Product Hub",
  header: {
    nav: "Product Hub",
    home: "Home",
    needsYou: "Needs you",
    needsYouCount: (n: number) => (n === 1 ? "1 waiting on you" : `${n} waiting on you`),
    roadmap: "Roadmap",
    tools: "Tools",
    toolsHint: "The old Roadmap's tools, while the Hub takes over from it",
    settings: "Settings",
    signedInAs: (name: string) => `Signed in as ${name}`,
    you: "you",
  },
  tools: {
    oldRoadmap: "Old Roadmap",
    bugs: "Bugs",
    strategy: "Strategy",
    manual: "Product Manual",
    interviews: "User Interviews",
  },
  empty: {
    home: {
      title: "Home",
      what: "This is where you'll write down an idea, or say it, and the Idea agent will talk it through with you. Your ideas and notes will sit here too.",
      now: "Writing ideas comes next. For now, set out what a good idea has to show in Settings.",
      action: "Open Settings",
    },
    needsYou: {
      title: "Needs you",
      what: "Questions people pass to you, and decisions waiting on you, will appear here, newest first.",
      now: "Nothing is waiting on you.",
    },
    roadmap: {
      title: "Roadmap",
      what: "An idea becomes an Opportunity once every piece its type needs is agreed. Opportunities will appear here, each with its leader.",
      now: "Until then, the old Roadmap works as it does today.",
      action: "Open the old Roadmap",
    },
  },
  settings: {
    title: "Settings",
    nav: "Settings",
    sections: {
      people: "People & decisions",
      criteria: "Pieces & criteria",
      types: "Types",
      oldRoadmap: "Old Roadmap",
    },
    readOnly:
      "You can look at these Settings but not change them. Ask the product owner for Settings access.",
    loadFailed: "Settings didn't load.",
    retry: "Try again",
    loading: "Loading Settings…",
    notBuilt: {
      title: "Old Roadmap",
      body: "How each item on the old Roadmap would land in the Hub will be shown here. Nothing on the old Roadmap changes.",
    },
    saved: "Saved",
    saveFailed: "That didn't save.",
    conflict:
      "Someone else saved a change while you were editing. Your edits are still here: reload theirs, then make your change again.",
    reloadLatest: "Load the latest",
    dismiss: "Dismiss",
    cancel: "Cancel",
    save: "Save",
    edited: (version: number, who: string | null, when: string | null) =>
      [`Version ${version}`, who ? `edited by ${who}` : null, when].filter(Boolean).join(" · "),
  },
  people: {
    decisionsTitle: "Decisions",
    decisionsIntro: "Who decides what, once an idea becomes an Opportunity.",
    ownerPicksLeaders: "Product owner picks leaders",
    ownerPicksLeadersOff: "Off: the idea owner picks the leader.",
    ownerPicksLeadersOn: (owner: string) =>
      `On: ${owner} picks for every new Opportunity, and idea owners see a suggestion they can send.`,
    theProductOwner: "the product owner",
    on: "On",
    off: "Off",
    productOwner: "Product owner",
    productOwnerHint: "Owns ideas the agents create, and can hand each one to someone else.",
    nobody: "Nobody yet",
    choosePerson: "Choose a person",
    reminder: "Remind about a passed question after",
    reminderHint: "Then once more, and after that it goes back to whoever passed it.",
    workingDays: (n: number) => (n === 1 ? "1 working day" : `${n} working days`),
    decisionColumns: { decision: "Decision", decidedBy: "Decided by", backup: "Backup" },
    noBackup: "No backup",
    aPerson: "A person…",
    decidedNow: (who: string) => `Right now: ${who}`,
    expertiseTitle: "People & expertise",
    expertiseIntro:
      "Agents suggest who to pass a question to, and who could lead, from these tags.",
    addTag: "Add a tag",
    addPerson: "Add a person",
    all: "All",
    tagFilter: "Filter by tag",
    columns: { person: "Person", expertise: "Expertise", areas: "Areas" },
    everyArea: "Every area",
    defaultFor: (tag: string) => `First asked for ${tag}`,
    noPeople: "Nobody has an expertise tag yet. Add a person to start.",
    noPeopleForTag: (tag: string) => `Nobody has ${tag} yet.`,
    edit: "Edit",
    editPerson: (name: string) => `${name}'s expertise`,
    makeDefault: "Ask first",
    makeDefaultHint: "Agents ask this person first for this tag.",
    tagName: "Tag name",
    newTag: "New tag",
    archiveTag: "Archive this tag",
    archivedTags: "Archived",
    areasLabel: "Areas (optional, comma separated)",
    areasHint: "Leave empty for every area.",
    personLabel: "Person",
  },
  criteria: {
    title: "Pieces & criteria",
    intro:
      "A piece locks by itself the moment all its required checks are met. Changes make a new version; ideas already being interviewed keep theirs.",
    newPiece: "New piece",
    pieces: "Pieces",
    checks: (n: number) => (n === 1 ? "1 check" : `${n} checks`),
    interviewedBy: "Interviewed by",
    defaultExpertise: "Default expertise",
    ideaOwnerToo: "The idea owner can answer",
    none: "None",
    columns: {
      check: "Check",
      answeredBy: "Who can answer",
      metWhen: "Counts as met when",
      required: "Required",
      actions: "Actions",
    },
    yes: "Yes",
    optional: "Optional",
    addCheck: "Add a check",
    editCheck: "Edit",
    moveUp: "Move up",
    moveDown: "Move down",
    remove: "Remove",
    checkLabel: "Check",
    checkWhat: "What must be true, in plain words",
    tag: "Expertise",
    chooseTag: "Choose a tag",
    unsaved: "Unsaved changes",
    discard: "Discard changes",
    saveVersion: "Save as a new version",
    keepVersionNote:
      "Ideas already being interviewed keep the version they started with. New interviews use this one.",
    savedVersion: (n: number) =>
      `Saved as version ${n}. Ideas already being interviewed keep the version they started with.`,
    nothingChanged: "Nothing changed, so no new version was made.",
    requiredFor: "Required for",
    editInTypes: "Edit in Types",
    archivePiece: "Archive this piece",
    archived: "Archived",
    archiveBlocked: "A piece can be archived once no type uses it.",
    pieceName: "Name",
    pieceKey: "Short name for links (lowercase, no spaces)",
    firstCheck: "First check",
    needsRequired: "At least one check must be required.",
    leaveWarning: "You have unsaved changes to this piece's checks. Leave them?",
  },
  types: {
    title: "Types",
    intro:
      "Which pieces each type of idea needs before it becomes an Opportunity. Changes make a new version; ideas already being interviewed keep theirs.",
    type: "Type",
    cellLabel: (type: string, piece: string) => `${piece} for ${type}`,
    save: "Save as a new version",
    unsaved: "Unsaved changes",
    discard: "Discard changes",
    savedVersion: (n: number) =>
      `Saved as version ${n}. Ideas already being interviewed keep the version they started with.`,
    nothingChanged: "Nothing changed, so no new version was made.",
    needsRequired: (type: string) => `${type} needs at least one Required piece.`,
    empty: "There are no types yet.",
  },
};

export const agentLabel: Record<HubAgent, string> = {
  idea: "Idea agent",
  strategy: "Strategy agent",
  prd: "PRD agent",
  design: "Design agent",
  engineering: "Engineering agent",
};

export const answererLabel: Record<HubAnswerer, string> = {
  idea_owner: "Idea owner",
  expertise: "Someone with an expertise",
  piece_expertise: "The piece's default expertise",
};

export const evidenceLabel: Record<HubEvidenceRule, string> = {
  answer: "An answer",
  source: "A source",
  answer_and_source: "An answer and a source",
  two_sources: "2 independent sources",
};

/** The four cell values, in the words the brief asks for. */
export const requirementLabel: Record<HubRequirement, string> = {
  required: "Required",
  required_if_ui: "Required if it has screens",
  optional: "Optional",
  not_used: "Not used",
};

export const decisionLabel: Record<HubDecisionKey, string> = {
  assign_leader: "Picks an Opportunity's leader",
  reassign_agent_idea: "Hands on an idea an agent created",
  drop_idea: "Drops an idea",
  reopen_piece: "Reopens an agreed piece",
  merge_duplicates: "Merges duplicate ideas",
  edit_settings: "Hears proposed changes to Settings",
};

export const roleLabel: Record<HubDecisionRole, string> = {
  idea_owner: "The idea owner",
  product_owner: "The product owner",
  idea_owner_or_piece_expertise: "The idea owner, or the piece's experts",
  older_idea_owner: "The older idea's owner",
};

/** "Sandeep", or a stable stand-in when the account has no name. */
export const personName = (p: { userId: number; name: string | null } | null | undefined) =>
  p ? p.name?.trim() || `Admin #${p.userId}` : "";

/** "4 Dec" style, the canvas's date. */
export const shortDate = (iso: string | null | undefined): string | null => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};
