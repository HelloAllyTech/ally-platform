/** Words for Ally staff's Storypot page. */
export const STAFF_COPY = {
  hub: {
    title: "Storypot",
    subtitle:
      "This page is only for Ally staff. They manage organisations here. They don't make videos here.",
    viewsLabel: "Views",
    noAccessTitle: "This page is for Ally staff with the Storypot switch.",
  },
  sections: {
    organisations: {
      label: "Organisations",
      purpose: "Switch Storypot on for an organisation and invite its first Owner.",
    },
    credits: {
      label: "Credits and prices",
      purpose: "Give credits to an organisation and set what things cost.",
    },
    templates: {
      label: "Templates and styles",
      purpose: "Choose which video styles and starting templates organisations can pick.",
    },
    safety: {
      label: "Safety rules",
      purpose: "Rules every organisation's videos must pass before they can be approved.",
    },
    "failed-jobs": {
      label: "Failed jobs",
      purpose: "Videos that could not be made and posts that did not go out, and why.",
    },
    switches: {
      label: "Switches",
      purpose: "Turn parts of Storypot off for everyone, or stop everything at once.",
    },
    support: {
      label: "Support",
      purpose:
        "Help an organisation. Opening its scripts or videos needs a reason and is recorded.",
    },
  },
  common: {
    save: "Save",
    saved: "Saved",
    cancel: "Cancel",
    tryAgain: "Try again",
    loadError: "We couldn't load this.",
    failed: "That didn't work. Please try again.",
    on: "On",
    off: "Off",
    decrease: "Decrease",
    increase: "Increase",
  },
  orgs: {
    search: "Search organisations",
    empty: "No organisations found",
    emptyBody: "Try a different name.",
    state: { on: "On", waiting: "Waiting", off: "Off" },
    line: {
      on: (videos: number) => `${videos} ${videos === 1 ? "video" : "videos"} this month`,
      waiting: "Owner invited, not joined yet",
      waitingNoOwner: "Switched on. No Owner invited yet",
      off: "Not using Storypot yet",
    },
    open: (name: string) => `Open ${name}`,
    detail: {
      canUse: "Can use Storypot",
      canUseHint: "Off for every organisation until you turn it on.",
      strict: "Stricter content checks",
      strictHint:
        "For organisations working in health, mental health or with children. A failed check blocks approval.",
      startingCredits: "Starting credits",
      startingCreditsHint: "Given once, when Storypot is first switched on.",
      creditsNow: (balance: number, reserved: number) =>
        `${balance} credits free, ${reserved} held for videos being made.`,
      ownerEmail: "First Owner's email",
      ownerNote:
        "This person will run Storypot for their organisation. They won't get access to the Ally admin.",
      owners: "Owners",
      invited: "Invited, not joined yet",
      joined: "Joined",
      resend: "Send again",
      resent: "Invitation sent again.",
      team: (n: number) => `${n} ${n === 1 ? "person" : "people"} on the team.`,
      saveAndInvite: "Save and send invitation",
      save: "Save",
      savedInvited: (email: string) => `Saved. Invitation sent to ${email}.`,
      savedNoEmail: (email: string) =>
        `Saved, and ${email} is the Owner, but the invitation email couldn't be sent. Send it again from here, or tell them to sign in at the Storypot address.`,
      saved: "Saved.",
      statusOnly:
        "Status only. Opening this organisation's scripts or videos needs a reason and is recorded (Support).",
    },
  },
  credits: {
    pricesTitle: "Prices",
    placeholder: "These numbers are placeholders until Ally decides real prices.",
    startingCredits: "Starting credits for a new organisation",
    finalVideo: "One final video",
    extraLanguage: "Same video in another language",
    creditsPerAiCent: "Credits per US cent of AI cost",
    orgsTitle: "Organisations",
    empty: "No organisation has credits yet",
    emptyBody: "Credits appear here once Storypot is switched on for an organisation.",
    columns: { name: "Organisation", balance: "Free", reserved: "Held", action: "" },
    add: "Add credits",
    addTitle: (name: string) => `Add credits to ${name}`,
    amount: "Credits to add",
    note: "Why",
    noteHint: "The organisation sees this in its credit history.",
  },
  templates: {
    stylesTitle: "Video styles",
    templatesTitle: "Starting templates",
    hint: "An item that is off can't be picked for new videos. Videos already made don't change.",
  },
  safety: {
    topicsTitle: "Stricter checks",
    topicsHint: "When on, a video about this topic is blocked from approval if a check fails.",
    health: "Health",
    mentalHealth: "Mental health",
    children: "Children",
    phrasesTitle: "Never say",
    phrasesLabel: "Words or phrases no video may contain",
    phrasesHint: "One per line. Applies to every organisation, on top of its own rules.",
  },
  failed: {
    jobsTitle: "Videos that could not be made",
    job: (version: number, tries: number, credits: number) =>
      `Version ${version}, ${tries === 1 ? "1 try" : `${tries} tries`}, ${credits} credits returned`,
    organisation: (id: string) => `Organisation ${id.slice(0, 8)}`,
    platform: { instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn" } as Record<
      string,
      string
    >,
    postsTitle: "Posts that failed or need checking",
    postsEmpty: "No failed posts",
    postsNote: "Status only. A caption, a token or the video is never shown here.",
    postTest: "test mode",
    postUnknown: "Not sure it was posted",
    postFailed: "Failed",
    attempts: (n: number) => (n === 1 ? "1 try" : `${n} tries`),
    empty: "No failed jobs",
    emptyBody:
      "When a video can't be made, it is listed here with the reason, and the organisation's credits are returned.",
  },
  switches: {
    stopTitle: "Stop everything",
    stopBody:
      "Stops every video being made and every share, for every organisation, at once. People can still sign in and work on ingredients and scripts.",
    stopAll: "Stop all",
    resume: "Start again",
    stopped: "Everything is stopped.",
    confirmTitle: "Stop all video making and sharing?",
    confirmBody: "Nothing new is made or shared until you start it again. Nothing is deleted.",
    partsTitle: "Parts",
    rendering: "Making videos",
    websiteReading: "Reading websites",
    postingTitle: "Real posting",
    postingHint:
      "Off means test mode: nothing leaves Ally. Turn a platform on only after Ally's app is approved there.",
    instagram: "Instagram",
    facebook: "Facebook",
    linkedin: "LinkedIn",
    modelsTitle: "AI models",
    modelsHint:
      "Claude model names from Ally's model catalog. Used through Ally's shared AI layer.",
    writer: "Writing and checking",
    helper: "Captions and small jobs",
  },
  support: {
    openTitle: "Open an organisation's scripts or videos",
    openBody:
      "Staff see status only. To open content, say why. The reason, your name and the time are recorded and kept.",
    organisation: "Organisation",
    choose: "Choose an organisation",
    what: "What you need to open",
    whatOptions: { videos: "Videos", scripts: "Scripts" },
    reason: "Reason",
    reasonHint: "At least 10 letters. For example: the Owner asked us to look at a failed video.",
    open: "Record and open",
    recorded: (minutes: number) =>
      `Recorded. Your access to this organisation's content stays open for ${minutes} minutes.`,
    nothingYet: "Scripts and videos will open here once the video steps are built.",
    logTitle: "Record of staff access",
    logEmpty: "Nobody has opened an organisation's content",
    logEmptyBody: "Every time staff open scripts or videos, it is listed here.",
    columns: {
      when: "When",
      who: "Who",
      organisation: "Organisation",
      opened: "Opened",
      reason: "Reason",
    },
  },
} as const;

export const staffError = (error: unknown): string => {
  const message = (error as { data?: { message?: string | string[] } })?.data?.message;
  if (Array.isArray(message)) return message[0] ?? STAFF_COPY.common.failed;
  return message || STAFF_COPY.common.failed;
};
