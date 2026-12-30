import { LAB_CALL_STRINGS } from "@ally-ui-mono/shared/lab-call/strings";

import { displayCode, displayCodesIn } from "./ideaCode";
import { IDEA_STAGE_WORDS } from "./ideaStages";
import ORGANISATION_USE_CASES from "./organisationUseCases.json";

/**
 * The sign-in page's "What organisations use it for": names and one-liners from the one file the
 * organisation templates also read (T1; ally-be's `organisation-use-cases.json`, copied here).
 */
const organisationUseCase = (id: string) => {
  const found = ORGANISATION_USE_CASES.find(c => c.id === id);
  if (!found) throw new Error(`No organisation use case called ${id}`);
  return found;
};

/** How "How it plays" names each kind of course item, singular then plural. Keyed by TrackItemType. */
const LANDING_ITEM_NOUNS: Record<string, [string, string]> = {
  ROLEPLAY: ["roleplay", "roleplays"],
  CASE: ["case", "cases"],
  QUIZ: ["quiz", "quizzes"],
  ARTICLE: ["article", "articles"],
  VIDEO: ["video", "videos"],
  JOURNAL: ["journal", "journals"],
  ANNOTATED_ARTIFACT: ["annotation", "annotations"],
  GAME: ["game", "games"],
};

/** "24 h", "1.5 h": the Context Library's grace period before an old corpus is removed. */
const formatHours = (hours: number): string => `${Number(hours.toFixed(2))} h`;

export const en = {
  /**
   * The admin shell's canonical names (sidebar, command palette, page titles, breadcrumbs).
   * One name per concept: see plans/admin-ux/naming.md. Page copy elsewhere may still say
   * "Skills Store" or "Model Catalog"; the nav does not.
   */
  nav: {
    appName: "Ally Admin",
    mainNavLabel: "Main navigation",
    breadcrumbLabel: "Breadcrumb",
    expandSection: (label: string) => `Expand ${label}`,
    collapseSection: (label: string) => `Collapse ${label}`,
    sections: {
      create: "Create",
      people: "People",
      insights: "Insights",
      aiLanguages: "AI & Languages",
      product: "Product",
      settingsLogs: "Settings & Logs",
    },
    items: {
      learning: "Ally Learning",
      rolePlays: "Roleplays",
      events: "Events",
      characters: "Characters",
      componentLibrary: "Component Library",
      competencies: "Competencies",
      courseCopilot: "Course Copilot",
      blog: "Blog",
      landingPages: "Landing pages",
      productUpdates: "Product Updates",
      users: "Users",
      badges: "Badges",
      debriefs: "Debriefs",
      roleplayLogs: "Roleplay Logs",
      analytics: "Analytics",
      conversationDrift: "Conversation Drift",
      prompts: "Prompts",
      guardrails: "Guardrails",
      // TODO(admin-ux/providers): the Providers page merges these three; collapse them into one
      // "Providers" item then.
      speechRecognition: "Speech Recognition",
      languageModels: "Language Models",
      // Ally admin → Models and → Costs (CR1): prices and what assistants cost Ally.
      billingModels: "Models",
      billingCosts: "Costs",
      billingCredits: "Credits",
      assistantsAdmin: "Good Bots admin",
      voices: "Voices",
      aiTasks: "AI Tasks",
      languages: "Languages",
      translations: "Translations",
      tooltips: "Tooltips",
      agentTestCases: "Agent Test Cases",
      aiLab: "AI Lab",
      // COPY: needs approval
      roleplayLab: "Roleplay Lab",
      // COPY: needs approval
      courseLab: "Course Lab",
      roadmapV2: "Roadmap",
      userInterviews: "User Interviews",
      bugHunter: "Bug Hunter",
      builder: "Builder",
      mobileReleases: "Mobile Releases",
      contextLibrary: "Context Library",
      contacts: "Contacts",
      todo: "To-do",
      aiChatbots: "Good Bots",
      allyConsole: "Ally Console",
      // COPY: needs approval
      handbook: "Handbook",
      productHub: "Product Hub",
      settings: "Settings",
      logs: "Logs",
      emailLogs: "Email logs",
    },
    /** Detail / sub pages that have no nav item of their own (breadcrumb + title only). */
    pages: {
      newRoleplay: "New roleplay",
      editRoleplay: "Edit roleplay",
      viewRoleplay: "View roleplay",
      newPathway: "New pathway",
      editPathway: "Edit pathway",
      newCase: "New case",
      editCase: "Edit case",
      newTrack: "New course",
      editTrack: "Edit course",
      characterInterview: "Character interview",
      organization: "Organization",
      languageGlossary: "Glossary",
      builderSession: "Session",
      roadmapIdea: "Idea",
      roadmapAgent: "Builder agent",
      roadmapSettings: "Settings",
      roadmapBugs: "Bugs",
      roadmapDrafts: "Drafts",
      roadmapVoting: "Prioritize",
      roadmapNewIdea: "New idea",
      roadmapStrategy: "Strategy",
      builderSessions: "All sessions",
      builderSettings: "Settings",
      builderPipeline: "Pipeline",
      builderScoreboard: "Scoreboard",
      builderKnowledge: "Knowledge",
      builderEval: "Eval",
      courseCopilotNew: "New session",
      courseCopilotMetrics: "Success metrics",
      courseCopilotSession: "Session",
      chatbotNew: "Make a bot",
      chatbotDetail: "Good bot",
      debriefSession: "Session",
      debriefSessionLogs: "Agent logs",
      debriefPmAgent: "Debrief PM agent",
      debriefSettings: "Settings",
      roleplayLogDetail: "Session",
      todoTask: "Task",
      notFound: "Page not found",
      // Browser-tab names for the pages outside the shell (StandaloneRouteTitle).
      signIn: "Sign in",
      invite: "Invitation",
      terms: "Terms",
      privacy: "Privacy",
      evaluatorSignIn: "Evaluator sign in",
      evaluatorRecords: "Evaluations",
      evaluatorRecord: "Evaluation",
      roleplayPreview: "Roleplay preview",
      designSystem: "Design system",
      landingPages: "Landing pages",
      landingPage: "Landing page",
      bugReport: "Bug report",
      courseLab: "Course Lab",
      connectClaudeCode: "Connect Claude Code",
    },
    palette: {
      open: "Search pages (Ctrl+K)",
      title: "Go to a page",
      placeholder: "Go to a page…",
      empty: "No page matches that.",
      // UX2 (§1): offered beside Assistants, for the people who can make one.
      newAssistant: "Make a bot",
      recent: "Recent",
      allPages: "Pages",
      hint: "↑↓ to move, Enter to open, Esc to close",
    },
    notFound: {
      title: "We couldn't find that page",
      body: "The link may be out of date, or the page may have moved.",
      home: "Go to your home page",
    },
    pageLoading: "Loading page…",
    skipToContent: "Skip to content",
  },
  partnerSso: {
    tabLabel: "Partner sign-on",
    intro:
      "Let this organization's own portal sign its people in to Ally with a signed token, so they never see Ally's sign-in. Only platform admins see this tab.",
    switchLabel: "Partner sign-on",
    switchOn: "On: the partner's signed tokens sign people in.",
    switchOff: "Off: the partner's tokens are refused.",
    switchNeedsKey: "Add a public key and save before turning this on.",
    keysLabel: "Partner public keys",
    keysHint:
      "PEM public keys (RSA 2048+ or EC P-256) from the partner. Keep two during a key change, then remove the old one. Never paste a private key.",
    keyPlaceholder: "-----BEGIN PUBLIC KEY-----",
    addKey: "Add a second key",
    removeKey: "Remove",
    keyFingerprint: "Fingerprint",
    keyAdded: "Added",
    loginStartLabel: "Partner login page",
    loginStartHint:
      "Where a signed-out person from this organization is sent instead of Ally's sign-in, e.g. from a shared course link. Ally adds ?return_to=<page>. Leave empty to keep Ally's sign-in.",
    loginStartPlaceholder: "https://portal.partner.org/ally-login",
    autoCreateLabel: "Create accounts on first sign-on",
    autoCreateHint:
      "On: someone new gets a learner account in this organization the first time they arrive. Off: only people who already have an account can sign in.",
    integrationTitle: "Details for the partner",
    integrationHint: "Send these to the partner's developers with the integration guide.",
    issuer: "Issuer (iss)",
    loginUrl: "Login URL (POST, form field token)",
    loginAudience: "Login token audience (aud)",
    apiAudience: "API token audience (aud)",
    algorithms: "Algorithms",
    maxAge: "Login token lifetime (max, seconds)",
    endSessionsUrl: "End sessions URL",
    deactivateUrl: "Deactivate URL",
    reactivateUrl: "Reactivate URL",
    courseLink: "Course link",
    copy: "Copy",
    copied: "Copied",
    saving: "Saving…",
    saved: "Partner sign-on saved",
    saveFailed: "Could not save partner sign-on",
    loadFailed: "Could not load partner sign-on",
    privateKeyWarning: "This looks like a private key. Paste the partner's public key only.",
  },
  orgBranding: {
    tabLabel: "Branding",
    switchLabel: "Organization branding",
    switchHint:
      "When on, learners in this organization see its logo, name, colour, favicon and welcome line on the web app instead of Ally's. Only an Ally platform admin can switch it on or off; anything saved below is kept while it is off.",
    switchRestricted: "Only an Ally platform admin can switch branding on or off.",
    offTitle: "Learners see Ally's standard look",
    offBody:
      "Switch branding on to give this organization its own logo, name, colour, favicon and welcome line on the web app. Anything saved earlier is kept and comes back when it is switched on.",
    switchedOn: "Branding switched on",
    signInLink: "Branded sign-in link",
    signInLinkHint:
      "Share this link with the organization's people. The sign-in page it opens already shows the organization's logo, name, colour and welcome line; a plain visit to the app shows Ally's until they sign in.",
    copyLink: "Copy link",
    linkCopied: "Link copied",
    switchedOff: "Branding switched off",
    failedToSwitch: "Failed to update the branding switch",
    logo: "Logo",
    logoHint: "PNG or JPG, 2 MB max. Shown in the sidebar and on the login page.",
    changeLogo: "Change logo",
    uploadLogo: "Upload logo",
    noLogo: "No logo yet",
    logoWrongType: "Logo must be a PNG or JPG file",
    logoTooLarge: "Logo must be 2 MB or smaller",
    displayName: "Display name",
    displayNameHint:
      "Shown in place of the organization's registered name. Leave blank to use the registered name.",
    primaryColor: "Brand colour",
    primaryColorHint:
      "One colour, used for the primary button, links, focus rings and selected states. The rest of the palette is derived from it.",
    hexPlaceholder: "#264D8E",
    invalidHex: "Enter a hex colour like #264D8E",
    contrastFail: (ratio: number) =>
      `${ratio}:1 against the page background. Too low to read; needs at least 3:1. Pick a darker or more saturated shade.`,
    contrastWeak: (ratio: number) =>
      `${ratio}:1 against the page background. Fine for buttons and links, hard to read as text. A darker shade is safer.`,
    contrastPass: (ratio: number) => `${ratio}:1 against the page background. Reads well.`,
    favicon: "Favicon",
    faviconHint:
      "PNG, ICO, WebP or JPG, 512 KB max, square. Shown in the browser tab next to the display name. Leave empty for Ally's.",
    uploadFavicon: "Upload favicon",
    changeFavicon: "Change favicon",
    removeFavicon: "Remove",
    allyFavicon: "Ally favicon",
    faviconWrongType: "Favicon must be a PNG, ICO, WebP or JPG file",
    faviconTooLarge: "Favicon must be 512 KB or smaller",
    faviconSaved: "Favicon updated",
    logoSaved: "Logo updated",
    uploadFailed: "Upload failed. Try again.",
    welcomeLine: "Welcome line",
    welcomeLineHint: "One line under the logo on the login page and the talker page.",
    welcomeLinePlaceholder: "e.g. Welcome to the Acme Helpline training space",
    preview: "Preview",
    previewHint: "Approximate. The live app applies the values once saved.",
    previewTab: (name: string) => `${name}`,
    previewNavHome: "Home",
    previewNavRoleplays: "Roleplays",
    previewNavProgress: "Progress",
    previewButton: "Start a roleplay",
    previewLink: "View all roleplays",
    poweredBy: "Powered by Ally",
    resetToDefaults: "Reset to Ally defaults",
    resetConfirm: "Confirm reset",
    resetHint: "Clears the display name, colour, favicon and welcome line. The logo stays.",
    saved: "Branding saved",
    failedToSave: "Failed to save branding",
    saving: "Saving...",
  },
  // Shared admin building blocks (ConfirmDialog, autosave indicator, bulk bar, publish blockers).
  adminUx: {
    confirm: {
      cancel: "Cancel",
      irreversibleLabel: "This cannot be undone",
      reversibleHint: "You can undo this afterwards.",
      acknowledge: "I understand this cannot be undone",
    },
    autosave: {
      saving: "Saving…",
      saved: "Saved",
      savedAt: (time: string) => `Saved ${time}`,
      failed: "Couldn't save. Retrying on your next change.",
      restoreTitle: "Restore your unsaved draft?",
      restoreBody: "We found changes from an earlier session that were never saved.",
      restore: "Restore draft",
      discard: "Discard draft",
    },
    bulk: {
      selected: (n: number) => `${n} selected`,
      clear: "Clear selection",
      selectAll: "Select all rows",
      selectRow: "Select row",
    },
    blockers: {
      readyTitle: "Ready to publish",
      blockedTitle: (n: number) =>
        n === 1 ? "1 thing is blocking publish" : `${n} things are blocking publish`,
      fix: "Fix",
    },
  },
  common: {
    apply: "Apply",
    search: "Search",
    showing: "Showing",
    of: "of",
    previous: "Previous",
    next: "Next",
    updating: "updating…",
    searchMenu: "Search menu...",
    searchMenuPlaceholder: "Search menu or press /",
    noMenuResults: "No matching tabs",
    noMenuAccess:
      "Your account can't open any page here yet. Ask an Ally admin to give you access.",
    clearSearch: "Clear search",
    filter: "Filter",
    removeFilter: "Remove filter",
    openMenu: "Open menu",
    closeMenu: "Close menu",
    searchOrCreate: "Search or create",
    loading: "Loading...",
    loadMore: "Load more",
    noMoreData: "No more data",
    update: "Update",
    create: "Create",
    goBack: "Go Back",
    save: "Save",
    cancel: "Cancel",
    close: "Close",
    delete: "Delete",
    noOptionsAvailable: "No options available",
    noResultsFound: "No results found",
    noCharactersFoundMatchingYourSearch: "No characters found matching your search",
    select: "Select",
    uploading: "Uploading...",
    saving: "Saving...",
    enabled: "Enabled",
    disabled: "Disabled",
    edit: "Edit",
    view: "View",
    moreActions: "More actions",
    or: "OR",
    retry: "Retry",
    characters: "characters",
    character: "character",
    successfullyDeleted: "Successfully deleted",
    thisActionCannotBeUndone: "This action cannot be undone.",
    areYouSureYouWantToDelete: "Are you sure you want to delete",
    maxActiveUsers: {
      title: "We're at capacity right now",
      description:
        "We're currently handling the maximum number of active users. Please wait a moment and try again access usually frees up shortly.",
      retry: "Retry",
      manualRetry: "You can retry in {seconds}s",
      autoRetry: "We'll automatically retry in {seconds}s",
    },
  },
  errors: {
    failedToCreateTooltip: "Failed to create tooltip",
    failedToUpdateTooltip: "Failed to update tooltip",
    maxRowsBehavioursInstruction: "You can only add up to 10 rows of behaviours instruction.",
    overviewMandatoryFieldsNotFilled:
      "Please fill all mandatory fields in the Overview step to proceed.",
    failedCompetencyCreation: "Failed to create competency",
    failedCompetencyUpdate: "Failed to rename competency",
    failedCompetencyDeletion: "Failed to delete competency",
    failedToDeleteBadges: "Failed to delete badges",
    failedToDeleteCharacter: "Failed to delete character(s)",
    failedToGoogleSignIn: "Failed to sign in with Google. Please try again.",
    failedCreateOrganization: "Failed to create organization",
    fileMustBeJPEGOrPNG: "File must be JPEG or PNG.",
    fileMustBeVideo: "File must be a video.",
    fileUploadFailed: "Failed to upload file. Please try again.",
    videoUploadFailed: "Failed to upload video. Please try again.",
    fileMetadataLoadFailed: "Failed to load video metadata",
    imageMustHave169AspectRatio: "Image must have a 16:9 aspect ratio.",
    imageMustHave1AspectRatio: "Please upload an image with the correct aspect ratio",
    fileDeleteFailed: "Failed to delete file. Please try again.",
    titleIsRequired: "Title should be filled to save as draft",
    failedSimulationChange: "Failed to save simulation changes!",
    failedPathwayChange: "Failed to save Tracks changes!",
    failedSaveDraft: "Failed to save draft. Please try again.",
    failedSimulationCreation: "Failed to create simulation. Please try again.",
    pathUpdateFailed: "Failed to update track access.",
    caseUpdateFailed: "Failed to update case access.",
    courseUpdateFailed: "Failed to update course access.",
    failedUpdateAccess: "Failed to update access.",
    failedUpdateBadgeAccess: "Failed to update badge access.",
    OrganizationNotFound: "Organization not found",
    minimumScoreError: "Minimum score must be a positive integer",
    failedToCreateEvent: "Failed to create event",
    failedToCreateLanguage: "Failed to create language",
    failedToUpdateLanguage: "Failed to update language",
    failedToProceed: "Fill atleast title field to proceed to Event Configuration!",
    failedToSaveEvents: "Failed to save events. Please try again.",
    failedToBulkAddEvents: (count: number) =>
      `Failed to save ${count} event${count !== 1 ? "s" : ""}. None of them were added — please try again.`,
    failedToDeleteEvent: "Failed to delete event. Please try again.",
    errorUpdatingEvent: "Error updating event",
    userIdNotFound: "User id not found",
    failedToRemoveUser: "Failed to remove user",
    failedToUploadImage: "Failed to upload image",
    failedToLoadImage: "Failed to load image",
    failedToLoadVoices: "Failed to load voices",
    failedToDeleteVoice: "Failed to delete voice",
    failedToSaveVoice: "Failed to save voice",
    failedToCancelReportGeneration: "Failed to cancel report generation",
    failedToRegenerate: "Failed to regenerate",
    failedToEnhance: "Failed to improve",
    failedToCreateFillerTag:
      "Could not create filler tag. It may already exist or the request failed.",
    linguisticStyleSamplesRequired:
      "Linguistic style samples are required. Please provide at least one sample for each selected language.",
    linguisticStyleSamplesMissingFor: (languages: string) =>
      `Linguistic style samples are required. Missing samples for: ${languages}.`,
    invalidStateInstructionIds: "State instructions include an invalid state id.",
  },
  /**
   * What the shell says while it is still finding out what you may see, and when it could not
   * find out at all.
   *
   * Separate from `accessDenied` on purpose. Both states withhold the page — that part is a
   * security decision and does not change — but only one of them is about the reader's
   * account. Telling someone whose entitlements failed to load that the page "isn't turned on
   * for your role" sends them to an admin to fix something that is not broken.
   */
  colorMode: {
    switchToDark: "Switch to dark mode",
    switchToLight: "Switch to light mode",
  },
  accessCheck: {
    checking: "Checking your access…",
    failedTitle: "Couldn't check your access",
    failedMessage:
      "We couldn't load your permissions, so this page is held back until we can. This is not a problem with your account.",
    failedNextStep: "Retry, or reload the page. If it keeps failing, the API may be down.",
    retry: "Try again",
  },
  accessDenied: {
    title: "This page is not accessible",
    message: "You don't have permission to access this page.",
    reasonMissingPermission: "Your account doesn't have the permission this page requires.",
    reasonMissingRoleOrToggle: "This page isn't turned on for your role yet.",
    reasonNotAllowlisted: "This page is in a limited rollout your account isn't part of yet.",
    nextStepContactAdmin: "Ask an Ally admin to grant access if you believe this is a mistake.",
  },
  /**
   * What a crashed page or panel says. Two deliberate choices here. The tone
   * apologises and always offers a way forward rather than stating a fault —
   * whoever hits this has work they were part-way through. And the technical
   * detail is shown rather than hidden: every reader of this console is Ally
   * staff or a tenant admin, and that one line is what makes a report
   * actionable instead of "the admin panel broke".
   */
  errorBoundary: {
    pageTitle: "Sorry — this page stopped working",
    pageMessage:
      "Something went wrong while showing this page, so we stopped before anything got worse. Your work elsewhere in the console is unaffected. Try again, and if it keeps happening send the detail below to the Ally engineering team.",
    panelTitle: "Sorry — this panel stopped working",
    panelMessage:
      "Something went wrong while showing this section. The rest of the page still works, so you can close it and carry on.",
    tryAgain: "Try again",
    reloadPage: "Reload the page",
    detailLabel: "Technical detail",
  },
  error: {
    apiRequestFailed: "API request failed",
    noRefreshDataReceived: "No refresh data received",
    tokenRefreshFailed: "Token refresh failed",
    userFetchFailed: "User fetch failed",
    permissionsFetchFailed: "Permissions fetch failed",
    authenticationFailed: "Authentication failed",
    forbidden: "You don't have permission to do that.",
  },
  auth: {
    hey: "Hey",
    welcomeTo: "Welcome to",
    ally: "ally",
    email: "Email",
    password: "Password",
    login: "Login",
    signup: "Signup",
    forgotPassword: "Forgot Password",
    rememberMe: "Remember Me",
    generatingOTP: "Generating OTP...",
    termsAndConditions: "Terms & Conditions",
    privacyPolicy: "Privacy Policy",
    didNotReceiveTheCode: "Didn't receive the code?",
    signingIn: "Signing in...",
    logout: "Logout",
    enterEmailToContinue: "Enter your email address to continue",
    enterEmailPlaceholder: "Enter your email address",
    next: "Next",
    byTappingNext: "By proceeding, I agree to Ally's",
    andAcknowledge: "and acknowledge",
    verifyYourEmail: "Verify your email address",
    enterSecurityCode: "Enter the security code sent to",
    codeWillExpire: "This code will expire in",
    minutes: "minutes",
    needNewCode: "Need a new code?",
    resend: "Resend",
    verify: "Verify",
    helloAllyUrl: "helloally.ai",
    failedToGenerateOTP: "Failed to generate OTP. Please try again.",
    // UX2 (§1): an unknown email is told what to do; there's no self sign-up.
    noAccount: "We don't have an account for this email. Ask your Ally contact to add you.",
    /** UX2 (§9): instead of "This account does not have the required role". */
    noAdminAccess:
      "This email can't sign in here. If you should have access, ask your Ally contact.",
    failedToVerifyOTP: "Failed to verify OTP. Please try again.",
    invalidEmailError: "Please enter a valid email address",
    profileSettings: "Profile settings",
    uploadImage: "Upload image",
    profileImage: "Profile image",
    verifyingMagicLink: "Verifying your magic link...",
    pleaseWait: "Please wait while we verify your link",
    magicLinkExpired: "Invalid or Expired Link",
    redirectingToLogin: "Redirecting to login page...",
    backToLogin: "Back to login",
    magicLinkMissingToken:
      "This sign-in link is incomplete. Open the link from your email again, or request a new one.",
    redirectingToDashboard: "Redirecting to dashboard...",
  },
  // Per-admin content toggles (Create Roleplays / Cases / Courses). A type whose
  // toggle is off is view-only; the copy names the toggle to ask for, matching
  // ally-be's refusal (ContentAccessService).
  organizationAccess: {
    bulk: {
      enableAll: "Enable all",
      enableAllHint: (noun: string) =>
        `Turn on every published ${noun} this organisation does not have yet`,
      enableAllTitle: "Enable everything published?",
      copyFrom: "Copy access from…",
      copy: "Copy",
      copyTitle: (from: string) => `Copy access from ${from}?`,
      consequence: (n: number, noun: string) =>
        `This turns on ${n} ${noun} for this organisation. Nothing is switched off, and you can turn any of them off again one by one.`,
      confirm: (n: number) => `Enable ${n}`,
      nothingToChange: (noun: string) => `Nothing to change: no ${noun} to add.`,
      done: (n: number, noun: string) => `Enabled ${n} ${noun}`,
      failed: "Couldn't update access. Nothing may have changed, so check the list.",
    },
  },
  contentAccess: {
    view: "View",
    viewOnlyEmptyTitle: (plural: string) => `No ${plural} to show`,
    viewOnlyEmptySubtitle: (plural: string, toggleLabel: string) =>
      `You can view ${plural} but not create them. Ask whoever manages admin access to turn on ${toggleLabel} for you.`,
    viewOnlyBannerTitle: "View only",
    viewOnlyBannerSubtitle: (plural: string, toggleLabel: string) =>
      `You can open ${plural} but not change them. Ask whoever manages admin access to turn on ${toggleLabel} for you.`,
    roleplays: "roleplays",
    cases: "cases",
    courses: "courses",
    createRoleplaysToggle: "Create Roleplays",
    createCasesToggle: "Create Cases",
    createCoursesToggle: "Create Courses",
  },
  simulation: {
    untitledRoleplay: "Untitled Roleplay",
    previewMode: {
      voice: "Voice call",
      text: "Text chat",
    },
    autosaving: "Saving…",
    draftAutosaved: "Draft autosaved",
    autosaveFailed: "Couldn’t save — click Save to retry",
    // A published roleplay is never saved in the background (a draft save
    // takes it offline for learners), so its edits wait for Publish.
    liveUnpublishedChanges: "Unpublished changes — Publish to apply them",
    liveVersionSwitchBlocked:
      "This roleplay is live — publish your changes before switching versions, or reload to discard them.",
    takeOfflineTitle: "Take this roleplay",
    takeOfflineTitleItalic: "offline?",
    takeOfflineDescription:
      "Saving it as a draft takes it offline for learners until you publish it again. To keep it live, use Publish instead.",
    agentBuilderEventsFailed:
      "The agent picked events for this roleplay but couldn't add them. Add them in Advanced Settings.",
    saveAsDraft: "Save as draft",
    keepEditing: "Keep editing",
    versions: {
      title: "Versions",
      switchVersion: "Switch version",
      newVersion: "+ New version",
      loading: "Loading…",
      empty: "No versions yet. Create one to start iterating.",
      editing: "editing",
      openTooltip: "Open this version in the editor",
      branch: "Branch",
      rename: "Rename",
      delete: "Delete",
      create: "Create",
      save: "Save",
      cancel: "Cancel",
      namePlaceholder: "e.g. warmer opener",
      newBlankTitle: "New blank version",
      branchingFrom(label: string) {
        return `Branching from ${label}`;
      },
      deleteTitle: "Delete",
      deleteDescription: "This draft version will be removed. This can't be undone.",
      published: "Version published",
      readOnly: "read-only",
      readOnlyEdit: "This version is read-only. Branch it to make changes.",
      statusLabel: {
        DRAFT: "Draft",
        PUBLISHED: "Published",
        ARCHIVED: "Archived",
      } as Record<string, string>,
      created(label: string) {
        return `Created ${label}`;
      },
      renamed(label: string) {
        return `Renamed to ${label}`;
      },
      deleted(label: string) {
        return `Deleted ${label}`;
      },
      editingToast(label: string) {
        return `Editing ${label}`;
      },
      createError: "Couldn't create a new version",
      renameError: "Couldn't rename this version",
      deleteError: "Couldn't delete this version",
      autoBadge: "Auto",
    },
    createCharacter: "Create character",
    editCharacter: "Edit character",
    characterCreatedSuccessfully: "Character created successfully",
    characterDeletedSuccessfully: "Character deleted successfully",
    failedToDeleteCharacter: "Failed to delete character",
    cases: "Cases",
    addSimulationToCase: "Add simulations to case",
    filterByGender: "Filter by gender",
    failedToCreateCharacter: "Failed to create character",
    failedToUpdateCharacter: "Failed to update character",
    characterUpdatedSuccessfully: "Character updated successfully!",
    characters: "Characters",
    createNewCharacter: "Create new character",
    createWithInterviewAgent: "Create with interview agent",
    // Shown in the platform admin's "Organisation" column for a character with
    // no owning tenant — the curated library Ally itself maintains.
    allyOwnedCharacter: "Ally (global)",
    languageStyle: "Language style",
    enterLanguageStyle: "Describe the character's dialect, register, or code-mixing style",
    dialectSamples: "Dialect samples",
    dialectSamplePlaceholder: "Enter a sample line in the character's voice",
    addDialectSample: "Add dialect sample",
    dialectSampleLimit: "You can only have 20 dialect samples. Remove one to add another.",
    knowledgeSources: "Knowledge sources",
    knowledgeSourceTitlePlaceholder: "Title",
    knowledgeSourceTextPlaceholder: "What should this character know?",
    addKnowledgeSource: "Add knowledge source",
    knowledgeSourceLimit: "You can only have 50 knowledge sources. Remove one to add another.",
    duplicatePathwayDescription:
      "Are you sure you want to duplicate this Tracks? This will create a new Tracks with the same configurations.",
    duplicateSimulationDescription:
      "Are you sure you want to duplicate this simulation? This will create a new simulation with the same configurations",
    pathwayDuplicatedSuccessfully: "Tracks duplicated successfully",
    caseDuplicatedSuccessfully: "Case duplicated successfully",
    simulationDuplicatedSuccessfully: "Simulation duplicated successfully",
    failedDuplicatePathway: "Failed to duplicate Tracks",
    failedDuplicateCase: "Failed to duplicate case",
    failedDuplicateSimulation: "Failed to duplicate simulation",
    simulationDeletedSuccessfully: "Simulation deleted successfully",
    failedDeleteSimulation: "Failed to delete simulation",
    failedChangeSimulationStatus: "Failed to change simulation status",
    simulationStatusUpdatedSuccessfully: "Simulation status updated to ",
    failedChangePathwayStatus: "Failed to change Tracks status",
    pathwayStatusUpdatedSuccessfully: "Tracks status updated to ",
    failedChangeCaseStatus: "Failed to change case status",
    caseStatusUpdatedSuccessfully: "Case status updated to ",
    pathwayDeletedSuccessfully: "Tracks deleted successfully",
    caseDeletedSuccessfully: "Case deleted successfully",
    failedDeletePathway: "Failed to delete Tracks",
    failedDeleteCase: "Failed to delete case",
    deletePathway: "Delete Tracks",
    deletePathwayDescription:
      "I understand that deleting this simulation Tracks is permanent and that I will lose all access to users and simulation Tracks analytics.",
    pathway: "Tracks",
    paths: "Tracks",
    createPathway: "Create course",
    videoMaxSizeLabel: "15MB",
    imageMaxSizeLabel: "2MB",
    file: "File",
    addEvent: "Add event",
    // The event picker lists the whole active-event catalogue, so a failed
    // catalogue fetch used to look exactly like "there is nothing to pick" —
    // every search answered "No options found" until the page was reloaded.
    // Say which of the two it is, and offer the reload in place.
    eventCatalogLoadFailed: "Couldn’t load the event list",
    reloadEvents: "Reload the event list and re-sort rows by score",
    advancedEventsLatencyWarning: (count: number) =>
      `Heads up: ${count} advanced events are selected for this simulation. Selecting more than 10 can increase response latency during a session.`,
    bulkAddEvents: "Bulk add events",
    bulkAddEventsTitle: "Bulk add events",
    selectTags: "Select tags",
    noTagsAvailable: "No tags available",
    noTagsSelected: "No tags selected",
    filteredEventsCount: (count: number) => `${count} event${count !== 1 ? "s" : ""} will be added`,
    addSelectedEvents: "Add selected events",
    noEventsMatchTags: "No events match selected tags",
    bulkAddSuccess: (count: number) => `${count} event${count !== 1 ? "s" : ""} added successfully`,
    addSelectedEventsCount: (count: number) => `Add ${count} events`,
    unarchive: "Unarchive",
    atLeastOneLanguageMustHaveVoiceSelected: "At least one language must have a voice selected",
    unarchiveDescription:
      "Are you sure you want to unarchive this simulation? This will make it visible to active simulations.",
    // OPP-0675: retiring an old version of a course without deleting it.
    archiveCourseDescription:
      "Learners can no longer find or start this course. Anyone already enrolled can still finish it, and their progress and results stay. You can unarchive it later.",
    unarchiveCourseDescription:
      "This moves the course back to Draft. Publish it again when it is ready for learners.",
    voice: "Voice",
    selectVoice: "Select voice",
    removeVoiceDisableLanguage: "Remove voice (disable language)",
    voicesAutoSelected:
      "Voices were selected automatically from the persona's gender and age. Change any of them, or remove a voice to drop that language.",
    noVoiceMatchingPersonaGender:
      "No voice of the persona's gender exists for {languages} — that language is voiced against it.",
    simulationEvents: "Simulation Events",
    createNewEvent: "Create new event",
    createNewBadge: "Create New Badge",
    selectBadgeType: "Select the type of badge you want to create",
    selectEventType: "Select the type of event you want to create.",
    createEvent: "Create event",
    createBadge: "Create badge",
    editEvent: "Edit event",
    viewEvent: "View event",
    eventReadOnly:
      "This event is read-only. You can view its configuration but cannot make changes.",
    voices: "Voices",
    scenarioVoices: "Voices",
    searchVoices: "Search voices...",
    addVoice: "Add Voice",
    createVoice: "Create new voice",
    editVoice: "Edit Voice",
    voiceName: "Voice Name",
    name: "Name",
    icon: "Icon",
    category: "Category",
    orgVisibility: "Org. Visibility",
    enterVoiceName: "Enter voice name",
    provider: "Provider",
    enterProvider: "Enter provider",
    language: "Language",
    enterLanguage: "Enter language",
    model: "Model",
    enterModel: "Enter model",
    voiceCreatedSuccessfully: "Voice created successfully",
    voiceUpdatedSuccessfully: "Voice updated successfully",
    noVoicesFound: "No voices found",
    createFirstVoice: "Create your first scenario voice to get started",
    configurationCannotBeEmpty: "Configuration cannot be empty",
    configurationMustBeJsonObject:
      "Configuration must be a JSON object enclosed in curly braces {}",
    configurationMustNotBeArray: "Configuration must be a JSON object, not an array or primitive",
    invalidJsonSyntax: "Invalid JSON syntax",
    nameAndProviderRequired: "Name and provider are required",
    invalidConfigurationJson: "Invalid configuration JSON",
    nameProviderConfigRequired: "Name, provider, and valid configuration are required",
    deleteVoices: "Delete Voices",
    deleteVoicesConfirmation:
      "Are you sure you want to delete selected voices? This action cannot be undone.",
    languages: "Languages",
    scenarioLanguages: "Languages",
    searchLanguages: "Search languages...",
    addLanguage: "Add Language",
    createLanguage: "Create new language",
    editLanguage: "Edit Language",
    languageName: "Language Name",
    enterLanguageName: "Enter language name",
    languageCode: "Language Code",
    enterLanguageCode: "Enter language code",
    translationCode: "Translation Code",
    llmProviderConfig: "LLM Provider Config",
    sttProviderConfig: "STT Provider Config",
    enterTranslationCode: "Enter translation code",
    languageCreatedSuccessfully: "Language created successfully",
    languageUpdatedSuccessfully: "Language updated successfully",
    languageRequired: "Language name, code and translation code are required",
    fixConfigurationErrorsBeforeSaving: "Please fix configuration errors before saving",
    unsavedChangesWarning: "You have unsaved changes. Are you sure you want to close?",
    update: "Update",
    prompts: "Skills Store",
    scenarioPrompts: "Skills Store",
    searchPrompts: "Search prompts...",
    editPrompt: "Edit Prompt",
    promptName: "Prompt Name",
    enterPromptName: "Enter prompt name",
    promptCode: "Prompt Code",
    promptDescription: "Description",
    enterPromptDescription: "Enter description",
    promptText: "Prompt",
    enterPrompt: "Enter prompt text",
    availableVariables: "Available variables",
    usedBlocks: "Used Blocks",
    blocksHelpTitle: "What are blocks?",
    blocksHelpText:
      "Blocks are reusable prompt fragments referenced by this prompt. They are mainly used for optional or shared sections so the main prompt stays easier to read and maintain.",
    revertPromptSuccess: "Prompt restored to default successfully",
    revertPromptFailed: "Failed to restore prompt to default",
    restoreDefault: "Restore default",
    revertToDefaultConfirm:
      "This puts the prompt's stored default live as a new version, with the current model settings: the production text it had when the Skills Store took over or, if it was created since, the newest text that was both live and saved as its default in the code. The current version stays in the history, so you can roll back.",
    newSimulation: "New simulation",
    newTrack: "New track",
    createYourFirst: "Create your first",
    createYourFirstPathway: "Create your first course",
    emptyCaseTitle: "Create your first case",
    emptyCaseDescription: "Build a case from simulations for learners to work through.",
    createCase: "Create case",
    emptyCourseTitle: "Create your first course",
    emptyCourseDescription: "Search and select simulations to include in this course.",
    createCourse: "Create course",
    emptyTrackTitle: "No courses yet",
    emptyTrackDescription: "Courses you or your team create will show up here.",
    simulation: "Simulation",
    unpublish: "Unpublish",
    duplicate: "Duplicate",
    deleteEvent: "Delete event",
    unpublishDescription:
      "Are you sure you want to unpublish this simulation? This will be moved to draft state.",
    newSimulationDescription:
      "Build interactive scenarios for training, education, and practice with our intuitive creation tools.",
    newPathwayDescription: "Search and select simulations to include in this track.",
    createSimulation: "Create simulation",
    createNewSimulation: "Create new simulation",
    publish: "Publish",
    publishing: "Publishing...",
    basicInformation: "Basic Information",
    demographics: "Demographics & Background",
    narrativeContext: "Narrative Context",
    advancedSettings: "Advanced Settings",
    back: "Back",
    next: "Next",
    createdBy: "Created By",
    lastModified: "Last Modified",
    usage: "Usage",
    save: "Save",
    preview: "Preview",
    status: "Status",
    scenario: "Scenario",
    cancel: "Cancel",
    saveAndExit: "Save & Exit",
    discardChanges: "Discard Changes",
    starting: "Starting...",
    close: "Close",
    changes: "changes",
    unsaved: "Unsaved",
    discardDescription: "You have unsaved changes. What would you like to do?",
    archive: "Archive",
    archiveDescription:
      "Are you sure you want to archive this simulation? This will hide it from active simulations but you can restore it later.",
    delete: "Delete",
    deleteDescription: "Permanently delete this",
    deleteConfirmationText:
      "I understand that deleting this simulation is permanent and that I will lose all access to users and simulation analytics",
    deleteForever: "Delete forever",
    title: "Title",
    titlePlaceholder: "Enter title",
    coverImage: "Cover image",
    coverVideo: "Cover video",
    dragDrop: "Drag & drop or",
    choose: "choose",
    upload: "Upload",
    uploadFromImageLibrary: "browse image library.",
    generateWithAi: "Generate with AI",
    generatingImage: "Generating image...",
    imageGeneratedSuccessfully: "Image generated",
    imageGenerationFailed: "Failed to generate image",
    pngUploadGuidelinesOld: "a JPEG or PNG file with a",
    pngUploadGuidelines: "a JPEG or PNG file with a 16:9 aspect ratio under 2MB, or ",
    mp4UploadGuidelines: "a MP4 or MOV file with a",
    videoUploadGuidelines:
      "resolution of 16:9 aspect ratio,under 15MB, and a duration of up to 15 seconds.",
    resolutionOld: "resolution of 1920x1080 and under 2MB.",
    description: "Description",
    descriptionPlaceholder: "Enter description",
    tags: "Tags",
    learningGoal: "Learning Goal",
    agentGoal: "Agent Goal",
    currentThoughts: "Current Thoughts",
    learningGoalPlaceholder: "What is the primary learning goal?",
    agentGoalPlaceholder: "Describe the agent’s goal for this session.",
    keyLifeEvents: "Key life events",
    keyLifeEventsPlaceholder: "Describe the key life events",
    familyBackground: "Family background and relation",
    familyBackgroundPlaceholder: "Describe family background and relation",
    simulationstudio: "Simulation Studio",
    rolePlays: "Roleplays",
    editSimulation: "Edit Simulation",
    viewSimulation: "View Simulation",
    viewDetails: "View Details",
    partnerOrg: "Partner Org",
    readOnlyViewNote: "Read-only view — this simulation stays published.",
    publishTooltipMessage: "Publish becomes available after required details are filled and saved.",
    publishBlockedHint:
      "Publish is off until the required details are filled in. You can save a draft any time.",
    backTo: (place: string) => `Back to ${place.toLowerCase()}`,
    publishBlockedTitle: "Publishing is blocked until these are fixed:",
    publishBlockedSummary: (count: number) =>
      `Can't publish yet: ${count} ${count === 1 ? "thing" : "things"} to fix`,
    publishIssueSettings: (entity: string) => `${entity} settings`,
    publishIssueGoTo: (where: string) => `Go to ${where}`,
    previewTooltipMessage: "Preview becomes available after required details are filled and saved.",
    generateReportTooltipMessage:
      "Complete all required fields and save your changes to generate a report.",
    generateReportTooltipMessageUnsavedChanges: "Save your changes to generate a report.",
    simulationPreview: "Simulation Preview",
    events: "Events",
    apply: "Apply",
    noResultFound: "No results found",
    adjustFilter: "Adjust your filters and try again.",
    edit: "Edit",
    editDescription:
      "Are you sure you want to edit this simulation? This will be moved to draft state.",
    startSession: "Start Session",
    autoTermination: "Auto termination",
    triggerEvent: "Trigger event",
    triggerMessage: "Termination dialogue",
    terminationMessagePlaceholder:
      "Enter the message the agent will say before ending the session...",
    triggerEventPlaceholder: "Select an event",
    createPath: "Create Track",
    editPath: "Edit Track",
    addSimulationToPath: "Add simulations to track",
    addSelected: "Add selected",
    addSimulation: "Add Simulation",
    noSimulationsAddedYet: "No simulations added yet",
    minScore: "Minimum score",
    minScoreTooltip: "Minimum score required to complete this simulation",
    addMessage: "Add Message",
    add: "Add",
    editMessage: "Edit Message",
    message: "Message",
    saveSimulation: "Simulation changes saved successfully!",
    noSimulationFound: "No simulations found",
    editPathwayDescription:
      "Are you sure you want to edit this Tracks? This will be moved to draft state.",
    eventCreatedSuccessfully: "Event created successfully",
    eventsDeletedSuccessfully: "Events deleted successfully",
    viewOnly: "View Only",
    viewOnlyTooltip: "The simulation track is currently being used.",
    viewOnlyTooltipCase: "The simulation case is currently being used.",
    create: "Create:",
    customFieldLimit: "You can only have 3 custom fields. Remove one to add another.",
    newField: "New custom field",
    triggerCondition: "Trigger conditions",
    maxTimeError(minTime: string, maxTime: string) {
      return `Maximum time must be in HH:MM:SS format between ${minTime} and ${maxTime}.`;
    },
    newRow: "New row",
    statesInstruction: "States Instruction & Dialogues",
    behavioursInstruction: "Behaviour Instructions",
    scoringRubric: "Scoring Rubric",
    ImageLibrary: "Image Library",
    imageLibrary: "Image Library",
    selectImage: "Select image",
    noImagesAvailable: "No images available",
    imageLibraryEmpty: "The image library is currently empty",
    reportGenerationInProgress: "report generation is in progress",
    reportGenerationCancelled: "report generation is cancelled",
    reportGenerationComplete: "report generation complete",
    noReportGeneration: "No report generation",
    uploadCancelConfirmation: "Your upload is not complete. Would you like to cancel the upload?",
    continueUpload: "Continue Upload",
    cancelUpload: "Cancel Upload",
    regenerate: "Regenerate",
    generate: "Generate",
    generating: "Generating...",
    regeneratedSuccessfully: "generated successfully",
    enhance: {
      trigger: "Improve",
      enhancing: "Improving...",
      modelLabel: "Model",
      customPlaceholder: "Describe how to improve, or leave blank to auto-improve…",
      customSubmit: "Apply",
      enhancedSuccessfully: "improved successfully",
    },
    generatedFillersAllCount: (n: number) => `Generated filler words for ${n} language(s)`,
    bulkGenerateNoSamples:
      "No linguistic style samples were saved. The model may have returned empty results—try again or edit manually.",
    bulkGenerateNoFillers:
      "No filler words were saved. The model may have returned empty results—try again or edit manually.",
    generatedOpeningDialoguesAllCount: (n: number) =>
      `Generated opening dialogues for ${n} language(s)`,
    bulkGenerateNoOpeningDialogues:
      "No opening dialogues were saved. The model may have returned empty results—try again or edit manually.",
    allowedFillersSectionTitle: "Allowed filler words",
    guardrails: "Guardrails",
    deleteCharacter: "Delete character",
    addStateName: "Add State Name",
    agentBuilder: {
      tabTitle: "Agent Builder Copilot",
    },
  },
  notification: {
    beforeYouGetStarted: "Before you get started",
    botDelayMessage:
      "At times, the bot may be unresponsive, or have unusual lag times. We are always working to improve the experience!",
    startSession: "Start Session",
  },
  debriefAccess: {
    title: "Debrief access",
    intro:
      "People who review or run debriefs across every organisation. Clinical advisors review debriefs and receive escalations; the Debrief owner manages debrief settings, releases and the Debrief PM agent. Adding a role gives only that access; everything else a person holds stays as it is.",
    loadFailed: "Couldn't load who has debrief access",
    loadFailedHelp: "Reload the page to try again.",
    none: "No one has debrief access yet",
    noneHelp: "Use “Add a person” to give someone a debrief role.",
    columns: {
      name: "Name",
      email: "Email",
      organisation: "Organization",
      debriefRoles: "Debrief roles",
      roles: "Other roles",
    },
    roleLabels: { advisor: "Clinical advisor", owner: "Debrief owner" },
    noDebriefRole: "None",
    noOtherRoles: "None",
    moreRoles: (n: number) => `+${n}`,
    moreActions: "More actions",
    makeAdvisor: "Make clinical advisor",
    removeAdvisor: "Remove clinical advisor",
    makeOwner: "Make Debrief owner",
    removeOwner: "Remove Debrief owner",
    fix: "Fix access",
    addPerson: "Add a person",
    addAs: "Add…",
    addAsAdvisor: "Add as clinical advisor",
    addAsOwner: "Add as Debrief owner",
    searchLabel: "Find a person by name or email",
    searchPlaceholder: "Type at least 3 letters",
    searching: "Searching…",
    noMatches: "No one matches.",
    searchFailed: "Couldn't search. Try again.",
    hasBoth: "Has both debrief roles",
    needsConsole: "Needs the debrief console access",
    needsRole: "Has console access but no debrief role",
    confirm: {
      addAdvisorTitle: "Add a clinical advisor?",
      addAdvisor: (name: string, roles: string) =>
        roles
          ? `Make ${name} a clinical advisor? They keep their current roles: ${roles}.`
          : `Make ${name} a clinical advisor?`,
      addAdvisorLabel: "Make clinical advisor",
      removeAdvisorTitle: "Remove a clinical advisor?",
      removeAdvisor: (name: string) =>
        `Remove ${name} as a clinical advisor? They keep their other roles.`,
      removeAdvisorLabel: "Remove clinical advisor",
      addOwnerTitle: "Make the Debrief owner?",
      addOwner: (name: string, roles: string) =>
        roles
          ? `Make ${name} the Debrief owner? They keep their current roles: ${roles}.`
          : `Make ${name} the Debrief owner?`,
      addOwnerLabel: "Make Debrief owner",
      removeOwnerTitle: "Remove the Debrief owner?",
      removeOwner: (name: string) =>
        `Remove Debrief owner from ${name}? They keep their other roles.`,
      removeOwnerLabel: "Remove Debrief owner",
    },
    cancel: "Cancel",
    done: {
      addAdvisor: (name: string) => `${name} is now a clinical advisor`,
      removeAdvisor: (name: string) => `${name} is no longer a clinical advisor`,
      addOwner: (name: string) => `${name} is now the Debrief owner`,
      removeOwner: (name: string) => `${name} is no longer the Debrief owner`,
    },
    failed: {
      add: "Couldn't add the role",
      remove: "Couldn't remove the role",
    },
    roleNames: {
      CLINICAL_ADVISOR: "Clinical advisor",
      DEBRIEF_OWNER: "Debrief owner",
      SUPER_DUPER_ADMIN: "Platform owner",
      SUPER_ADMIN: "Super admin",
      MULTI_TENANT_ADMIN: "Multi-organisation admin",
      ADMIN: "Admin",
      COUNSELOR: "Counsellor",
      LEARNER: "Learner",
      SIMULATION_REVIEWER: "Simulation reviewer",
      SCRIBE_REVIEWER: "Scribe reviewer",
      CLIENT: "Client",
    } as Record<string, string>,
  },
  // A1: custom logins — a login that can use only the features ticked (Chatbots only, say).
  customLogins: {
    create: "Add someone new, limited to a few features",
    edit: "Edit what they can use",
    editTitle: "What can {name} use?",
    intro:
      "An Ally admin who can use only what you tick, for their own organisation. Tick just Good Bots to give someone the good bot builder and nothing else.",
    name: "Name",
    email: "Email",
    organisation: "Organization",
    organisationHint:
      "The organisation their account belongs to. No organisation keeps them in Ally's own.",
    choose: "Choose an organisation",
    noOrganisation: "No organisation",
    whatCanTheyUse: "What can they use?",
    chatbots: "Good Bots",
    chatbotsHint:
      "Their own good bots, and ones they're added to. They land there after logging in.",
    save: "Add admin",
    saveEdit: "Save",
    cancel: "Cancel",
    loading: "Loading…",
    created: "Ally admin added. They can log in with their email.",
    saved: "Saved.",
    pickOne: "Tick at least one thing they can use.",
    needName: "Write their name.",
    needEmail: "Write their email address.",
    needOrganisation: "Choose an organisation.",
    failedCreate: "Couldn't create the account: {reason}",
    failedFeatures:
      "The account was made, but its features couldn't be set: {reason}. Open them from Ally admins to finish.",
  },
  superAdmins: {
    title: "Ally admins",
    subtitle:
      "Manage the platform's super admins — add new ones, and promote to or demote from the elevated super duper admin tier.",
    promote: "Promote",
    addSuperAdmin: "Add super admin",
    demote: "Demote",
    remove: "Remove",
    name: "Name",
    email: "Email",
    status: "Status",
    tier: "Tier",
    tierSuperAdmin: "Super admin",
    tierSuperDuperAdmin: "Super duper admin",
    addedOn: "Added on",
    addedOnTooltip:
      "When this person was granted platform admin access — not when their Ally account was created. Grants made before the single-role rollout are dated from their original super-admin grant, which for a few of the earliest admins is accurate to the day it was applied rather than the day it was decided.",
    searchPlaceholder: "Search by name or email",
    noAdminsFound: "No super admins found",
    noAdminsSubtitle: "Add a super admin to get started",
    noEligibleUsers: "No eligible users",
    noEligibleUsersSubtitle:
      "Every active user is already in the super-admin tier, or none match your search.",
    addConfirmTitle: "Add super admin?",
    addConfirmDescription: (name: string) =>
      `**${name}** will become a super admin with platform-wide administrative access. Their existing roles are kept.`,
    promoteConfirmTitle: "Promote to super duper admin?",
    promoteConfirmDescription: (name: string) =>
      `**${name}** will move from super admin to the elevated super duper admin tier, including access to this page.`,
    demoteConfirmTitle: "Demote super duper admin?",
    demoteConfirmDescription: (name: string) =>
      `**${name}** will be demoted back to super admin and lose access to super-duper-admin-only areas.`,
    removeConfirmTitle: "Remove super admin?",
    removeConfirmDescription: (name: string) =>
      `**${name}** will lose the super admin role and its platform-wide access. Their other roles are kept.`,
    addSuccess: "User added as super admin",
    addError: "Failed to add super admin",
    promoteSuccess: "User promoted to super duper admin",
    promoteError: "Failed to promote user",
    demoteSuccess: "User demoted to super admin",
    demoteError: "Failed to demote user",
    removeSuccess: "Super admin role removed",
    removeError: "Failed to remove super admin",
    loading: "Loading super admins...",
    cancel: "Cancel",
    confirm: "Confirm",
    you: "You",

    // Platform Admins list (Admin User Management) — replaces the promote/demote
    // tier list above with a single PLATFORM_ADMIN role plus per-user toggles.
    platformAdminsSubtitle:
      "Manage the platform's admins — add new ones, remove them, and configure exactly which features each one can access.",
    addPlatformAdmin: "Add platform admin",
    noPlatformAdminsFound: "No platform admins found",
    noPlatformAdminsSubtitle: "Add a platform admin to get started",
    addPlatformAdminConfirmTitle: "Add platform admin?",
    addPlatformAdminConfirmDescription: (name: string) =>
      `**${name}** will become a platform admin. Every feature toggle starts disabled — grant access from their detail page.`,
    addPlatformAdminSuccess: "User added as platform admin",
    addPlatformAdminError: "Failed to add platform admin",
    removePlatformAdminConfirmTitle: "Remove platform admin?",
    removePlatformAdminConfirmDescription: (name: string) =>
      `**${name}** will lose the platform admin role and every feature-toggle grant that came with it.`,
    removePlatformAdminSuccess: "Platform admin removed",
    removePlatformAdminError: "Failed to remove platform admin",

    // Platform admin detail view — the per-user toggle matrix + tenant allowlist.
    backToPlatformAdmins: "Back to platform admins",
    toggleDetailSubtitle: (name: string) =>
      `Feature access for ${name}. Each toggle takes effect immediately.`,
    toggleUpdateError: "Failed to update access",
    tenantAllowlistTitle: "Tenant allowlist",
    tenantAllowlistSubtitle:
      "Restrict this admin to specific organizations. No organizations listed means unrestricted — they see every tenant. While restricted, features that span every organization are off for them.",
    platformOnlyWhileRestricted:
      "Off while this admin is restricted to organizations — it spans every organization. The setting is kept for when the restriction is lifted.",
    loadingToggles: "Loading feature access...",
    debriefsSection: "Debriefs",
    debriefAdvisor: "Clinical advisor",
    debriefAdvisorHelp:
      "Reviews debriefs from every organisation, signs off safety rules and receives escalations.",
    debriefOwner: "Debrief owner",
    debriefOwnerHelp: "Manages Debrief settings, releases and the Debrief PM agent.",
    debriefRolesLoadFailed: "Couldn't load this person's Debrief roles.",
  },
  userManagement: {
    bulkSuspend: "Suspend",
    bulkActivate: "Activate",
    bulkSuspendTitle: (n: number) => `Suspend ${n} ${n === 1 ? "user" : "users"}?`,
    bulkSuspendConsequence:
      "They are signed out and cannot sign in until activated again. Their data is kept, and you can activate them at any time.",
    bulkActivateTitle: (n: number) => `Activate ${n} ${n === 1 ? "user" : "users"}?`,
    bulkActivateConsequence: "They can sign in again straight away.",
    bulkStatusDone: (n: number, status: string) =>
      `${n} ${n === 1 ? "user" : "users"} set to ${status.toLowerCase()}`,
    bulkStatusFailed: (names: string[]) =>
      `Couldn't update ${names.length} ${names.length === 1 ? "user" : "users"}: ${names.slice(0, 5).join(", ")}${names.length > 5 ? ` and ${names.length - 5} more` : ""}`,
    roleHelpHeading: "What each role can do",
    roleHelp: {
      COUNSELOR: "Counsellor: works the helpline and practises in the app. No admin access.",
      ADMIN: "Admin: manages one organisation's users, content access and results.",
      LEARNER: "Learner: practises roleplays and courses in the app. No admin access.",
      MULTI_TENANT_ADMIN:
        "Multi-tenant admin: an admin across several organisations. Choose which ones after the account exists.",
    } as Record<string, string>,
    organizationCreated: "Organization created successfully",
    organizationUpdated: "Organization updated successfully",
    failedUpdateOrganization: "Failed to update organization",
    addOrganization: "Add organization",
    users: "Users",
    organizations: "Organizations",
    userManagement: "User Management",
    createUserBadge: "Create new badge",
    userBadges: "User Badges",
    noBadgesFound: "No badges found",
    noBadgesSubtitle: "Create your first badge to get started",
    noSearchResults: "No badges match your search",
    noFilterResults: "No badges match your filters",
    organization: "Organization",
    description: "Description",
    createdOn: "Created on",
    noOfUsers: "No of users",
    user: "User",
    telephonyId: "Telephony ID",
    role: "Role",
    credits: "Credits",
    addedOn: "Added on",
    status: "Status",
    active: "Active",
    suspended: "Suspended",
    addUser: "Add user",
    bulkAddUsers: "Bulk add",
    bulkAddUsersTitle: "Bulk Add Users",
    bulkAddUsersSuccess: (count: number) =>
      `${count} ${count === 1 ? "user" : "users"} added successfully`,
    bulkAddUsersFailed: "Failed to add users",
    creditFloorRaised: (min: number) =>
      `Learners always get at least ${min} credits, so the limit was set to ${min}.`,
    bulkAddUsersInvalidRows: (rows: string[]) =>
      `${rows.length} ${rows.length === 1 ? "row isn't a valid email" : "rows aren't valid emails"}, so nothing was added: ${rows.slice(0, 5).join(", ")}${rows.length > 5 ? ` and ${rows.length - 5} more` : ""}`,
    bulkAddUsersEmptyError: "Enter at least one email address",
    bulkAddUsersHint:
      "Users are created without a name — they'll be asked to complete their profile on first login.",
    search: "Search",
    addFilter: "Filter",
    view: "View",
    noOrganization: "No organization found",
    noOrganizationSubtitle:
      "There are no organizations found with selected filters or search query",
    noOrganizationActionLabel: "Add New Organization",
    noUsers: "There are no users found",
    noUsersSubtitle: "There are no users found with selected filters or search query",
    noUsersYet: "No users yet",
    noUsersYetSubtitle: "Use Add user to add the first person to this organization.",
    noUsersActionLabel: "Add New User",
    cancel: "Cancel",
    editDetails: "Edit Details",
    changeRole: "Change User Role",
    removeRole: (role: string) => `Remove ${role}`,
    impersonateUser: "Impersonate User",
    suspendUserConfirmation: (name: string) =>
      `Are you sure you want to suspend "**${name}**"? They won't be able to log in until reactivated.`,
    removeUserConfirmation: (name: string) =>
      `Are you sure you want to remove "${name}"? This action cannot be undone.`,
    impersonateUserConfirmation: (name: string) =>
      `Are you sure you want to impersonate "${name}"? This will open a new window where you will be logged in as this user. Make sure to log out and close the window when you're done impersonating.`,
    suspendUser: "Suspend User",
    removeUser: "Remove User",
    manageCredit: "Manage Simulation Credits",
    deleteOrganization: "Delete Organization",
    deleteOrganizationConfirmation: (name: string) =>
      `Are you sure you want to remove "${name}"? This action cannot be undone.`,
    select: "Select",
    editOrganization: "Edit Organization",
    confirm: "Confirm",
    impersonate: "Impersonate",
    selectOrg: "Select Organization",
    grantAccess: "Grant Access",
    grantAccessConfirmation: (name: string) =>
      `Are you sure you want to grant access to "**${name}**"? They will be able to log in and use the system.`,
    consumedCredits: "Consumed credits",
    newCreditLimit: "New credit limit",
    oneCreditInMin: "1 credit = 1 min",
    creditsUsage: "Credits usage",
    currentRoles: "Current roles:",
    textAreaUpperLimit: "Maximum 500 characters allowed",
    maxCharError: (count: number) => `Maximum ${count} characters allowed`,
    changeRoleErrorMessage: "At least one role must be selected",
    changeRoleUnknownRole: "One of this user's roles is no longer available — reload and try again",
    // Plain text: this renders in the modal body, not the markdown-aware
    // confirmation popup.
    allyAdminRole: "Ally admin",
    platformRolesKept: (roles: string) =>
      `${roles} is kept — change that in the Ally admins tab, where each admin's access is set. Roles picked here are added alongside it.`,
    appRoleTenantHint:
      "Consumer-app roles only show content assigned to this account's organization.",
    creditRequiredError: "Credit details are required",
    creditNotNegativeError: "Credits cannot be negative",
    creditLimitError: "Maximum credit limit is 10,000",
    code: "Code",
    simulations: "Simulations",
    path: "Tracks",
    cases: "Cases",
    courses: "Courses",
    groups: "Groups",
    // Per-row group targeting on the content tabs. "Everyone" is the honest
    // name for an item with no restriction rows — never "None" or "0 groups",
    // which would read as nobody can see it.
    cohortRestrictionEveryone: "Everyone",
    cohortRestrictionOneGroup: "1 group",
    cohortRestrictionCount: (count: number) => `${count} groups`,
    cohortRestrictionAria: (title: string) => `Change who can see ${title}`,
    cohortRestrictionTitle: (title: string) => `Who can see \u201C${title}\u201D?`,
    cohortRestrictionHint:
      "Leave every group unchecked to keep this available to everyone in this organization.",
    cohortRestrictionUnassignedHint: "(people not in any group)",
    cohortRestrictionReachAll: (total: number) =>
      `Visible to everyone \u2014 all ${total} people in this organization.`,
    cohortRestrictionReach: (reach: number, total: number) =>
      `Visible to ${reach} of ${total} people.`,
    cohortRestrictionGraceNote:
      "People who have already started this keep access until they finish. New starts are limited to the groups above.",
    cohortRestrictionCleared: (title: string) => `\u201C${title}\u201D is now visible to everyone`,
    cohortRestrictionSaved: (title: string, count: number) =>
      `\u201C${title}\u201D is now limited to ${count} ${count === 1 ? "group" : "groups"}`,
    cohortRestrictionFailed: "Failed to update access",
    peopleCount: (count: number) => `${count} ${count === 1 ? "person" : "people"}`,
    badges: "Badges",
    access: "Access",
    global: "Global",
    globalCourseHint: "Published to every organization from the course settings.",
    all: "All",
    enabled: "Enabled",
    disabled: "Disabled",
    filterByAccess: "Filter by access",
    toggleAccess: (title: string) => `Toggle access for ${title}`,
    userRemoved: "User removed successfully",
    logo: "Logo",
    logoDescription: " PNG or JPG files only (240x240 preferred)",
    uploadLogo: "Upload logo",
    changeLogo: "Change logo",
    uploadImage: "Upload image",
    changeImage: "Change image",
    scribeSettings: "Scribe settings",
    simulationSettings: "Simulation analytics",
    textHelpline: "Text helpline",
    additionalFields: "Additional fields",
    configureSimulationSettings: "Configure scribe fields",
    customFields: "Custom fields",
    customFieldsEnabled: "Enable custom fields",
    characterLibraryEnabled: "Enable Character Library",
    characterLibraryEnabledHint:
      "Lets this organisation's admins build their own characters, including with the interview agent. They see only characters their own organisation creates, and cannot edit or delete one once saved.",
    progressDashboardEnabled: "Enable Learner Progress",
    progressDashboardEnabledHint:
      "Shows learners in this organisation their XP, level, and badges on a personal Progress screen, plus a level widget elsewhere in the app. Off by default for every new organisation.",
    textChatRoleplayEnabled: "Enable text chat roleplays",
    textChatRoleplayEnabledHint:
      "Lets learners in this organisation practise a roleplay by typing instead of speaking, as on a text helpline. Only roleplays that offer text chat (set per roleplay in Simulation Studio) show the option, and voice stays available. Off by default for every organisation.",
    engagementReminderEnabled: "Enable engagement reminders",
    engagementReminderEnabledHint:
      "Sends an automated in-app + push nudge to learners in this organisation who've been inactive for a threshold number of days, on a cooldown so the same learner isn't reminded repeatedly. Off by default for every new organisation.",
    scribeNoteCreationEnabled: "Enable manual note creation",
    voiceNoteEnabled: "Enable voice note (mic dictation)",
    customFieldTypes: "Custom field types",
    singleSelectFieldType: "Single select",
    multiSelectFieldType: "Multi select",
    dateFieldType: "Date",
    textFieldType: "Text",
    numberFieldType: "Number",
    booleanFieldType: "Yes / No",
    failedToUpdateScribeSettings: "Failed to update scribe settings",
    clearAll: "Clear all",
    selectAll: "Select all",
    selectedCount: (selectedCount: number, totalCount: number) =>
      `${selectedCount} of ${totalCount} selected`,
    saving: "Saving...",
    scribeSettingsNotEnabled: "Scribe settings is not enabled",
    adminFor: "Admin for:",
    addOrganizationLabel: "+ Add Organization",
    noAssignedOrganizations: "No organizations assigned yet",
    assignOrganizationSuccess: "Organization(s) assigned successfully",
    assignOrganizationError: "Failed to assign organization(s)",
    removeOrganizationSuccess: "Organization removed successfully",
    liftRestrictionTitle: "Lift the organization restriction?",
    liftRestrictionDescription: (name: string) =>
      `**${name}** is their last organization. Removing it lifts the restriction, so they will see **every organization**.`,
    liftRestrictionConfirm: "Remove and lift restriction",
    removeOrganizationError: "Failed to remove organization",
    remove: "Remove",
    selectOrganizations: "Select organizations to assign",
    noOrganizationsToAdd: "All organizations already assigned",
    noOrganizationsMatch: "No organizations match your search",
    searchOrganizationsPlaceholder: "Search organizations by name or code",
    organizationsTruncated: (shown: number, total: number) =>
      `Showing the first ${shown} of ${total} organizations. Search to find the rest.`,
  },
  eventConfiguration: {
    selectEvent: "Select an event",
    searchEvents: "Search events...",
    occurred: "Occurred",
    if: "if",
    has: "has",
    more: "+more",
    addBase: "Add Branch",
  },
  knowledgeSource: {
    label: "Knowledge Sources",
    tabs: "Tabs",
    search: "Search",
    title: "Title",
    content: "Content",
    untitled: "Untitled",
    addNewTab: "Add document",
    remove: "Remove",
    deleteContent: "Delete content",
    selectTabToViewContent: "Select a tab to view content",
    noKnowledgeSourcesAdded: "No knowledge sources added yet",
    createKnowledgeSource: "Create Knowledge Source",
    enterTitle: "Enter title",
    enterContent: "Enter content",
    titleAndContentRequired: "Please enter a title and content",
    unlocksAt: "Unlocks at",
    unlocksAtAlways: "Always (from the start)",
    lockedHint:
      "Until then the character only sees this title, as something it isn't ready to talk about. Name the topic, not the fact.",
    lockedBadge: "Locked",
    opensUpHere: "Memories that open up here:",
    locksMovedOnStateRemoval: (count: number, stateName: string) =>
      `${count} ${count === 1 ? "memory now unlocks" : "memories now unlock"} at "${stateName}"`,
    locksClearedOnLastStateRemoval: (count: number) =>
      `${count} locked ${count === 1 ? "memory is" : "memories are"} now always available — there are no states left to unlock at`,
  },
  countedBehaviours: {
    label: "Behaviours that count in this state",
    tooltip:
      'While the learner is in this state, only the behaviours picked here change the score. Others are still detected and shown in the report as "not scored in this state". Leave it empty for every behaviour to count.',
    placeholder: "All behaviours count",
    noBehaviours: 'Add behaviours in "Behaviours and states instruction" first',
    shouldDo: "should do",
    shouldNotDo: "should not do",
    rubricColumn: "Counts in",
    rubricTooltip:
      'The states where this behaviour changes the score. In the other states it is still detected and shown in the report, but not scored. The same setting as "Behaviours that count in this state" on each state.',
    allStates: "All states",
    noStates: "No states",
    lastInState: (behaviour: string, states: string[]) =>
      `${behaviour} still counts in ${states.join(", ")}: it is the only behaviour that counts there, and a state needs at least one`,
  },
  memories: {
    label: "Memories",
    help: "The backstory says who this person is. Memories are the events and things they can reveal, one per row.",
    helpLocked:
      'Pick under each state which memories unlock there; a memory picked under no state is available from the start. Until it unlocks, the client only knows its title, as something they aren\'t ready to talk about — so name the topic, not the secret: "My father", not "Father\'s drinking".',
    titlePlaceholder: "Title (e.g. My father)",
    contentPlaceholder: "What happened, in the client's own terms",
    titleLabel: (index: number) => `Memory ${index + 1} title`,
    contentLabel: (index: number) => `Memory ${index + 1} text`,
    availableFromTooltip:
      "Set under each state in States. The memory stays hidden until the conversation reaches any state it is picked under, then stays available. Before that, only the title is known to the client.",
    fromTheStart: "Available from the start",
    missingState: "A state that no longer exists",
    add: "+ Add memory",
    remove: "Remove memory",
    untitled: "Untitled",
    empty: "No memories yet. Add the events and things this person could reveal.",
    mapping: "Sorting your knowledge sources into memories…",
    mappingBanner:
      "Sorting your knowledge sources into memories and states. This takes about 30 seconds. Saving, Preview and Publish are paused until it's done.",
    pausedWhileMapping: "Paused while memories are being sorted into states (about 30 seconds)",
    mapped:
      "Memories are ready — each one is set to the state where it comes up. Check them below.",
    mapFailed:
      "Couldn't sort memories into states, so your knowledge sources were copied over as they are. Check them below.",
    remap: "Re-map from knowledge sources",
    remapTitle: "Re-map memories?",
    remapAction: "Re-map",
    remapConfirm:
      "Re-map memories from your knowledge sources? This replaces every memory below, including any edits you made to them.",
    remapFailed: "Couldn't re-map memories. Your memories were left as they were.",
    stageDirectorFallback:
      "Couldn't sort this roleplay's memories into states, so it runs on Main Agent Prompt #3 instead of Stage Director. Pick Stage Director again to retry.",
    tooLong: (chars: number, limit: number) =>
      `Backstory and memories come to ${chars.toLocaleString()} characters, past the ${limit.toLocaleString()} we suggest. The client still runs, but long characters cost more and can lose focus — consider trimming.`,
    unlockHereLabel: "Memories that unlock here",
    unlockHerePlaceholder: "Pick the memories the client is ready to share in this state",
    unlockHereNoMemories: "Add memories first",
    unlocksAt: (states: string) => `Unlocks at: ${states}`,
    replyLength: "Reply length",
    replyLengthNone: "No length rule",
    locksMovedOnStateRemoval: (count: number, stateName: string) =>
      `${count} ${count === 1 ? "memory is" : "memories are"} now available from "${stateName}"`,
    locksClearedOnLastStateRemoval: (count: number) =>
      `${count} ${count === 1 ? "memory is" : "memories are"} now available from the start — there are no states left`,
  },
  badge: {
    badgeAddedToTenant: "Badge added to tenant successfully",
    badgeRemovedFromTenant: "Badge removed from tenant successfully",
    deleteBadgesConfirmation: "Delete these",
    deleteBadgesConfirmationDescription:
      "This will permanently delete the badges and remove them from all organizations and users who have already earned them. This action cannot be undone.",
    createBadge: "Create Badge",
    editBadge: "Edit Badge",
    newBadgeName: "New Badge",
    name: "Name",
    enterName: "Add name",
    description: "Description",
    enterDescription: "Add description",
    category: "Category",
    role: "Role",
    status: "Status",
    selectStatus: "Select status",
    visibility: "Default org-level visibility",
    selectVisibility: "Select visibility",
    roles: "Roles",
    addRole: "Add role",
    icon: "Icon",
    uploadIcon: "Upload Icon",
    changeIcon: "Change Icon",
    iconUploadHint: "PNG or JPG files only (240x240 preferred)",
    iconMustBeImageFile: "Icon must be a PNG or JPG file",
    iconFileTooLarge: "Icon file must be less than 2MB",
    iconMustBeSquare: "Please upload an icon with 1:1 aspect ratio",
    iconUploadFailed: "Failed to upload icon",
    uploading: "Uploading...",
    cannotChangeAfterPublishing: "Cannot be changed after publishing",
    nameRequired: "Badge name is required",
    badgeAlreadyPublished: "Badge is already published",
    badgeIconDeletedSuccessfully: "Badge icon deleted successfully",
    noChangesToSave: "No changes to save",
    unsavedChanges: "Unsaved Changes",
    unsavedChangesDescription: "You have unsaved changes. Are you sure you want to close?",
    closeAnyway: "Close Anyway",
    keepEditing: "Keep Editing",
    badgeCreatedSuccessfully: "Badge created successfully",
    badgeUpdatedSuccessfully: "Badge updated successfully",
    badgeSavedAsDraft: "Badge saved as draft",
    badgePublishedSuccessfully: "Badge published successfully",
    badgeCreationFailed: "Failed to create badge",
    badgeUpdateFailed: "Failed to update badge",
    deleteBadge: "Delete",
    deleteBadgeConfirmation: "Delete this",
    deleteBadgeConfirmationTitleItalic: " Badge?",
    deleteBadgesConfirmationTitleItalic: " Badges?",
    deleteBadgeConfirmationDescription:
      "This will permanently delete the badge and remove it from all organizations and users who have already earned it. This action cannot be undone.",
    badgeDeletedSuccessfully: "Badge deleted successfully",
    badgesDeletedSuccessfully: "Badges deleted successfully",
    saveAsDraft: "Save as draft",
    publish: "Publish",
    badgeDeletionFailed: "Failed to delete badge",
    publishBadgeConfirmation: "Publish this",
    publishBadgeConfirmationTitleItalic: " Badge?",
    publishBadgeConfirmationDescription:
      "Are you sure you want to publish this badge? Once published, this badge will be awarded to users who meet the defined criteria. ",
  },
  /**
   * Corpus retrieval quality (Analytics -> Retrieval quality).
   *
   * Copy written for a curator or an engineer deciding what to DO: whether to upload material,
   * lower a threshold, or change how retrieval ranks. Every label names the action or the
   * evidence, never the mechanism.
   */
  ragQuality: {
    tab: "Retrieval quality",
    failed: "Couldn't load retrieval quality",
    consumer: "Asked by",
    allConsumers: "Everything",
    whatsappBot: "Good Bots",
    queryWithheld: "Question withheld — asked by a health worker",
    adminPreview: "Admin preview",
    corpus: "Corpus",
    allCorpora: "Both",
    whatsappQa: "WhatsApp Q&A",
    referenceDocuments: "Reference documents",
    roadmapOpportunities: "Roadmap duplicates",
    referenceSearch: "Document search",
    roadmapMatcher: "Roadmap matching",
    notJudged:
      "This surface is logged but not judged: its passage text lives in the AI service rather than in this database, so there are no relevance labels. The score distribution and the volume are real; the floor table below will be empty.",
    retrievalsJudged: "Retrievals judged",
    passagesLabelled: "Passages labelled",
    answered: "Answered the question",
    nothingUseful: "Found nothing useful",
    superficial: "Superficial matches",
    superficialHelp:
      "A superficial match scored well on shared wording while answering something else. That is a fact about the embedding, not about the corpus — it argues for changing how retrieval ranks rather than for uploading more material.",
    smallSample:
      "Too few judged retrievals for a percentage to mean anything yet, so only counts are shown. The judge labels new retrievals every 30 minutes.",
    mixedJudges:
      "This window contains judgments from more than one judge model or rubric version. Figures are scoped to the pinned pair; the rest are excluded rather than mixed in.",
    floorTitle: "What each similarity floor would cost",
    floorHelp:
      "The floor decides which passages reach the agent at all. This is what each candidate would have kept and discarded over the judged passages in this window.",
    floorCaveat:
      "Every passage here already cleared the floor in force when it was retrieved, so this measures precision and estimates what a HIGHER floor would have lost. What a lower floor would have found is not recorded.",
    floor: "Floor",
    kept: "Kept",
    relevant: "Relevant",
    tangential: "Tangential",
    irrelevant: "Irrelevant",
    precision: "Relevant share",
    relevantLost: "Relevant lost",
    currentFloor: "in use",
    consumerTitle: "Who asked, and what they got",
    retrievals: "Retrievals",
    judged: "Judged",
    returnedNothing: "Returned nothing",
    gapsTitle: "What the corpus was missing",
    gapsHelp:
      "Retrievals the judge called partial or useless, with what it says it needed. This is the only place a corpus gap gets a name — an empty result on its own cannot tell you whether the material is absent or the floor was too tight.",
    noGaps: "Every judged retrieval in this window answered its question.",
    nothingJudged:
      "Nothing judged in this window yet. The judge runs every 30 minutes over retrievals that have happened.",
    returned: "returned",
    atFloor: "at floor",
    missingPrefix: "Judge wanted:",
  },

  /**
   * The Character Library's door to what the character interview draws on. The material lives
   * in the Context Library's Character Insights collection, so this summarises and links rather
   * than offering a second place to manage it.
   */
  characterInsights: {
    title: "Character Insights",
    description: "What the interview draws on.",
    count: (n: number) =>
      n === 0 ? "No insights yet" : `${n} ${n === 1 ? "insight" : "insights"}`,
    manage: "Manage in Context Library",
    manageLabel: "Manage Character Insights in the Context Library",
  },

  characterInterview: {
    title: "Character interview",
    subtitle: "Answer a few questions and the agent will draft a rich, consistent character.",
    // The interview's wording where it differs from the shared `agentChat` copy; Send, Stop,
    // Confirm and "None of these" are the shared words.
    chat: {
      placeholder: "Type your answer, or add anything else…",
      interrupted: "(interrupted)",
      thinking: "Thinking…",
    },
    // Nearly every turn of the interview asks the next question and changes nothing, so a quiet
    // turn draws no receipt here; lookups, the saved draft and any failure still show.
    receipt: {
      noActivity: "",
    },
    question: {
      submitAnswer: "Submit answer",
      freeTextPlaceholder: "Type your answer…",
      addCustom: "Add your own",
      addCustomPlaceholder: "Add your own…",
      selectPlaceholder: "Select…",
      minSelectionsHint: (n: number) => `Select at least ${n}`,
    },
    startFailed: "Couldn't start the interview",
    resumeFailed: "Couldn't resume the interview",
    streamFailed: "The interview stream failed — please try again",
    // Says what happened to the answer, not just to wait: the turn was never
    // received, so it has to be sent again once the one in flight lands.
    turnInProgress:
      "The previous answer is still being worked on, so this one wasn't sent. Give it a moment and answer again.",
    emptyTitle: "Starting the interview…",
    emptySubtitle: "The agent will ask its first question in a moment.",
    toolLookingUpVoices: "Looking up available voices…",
    toolBuildingProfile: "Putting the character profile together…",
    exitConfirmTitle: "Leave the interview?",
    exitConfirmDescription: "Your progress in this conversation will be lost.",
    exitConfirmLeave: "Leave",
    exitConfirmStay: "Stay",
    draftReadyToast: "Character draft ready — review it before saving",
    startOver: "Start over",
    reviewCharacter: "Review character",
  },
  tooltip: {
    scenarioTooltips: "Tooltips",
    createTooltip: "Create Tooltip",
    editTooltip: "Edit Tooltip",
    searchTooltips: "Search tooltips...",
    tipText: "Tip Text",
    status: "Status",
    locationRequired: "Location and tip text are required",
    tipTextTooLong: "Tip text must be 200 characters or less",
    unsavedChangesWarning: "You have unsaved changes. Are you sure you want to close?",
    tooltipCreated: "Tooltip created successfully",
    tooltipUpdated: "Tooltip updated successfully",
    locationAlreadyExists: "A tooltip for this location already exists",
  },
  settings: {
    title: "Settings",
    // Every tab here is platform-wide, not per-tenant — the page-level line says
    // so once, so no individual tab has to repeat the warning.
    subtitle: "Platform-wide configuration. Changes apply to every organisation.",
    tabs: {
      legal: "Legal",
      comfortAudio: "Comfort Audio",
      turnDetection: "Turn Detection",
      aiModels: "AI Models",
      roadmap: "Public roadmap",
    },
    roadmapDescription:
      "A separate, hand-made page, not the team's Roadmap of ideas: the cards on the public product roadmap at app.helloally.ai/blog/roadmap. A change is live as soon as you save it — hide a card to keep it off the page while you prepare it. The headline, the two categories and the five stages are fixed in code.",
    roadmap: {
      addCard: "Add card",
      viewPublicPage: "View public page",
      loadFailed: "Couldn't load the roadmap. Refresh to try again.",
      emptyStage: "No cards",
      addToStage: "Add a card to {category}, {stage}",
      hidden: "Hidden",
      live: "Live",
      show: "Show",
      hide: "Hide",
      showLabel: "Show “{title}” on the public page",
      hideLabel: "Hide “{title}” from the public page",
      moveUp: "Move “{title}” up",
      moveDown: "Move “{title}” down",
      edit: "Edit “{title}”",
      delete: "Delete “{title}”",
      addPanelTitle: "Add roadmap card",
      editPanelTitle: "Edit roadmap card",
      titleLabel: "Title",
      descriptionLabel: "Description",
      descriptionHelp: "Two or three short lines, shown under the title.",
      noteLabel: "Note",
      noteHelp:
        "Optional. One short line under the description, such as “Current priority” or “Pilot in 3 months”.",
      categoryLabel: "Category",
      stageLabel: "Stage",
      placementHelp:
        "A card moved to another category or stage goes to the bottom of it. Use the arrows on the list to reorder.",
      visibleLabel: "Show on the public page",
      visibleHelp: "Off keeps the card here, but nobody outside the team sees it.",
      titleRequired: "Add a title.",
      descriptionRequired: "Add a description.",
      savedLive: "Saved. It's live on the public roadmap.",
      savedHidden: "Saved. It's hidden from the public roadmap.",
      saveFailed: "Couldn't save the card. Try again.",
      deleteTitle: "Delete this card?",
      deleteDescription:
        "“{title}” comes off the public roadmap straight away. This can't be undone — to take it down for now, hide it instead.",
      deleteHiddenDescription:
        "“{title}” is hidden, so the public roadmap won't change, but the card is gone for good.",
      deleteConfirm: "Delete card",
      deleted: "Card deleted.",
      deleteFailed: "Couldn't delete the card. Try again.",
      moveFailed: "Couldn't move the card. Try again.",
      visibilityFailed: "Couldn't change whether the card is shown. Try again.",
      categories: { prepare: "Prepare", perform: "Perform" },
      stages: { idea: "Idea", lab: "Lab", beta: "Beta", released: "Released", stable: "Stable" },
    },
    aiModelsDescription:
      "Which models Bug Hunter and Builder run on. Each section reads and writes its own feature's backend — this tab only brings the two together.",
    aiModels: {
      bugHunterHeading: "Bug Hunter",
      bugHunterLoadFailed: "Couldn't load Bug Hunter's model settings.",
      bugHunterSaveFailed: "Couldn't save Bug Hunter's model settings.",
      bugHunterEngineLabel: "Engine",
      bugHunterEngineHelp:
        "Which CLI the sweep and fix session run on. Claude Code is battle-tested and supports escalation. Gemini CLI is wired in but has no equivalent to the escalation subagent, so a Gemini run skips escalation entirely — switching engine clears the default model, since a model id from one engine means nothing to the other.",
      defaultModelLabel: "Default model",
      defaultModelHelp:
        "Runs the sweep and fix session end to end. Takes effect on the next run, not this one.",
      escalationModelLabel: "Escalation model",
      escalationModelHelp:
        "Handed to the escalation subagent for one finding that resists a straightforward fix — a root cause spanning several files, a guarded-path change, or a retry after a non-obvious failure. Not used anywhere else.",
      escalationModelDisabledHelp:
        "Gemini CLI has no equivalent to the escalation subagent this depends on, so a Gemini-engine run skips escalation rather than pretending to honor this field.",
      escalationModelDisabledOption: "Not available on Gemini",
      builderHeading: "Builder",
      builderLoadFailed: "Couldn't load Builder's model settings.",
      builderSaveFailed: "Couldn't save Builder's model settings.",
      saved: "Saved.",
      save: "Save",
      decisionOwnersHeading: "Who decides each move",
      decisionOwnersHelp:
        "Bug Hunter's orchestrator makes eight kinds of decision (OPP-0783). Each has an owner, the rule or the model, and the other answers as a shadow so the replay can compare them. Hand a point to the other owner here when the replay on Analytics → Bug Agent says it should flip. The Verifier vendor and the merge gate are fixed in code.",
      decisionOwnersLoadFailed: "Couldn't load who owns each decision.",
      decisionOwnersSaveFailed: "Couldn't change the owner.",
      decisionOwnerDefault: "Default ({owner})",
      decisionOwnerRule: "The rule",
      decisionOwnerModel: "The model",
      decisionOwnerFixed: "Fixed in code",
      decisionOwnerSaved: "{point} now decided by {owner}.",
      validatedTurnsHeading: "Validated turns",
      validatedTurnsHelp:
        "The agent's reply reaches the person only after it has read what it looked up and its changes have landed, with a receipt of what it did. Turn one off to fall back to that agent's previous loop, where the reply streams in as it is written. Takes effect on its next message. Builder's switch is on Builder → Settings.",
      validatedTurnsCourseCopilot: "Course Copilot",
      validatedTurnsCharacterInterview: "Character interview",
      validatedTurnsLoadFailed: "Couldn't load the validated-turn settings.",
      validatedTurnsSaveFailed: "Couldn't save the validated-turn setting.",
      validatedTurnsSaved: (agent: string, on: boolean) =>
        `${agent}: validated turns ${on ? "on" : "off"}.`,
    },
    legalDescription:
      "Edit the content shown on the public Terms of Service and Privacy Policy pages.",
    termsTitle: "Terms of Service",
    privacyTitle: "Privacy Policy",
    legalPlaceholder: (title: string) => `Write the ${title} content...`,
    termsSaved: "Terms of Service updated",
    termsSaveFailed: "Failed to update Terms of Service",
    privacySaved: "Privacy Policy updated",
    privacySaveFailed: "Failed to update Privacy Policy",
    turnDetectionTitle: "Turn Detection Timing",
    turnDetectionDescription:
      "How long a Studio v1 roleplay agent waits before replying. Applies to every roleplay session platform-wide — there is no per-simulation override.",
    turnDetectionMinLabel: "Minimum reply delay (seconds)",
    turnDetectionMinHelp:
      "How fast the agent may reply once it’s confident the learner has finished. Lower = snappier, more risk of cutting the learner off.",
    turnDetectionMaxLabel: "Maximum reply delay (seconds)",
    turnDetectionMaxHelp:
      "How long the agent waits for a learner who seems mid-thought before replying anyway. Higher = fewer interruptions, more perceived dead air.",
    turnDetectionPairError: "Maximum delay must be greater than the minimum delay.",
    turnDetectionSaved: "Turn detection timing updated",
    turnDetectionSaveFailed: "Failed to update turn detection timing",
    save: "Save",
    saving: "Saving...",
  },
  comfortAudio: {
    title: "Comfort Audio",
    description:
      "Upload ambient audio tracks that scenario authors can play as comfort audio under a roleplay so the line never sounds dead between turns.",
    uploadNamePlaceholder: "Track name",
    chooseFile: "Choose audio file",
    upload: "Upload",
    uploading: "Uploading...",
    nameRequired: "Enter a name for the track",
    fileRequired: "Choose an audio file to upload",
    invalidFileType: "File must be an MP3, WAV, or M4A audio file",
    fileTooLarge: "Audio file must be under 20 MB",
    uploadSuccess: "Comfort audio track uploaded",
    uploadFailed: "Failed to upload comfort audio track",
    deleteSuccess: "Comfort audio track deleted",
    deleteFailed: "Failed to delete comfort audio track",
    empty: "No comfort audio tracks uploaded yet",
    listError: "Failed to load comfort audio tracks",
    // Manage existing tracks (Settings)
    rename: "Rename",
    renamePlaceholder: "Track name",
    save: "Save",
    cancel: "Cancel",
    renameSuccess: "Comfort audio track renamed",
    renameFailed: "Failed to rename comfort audio track",
    archive: "Archive",
    unarchive: "Unarchive",
    archivedBadge: "Archived",
    archivedHelp:
      "Archived tracks can't be selected for new roleplays but keep playing for roleplays already using them.",
    archiveSuccess: "Comfort audio track archived",
    archiveFailed: "Failed to archive comfort audio track",
    unarchiveSuccess: "Comfort audio track unarchived",
    unarchiveFailed: "Failed to unarchive comfort audio track",
    archivedOptionSuffix: " (archived)",
    // Basic Settings picker
    trackLabel: "Comfort Audio Track",
    trackPlaceholder: "Select a track (default room tone if unset)",
    volumeLabel: "Comfort Audio Volume",
    volumeHelp: "How loud the comfort audio plays under the conversation (0 = silent, 1 = full).",
    preview: "Preview",
    stop: "Stop",
    loadingTracks: "Loading tracks...",
    noTracks: "No tracks available — a superadmin can upload them in Settings.",
  },
  /** Staff-only chatbot defaults page (stage 2). // COPY: needs approval */
  assistantDefaults: {
    navLabel: "Chatbot defaults",
    title: "Chatbot defaults",
    subtitle:
      "What every chatbot starts from: shared settings and quick replies, the knowledge library, and every number. For Ally staff only.",
    tabs: {
      defaults: "Defaults",
      library: "Knowledge library",
      connectors: "Channels",
    },
  },
  assistantsShell: {
    noAccess: "You don't have access to this good bot. Ask its owner to add you.",
    /** Someone who only has their assistant (chunk 6b): the one thing in its frame. */
    logOut: "Log out",
    toYourAssistants: "Back to your good bots",
    /** The corner menu (stage 2). // COPY: needs approval */
    cornerMenu: {
      label: "Account menu",
      close: "Close menu",
      about: "About",
      loading: "Loading…",
      tabsLabel: "Account sections",
      // CR4 B1: one tab, "Credits" (the plan tab is gone: credits are the only limit).
      planAndCredits: "Credits",
      changeLog: "Change log",
      // The Ally-level Terms of Service and Privacy Policy, read from the same source as /terms and /privacy.
      terms: "Terms",
      privacy: "Privacy",
      signedInAs: "Signed in as",
      /** The Change log tab: the public change log, narrowed to Ally Assistants. */
      changeLogPanel: {
        intro:
          "Every release for Ally Good Bots, newest first. This list fills in by itself as updates go live: it is the public change log, filtered to this product.",
        loading: "Loading updates…",
        loadFailed: "Could not load the change log.",
        retry: "Try again",
        empty: "No updates yet. New releases for Ally Good Bots will appear here as they go live.",
        more: "Show more",
        kinds: { new: "New", improved: "Improved", fixed: "Fixed" } as Record<string, string>,
        shown: (shown: number, total: number) => `Showing ${shown} of ${total}`,
      },
      /** The About tab: what Ally Assistants is, how it works and who does what. */
      aboutPanel: {
        eyebrow: "Ally Good Bots",
        title: "A good bot your community can trust, built without code.",
        intro:
          "Ally Good Bots lets your organisation set up a good bot that answers people from your own pages, on WhatsApp or your website, and hands over to your team when a person is needed.",
        stepsHeading: "How it works",
        steps: [
          {
            title: "Start",
            blurb:
              "Pick a template (a helpline, a directory, a support group, a guided session) or start from scratch, then add your pages and documents.",
          },
          {
            title: "Build and test",
            blurb:
              "Build by talking to the copilot, or edit each setting. Try every change live, then run a checkup of test questions before you share.",
          },
          {
            title: "Share and learn",
            blurb:
              "Connect WhatsApp with the guided setup, or use your website or your own page. Read conversations and step in when someone needs a person.",
          },
        ],
        featuresHeading: "What you can build and control",
        carouselLabel: "Features",
        previous: "Previous feature",
        next: "Next feature",
        position: (n: number, total: number) => `${n} of ${total}`,
        rolesHeading: "Who does what",
        roles: [
          {
            title: "Author",
            blurb: "Manages the team, channels and removal, and can do everything an editor can.",
          },
          {
            title: "Editor",
            blurb:
              "Changes what the good bot knows and how it answers, and can take over conversations.",
          },
          {
            title: "Responder",
            blurb: "Reads conversations and takes over when someone needs a person.",
          },
        ],
      },
    },
    /** The login screen a signed-out visitor sees on any /assistants page (its own wording and layout). */
    login: {
      headline: "A good bot your community can trust, ",
      headlineEmphasis: "built without code.",
      /** The wordmark at the top left: "Ally" and, in the block beside it, "assistants". */
      sendCode: "Send code",
      googleSignIn: "Sign in using Google",
      capabilities: {
        heading: "What you can build and control",
        items: [
          {
            id: "knowledge",
            title: "Teach it from your pages",
            blurb:
              "Add documents and website pages. It answers from them and says where each answer came from.",
          },
          {
            id: "voice",
            title: "Give it a voice",
            blurb: "Set its tone, add your own instructions and write quick replies.",
          },
          {
            id: "copilot",
            title: "Build by talking",
            blurb: "Tell the copilot what to change, see the change, then apply or discard it.",
          },
          {
            id: "rules",
            title: "Set the rules",
            blurb:
              "Choose topics it politely avoids. Ally's safety rules stay on, and yours are added.",
          },
          {
            id: "handover",
            title: "Hand over to a person",
            blurb: "Decide what happens when someone asks to speak to your team.",
          },
          {
            id: "lists",
            title: "Keep lists",
            blurb: "Bookings, leads or orders it can look up, add and change.",
          },
          {
            id: "brand",
            title: "Make it yours",
            blurb: "Your logo and colours on a public page and a chat bubble on your website.",
          },
          {
            id: "sessions",
            title: "Guided sessions",
            blurb: "Short self-help sessions that end in the person's own plan.",
          },
          {
            id: "media",
            title: "Send pictures and files",
            blurb:
              "Upload photos, videos, recordings and PDFs, and it attaches one to a reply when it fits.",
          },
          {
            id: "look",
            title: "Pick a look for your chat page",
            blurb: "Choose a preset, then adjust a few controls and publish when you're ready.",
          },
          {
            id: "test",
            title: "Test before you share",
            blurb: "Try it live, and run a checkup of test questions.",
          },
          {
            id: "access",
            title: "Choose who gets in",
            blurb: "Decide who can use it, and connect WhatsApp or your website.",
          },
          {
            id: "learn",
            title: "Learn from conversations",
            blurb: "Read every conversation and see the questions it couldn't answer.",
          },
        ],
      },
      useCasesHeading: "What organisations use it for",
      previousCases: "Previous use cases",
      nextCases: "Next use cases",
      whatItDoes: "What it does",
      exampleHeading: "Example conversation",
      exampleNote: "An illustration of the kind of answer a good bot can give from your own pages.",
      startBuilding: "Log in to build yours",
      useCases: [
        {
          ...organisationUseCase("helpline"),
          detail: {
            intro:
              "People often reach out late at night, or when no one is free to pick up. Your good bot answers calmly and consistently from the guidance you've published, and points people to your team.",
            points: [
              "Shares your helpline numbers and opening hours",
              "Gives clear next steps from your own safety and referral pages",
              "Never replaces your counsellors; it directs people to them",
            ],
            example: {
              question: "I need to talk to someone tonight.",
              answer:
                "I'm glad you reached out. You can call our helpline any time, day or night. If you're in immediate danger, please contact your local emergency services.",
            },
          },
        },
        {
          ...organisationUseCase("services"),
          detail: {
            intro:
              "The same questions arrive every day: am I eligible, what do I bring, where do I go. Your good bot answers them from your own programme pages, so your staff can focus on people who need them most.",
            points: [
              "Explains eligibility and the documents to bring",
              "Gives hours, locations and the steps to apply",
              "Answers on your website, your page or WhatsApp",
            ],
            example: {
              question: "What do I need to bring to apply for the food programme?",
              answer:
                "Please bring a photo ID and proof of address. Distribution runs on Tuesdays and Saturdays, 9 to 1, at the community hall. Would you like directions?",
            },
          },
        },
        {
          ...organisationUseCase("supporters"),
          detail: {
            intro:
              "Supporters want quick answers about how to give or help. Your good bot handles the everyday questions at any time, so no offer of help waits days for a reply.",
            points: [
              "Explains ways to donate and how receipts work",
              "Describes volunteer roles, shifts and how to sign up",
              "Passes on the links and contacts you've published",
            ],
            example: {
              question: "How can I volunteer on weekends?",
              answer:
                "Weekend shifts are open at the food bank and the youth centre. You can sign up on our volunteer page, and I can tell you what each shift involves.",
            },
          },
        },
        {
          ...organisationUseCase("training"),
          detail: {
            intro:
              "New staff and volunteers have a hundred small questions in their first weeks. Your good bot answers from your own handbooks and policies, so they get a consistent answer without waiting for a senior colleague.",
            points: [
              "Answers from your policies, guides and checklists",
              "Keeps everyone working from the same, current information",
              "Frees experienced staff from repeat questions",
            ],
            example: {
              question: "What do I do if a client tells me something worrying?",
              answer:
                "Following the safeguarding policy: make sure the person is safe, note what they said in their own words, and report it to the safeguarding lead the same day. Want the full checklist?",
            },
          },
        },
        {
          ...organisationUseCase("updates"),
          detail: {
            intro:
              "When a camp moves, a deadline shifts or an emergency unfolds, people need the latest answer immediately. Update your pages once and your good bot gives everyone the same current information.",
            points: [
              "Answers from your latest published pages",
              "Handles a surge of questions without extra staff",
              "Points people to official sources and contacts",
            ],
            example: {
              question: "Is the relief camp still open?",
              answer:
                "Yes. The relief camp at the school is open until Friday, with meals at noon and 7 pm. This answer updates as soon as your page does.",
            },
          },
        },
      ],
      /** A visitor whose email has no account: the product is invite-only. "Request an account" under the sign-in buttons asks for one (see `LANDING.request`). */
      noAccount: {
        message:
          "We don’t have an account for this email. Ask your organisation’s Author to invite you, or write to Ally.",
        /** The Ally contact address to write to (story A0), confirmed by the product owner. */
        contactEmail: "sandeep.malhotra@helloally.ai",
      },
    },
  },
  whatsappBot: {
    navLabel: "Good Bots",
    title: "Good Bots",
    // Chunk 20d-2: the list page in the owner's words (deck §25): assistants, not chatbots.
    subtitle:
      "Your good bots answer people's questions from your own pages, on your page, your website and WhatsApp.",
    bots: {
      listEmpty: "No good bots yet",
      listEmptyMember: "You haven't been added to a good bot yet",
      listEmptyHint: "Give us your website and we'll set one up with you in about ten minutes.",
      listEmptyMemberHint: "Ask the good bot's owner to add you to its team.",
      create: "Make a bot",
      loadFailed: "Could not load the good bots.",
      homeTabs: {
        bots: "Good Bots",
        inbox: "Inbox",
        connectors: "Channels",
        defaults: "Defaults",
        library: "Knowledge library",
        archived: "Archived",
      },
      /** Removed assistants: read-only, kept so their conversations can still be read. */
      archived: {
        empty: "Nothing archived",
        emptyHint: "Good bots you remove appear here, with their conversations.",
        removed: "Removed {date}",
        loadFailed: "Could not load the archived good bots.",
      },
      status: { draft: "Not live yet", live: "Live", paused: "Paused" },
      role: { viewer: "Viewer", responder: "Responder", editor: "Editor", owner: "Author" },
      noConnector: "Not on WhatsApp yet",
      cardMessages: "{count} messages, last 30 days",
      cardPeople: "{count} people",
      cardDocs: "{count} documents",
      back: "All good bots",
      agent: {
        answersTitle: "How it answers",
        answersIntro: "Where its answers can come from, and which AI model writes them.",
        answerModeLabel: "What it can answer from",
        answerModeDocs: "Only its knowledge",
        answerModeDocsHint: "Declines anything its knowledge doesn't cover. Safest.",
        answerModeGeneral: "Its knowledge, then general knowledge",
        answerModeGeneralHint:
          "Answers generally when its knowledge doesn't cover it, and says so.",
        modelLabel: "Model",
        modelDefault: "Platform default",
        modelHelp: "Which AI model writes the answers. The crisis check always uses Ally's model.",
        temperatureLabel: "Creativity (temperature)",
        save: "Save",
        saved: "Saved.",
        saveFailed: "Could not save these settings.",
        tryIt: "Preview these changes",
      },
      connectors: {
        title: "Channels",
        intro: "Where people reach this good bot. A channel serves one good bot at a time.",
        freeTitle: "Add a channel that's already connected",
        assign: "Use for this good bot",
        assigned: "Channel moved.",
        unassign: "Remove from good bot",
        unassignTitle: "Remove this channel?",
        unassignAction: "Remove channel",
        unassignConfirm:
          "Remove this channel from its good bot? It stops answering until you add it to a good bot.",
        unassigned: "Channel removed from its good bot.",
        failed: "Could not change the channel.",
        allTitle: "All channels",
        allIntro:
          "Every connected channel and the good bot it serves. Move a channel to another good bot here.",
        bot: "Good bot",
        none: "— No good bot —",
        newWhatsApp: "Connect a WhatsApp number",
        ownerOnlyHint: "Ask the good bot's owner to connect a number.",
      },
      defaults: {
        intro:
          "Defaults are the starting point for every good bot. Change something here and every good bot that hasn't changed it picks it up on its next message.",
        sectionSettings: "Settings",
        sectionReplies: "Quick replies",
        repliesIntro:
          "Fixed replies that answer before the AI does, checked from top to bottom. Each good bot can reword them or add its own. Crisis, STOP and HELP can't be switched off.",
        switchesTitle: "Safety switches",
        switchesIntro: "Apply to every good bot at once.",
        enabledLabel: "Good Bots can reply",
        enabledHelp:
          "Turn off to stop every good bot replying at once, for example during an incident. Messages are still recorded.",
        crisisCheckLabel: "Extra AI crisis check",
        crisisCheckHelp:
          "Keyword replies catch messages that say it outright. This also catches ones that don't, like “I can't keep doing this”. Good Bots can't turn it off.",
        safetyTitle: "Crisis and safety",
        safetyIntro: "What good bots send when someone may be in danger, and what they say first.",
        helplineLabel: "Helpline numbers",
        helplineHelp: "Put into the crisis reply wherever it says {helpline_numbers}.",
        crisisReplyLabel: "Crisis reply",
        crisisReplyHelp: "Sent instead of an answer whenever a crisis is detected.",
        disclaimerLabel: "First-message notice",
        disclaimerHelp:
          "Added after the welcome message the first time someone says hello. Keep it to what people must know: not medical advice, not a crisis service, reply STOP to opt out.",
        cantHelpTitle: "When a good bot can't help",
        cantHelpIntro: "Each message below is sent in one situation only.",
        declineLabel: "It doesn't know the answer",
        notListedLabel: "The person isn't allowed to use the good bot",
        notListedHelp: "Say how to get access, e.g. ask their admin to add their number.",
        mediaLabel: "They sent a photo, voice note or file",
        tooManyLabel: "They sent too many messages too quickly",
        limitsTitle: "Limits and privacy",
        limitsIntro: "Good Bots can lower these limits, never raise them.",
        perMinute: "Messages per minute",
        perHour: "Messages per hour",
        perDay: "Messages per day",
        perPersonHelp: "Per person. 0 means no limit.",
        idleLabel: "Start a new conversation after (minutes)",
        idleHelp: "After this long without a message, the good bot forgets the earlier exchange.",
        retentionLabel: "Delete message text after (days)",
        retentionHelp: "Counts are kept for Analytics. 0 keeps messages forever.",
        advancedTitle: "Advanced: how answers are found",
        advancedIntro:
          "Tuning for how good bots search their knowledge. The defaults work well; change them only if answers are often missed or wrong.",
        topKLabel: "Passages to search",
        maxPassagesLabel: "Passages to use in an answer",
        floorLabel: "Ignore passages below this match (0–1)",
        thresholdLabel: "Decline below this match (0–1)",
        thresholdHelp:
          "If the best passage scores lower than this, the good bot says it doesn't know instead of answering. Keep it higher than the number above.",
        thresholdWarning:
          "The first number is higher than the second, so every question would be declined.",
        translateLabel: "Translate questions to English before searching",
        translateHelp:
          "Keep on: questions in Hindi, Tamil and other languages are found far more reliably.",
        answerLengthLabel: "Longest answer (characters)",
        replyLengthLabel: "Longest message (characters)",
        replyLengthHelp: "1,600 is safe for WhatsApp.",
        sourcesLabel: "Sources listed under an answer",
        agentNote:
          "Each good bot's instructions are on its Instructions tab, and its model is under Settings › Agent.",
        on: "On",
        off: "Off",
        retentionOffWarning:
          "Retention is off. Workers' questions and phone numbers will be kept indefinitely.",
        crisisClassifierOffWarning:
          "Only the keyword rules are active. Indirectly worded messages about a crisis will be answered as ordinary questions.",
        unsaved: "You have unsaved changes",
        discard: "Discard",
        save: "Save defaults",
        saved: "Defaults saved. Good Bots use them from their next message.",
        saveFailed: "Could not save the defaults.",
        loadFailed: "Could not load the defaults.",
      },
      channels: {
        statusConnected: "Connected",
        statusWaiting: "Waiting for Meta",
        statusProblem: "Needs attention",
        lastMessage: "Last message {when}",
        noMessages: "No messages yet",
        finishSetup: "Finish setup",
        check: "Check",
        disconnect: "Disconnect",
        done: "Done",
        cancel: "Cancel",
        connectedToast: "WhatsApp number connected and working.",
        newFreeIntro:
          "Connect a number from your Meta app. You'll add it to a good bot afterwards.",
        agentEmpty: "No channels yet",
        agentEmptyHint: "Connect a WhatsApp number so people can message this good bot.",
        noAgentsTitle: "Create a good bot first",
        noAgentsHint:
          "A channel is how people reach a good bot. Create your first good bot, then connect its WhatsApp number from the good bot's Settings › Channels.",
        allEmpty: "No channels connected",
        allEmptyHint: "Connect a WhatsApp number here, or from a good bot's Settings › Channels.",
      },
    },
    number: {
      newHeading: "Connect a WhatsApp number",
      newIntro:
        "People message the number and this good bot answers. Use a number that isn't on another good bot.",
      step1: "Get your details",
      step2: "Connect",
      step3: "Let Meta reach Ally",
      step4: "Test it",
      step1Body: "You need these from Meta. It takes about 10 minutes the first time.",
      step1Item1: "A Meta app with WhatsApp added, in your Business portfolio.",
      step1Item2:
        "Your number's Phone number ID and WhatsApp Business Account ID (WhatsApp → API Setup).",
      step1Item3: "A permanent access token from a System User, with both WhatsApp permissions.",
      step1Item4: "Your app's App secret (App settings → Basic).",
      step1Warning:
        "Use an app only for Ally. A Meta app sends messages to one place, so sharing it with another system moves its messages here.",
      step1Next: "I have these",
      step3Body:
        "In your Meta app open WhatsApp → Configuration, paste these two values, then click Verify and save. This page moves on by itself once Meta confirms.",
      step3Waiting: "Waiting for Meta to confirm…",
      step3Fields: "Then, under Webhook fields, subscribe to messages.",
      step4Body: "Send any message to {number} from a worker's phone. You'll see it arrive here.",
      step4Subscribe: "Not arriving? Turn on message delivery",
      step4Waiting: "Waiting for the first message…",
      checkOk: "Meta accepts this number's details.",
      checkFailed: "Meta did not accept this number's details.",
    },
    orgSettings: {
      heading: "Settings for {org}",
      intro:
        "Everything starts from the defaults every good bot shares. Change only what should be different for this good bot.",
      customised: "Customised",
      usingDefault: "Using default",
      customise: "Customise",
      reset: "Reset to default",
      defaultLabel: "Default",
      groupBasics: "Basics",
      groupMessages: "What the good bot says",
      groupSafety: "Safety and limits",
      groupAdvanced: "Advanced",
      advancedHint: "Rarely needed. Ask Ally before changing these.",
      enabledLabel: "Answer messages",
      enabledHelp: "Turn off to stop this good bot replying. Pausing it from Home does the same.",
      showTypingLabel: "Show typing on WhatsApp",
      showTypingHelp:
        "Shows the typing dots while the good bot works on a reply. WhatsApp also marks the person's message as read (blue ticks). Only Ally admins can change this.",
      helplineHelp: "Shown in the crisis reply wherever it says {helpline_numbers}.",
      // Q4 G7: a number a template or setup wrote waits for the owner's say-so.
      helplineUnconfirmed: (from: string) =>
        `Not used in crisis replies yet (from ${from}). Until you confirm it, crisis replies give only the national numbers.`,
      helplineFrom: { template: "your template's answer", setup: "your setup" } as Record<
        string,
        string
      >,
      helplineConfirm: "Use it in crisis replies",
      practicalLineLabel: "After the crisis reply (optional)",
      practicalLineHelp:
        "One line of practical help sent after the fixed reply to someone who may be at risk, for example: Tell me your area and I'll point you to the nearest chapter. Never after an emergency reply.",
      rateLimitLabel: "Message limits per person",
      rateLimitHelp: "Can only be lower than Ally's limits.",
      save: "Save changes",
      saving: "Saving…",
      saved: "Settings saved for {org}.",
      saveFailed: "Could not save the settings.",
      loadFailed: "Could not load this good bot's settings.",
    },
    connection: {
      phoneNumberIdLabel: "Phone number ID",
      phoneNumberIdHelp:
        "The numeric id Meta shows under the number — not the phone number itself.",
      wabaIdLabel: "WhatsApp Business Account ID",
      accessTokenLabel: "Access token",
      accessTokenHelp:
        "A permanent System User token with whatsapp_business_messaging and whatsapp_business_management. Temporary tokens stop working after 24 hours.",
      appSecretLabel: "App secret",
      appSecretHelp:
        "Used to check that messages really come from Meta. Stored encrypted; never shown again.",
      connectButton: "Check with Meta and connect",
      connecting: "Checking with Meta…",
      connected: "Number connected. Now finish the webhook step below.",
      connectFailed: "Could not connect the number.",
      callbackUrlLabel: "Callback URL",
      verifyTokenLabel: "Verify token",
      copy: "Copy",
      copied: "Copied",
      copyFailed: "Could not copy — select the text and copy it instead.",
      retry: "Try again",
      subscribing: "Subscribing…",
      subscribed: "Subscribed. Send a test message to your number.",
      subscribeFailed: "Could not subscribe the app.",
      checking: "Checking…",
      disconnectTitle: "Disconnect this number?",
      disconnectAction: "Disconnect",
      disconnectConfirm:
        "Disconnect this number? Its stored token and secret are deleted and messages to it stop being answered.",
      disconnected: "Number disconnected.",
      disconnectFailed: "Could not disconnect the number.",
    },
    templates: {
      orgIntro:
        "Replies every good bot shares, plus any this good bot changed or added. Crisis, STOP and HELP replies can be reworded but never switched off.",
      stateDefault: "Default",
      stateCustomised: "Customised",
      stateOff: "Off",
      stateOwn: "Only this good bot",
      turnOff: "Turn off for this good bot",
      turnOn: "Turn back on",
      resetToDefault: "Reset to default",
      turnedOff: "Turned off for this good bot.",
      turnedOn: "Turned back on.",
      resetDone: "Back to the default reply.",
      subtitle:
        "Fixed replies that fire before the good bot searches its knowledge. They are evaluated in the order shown, and the first match wins.",
      create: "Add reply",
      edit: "Edit reply",
      columnName: "Reply",
      columnKind: "Kind",
      columnPatterns: "Triggers",
      columnOrder: "Order",
      kind: {
        crisis: "Crisis",
        command: "Command",
        consent: "Consent",
        faq: "FAQ",
      },
      matchType: {
        exact: "Whole message",
        contains: "Contains",
        any_of: "Any word",
        regex: "Regex",
      },
      matchTypeHelp:
        'Any word matches whole words only — the safe default for short risk words, because a substring match on "rapist" would fire on "therapist".',
      requiredBadge: "Required",
      requiredHelp:
        "This is a required safety reply. You can change its wording, but it cannot be switched off or removed.",
      cannotDeactivate: "Required safety replies cannot be switched off.",
      crisisWarning:
        "A crisis reply is sent as-is and stops everything else — the good bot will not search its knowledge or call a model for a matching message.",
      nameLabel: "Name",
      kindLabel: "Kind",
      matchTypeLabel: "Match",
      patternsLabel: "Triggers",
      patternsPlaceholder: "Type a word or phrase and press Enter",
      patternsHelp: "Case and punctuation are ignored.",
      regexPlaceholder: "^phq\\s?9",
      replyLabel: "Reply",
      replyPlaceholder: "What the worker receives",
      replyHelp: "Use {helpline_numbers} to insert the numbers from Settings.",
      priorityLabel: "Order",
      priorityHelp: "Lower runs first. Crisis 0-99, consent 100-199, commands 200-299, FAQs 300+.",
      activeLabel: "Active",
      terminalLabel: "Stop after this reply",
      terminalHelp: "Nothing else runs, not even the knowledge search.",
      moveUp: "Move earlier",
      moveDown: "Move later",
      empty: "No keyword replies yet",
      emptySubtitle: "Add one, or let the good bot answer everything from its knowledge.",
      created: "Reply added",
      updated: "Reply updated",
      archived: "Reply removed",
      remove: "Remove",
      removeConfirmTitle: "Remove “{name}”?",
      removeConfirmBody:
        "The good bot will stop using this reply. Messages that matched it will be answered from its knowledge instead.",
      saveFailed: "Could not save the reply",
      loadFailed: "Could not load the replies",
      validationName: "A name is required",
      validationPatterns: "Add at least one trigger",
      validationReply: "A reply is required",
      tester: "Test a message",
      testerPlaceholder: "Type a message a worker might send",
      testerRun: "Check",
      testerNoMatch: "No keyword reply matches — this would go to its knowledge.",
      testerMatched: "Matches",
      testerReply: "Would reply",
      testerNormalised: "Compared as",
      testerStops: "Stops here — its knowledge is not searched.",
      testerReachesCorpus: "Then searches its knowledge.",
    },
    phoneMappings: {
      tabLabel: "WhatsApp Numbers",
      subtitle:
        "Which organisation a phone number belongs to. The good bot answers a worker only from their own organisation's documents, so a number it cannot place gets no answer at all.",
      searchPlaceholder: "Search a number or a name",
      add: "Add number",
      edit: "Edit number",
      bulkAdd: "Upload numbers",
      columnPhone: "Number",
      columnOrganisation: "Organisation",
      columnLabel: "Who",
      columnAdded: "Added",
      remove: "Remove",
      removeConfirmTitle: "Remove this number?",
      removeConfirmDescription:
        "The good bot will stop recognising it, unless the number is also on someone's Ally profile. You can add it again at any time.",
      removed: "Number removed",
      created: "Number added",
      updated: "Number updated",
      saveFailed: "Could not save that number",
      phoneLabel: "Phone number",
      phonePlaceholder: "+91 98765 43210",
      phoneHelp:
        "Any format. Matched on the last 10 digits, so spaces, dashes and the country code make no difference.",
      organisationLabel: "Organisation",
      organisationHelp: "Whose documents this number can be answered from.",
      whoLabel: "Who is this?",
      whoPlaceholder: "e.g. Priya, night shift, Ward 4",
      whoHelp:
        "Optional, and the only thing that makes this list readable later. Whoever removes a number in six months will not be whoever added it.",
      validationPhone: "A phone number is required",
      validationOrganisation: "Pick an organisation",
      conflictWarning: (organisation: string) =>
        `This number is on an Ally profile in ${organisation}. This mapping wins — the bot will use the organisation set here.`,
      empty: "No numbers mapped yet",
      emptySubtitle:
        "Add the numbers your workers message from, so the good bot knows whose documents to answer from.",
      emptyFiltered: "No numbers match that search",
      emptyFilteredSubtitle: "Try a different number or name.",
      listError: "Could not load the numbers.",
      listErrorSubtitle: "Refresh to try again.",
      bulkHeading: "Upload numbers",
      bulkSubtitle:
        "One number per line. Add an organisation and a name after it, separated by commas, if the list spans more than one organisation.",
      bulkExample: "Example:\n919876543210, Acme Health, Priya\n919876500000",
      bulkPasteLabel: "Numbers",
      bulkPastePlaceholder: "919876543210, Acme Health, Priya",
      bulkChooseFile: "Choose a CSV file",
      bulkFileHint:
        "A .csv or .txt file fills the box below, so you can check it before uploading.",
      bulkDefaultOrganisationLabel: "Organisation for lines that do not name one",
      bulkOverwriteLabel: "Move numbers that already belong to another organisation",
      bulkOverwriteHelp:
        "Off by default. Numbers already mapped elsewhere are listed as conflicts and left alone, so a file cannot quietly move workers between organisations.",
      bulkSubmit: (count: number) => `Upload ${count} number${count === 1 ? "" : "s"}`,
      bulkParsingProblems: (count: number) =>
        `${count} line${count === 1 ? "" : "s"} could not be read and will not be uploaded:`,
      bulkNothingToUpload: "Nothing to upload yet — paste some numbers above.",
      bulkFailed: "The upload failed. Nothing was saved.",
      bulkSummary: "Upload finished",
      bulkOutcome: {
        created: "Added",
        updated: "Moved",
        unchanged: "Already there",
        conflict: "Belongs to another organisation",
        invalid: "Could not be used",
        duplicate: "Repeated in this file",
      },
      bulkResultsHeading: "Lines that need attention",
      bulkAllGood: "Every line was accepted.",
      bulkRetryWithOverwrite: "Upload again, moving the conflicts",
      bulkClose: "Done",
    },
    corpus: {
      subtitle:
        "Documents the good bot answers from. Each is split into passages so an answer can cite a page.",
      searchPlaceholder: "Search titles and document text",
      create: "Add document",
      edit: "Edit document",
      refresh: "Refresh",
      includeArchived: "Show archived",
      columnTitle: "Document",
      columnStatus: "Status",
      columnChunks: "Passages",
      columnOrganisations: "Organisations",
      columnUpdated: "Updated",
      sourceType: {
        paste: "Text",
        pdf: "PDF",
        docx: "Word",
        epub: "EPUB",
        url: "URL",
      },
      status: {
        pending: "Queued",
        extracting: "Reading",
        chunking: "Splitting",
        indexing: "Indexing",
        indexed: "Indexed",
        failed: "Failed",
      },
      retry: "Retry",
      retryQueued: "Queued for another attempt",
      orgOnlyNote:
        "Only this organisation's documents. Shared documents every organisation uses are under All organisations.",
      reindex: "Re-index",
      reindexQueued: "Queued for re-indexing",
      textLoading: "Loading the document's text…",
      textEditHelp:
        "Saving changed text re-indexes the document, so the good bot answers from the new version.",
      extractedTextLabel: "Extracted text",
      extractedTextHelp:
        "What the good bot reads from this file or page. To change it, replace the file or fix the page, then re-index.",
      extractedTextEmpty: "No text yet — it appears once the document is indexed.",
      archive: "Archive",
      unarchive: "Unarchive",
      archivedBadge: "Archived",
      archiveConfirmTitle: "Archive this document?",
      archiveConfirmDescription:
        "The good bot will stop using it immediately. Its passages are kept, so answers already sent keep their sources. You can unarchive it later.",
      archiveSuccess: "Document archived",
      unarchiveSuccess: "Document unarchived — re-indexing",
      titleLabel: "Title",
      titlePlaceholder: "e.g. WHO mhGAP Intervention Guide",
      sourceTypeLabel: "Source",
      sourceTypeLocked: "The source cannot be changed after a document is created.",
      textLabel: "Text",
      textPlaceholder: "Paste the document text here",
      textTooLong: "This text is too long. Split it into separate documents.",
      uploadLabel: "File",
      uploadHelp: "Up to 25 MB.",
      uploadChoose: "Choose file",
      uploadReplace: "Replace file",
      uploading: "Uploading…",
      invalidFileType: "That file type does not match the selected source.",
      fileTooLarge: "That file is larger than 25 MB.",
      uploadFailed: "The upload failed. Please try again.",
      urlLabel: "URL",
      urlPlaceholder: "https://…",
      invalidUrl: "Enter a valid http or https URL.",
      languageLabel: "Language",
      languageHelp: "Leave blank to detect it automatically.",
      audienceLabel: "Available to",
      audienceHelp:
        "Who can get answers from this document. Workers only ever see documents their own organisation has.",
      audienceAll: "All organisations",
      audienceSpecific: "Specific organisations",
      audienceAllBadge: "All",
      audiencePickLabel: "Organisations",
      audiencePickPlaceholder: "Search organisations",
      audienceNoneWarning: "No organisations selected — nobody can get answers from this document.",
      audienceNoneCell: "Nobody",
      audienceMore: "+{count} more",
      audienceSaved: "Organisations updated",
      audienceIndexFailed:
        "The organisations were saved, but the search index could not be updated. Use Retry on the document.",
      filterButton: "Filter",
      filterOrganisationLabel: "Organisation",
      created: "Document added — indexing has been queued",
      updated: "Document updated",
      contentUnchanged: "The text is unchanged, so nothing was re-indexed",
      saveFailed: "Could not save the document",
      validationTitle: "A title is required",
      validationBody: "Add some text, a file, or a URL",
      empty: "No documents yet",
      emptySubtitle: "Add the reference material the good bot should answer from.",
      emptyFiltered: "No documents match those filters",
      emptyFilteredSubtitle: "Try a different search term or clear the filters.",
      listError: "Could not load its knowledge.",
      listErrorSubtitle: "Use Refresh to try again.",
      indexedOf: "of",
      statsIndexed: "Indexed",
      statsFailed: "Failed",
      statsInProgress: "In progress",
      statsPassages: "Passages",
    },
  },
  aiLab: {
    title: "AI Lab",
    tabs: {
      skills: "Skills",
      variables: "Variables",
      values: "Values",
      runs: "Runs",
      evaluators: "Evaluators",
      questionSets: "Question Sets",
    },
    // Skills
    skills: {
      heading: "Skills",
      subtitle:
        "Reusable system-prompt templates. Reference variables as {{name}} to be filled in at run time.",
      searchPlaceholder: "Search skills...",
      create: "New Skill",
      edit: "Edit Skill",
      namePlaceholder: "Skill name",
      nameLabel: "Name",
      descriptionLabel: "Description",
      descriptionPlaceholder: "What does this skill do?",
      contentLabel: "System Prompt",
      contentPlaceholder: "You are a helpful assistant. Use {{variable}} placeholders…",
      modelLabel: "Model",
      modelHelp: "The AI model this skill runs on.",
      temperatureLabel: "Temperature",
      temperatureHelp:
        "0–2. Leave blank for the provider default. Ignored by models that don't support it.",
      temperaturePlaceholder: "e.g. 0.7",
      maxTokensLabel: "Max output tokens",
      maxTokensHelp: "Cap on the response length. Leave blank for the AI Lab default.",
      maxTokensPlaceholder: "e.g. 2048",
      systemPromptLabel: "System prompt (optional)",
      systemPromptHelp: "Sent as a separate system message alongside the resolved prompt below.",
      systemPromptPlaceholder: "You are a strict JSON generator…",
      invalidTemperature: "Temperature must be between 0 and 2",
      invalidMaxTokens: "Max tokens must be a positive whole number",
      empty: "No skills yet",
      emptySubtitle: "Create a system-prompt template to reuse across runs.",
      loadFailed: "Couldn't load skills.",
      created: "Skill created",
      updated: "Skill updated",
      deleted: "Skill deleted",
      saveFailed: "Failed to save skill",
      deleteFailed: "Failed to delete skill",
      deleteTitle: "Delete skill?",
      deleteDescription: "This permanently removes the skill. This cannot be undone.",
      validation: "Name and system prompt are required",
    },
    // Variables
    variables: {
      heading: "Variables",
      subtitle:
        "Unique placeholder names used in skill templates as {{name}} and replaced with a value at run time.",
      searchPlaceholder: "Search variables...",
      create: "New Variable",
      edit: "Edit Variable",
      nameLabel: "Name",
      namePlaceholder: "e.g. customer_tone",
      nameHelp: "Letters, digits, underscore, dot or dash. No spaces.",
      descriptionLabel: "Description",
      descriptionPlaceholder: "What does this variable represent?",
      empty: "No variables yet",
      emptySubtitle: "Define placeholder names you can drop into skill prompts.",
      loadFailed: "Couldn't load variables.",
      created: "Variable created",
      updated: "Variable updated",
      deleted: "Variable deleted",
      saveFailed: "Failed to save variable",
      deleteFailed: "Failed to delete variable",
      deleteTitle: "Delete variable?",
      deleteDescription:
        "This permanently removes the variable and all of its values. This cannot be undone.",
      duplicate: "A variable with this name already exists",
      validation: "A valid name is required",
    },
    // Values
    values: {
      heading: "Values",
      subtitle: "Candidate values bound to variables, substituted into templates at run time.",
      searchPlaceholder: "Search values...",
      create: "New Value",
      edit: "Edit Value",
      variableLabel: "Variable",
      variablePlaceholder: "Select a variable",
      labelLabel: "Label",
      labelPlaceholder: "Optional friendly label",
      valueLabel: "Value",
      valuePlaceholder: "The substitution value",
      columnVariable: "Variable",
      columnLabel: "Label",
      columnValue: "Value",
      empty: "No values yet",
      emptySubtitle: "Add values for your variables so runs have something to substitute.",
      loadFailed: "Couldn't load values.",
      noVariables: "Create a variable first — values are bound to a variable.",
      created: "Value created",
      updated: "Value updated",
      deleted: "Value deleted",
      saveFailed: "Failed to save value",
      deleteFailed: "Failed to delete value",
      deleteTitle: "Delete value?",
      deleteDescription: "This permanently removes the value. This cannot be undone.",
      validation: "A variable and a value are required",
    },
    // Runs
    runs: {
      heading: "Runs",
      subtitle:
        "Execute skills with variable values substituted in. Each skill in a run is logged as its own row.",
      create: "Create New Run",
      searchPlaceholder: "Search runs...",
      empty: "No runs yet",
      emptySubtitle: "Create a run to execute one or more skills and see their output here.",
      loadFailed: "Couldn't load runs.",
      // Drawer
      drawerTitle: "Create New Run",
      selectSkills: "Select skills",
      selectSkillsHelp: "Pick one or more skills to run.",
      noSkills: "Create a skill first — runs execute skills.",
      variablesHeading: "Variable values",
      variablesHelp:
        "Choose one or more values for each variable — every combination is run (a matrix).",
      noVariablesNeeded: "The selected skills use no variables.",
      missingValues: "Some variables have no values yet — add values in the Values tab.",
      matrixSummary: "{runs} run(s) will be created.",
      tooManyRuns: "That's {runs} runs — reduce selections to {max} or fewer.",
      run: "Run",
      running: "Running…",
      runningProgress: "Running {done} of {total}…",
      validationSkills: "Select at least one skill",
      validationValues: "Select a value for every variable",
      runsComplete: "Run complete",
      runsFailed: "Run failed",
      runsPartial: "{failed} of {total} runs failed",
      failuresTitle: "Some runs didn't complete",
      failuresHelp:
        "The skills below failed to run (a network or request error). Close to review the log, or dismiss to try again.",
      dismissFailures: "Back to form",
      close: "Close",
      // Table columns
      columnSkill: "Skill",
      columnVariables: "Variables",
      columnModel: "Model",
      columnStatus: "Status",
      columnOutput: "Output",
      columnCreated: "Created",
      // Detail viewer
      detailTitle: "Run detail",
      detailSkill: "Skill",
      detailModel: "Model",
      detailStatus: "Status",
      detailVariables: "Variables",
      detailPrompt: "Resolved prompt",
      detailOutput: "Output",
      detailError: "Error",
      detailTokens: "Tokens",
      detailCost: "Est. cost",
      deleted: "Run deleted",
      deleteFailed: "Failed to delete run",
      deleteTitle: "Delete run?",
      deleteDescription: "This permanently removes the run from the log. This cannot be undone.",
      paginationRange: "Showing {start}–{end} of {total}",
      prev: "Previous",
      next: "Next",
      // Bulk selection
      selectedCount: (count: number) => `${count} selected`,
      clearSelection: "Clear selection",
      bulkPublishAction: "Add Questions & Publish",
      bulkAssignAction: "Manage Evaluators",
    },
    // Bulk: add questions/question sets and publish several runs at once
    bulkPublish: {
      drawerTitle: "Publish Selected Runs",
      subtitle: (count: number) =>
        `Attach the same evaluation questions to ${count} selected run${count === 1 ? "" : "s"}. At least one question is required. Questions cannot be changed after publishing.`,
      publishButton: "Publish All",
      publishing: "Publishing…",
      validation: "Add at least one question and fill in every question text",
      allSucceeded: (count: number) =>
        `${count} run${count === 1 ? "" : "s"} published for evaluation`,
      partialFailure: (failed: number, total: number) =>
        `${failed} of ${total} runs failed to publish — the rest were published`,
      allFailed: "Failed to publish the selected runs",
    },
    // Bulk: add/remove human evaluators across several published runs at once
    bulkAssign: {
      drawerTitle: "Manage Evaluators",
      subtitle: (count: number) =>
        `Add or remove human evaluators across ${count} selected published run${count === 1 ? "" : "s"}.`,
      noEvaluators: "No evaluators yet — create them in the Evaluators tab first.",
      assignedAll: "Assigned to all selected",
      assignedSome: (assigned: number, total: number) => `Assigned to ${assigned} of ${total}`,
      assignedNone: "Not assigned to any selected run",
      apply: "Apply Changes",
      applying: "Applying…",
      noChanges: "Change at least one evaluator's assignment before applying",
      added: (count: number) => `${count} assignment${count === 1 ? "" : "s"} added`,
      removed: (count: number) => `${count} assignment${count === 1 ? "" : "s"} removed`,
      skippedSubmitted: (count: number) => `${count} skipped (already submitted)`,
      applyFailed: "Some changes failed to apply",
      loadFailed: "Failed to load current assignments",
    },
    // Automated (LLM-as-judge) evaluation
    autoEval: {
      action: "Auto-evaluate",
      drawerTitle: "Automated Evaluation",
      subtitle:
        "Score this run's output against a rubric using an LLM judge. Fast, cheap, repeatable — complements human evaluation.",
      criteriaLabel: "Criteria / rubric",
      criteriaPlaceholder:
        "e.g. The response must be valid JSON, cite a source, and stay under 100 words.",
      modelLabel: "Judge model",
      run: "Run evaluation",
      running: "Evaluating…",
      empty: "No automated evaluations yet.",
      priorHeading: "Previous evaluations",
      scoreLabel: "Score",
      failed: "Evaluation failed",
      success: "Evaluation complete",
      validation: "Enter the criteria to score against",
    },
    // Publish for human evaluation
    publish: {
      action: "Publish",
      drawerTitle: "Publish for Human Evaluation",
      subtitle:
        "Attach the evaluation questions human evaluators will answer for this record. At least one question is required. Questions cannot be changed after publishing.",
      addQuestion: "Add Question",
      questionLabel: "Question",
      questionPlaceholder: "e.g. How helpful is this response?",
      typeLabel: "Type",
      typeRating: "Rating scale",
      typeYesNo: "Yes / No",
      typeText: "Open-ended text",
      typeDescription: "Description (no response needed)",
      scaleLabel: "Scale",
      scaleOption: (max: number) => `1 to ${max}`,
      remove: "Remove",
      publishButton: "Publish",
      validation: "Add at least one question and fill in every question text",
      published: "Run published for evaluation",
      publishFailed: "Failed to publish run",
      publishedBadge: "Published",
    },
    // Assign evaluators
    assign: {
      action: "Assign evaluators",
      drawerTitle: "Assign Evaluators",
      subtitle:
        "Pick the human evaluators who should review this record. Submitted evaluations cannot be unassigned.",
      noEvaluators: "No evaluators yet — create them in the Evaluators tab first.",
      submittedLock: "Submitted",
      save: "Save assignments",
      saved: "Assignments updated",
      saveFailed: "Failed to update assignments",
      responses: (submitted: number, assigned: number) => `${submitted}/${assigned} responses`,
    },
    // Aggregated results
    results: {
      action: "View results",
      drawerTitle: "Evaluation Results",
      assigned: "Assigned",
      submitted: "Submitted",
      recordAverage: "Record score",
      recordAverageHelp:
        "Scale-agnostic average across all rating answers for this record (0-100%)",
      noRatingsYet: "No ratings yet",
      responsesLabel: "responses",
      yes: "Yes",
      no: "No",
      noTextAnswers: "No written answers yet",
      descriptionNote: "Descriptive text — no responses collected",
      evaluatorsHeading: "Evaluators",
      pending: "Pending",
      loadFailed: "Failed to load results",
      exportCsv: "Export CSV",
      exportJson: "Export JSON",
      agreement: "Agreement",
      agreementHelp:
        "Share of evaluators on the most common answer — high means raters agree, low means they're split.",
    },
    // Compare runs in a batch
    compare: {
      action: "Compare batch",
      drawerTitle: "Compare Runs",
      subtitle: "Runs from the same batch, side by side.",
      empty: "No other runs in this batch.",
      columnOutput: "Output",
      columnTokens: "Tokens",
      columnCost: "Est. cost",
    },
    // Evaluators tab
    evaluators: {
      heading: "Evaluators",
      subtitle:
        "Human evaluators sign in at /evaluate with their email and an auto-generated password you share with them offline.",
      searchPlaceholder: "Search evaluators...",
      create: "New Evaluator",
      emailLabel: "Email",
      emailPlaceholder: "evaluator@example.com",
      empty: "No evaluators yet",
      emptySubtitle: "Create evaluator accounts to assign published records for human review.",
      loadFailed: "Couldn't load evaluators.",
      created: "Evaluator created",
      createFailed: "Failed to create evaluator",
      duplicate: "An evaluator with this email already exists",
      deleted: "Evaluator deleted",
      deleteFailed: "Failed to delete evaluator",
      deleteTitle: "Delete evaluator?",
      deleteDescription:
        "This permanently removes the evaluator, their assignments and their submitted answers. This cannot be undone.",
      regenerate: "Regenerate password",
      regenerated: "Password regenerated",
      regenerateFailed: "Failed to regenerate password",
      regenerateTitle: "Regenerate password?",
      regenerateDescription:
        "The current password stops working immediately and any active session is signed out. You'll get a new password to share.",
      passwordTitle: "Evaluator password",
      passwordNote:
        "Copy this password now and share it offline — it is shown only once and cannot be retrieved later.",
      copyPassword: "Copy password",
      copied: "Copied to clipboard",
      copyFailed: "Couldn't copy — select and copy the password manually",
      columnEmail: "Email",
      columnAssigned: "Assigned",
      columnSubmitted: "Submitted",
      columnLastLogin: "Last login",
      columnCreated: "Created",
      never: "Never",
      portalLinkLabel: "Evaluator portal:",
      validation: "Enter a valid email address",
    },
    // Question Sets — reusable, named lists of human-eval questions
    questionSets: {
      heading: "Question Sets",
      subtitle:
        "Reusable, named lists of human-evaluation questions. Publish a set to apply it when publishing runs for evaluation. Questions cannot be changed after publishing.",
      searchPlaceholder: "Search question sets...",
      create: "New Question Set",
      edit: "Edit Question Set",
      view: "View Question Set",
      nameLabel: "Name",
      namePlaceholder: "e.g. Onboarding tone check",
      descriptionLabel: "Description",
      descriptionPlaceholder: "What is this set used to evaluate?",
      columnName: "Name",
      columnQuestions: "Questions",
      columnStatus: "Status",
      columnCreated: "Created",
      statusDraft: "Draft",
      statusPublished: "Published",
      questionCount: (count: number) => `${count} question${count === 1 ? "" : "s"}`,
      empty: "No question sets yet",
      emptySubtitle: "Create a reusable list of questions to apply when publishing runs.",
      loadFailed: "Couldn't load question sets.",
      saveDraft: "Save Draft",
      publishButton: "Publish",
      publishHelp: "Publishing locks the question list — it can no longer be edited.",
      publishConfirmTitle: "Publish this question set?",
      publishConfirmDescription:
        "Its questions will be locked and can no longer be edited. You can still archive the set later to retire it. This cannot be undone.",
      created: "Question set created",
      updated: "Question set updated",
      published: "Question set published",
      saveFailed: "Failed to save question set",
      publishFailed: "Failed to publish question set",
      validation: "Name and at least one question (with text) are required to publish",
      draftValidation: "A name is required",
      archive: "Archive",
      unarchive: "Unarchive",
      archivedBadge: "Archived",
      archivedHelp:
        "Archived sets can't be applied to new runs but stay intact for runs that already imported their questions.",
      archiveSuccess: "Question set archived",
      archiveFailed: "Failed to archive question set",
      unarchiveSuccess: "Question set unarchived",
      unarchiveFailed: "Failed to unarchive question set",
      deleted: "Question set deleted",
      deleteFailed: "Failed to delete question set",
      deleteTitle: "Delete question set?",
      deleteDescription: "This permanently removes the draft. This cannot be undone.",
      lockedNote: "This question set is published and can no longer be edited.",
      // Reused inside the question builder (same copy as ad-hoc publish questions)
      addQuestion: "Add Question",
      questionLabel: "Question",
      questionPlaceholder: "e.g. How helpful is this response?",
      typeLabel: "Type",
      typeRating: "Rating scale",
      typeYesNo: "Yes / No",
      typeText: "Open-ended text",
      typeDescription: "Description (no response needed)",
      scaleLabel: "Scale",
      remove: "Remove",
      moveUp: "Move up",
      moveDown: "Move down",
      // Import into the run-publish drawer
      importLabel: "Import from a question set",
      importPlaceholder: "Choose a published question set…",
      importAction: "Import",
      importedNote: "Imported — you can still edit or remove these below.",
      noSets: "No published question sets yet.",
    },
    unsavedChangesWarning: "You have unsaved changes. Are you sure you want to close?",
    listError: "Failed to load AI Lab data",
  },
  // The /evaluate micro-app (human evaluators; separate from the admin session)
  analyticsAgent: {
    tabLabel: "Analytics Agent",
    heading: "Ask a question about the platform",
    // The empty state teaches rather than decorates: this is the one screen where
    // a reader has no idea what the thing can do until they have watched it work.
    emptyTitle: "Ask in plain English",
    emptySubtitle:
      "The agent writes a read-only SQL query against the analytics tables, runs it, and explains the result. It shows you the query it ran, so you can check the number.",
    inputPlaceholder: "e.g. How many simulations were completed per week in the last 90 days?",
    send: "Ask",
    sending: "Working…",
    // Conversations are saved, so starting over costs nothing and needs no
    // confirmation: the old thread stays in the sidebar.
    newConversation: "New conversation",
    historyTitle: "Conversations",
    historyEmpty: "Your conversations will appear here once you ask something.",
    historyLoadFailed: "Couldn't load your conversations.",
    conversationLoadFailed: "Couldn't open that conversation. Try again.",
    conversationLoading: "Opening conversation…",
    // Said once, where it matters: a reader should not have to wonder who else
    // can see what they asked.
    historyPrivacy: "Only you can see your conversations.",
    // Progress narrative, not a bare spinner: two model calls and a query take
    // real seconds, and a reader who cannot tell "working" from "stuck" reloads.
    pendingPlanning: "Working out which tables answer this…",
    pendingSlow: "Still working — a broad question can take up to a minute.",
    requestFailed: "The agent could not be reached. Check your connection and ask again.",
    showQuery: "Show the SQL",
    hideQuery: "Hide the SQL",
    ranIn: "ran in",
    rowsReturned: "rows",
    truncatedNotice:
      "Showing the first {count} rows — the full result is larger, so any total in the answer is a lower bound.",
    skippedRowsNotice:
      "{count} row(s) are not on the chart because the measure was missing or not a number. They are in the table.",
    caveatsTitle: "Worth knowing",
    followUpsTitle: "Ask next",
    clarifyTitle: "Needs a bit more detail",
    refusedTitle: "Can't answer that from this data",
    rejectedTitle: "Query refused",
    failedTitle: "Query didn't run",
    provenance: "Planned by {planner} · written by {answer} · prompt {version}",
    provenancePlannerOnly: "Planned by {planner} · prompt {version}",
    // Optional rating of an answer. Never required, and tapping the same thumb
    // again takes it back.
    feedbackLabel: "Rate this answer",
    feedbackUp: "Good answer",
    feedbackDown: "Not a good answer",
    feedbackFailed: "Couldn't save your feedback. Try again.",
    scopeTitle: "What can I ask about?",
    scopeIntro:
      "The agent reads aggregate analytics only. It can query these tables, capped at {rowLimit} rows per question:",
    scopeDeniedIntro:
      "It can never read credentials, personal contact details, or session and message content — including inside a count.",
    scopeLoadFailed: "Couldn't load the list of readable tables.",
    tableColumns: "columns",
    emptyResult: "The query ran and matched no rows.",
    // Sample questions in the empty state. Deliberately concrete and answerable
    // from the readable tables — a suggestion that gets refused teaches the wrong
    // lesson on a reader's first try.
    samples: [
      "How many simulations were completed each week over the last 90 days?",
      "Which 10 organisations ran the most simulations this month?",
      "What is the median simulation length, and how many sessions is that over?",
      "How has AI spend per model changed month over month this year?",
      "How many learners practised at all in the last 30 days, by organisation?",
    ],
  },
  // The Audit agent tab: an auditor re-checks the Analytics Agent's recent answers.
  analyticsAudit: {
    tabLabel: "Audit agent",
    newAudit: "New audit",
    heading: "Audit the Analytics Agent",
    intro:
      "An auditor re-checks the agent's recent answers against BigQuery, the dbt docs and the product code, and says whether each one held up. Each answer is audited once — answers an earlier audit already covered are skipped.",
    countLabel: "Messages to audit",
    countHelp:
      "The most recent answered questions, across every admin. Ones an earlier audit already covered are skipped, so fewer than this may be audited.",
    start: "Start audit",
    starting: "Starting…",
    // Said where the reader is about to leave: the run lives on the server.
    runningNotice: "An audit is running. You can leave this tab — it keeps going.",
    alreadyRunning: "An audit is already running. Wait for it to finish before starting another.",
    // `{count}` is the number the reader picked, so the sentence says what was checked.
    nothingToAudit:
      "Nothing new to audit — the last {count} answered messages have all been audited already.",
    startFailed: "Couldn't start the audit. Try again.",
    historyTitle: "Audits",
    historyEmpty: "Audits will appear here once you run one.",
    historyLoadFailed: "Couldn't load past audits.",
    // Said once, where it matters, like the conversations sidebar's privacy line —
    // but the opposite fact: this surface is not private to the author.
    historyScope: "Audits cover every admin's questions, not just yours.",
    auditLoading: "Opening audit…",
    auditLoadFailed: "Couldn't open that audit. Try again.",
    runTitle: "Audit from {date}",
    statusRunning: "Running",
    statusCompleted: "Done",
    statusFailed: "Failed",
    // What started the run, shown on its row and above its results.
    triggerManual: "Manual",
    triggerScheduled: "Scheduled",
    // Sidebar row detail: "{done} of {total} audited".
    runProgress: "{done} of {total} audited",
    progress: "Audited {done} of {total} messages…",
    runFailed:
      "This audit stopped before it finished. Messages without a result here weren't audited; the next audit picks them up while they are still among the most recent.",
    morePending: "{count} more being audited…",
    runEmpty: "No messages have finished yet.",
    verdictCorrect: "Correct",
    verdictMinorIssues: "Minor issues",
    verdictIncorrect: "Incorrect",
    verdictUnverifiable: "Couldn't verify",
    verdictError: "Audit failed",
    severityHigh: "High",
    severityMedium: "Medium",
    severityLow: "Low",
    issuesTitle: "Issues found",
    noIssues: "No issues found.",
    showAnswer: "Show the answer that was audited",
    entryFailedTitle: "Couldn't audit this message",
    entryFailedNote: "It will be retried in the next audit.",
    askedAt: "Asked {date}",
  },
  // The Automation tab: the run of two agents (PostHog events, dbt:
  // definition changes and a plan, then the dbt pull request). Runs start weekly on a schedule, or on demand with "Run now".
  analyticsAutomation: {
    tabLabel: "Weekly automation",
    heading: "Weekly automation",
    intro:
      "Once a week, or whenever you press Run now, two agents look at what changed. The PostHog agent opens a pull request for any events the new code needs. The dbt agent lists the changes to the database and metric definitions, and plans what it would change in the dbt repo. Nothing in dbt is touched until you approve here. Approving checks the PostHog pull request: if it is still open, the approval is refused; if it was merged, the whole plan is applied; if it was closed, the changes that depend on its events are left out.",
    historyTitle: "Runs",
    runNow: "Run now",
    runNowStarting: "Starting…",
    runNowHelp:
      "Starts a run now, the same as the weekly schedule would. The weekly run still happens.",
    runNowFailed: "Couldn't start a run. One may already be in progress.",
    historyEmpty: "No run yet. Press Run now, or wait for the next weekly run.",
    historyLoadFailed: "Couldn't load past runs.",
    runLoadFailed: "Couldn't open that run. Try again.",
    runLoading: "Opening run…",
    runTitle: "Run from {date}",
    runFailed: "This run stopped before the PostHog agent and the dbt analysis finished.",
    commits: "Platform {platform} · dbt {dbt}",
    statusRunning: "Running",
    statusWaiting: "Waiting",
    statusAnalysing: "Planning",
    statusAwaitingApproval: "Needs your approval",
    statusApplying: "Opening pull request / checking CI",
    statusPrOpened: "Pull request opened",
    statusRejected: "Rejected",
    statusCompleted: "Done",
    statusFailed: "Failed",
    agentPosthog: "PostHog events",
    agentPosthogHelp:
      "Checks whether new code needs product-analytics events and opens a pull request for them. It does not wait for approval; a person merges it.",
    agentDbt: "dbt repo changes",
    agentDbtHelp:
      "Shows the plan for the dbt repo, and changes nothing until you approve. Approving checks that the PostHog pull request was merged, closed or not needed, then makes the planned changes and opens a pull request in the dbt repo. It then watches the pull request's CI (the dbt tests) and, if a check fails, pushes a fix to the same branch and checks again.",
    definitionTitle: "Metrics / Definition changes",
    definitionHelp:
      "What changed in the backend database and in metric definitions since the last run, found by the dbt agent. Read-only: nothing in dbt has been touched at this point.",
    definitionWorking: "Working out what changed…",
    definitionNone:
      "Nothing changed in the database or metric definitions that analytics needs to know about.",
    definitionUnavailable: "No breakdown was recorded for this run.",
    areaDatabase: "Database",
    areaMetricDefinition: "Metric definition",
    areaEnum: "Enum",
    areaOther: "Other",
    affectsDbt: "Needs a dbt change",
    noDbtImpact: "No dbt change needed",
    platformFilesLabel: "Source files",
    dbtFilesLabel: "dbt files",
    filesMore: "+{count} more",
    definitionCount: "{count} change(s)",
    definitionNeedDbtCount: "{count} need a dbt change",
    planTitle: "Plan for the dbt repo",
    planAlways: "Made whichever way the PostHog pull request goes",
    planIfMerged: "Only if the PostHog events pull request is merged",
    planIfMergedHelp: "Left out if that pull request is closed without merging.",
    ciTitle: "CI",
    ciRunning: "CI running",
    ciFixing: "CI failed, fixing",
    ciGreen: "CI passing",
    ciFailed: "CI failing",
    ciNone: "No CI checks",
    ciTimeout: "CI did not finish",
    ciStopped: "Stopped watching",
    ciUnreadable: "CI status unknown",
    ciAttempts: "Fix attempts: {attempts}",
    planSteps: "Steps",
    planCount: "{count} change(s)",
    planScenarioMerged: "If the PostHog pull request is merged",
    planScenarioMergedHelp: "Changes applied: the whole plan",
    planScenarioClosed: "If it is closed, or none was opened",
    planScenarioClosedHelp: "Changes applied: those that do not depend on the new events",
    noSummary: "Nothing to report yet.",
    pullRequest: "Pull request",
    prState: "State",
    prOpen: "Open",
    prMerged: "Merged",
    prClosed: "Closed without merging",
    reviewTitle: "Review agent",
    reviewApprove: "No blocking issues",
    reviewConcerns: "Concerns",
    reviewReject: "Should not merge as is",
    reviewFailed: "Review failed",
    findingsEvents: "Events",
    findingProposed: "Proposed",
    findingIncluded: "In the pull request",
    findingDropped: "Not added",
    findingRejected: "Rejected",
    approve: "Approve and open dbt pull request",
    approving: "Approving…",
    reject: "Reject",
    rejecting: "Rejecting…",
    approveHelp:
      "Checks the PostHog pull request on GitHub (it must be merged or closed), then makes the planned changes in the dbt repo and opens a pull request that a person still has to merge. If the PostHog pull request was closed, the changes that depend on its events are left out.",
    rejectHelp: "Skips the dbt changes for this run. Nothing in the dbt repo is changed.",
    decisionApproved: "Approved",
    decisionRejected: "Rejected",
    approveFailed: "Couldn't approve. It may have already been decided; refresh and try again.",
    rejectFailed: "Couldn't reject. It may have already been decided; refresh and try again.",
    retryNote:
      "The last attempt opened no pull request. Approving again retries it on a new branch.",
  },
  uxSignals: {
    title: "UX Signals",
    scanNow: "Scan now",
    scanning: "Scanning telemetry\u2026",
    scanTooltip:
      "Takes about two minutes: seven detector queries, then one triage pass. It runs in the background, so you can leave this page.",
    neverScanned: "No scan has run yet. Scans run automatically once a day.",
    // The scan outlives the request that started it, so the running line has to
    // say the page is watching \u2014 otherwise the only honest reading of a
    // two-minute wait with no feedback is that something is stuck.
    scanRunning: "A scan is running now. This page updates when it finishes.",
    // A RUNNING row past the backend\u2019s staleness cutoff: the scan died with
    // whatever process was running it. Saying so beats a spinner that never ends.
    scanStalled:
      "The scan that started {when} never reported back \u2014 it was interrupted. Anything it had already filed is in the table below. You can start another.",
    lastScanSummary: "Last scan {when}: {findings} bugs, {suggestions} improvement signals filed.",
    lastScanFailed: "Last scan {when} failed: {reason}",
    // Zero is a real answer, so the copy has to read correctly at zero: "0 bugs
    // and 0 improvement signals filed" is a successful quiet week, not a failure.
    scanDone: "Scan complete: {findings} bugs and {suggestions} improvement signals filed.",
    scanDetail: "{signals} signals crossed a threshold; {skipped} were already known.",
    detectorsFailed: "These detectors could not run: {detectors}.",
    scanConflict: "A scan is already running. Wait for it to finish before starting another.",
    scanUnavailable: "Product telemetry access isn\u2019t configured, so there is nothing to scan.",
    // The catch-all, and the one place the app genuinely does not know what
    // happened: the request to start a scan got no usable answer, which does not
    // tell us whether the scan was claimed. Its predecessor asserted "Nothing was
    // filed" here and was wrong in production \u2014 a scan that filed seven
    // findings reported itself as a failure. Say what is known, then the next step.
    scanFailed:
      "Couldn\u2019t confirm the scan started. Reload to see whether one is running before trying again.",
    scanFailedReason: "The scan failed: {reason}",
    scanUnknownReason: "no reason was recorded",
  },
  // Bug Hunter v2: read what it suggested or escalated, and judge it. Verdicts teach it.
  bugHunterV2: {
    tabLabel: "Bug Hunter",
    title: "Bug Hunter v2 — reports to judge",
    intro:
      "Suggested fixes and escalations from Bug Hunter v2. Your verdict on the diagnosis and the fix teaches it what to repeat and what to avoid.",
    filters: { open: "Waiting for a verdict", judged: "Judged", all: "All" },
    columns: {
      app: "App",
      source: "Source",
      outcome: "Outcome",
      title: "Finding",
      severity: "Severity",
      confidence: "Confidence",
      age: "Age",
      verdict: "Verdict",
    },
    outcomes: {
      suggested_fix: "Suggested fix",
      escalated: "Escalated",
      closed_not_bug: "No bug",
      closed_duplicate: "Duplicate",
    },
    sources: {
      ci_failure: "CI failure",
      issue: "Bug report",
      error_log: "Production error",
      commit_sweep: "Commit sweep",
    },
    empty: "Nothing waiting for a verdict.",
    emptyFiltered: "No reports match.",
    loadError: "Could not load Bug Hunter v2 reports.",
    unavailable: "The Bug Hunter database is not connected in this environment.",
    back: "All reports",
    sections: {
      finding: "Finding",
      rootCause: "Root cause",
      evidence: "Evidence",
      repro: "Failing test",
      reproHelp:
        "Bug Hunter wrote this test and saw it fail on the unchanged code. A suggested fix makes it pass.",
      failure: "Failure before the fix",
      patch: "Suggested patch",
      noPatch: "No patch: Bug Hunter stopped before fixing.",
      review: "Reviewer",
      stopReason: "Why it stopped",
      noBug: "Why Bug Hunter closed it",
      noBugHelp:
        "Bug Hunter decided there was nothing to fix and closed this itself, so it takes no verdict. If it got this wrong, report the bug again with more detail.",
      noBugMissing: "Bug Hunter closed this run without writing down why.",
      history: "Verdict history",
    },
    verdict: {
      title: "Your verdict",
      amendTitle: "Change the verdict",
      diagnosis: "Was the diagnosis right?",
      diagnosisHelp:
        "Correct: the real cause. Wrong: a real problem, but not this cause. Not a bug: the behaviour is intended or harmless.",
      fix: "Did the fix work?",
      fixHelp:
        "Worked: merge as is. Needed edits: right idea, a person had to change it. Wrong: it does not fix the bug. None: there was no fix.",
      diagnoses: { correct: "Correct", wrong: "Wrong", not_a_bug: "Not a bug" },
      fixes: {
        worked: "Worked",
        needed_edits: "Needed edits",
        wrong: "Wrong",
        none: "No fix",
      },
      reason: "Reason",
      reasonPlaceholder: "Why? Bug Hunter learns from this sentence.",
      reasonRequired: "Write a reason before saving.",
      submit: "Save verdict",
      amend: "Save new verdict",
      saved: "Verdict saved. Bug Hunter applies it within 15 minutes.",
      saveError: "Could not save the verdict.",
      conflict: "Someone else just saved a verdict. Reload to see it.",
      current: "Current verdict",
      superseded: "Replaced",
      by: "by admin",
      byAi: "by the AI reviewer",
      aiDraftTitle: "Drafted by the AI reviewer",
      aiDraftBody:
        "The form is filled in with its judgement. Check it against the report, change anything you disagree with, then save. Nothing is taught to Bug Hunter until you do.",
      aiConfidence: "Confidence",
      aiHeld: "Waiting for you because",
      aiChecked: "Lines it read",
    },
    v1Bug: {
      readOnly:
        "Found or handled by the old Bug Hunter. Read-only here: Bug Hunter v2 does not run or change it.",
      description: "What was reported",
      evidence: "Evidence",
      outcome: "Outcome",
      question: "Question asked",
      answer: "Answer",
      decision: "Decision",
      pr: "Pull request",
      release: "Release",
      history: "History",
      noHistory: "No history recorded for this bug.",
      none: "—",
      loadError: "Could not load this bug.",
    },
    board: {
      title: "Bug Hunter v2",
      intro:
        "Every bug, from any source, on one board. Reported bugs land here the moment someone files one. The mode decides whether Bug Hunter starts fixing on its own.",
      modeLabel: "Mode",
      modes: { off: "Off", manual: "Manual", autonomous: "Autonomous" },
      modeHelp: {
        off: "Nothing is collected and nothing runs. Bugs reported meanwhile wait in Backlog.",
        manual:
          "Bugs are collected into Backlog. A fix starts only when an admin presses Start fix.",
        autonomous:
          "Bug Hunter starts on every bug by itself, oldest first, within the daily run limit and the $15/day spend cap.",
      },
      modeTooltip:
        "Fixes are suggestions in every mode: Bug Hunter writes a failing test and a patch for you to judge, and opens no pull requests yet.",
      confirmAutonomous:
        "Autonomous starts paid runs on its own (about $0.50–0.80 each, at most {limit} a day). Switch?",
      confirm: "Switch",
      cancel: "Cancel",
      modeSaved: "Mode set to {mode}.",
      modeError: "Could not change the mode.",
      todayRuns: "{started} of {limit} runs started today",
      tabs: {
        needs_you: "Needs you",
        failed: "Failed",
        in_progress: "In progress",
        backlog: "Backlog",
        done: "Done",
      },
      empty: {
        needs_you: "Nothing waiting for you.",
        failed: "No failed runs.",
        in_progress: "Nothing running.",
        backlog: "The backlog is empty.",
        done: "Nothing finished yet.",
      },
      columns: {
        bug: "Bug",
        source: "Source",
        app: "App",
        status: "Status",
        age: "Reported",
        action: "",
      },
      sources: {
        reported: "Reported",
        issue: "GitHub issue",
        ci_failure: "CI failure",
        error_log: "Production error",
        commit_sweep: "Commit sweep",
      },
      statuses: {
        backlog: "Backlog",
        queued: "Queued",
        running: "Running",
        needs_you: "Needs you",
        pr_open: "PR open",
        merged: "Merged",
        released: "Released",
        failed: "Failed",
        done: "Done",
      },
      runningSince: "Running since {time}",
      queuedHint: "Starts when the worker is free",
      startFix: "Put me on it",
      retry: "Retry",
      openPr: "Open PR",
      openPrHelp:
        "Bug Hunter opens a draft PR with this fix and its failing test. You still decide the merge.",
      openingPr: "Opening the PR…",
      openPrFailed: "Couldn't open the PR: {why}",
      openPrError: "Could not ask for a PR.",
      viewPr: "View PR",
      merge: "Merge",
      mergeConfirm: "Merge this PR into master?",
      mergeError: "Could not merge: {why}",
      merged: "Merged.",
      release: "Release",
      releaseConfirm: "Release this fix to production?",
      releaseError: "Could not release: {why}",
      releasedAs: "Released as {tag}",
      dismiss: "Dismiss",
      dismissTitle: "Why are you dismissing it?",
      dismissReasons: {
        not_a_bug: "Not a bug",
        duplicate: "Duplicate",
        wont_fix: "Won't fix",
        wrong_diagnosis: "Wrong diagnosis",
      },
      dismissNote: "Note for Bug Hunter (optional)",
      dismissConfirm: "Dismiss",
      dismissError: "Could not dismiss this bug.",
      dismissed: "Dismissed.",
      selectRow: "Select {title}",
      selectAll: "Select all",
      bulkSelected: "{count} selected",
      bulkStart: "Put me on {count}",
      bulkDismiss: "Dismiss {count}",
      bulkDone: "{done} of {total} done",
      bulkError: "Could not update these bugs.",
      clearSelection: "Clear",
      pickApp: "Pick the app",
      pickAppHelp:
        "The reporter didn't say which app this is in. Pick one so Bug Hunter knows where to look.",
      startError: "Could not start this bug.",
      offHint: "Mode is Off: queued bugs wait until you switch to Manual or Autonomous.",
      openReport: "Open report",
      noApp: "—",
      v1Badge: "v1",
      v1Help:
        "Found or handled by the old Bug Hunter. Shown here so the board has the whole history; Bug Hunter v2 does not run it.",
    },
  },
  bugHunter: {
    tabLabel: "Bug Hunter",
    // ── The character ────────────────────────────────────────────────────────
    // Bug Hunter is presented as a colleague — a test engineer you check in on
    // — rather than as a pipeline you configure. Everything it says is first
    // person, plain, and ends with what happens next. The full voice rules,
    // and why they exist, are in pages/BugHunter/agentPersona.ts.
    //
    // One line to hold: the character speaks about *the work*; the app speaks
    // about *itself*. "I couldn't reproduce that bug" is Bug Hunter. "Couldn't
    // load the bugs table" is this console failing, and stays in app voice —
    // having the character apologise for a failed fetch would be a lie about
    // where the fault is.
    agentName: "Bug Hunter",
    agentRole: "Software test engineer",
    agentHours: "Nightly sweep, plus whenever you ask",
    agentStatusOffDuty: "Off duty",
    agentStatusOffDutyDetail:
      "I'm not picking anything up. Nightly sweeps and fix sessions are both paused until you put me back on.",
    agentStatusWaiting: "Waiting on you",
    agentStatusWaitingDetailOne:
      "One bug is waiting on your call. I'll carry on as soon as you decide.",
    agentStatusWaitingDetail:
      "{count} bugs are waiting on your call. I'll carry on as soon as you decide.",
    agentStatusProblem: "Hit a problem",
    agentStatusProblemDetailOne:
      "One of my jobs went red. Open it and I'll show you what happened.",
    agentStatusProblemDetail:
      "{count} of my jobs went red. Open them and I'll show you what happened.",
    agentStatusWorking: "Working",
    agentStatusWorkingSweeping: "I'm sweeping {repo} right now.",
    agentStatusWorkingDetailOne: "I'm working on one fix right now.",
    agentStatusWorkingDetail: "I'm working on {count} fixes right now.",
    agentStatusOnShift: "On shift",
    agentStatusOnShiftDetail: "Nothing on my desk. My next sweep runs tonight.",
    agentStatusOnShiftDetailManual:
      "Nothing on my desk. My next sweep runs tonight — I'll check with you before I fix anything.",
    // ── Tabs over the bugs table (2026-10-13) ───────────────────────────────
    // Five tabs (six since Merged split from Done, 2026-12-21) replaced seven chips and "Everything": one question each, in
    // the order a reader asks them. Plain words, named by what is in them —
    // see lifecycleBucket.ts for which statuses each holds.
    tabsLabel: "Bugs by what happens next",
    tabNeedsYou: "Needs you",
    tabFailed: "Failed",
    tabInProgress: "In progress",
    tabBacklog: "Backlog",
    tabMerged: "Merged",
    tabDone: "Done",
    // An empty tab says what lands in it, so it reads as "nothing yet" rather
    // than as something broken. App voice: this is the page describing itself.
    tabEmptyNeedsYouTitle: "Nothing needs you right now",
    tabEmptyNeedsYouSubtitle: "Bugs waiting for your approval or an answer land here.",
    tabEmptyFailedTitle: "Nothing has failed",
    tabEmptyFailedSubtitle:
      "Fix sessions and releases that go red land here, for you to try again or close.",
    tabEmptyInProgressTitle: "Nothing in progress",
    tabEmptyInProgressSubtitle:
      "Bugs being fixed or released, and fixes with a pull request open for review, land here.",
    tabEmptyBacklogTitle: "The backlog is empty",
    tabEmptyBacklogSubtitle: "New bugs that nobody has started yet land here.",
    tabEmptyMergedTitle: "No merged fixes yet",
    tabEmptyMergedSubtitle: "Fixes whose PR was merged, and those already released, land here.",
    tabEmptyDoneTitle: "Nothing done yet",
    tabEmptyDoneSubtitle: "Bugs closed without a fix (no bug, dismissed, rejected) land here.",

    // ── What I need from you (the decision queue) ────────────────────────────
    // First person, and it ends with what happens next — the voice rules in
    // agentPersona.ts. "What I need from you" rather than "Waiting on you"
    // because the status pill already says the latter, and the same phrase
    // twice on one screen reads as one thing said twice.
    queueTitle: "What I need from you",
    // Broken into its two kinds rather than one total, because the card above it
    // says "3 bugs are waiting on your call" (agentPersona counts only
    // PENDING_APPROVAL and NEEDS_INPUT) while this queue also holds the red
    // jobs. One total here read as a contradiction with the header sentence
    // twelve pixels above it — "3" and "5" describing the same page. Split, the
    // two numbers reconcile and each keeps the vocabulary of the chip it matches.
    //
    // Numerals rather than "one", so a single-item line does not have to start a
    // sentence with a lowercase word.
    queuePartWaiting: "{count} waiting on your call",
    queuePartProblem: "{count} went red",
    queueTailOne: "Decide it and I'll carry on.",
    queueTail: "Decide them and I'll carry on.",
    queueOpen: "Open",
    queueAnswer: "Answer",
    // Not "Retry": what to do about a red job is a decision that needs the work
    // log, and the drawer is where that is. See NeedsYouCard.tsx.
    queueSeeWhatHappened: "See what happened",
    queueShowAll: "Show {count} more",
    queueShowFewer: "Show fewer",

    // ── Working style: how much rope, not on/off ─────────────────────────────
    modeLabel: "Working style",
    // Plain control labels (2026-10-13). The API and the logs say off, manual
    // and ai; About names both vocabularies so they join up. The confirm
    // dialogs below still speak in Bug Hunter's own voice.
    modeOff: "Off",
    modeManual: "Manual",
    modeAi: "Autonomous",
    modeOffConfirmTitle: "Send Bug Hunter off duty?",
    modeManualConfirmTitle: "Ask Bug Hunter to check with you first?",
    modeAiConfirmTitle: "Let Bug Hunter work solo?",
    modeOffConfirmBody:
      "I'll stop picking anything up — nightly sweeps and fix sessions both — until you put me back on. Nothing already in my table changes, and anything mid-run finishes first.",
    modeManualConfirmBody:
      "I'll keep finding bugs on my usual schedule, but I won't fix anything until you approve it in my table below. This is Manual mode.",
    modeAiConfirmBody:
      "Anything I've verified goes straight to the fix stage without waiting for you — my original, fully automatic behaviour. I still never merge a migration, auth or payment change myself. This is AI mode.",
    modeConfirm: "Confirm",
    cancel: "Cancel",
    updateFailed: "Couldn't update the setting. Try again.",
    // Links to the shared Model Settings hub (see `en.modelSettings`) rather
    // than a Bug-Hunter-only page — Builder's model tiers live there too.
    settingsLink: "Model settings",
    // ── The one-line header (2026-10-13) ─────────────────────────────────────
    // State, then what it is doing, then when it last swept — each fragment in
    // sentence case so any of them can drop out. App voice: the header reports
    // on Bug Hunter rather than speaking as it.
    headerFixingNow: "Fixing {count} now",
    headerSweepingNow: "Sweeping {repo} now",
    headerLastSweep: "Last sweep {when}",
    headerNoSweepYet: "No sweep yet",
    headerAgo: "{span} ago",
    headerJustNow: "just now",
    headerMenuLabel: "More actions",
    menuScanUxSignals: "Scan UX signals now",
    menuMapFeatures: "Map features now",
    helpButtonLabel: "About Bug Hunter",
    // ── About me (was the FAQ) ───────────────────────────────────────────────
    // Questions in the second person, answers in the first: this reads as
    // asking a colleague how they work, not as product documentation. Both
    // mode names are stated verbatim, because logs, docs and the API still use
    // them and a reader has to be able to join the two vocabularies up.
    faqTitle: "About me",
    faqWhatTitle: "What do you do?",
    faqWhatBody:
      "I take bugs from new commits on master, CI failures, production error logs, the bugs your team reports on the product roadmap, and UX signals. Each one goes through the same steps: I investigate it, reproduce it with a test that fails because of the bug, write a fix, check it, and have it reviewed independently. Everything I'm working on, and everything I've finished, is in my bugs table below.",
    faqModesTitle: "What's the difference between the two working styles?",
    faqModesBody:
      'I collect bugs the same way in both. On Autonomous (AI mode) I start them myself, oldest first. On Manual a bug waits in New until you open it and press "Put me on it".',
    faqTrivialTitle: "What do you fix on your own, and what do you just propose?",
    faqTrivialBody:
      "Nothing merges without you. When a fix passes every check (the failing test now passes, tests, lint and typecheck are green, the review approves, confidence is high, the risk is low, the diff is small and touches no guarded path) I open a draft PR on my own. Anything else comes to you as a suggested fix you can turn into a PR. Security, auth, tenant and data-exposure bugs never become public PRs.",
    faqFixNowTitle: "Can I get one specific bug fixed right now?",
    faqFixNowBody:
      'Yes. Open the bug and press "Put me on it". It goes to the front of my queue, even on Manual. I have to be on duty first.',
    faqMultiRepoTitle: "What if a bug needs changes in more than one app?",
    faqMultiRepoBody:
      "I fix one app per run. If a complete fix needs another app too, I say so in my report instead of opening a partial PR.",
    faqReleaseTitle: "How does a fix of yours reach users?",
    faqReleaseBody:
      'Merge and Release are always your buttons. Once a PR of mine is merged, a "Release to production" button appears on the bug and runs that service\'s normal release pipeline. We record who pressed it.',
    faqReviewTitle: "Where do I review what you've found?",
    faqReviewBody:
      "In my bugs table below. Click any row to open its report, then approve, open a PR, or dismiss it. Bugs from the old Bug Hunter are there too, read-only.",
    faqEscalationTitle: "Where do you tell me you're stuck?",
    faqEscalationBody:
      "Under Needs you, the first tab of my bugs table. When I can't reproduce a bug or can't fix it safely, it reads \"Needs input\" and the report says what I found and why I stopped. Anything of mine that went red is under Failed.",
    faqReposTitle: "Which apps do you touch?",
    faqReposBody: "ally-be, ally-web, ally-ai, ally-ai-learn and ally-mobile.",
    faqCostTitle: "What does your work cost?",
    faqCostBody:
      "I keep to a daily run limit and a $15 a day spending cap. Past either, bugs wait where they are and start the next day.",
    faqOffTitle: "How do I stop you?",
    faqOffBody:
      "Set my working style to Off at the top of the page. I start nothing and collect nothing until you turn me back on.",
    // ── Findings table (the comprehensive bug table) ──────────────────────────
    findingColumnTitle: "Bug",
    findingColumnStatus: "Status",
    // Sorting by status walks the lifecycle rather than the alphabet, which is
    // worth saying: "sort by status" reads as an arbitrary ordering until you
    // know that clicking it brings your own unfinished work to the top.
    findingColumnStatusTooltip:
      "Where a bug is in my pipeline. Sorting by it walks the lifecycle rather than the alphabet — within Done, say, the merged fixes, then the live ones, then the closed.",
    // The severity dot before a title: its accessible name and hover title.
    severityDotLabel: "{severity} severity",
    findingSourceTestFailure: "Failing test",
    findingSourceLintError: "Lint error",
    findingSourceCodeReview: "Code review",
    findingSourceProductionLog: "Production log",
    findingSourceReportedBug: "Reported by team",
    findingSourceAnalyticsSuggestion: "Analytics suggestion (retired)",
    findingSourceUxSignal: "UX signal",
    findingSourceLocaleParity: "Locale parity",
    findingSeverityLow: "Low",
    findingSeverityMedium: "Medium",
    findingSeverityHigh: "High",
    findingStatusNew: "New",
    findingStatusPendingApproval: "Pending approval",
    findingStatusApproved: "Approved",
    findingStatusQueued: "Starting…",
    findingStatusBlocked: "Waiting its turn",
    findingStatusCoordinating: "Fixing across repos",
    findingStatusFixing: "Fixing",
    findingStatusNeedsInput: "Needs input",
    findingStatusPrOpened: "PR open",
    findingStatusMerged: "Merged",
    findingStatusReleasing: "Releasing…",
    findingStatusReleased: "Live",
    findingStatusReleaseFailed: "Release failed",
    findingStatusDismissed: "Dismissed",
    findingStatusRejected: "Rejected",
    findingStatusFailed: "Failed",
    findingStatusCancelled: "Cancelled",
    // The coarse roadmap ladder, shown beside the pipeline status because bugs
    // are no longer listed on the roadmap board — this is the vocabulary the
    // team already reads, and Bug Hunter is now the only place a bug appears.
    findingStageNew: "New",
    findingStagePrioritised: "Prioritised",
    findingStageUnderDevelopment: "In development",
    findingStageReleased: "Released",
    findingStageArchived: "Archived",
    findingStagePinnedTooltip:
      "Stage set by hand by {name} on {date}. It no longer follows the fix pipeline.",
    stageSectionTitle: "Stage",
    stageAutoLabel: "Following the pipeline",
    stageEditLabel: "Set stage by hand",
    stageEditHint:
      "For a bug fixed outside Bug Hunter; a stage set by hand stops following the pipeline.",
    stageSelectLabel: "Stage",
    stageSave: "Set stage",
    stageBackToAuto: "Back to automatic",
    stageCancel: "Cancel",
    stageSaved: "Stage updated.",
    stageSaveFailed: "Couldn't update the stage.",
    // The reporter block: only ever present on a bug a person filed, and the
    // only thing now distinguishing one from an agent-found lint error.
    reporterSectionTitle: "Reported by",
    reporterConsumer: "Consumer",
    reporterStaff: "Staff",
    reporterUnknown: "Unknown reporter",
    reporterConsumerTooltip: "Filed through the in-app \u201cReport a problem\u201d form.",
    reporterStaffTooltip: "Filed by somebody internal.",
    reporterContextTitle: "Captured with the report",
    reporterContextEmpty: "Their client captured no extra context.",
    reporterContextSurface: "Where they saw it",
    reporterContextExpected: "Expected",
    reporterContextSteps: "Steps",
    reporterContextHappenedAt: "When it happened",
    reporterContextFrequency: "How often",
    reporterContextImpact: "Impact",
    reporterContextIdentifiers: "Identifiers",
    reporterContextLanguage: "Language",
    reporterContextScreen: "Screen",
    reporterContextDevice: "Device",
    reporterContextOs: "OS",
    reporterContextAppVersion: "App version",
    reporterContextClientTimestamp: "Reported at (their clock)",
    findingsEmptyTitle: "No bugs yet",
    findingsEmptySubtitle:
      "Once I'm on duty, anything I find — or your team reports — shows up here.",
    findingsLoadFailed: "Couldn't load the bugs table.",
    viewPr: "View PR",
    searchLabel: "Search bugs",
    // Names every field it actually looks in. It searched title, file and repo
    // and said so; it now also reads the description and the reporter's name,
    // and a placeholder that under-promises is why nobody tried "Priya" in it.
    searchPlaceholder: "Search title, description, file, repo or reporter…",
    clearFilters: "Clear filters",
    // ── The filter panel ──────────────────────────────────────────────────────
    // One button holding eight facets, rather than eight controls on a row that
    // already wrapped. See FindingsFilterBar for the argument, and for why the
    // active values stay visible as pills while the panel itself is shut.
    // ── Page sections ─────────────────────────────────────────────────────────
    // Named for the question each answers, not for what they contain. "Work" is
    // the triager's daily surface; the monthly governance numbers moved to
    // Analytics → Bug Agent (OPP-0749) — see BugHunter.tsx.
    sectionWork: "Work",
    sectionNotebook: "Notebook",
    filtersButton: "Filters",
    filtersPanelLabel: "Filter bugs",
    filterSectionRepo: "Repo",
    filterSectionSeverity: "Severity",
    filterSectionSource: "Source",
    filterSectionAge: "Age",
    filterSectionClear: "Clear",
    filterAgeAll: "Any age",
    filterAgeDay: "Found today",
    // The two "over" bands use the same week/month boundaries as the amber and
    // red tints in the Age column, so what the filter returns is exactly what
    // the column had already coloured. Worded as the reader reads the tint.
    filterAgeWeek: "Under a week old",
    filterAgeStale: "Over a week old",
    filterAgeAncient: "Over a month old",
    filterDuplicatesOnly: "Duplicates only",
    filterPillRemove: "Remove the {label} filter",
    // Distinct from findingsEmptyTitle on purpose: "Once I'm on duty, anything
    // I find shows up here" is the wrong thing to tell someone who has just
    // typed a typo into the search box.
    noMatchTitle: "Nothing here matches those filters",
    noMatchSubtitle: "Clear them, or try another tab.",
    // "Showing 1 of 1 bugs" is both ungrammatical and redundant, so a single
    // match gets its own line rather than a template with a plural stuck on it.
    resultSummaryOne: "Showing 1 bug",
    resultSummary: "Showing {shown} of {matched} bugs",
    // Replaces the workload strip's footnote, which apologised for a
    // denominator ("a picture of this week, not an all-time total") next to
    // numbers that could not be filtered. Said here instead, where the filters
    // are, and only when the window is actually smaller than the table.
    windowNotice:
      "These filters search my {loaded} most recent bugs, of {total} I've tracked in total.",
    // Named for the fetch it triggers, not vaguely "Show more" — clicking it
    // asks the server for the next `{count}` bugs rather than revealing rows
    // already sitting in memory, so the number said is a promise about a
    // network request.
    loadMoreAction: "Load {count} more",
    loadMorePending: "Loading…",
    rowOpenLabel: "Open bug: {title}",
    duplicateTag: "×{count}",
    duplicateTooltip:
      "{count} bugs in this list share a title, repo and status. I keep them as separate records rather than merging them, so a decision on one never silently applies to the others.",
    pagePrev: "Previous",
    pageNext: "Next",
    pageStatus: "Page {page} of {pages}",
    pageSizeLabel: "Rows",
    // Two halves of one sentence: the prompt states the situation, the button
    // states what clicking it will do — and both name the number, because
    // "select all" over a filtered list that spans five pages is exactly the
    // control people press without knowing how much it grabbed.
    selectAllMatchingPrompt: "Your selection covers this page only.",
    selectAllMatchingAction: "Select all {count} matching bugs",
    // A poll failed while rows were already on screen. Deliberately not the
    // same words as findingsLoadFailed: nothing is missing from the page, the
    // rows are just from a minute ago.
    findingsStaleNotice: "Showing the last bugs I loaded — my latest check didn't get through.",
    // ── Finding drawer ────────────────────────────────────────────────────────
    drawerDescriptionTitle: "Description",
    // ── Editing the brief ─────────────────────────────────────────────────────
    // Written from Bug Hunter's side of the exchange, like the rest of this
    // tab: what the admin is changing is what I will be told to fix, and
    // saying so is the whole justification for the control existing.
    drawerDescriptionEdit: "Rewrite the description",
    drawerDescriptionEditHelp: "I work from these words and nothing else.",
    drawerDescriptionEditLabel: "The bug, as you want me to understand it",
    drawerDescriptionEditPlaceholder:
      "What breaks, when it breaks, and what should happen instead…",
    drawerDescriptionEditSave: "Save description",
    drawerDescriptionEditCancel: "Cancel",
    drawerDescriptionEditFailed: "Couldn't save that description. Try again.",
    drawerDescriptionEditTooLong:
      "That's longer than I can take as a brief ({length} of {max} characters). Paste raw output into a comment on the PR instead — this field is what I read before I start.",
    drawerDescriptionEditedBy: "Rewritten by {name}",
    drawerDescriptionShowOriginal: "See what I originally found",
    drawerDescriptionHideOriginal: "Hide what I originally found",
    drawerDescriptionOriginalTitle: "Originally",
    drawerDescriptionSettleFirst:
      "Save or cancel your rewrite first — right now I'd still be working from the old description.",
    drawerEvidenceTitle: "Evidence",
    drawerTimelineTitle: "My work log",
    drawerTimelineEmpty: "I haven't touched this one yet.",
    drawerLoadFailed: "Couldn't load this bug's details.",
    drawerLoading: "Loading this bug…",
    // ── The header: one meta line, and a menu for everything that isn't the decision ──
    drawerMoreActions: "More actions",
    drawerFoundAgo: "found {age} ago",
    drawerFoundJustNow: "found just now",
    drawerLastRunOn: "Last run on {model}",
    // ── The decision block's one status sentence, per lifecycle state ─────────
    // One sentence that says where the bug is and what happens next, in place
    // of the badge, banner and spinner that used to each say part of it.
    drawerStatusNew: "I haven't looked at this one yet.",
    drawerStatusPendingApproval: "Waiting for your call before I fix it.",
    drawerStatusApproved: "Approved. I'll fix it on my next sweep, or put me on it now.",
    drawerStatusFixing: "I'm working on the fix now.",
    drawerStatusCoordinating: "I'm working through a fix that spans several repos, one at a time.",
    drawerStatusBlocked: "Waiting for an earlier step of this fix to land first.",
    drawerStatusAnswerReceived: "Thanks. I'll carry on with your answer.",
    drawerStatusPrOpened: "My fix is in a pull request, waiting for your merge.",
    drawerStatusMerged: "The fix is merged. Users get it once it's released.",
    drawerStatusCancelled: "You stopped my fix session. Nothing from it was merged.",
    drawerStatusDismissed: "I dropped this one.",
    drawerStatusRejected: "You turned this down.",
    // ── Collapsed sections ───────────────────────────────────────────────────
    drawerSectionConfidence: "How sure I am",
    drawerSectionPlan: "How I planned the fix",
    // ── Who did what, merged into the work log ───────────────────────────────
    drawerAuditApproved: "approved it",
    drawerAuditDeclined: "turned it down",
    drawerAuditReleased: "released it to production",
    drawerAuditStopped: "stopped the fix session",
    drawerAuditAnswered: "answered: {answer}",
    drawerAuditSomeone: "An admin",
    drawerReportedBugNotice: "Your team reported this. I haven't triaged it yet.",
    drawerGuardedPathNotice:
      "This touches a guarded path — migrations, auth or payments — so I'll never merge it myself, however small the fix turns out to be.",
    drawerApprove: "Approve — go fix it",
    drawerReject: "Reject",
    drawerApproveConfirmTitle: "Approve this bug for me to fix?",
    drawerApproveConfirmBody:
      'I\'ll pick it up in the fix stage of my next sweep for this repo. If you want it done now, use "Put me on it" instead.',
    drawerApproveConfirmBodyNoRush:
      "I'll pick it up in the fix stage of my next sweep for this repo. Once it's approved you can also put me on it straight away.",
    drawerRejectConfirmTitle: "Reject this bug?",
    drawerRejectConfirmBody: "I'll never pick it up. This can't be undone.",
    // ── declining a bug: the reason, and what it is for ────────────────────
    // Written in Bug Hunter's own first-person voice, like the rest of this
    // block (see agentPersona.ts): the reader is answering a colleague who
    // wants to know whether it got this one wrong, not filling in a database
    // field.
    declineReasonLabel: "Why are you turning it down?",
    declineReasonHelp:
      "I read these back before my next sweep, so I stop re-filing the ones I got wrong. It's also how the scorecard works out how often I'm right.",
    declineNotABug: "It isn't a bug",
    declineNotABugHint: "I misread the code. Tell me and I won't file it again.",
    declineWontFix: "Real, but not worth fixing",
    declineWontFixHint:
      "I got this right — it just isn't worth the change. I may raise it again if it starts mattering.",
    declineDuplicate: "Already tracked elsewhere",
    declineDuplicateHint: "Same bug as something you already have.",
    declineWrongRepo: "Real, but in a different codebase",
    declineWrongRepoHint: "I pointed at the wrong repo. File it where it belongs.",
    declineTooRisky: "Too risky to fix this way",
    declineTooRiskyHint: "The fix would cost more than the bug. Somebody should do this by hand.",
    declineOther: "Something else",
    declineOtherHint: "Add a note so this is worth reading later.",
    declineNoteLabel: "Anything to add? (optional)",
    declineNotePlaceholder: "What did you check, and what settled it?",
    declineNoteTooLong: "That's longer than I can store — {max} characters at most.",
    declineReasonRequired: "Pick a reason first.",
    bulkDeclineOneReason: "The same reason goes on all {count}.",
    drawerDeclinedAs: "Turned down: {reason}",
    drawerRediscovered:
      "I have found this again {count} time(s) since. I am not re-filing it while your decision stands.",

    // ── the decision log, scoreboard and replay (OPP-0776) ────────────────
    decisions: {
      title: "How I decided",
      runTitle: "How I planned this run",
      empty: "No decisions recorded yet.",
      pointD1: "which senses",
      pointD2: "which model",
      pointD3: "verify, hold or drop",
      pointD4: "which Verifier",
      pointD5: "fix now or hold",
      pointD6: "approach and model",
      pointD7: "retry, escalate or ask",
      pointD8: "merge",
      ownerRule: "the rule",
      ownerModel: "the model",
      byOwner: "by {owner}",
      shadowWouldHave: "{owner} would have: {pick}",
      shadowAgreed: "both agreed",
      veto: "veto ({by}): {reason}",
      approach: "Approach: {approach}",
      outcomeBetter: "turned out well",
      outcomeWorse: "turned out badly",
      outcomeSame: "same either way",
    },
    scoreboard: {
      title: "Scoreboard — which sense and model is winning where",
      subtitle:
        "The last {days} days on {repo}: what each sense filed and how much of it was accepted, which model it ran on, and how each model does as a fixer. The Finder's D1, D2 and D6 read these cells.",
      repoLabel: "Repo",
      bySense: "By sense",
      byModel: "By finder model",
      fixers: "As a fixer",
      colSense: "Sense",
      colModel: "Model",
      colFiled: "Filed",
      colAccepted: "Accepted",
      colDeclined: "Declined",
      colPending: "Pending",
      colAcceptance: "Acceptance",
      colSessions: "Sessions",
      colMerged: "Merged",
      colFailed: "Failed",
      colVerdicts: "Verifier pass / fail",
      acceptanceTooltip:
        "Accepted over ruled-on (accepted + declined as finder error). Pending findings are left out. Fewer than 5 ruled on reads as a dash: too thin to call.",
      empty: "Nothing filed on this repo in the window.",
      fixersEmpty: "No fix sessions on this repo in the window.",
      colHeld: "Held / came back",
      colHeldTooltip:
        "Released and re-checked in production with the symptom gone (link six of the chain) / fixes that came back: refused at the wrong layer, reverted, regressed or found back in production. This is the number I learn from, not merged.",
      wrongFixesTitle: "Where my fixes broke",
      wrongFixesCaption:
        "Every fix that turned out wrong in the window, by the link of the case chain that broke. A link that keeps breaking is a failure class before anyone names it.",
      wrongFixesEmpty: "No fix has turned out wrong in this window.",
      wrongFixesLinks: {
        observed: "observed",
        reproduced: "reproduced",
        located: "located",
        changed: "changed in that mechanism",
        resolved: "resolved for the reporter",
        held: "held after release",
      },
      wrongFixesSource: {
        verifier: "Verifier refused",
        regression: "came back in a sweep",
        revert: "reverted by a person",
        held_check: "back after release",
      },
      thin: "—",
      replayTitle: "Decision replay — should the other owner take a point?",
      replaySubtitle:
        "Per decision point: how often the owner and its shadow disagreed, and who turned out right, judged by what happened to the case. A point flips to the other owner once the shadow has won {threshold} disagreements and more than the owner. The flip itself is a setting on Settings → AI models.",
      colPoint: "Point",
      colOwner: "Owner now",
      colDecisions: "Decisions",
      colAgreed: "Agreed",
      colDisagreed: "Disagreed",
      colOwnerWins: "Owner right",
      colShadowWins: "Shadow right",
      colVetoes: "Vetoes",
      colVerdict: "Verdict",
      verdictFlip: "flip",
      verdictKeep: "keep",
      verdictNotEnough: "not enough cases",
      verdictFixed: "fixed",
      replayEmpty: "No decisions in the window yet.",
    },

    // ── "Today, by repo" — Analytics → Bug Agent, beside the shift log ──────
    today: {
      title: "Today, by repo",
      // Every column counts since midnight except open PRs, which is the live
      // number; the subtitle says so rather than letting the one exception
      // pass for a day's count.
      subtitle: "{date}, since midnight India time. Open PRs is the live count.",
      colRepo: "Repo",
      colSweeps: "Sweeps",
      colFound: "Found",
      colVerified: "Verifier on findings",
      colSessions: "Fix sessions",
      colFixVerdicts: "Verifier on fixes",
      colPrsOpen: "Open PRs now",
      colPrsOpenTooltip:
        "Fix pull requests open right now, whatever day they were opened. Every other column counts since midnight.",
      colMerged: "Merged",
      colReleased: "Released",
      colSpend: "Spend",
      total: "Total",
      sweepsDone: "done",
      sweepsFailed: "failed",
      sweepsRunning: "running",
      sweepsSkipped: "skipped",
      verifiedWord: "confirmed",
      refutedWord: "refuted",
      passedWord: "passed",
      failedWord: "failed",
      sessionsAuto: "by me",
      sessionsByYou: "by you",
      sessionsRunning: "running",
      sessionsFailed: "failed",
    },

    // ── the independent verifier's view of a finding (OPP-0780) ───────────
    drawerIndependentPending: "My independent verifier is still reading this",
    drawerIndependentConfirmed: "Confirmed by my independent verifier",
    drawerIndependentRefuted: "Refuted by my independent verifier",
    drawerIndependentUnsure: "My independent verifier could not settle this; it is yours to decide",
    drawerFaultLocated: "Fault located in {layer}",
    drawerFaultLocatedRepo: "Fault located in {layer} ({repo})",
    drawerFaultEvidence: "What I saw in production",
    drawerFaultRepair: "The repair a person makes",
    drawerFaultDataNote:
      'This is not a code bug, so I will not start a fix session on it. Once the repair is made, reject it with "Something else" and a note, or re-open the report if it persists.',
    drawerLocateFirstNote:
      "This is a human report I haven't located yet. Pressing Locate sends my verifier to reproduce it against production first and say whether the fault is in code, data or configuration; a code fault then goes to a fix session on its own.",
    drawerLocateFirstForceLabel: "Skip locating, start the fix session now",
    drawerLocateFirstForceHelp:
      "Only if you already know the fault is in this repo's code. A fix that starts from the symptom alone is how the wrong layer gets fixed.",
    drawerLocateFirstStart: "Locate the fault",
    drawerIndependentTooltip:
      "A separate run on a different model tries to reproduce this and refute it.",

    // ── the Verifier's verdict on a fix (OPP-0779) ────────────────────────
    drawerVerdictPass: "My Verifier passed this fix",
    drawerVerdictFail: "My Verifier refused this fix",
    drawerVerdictTooltip: "A separate run on a different model checks my PR before it's merged.",
    drawerVerdictBy: "Read on {engine}",
    drawerVerdictCheckSkipped: "skipped: {reason}",

    // ── the case file's budget (OPP-0775) ─────────────────────────────────
    drawerBudgetLabel: "What I've spent on this bug",
    drawerBudgetTooltip: "I stop starting sessions on my own once any cap is spent.",
    drawerBudgetSummary:
      "{sessions} of {sessionsCap} sessions · {attempts} of {attemptsCap} attempts · ${usd} of ${usdCap}",
    drawerBudgetExhausted: "Budget spent ({kind}). I won't start another session on my own.",
    drawerBudgetOverridden: "You started a session past the budget on {date}.",
    drawerFixSessionForceLabel: "Start anyway, past the budget",
    drawerFixSessionForceHelp:
      "Read what the last session left behind first. I'll note that you overrode the budget.",

    // ── why a reported bug was missed (OPP-0774) ───────────────────────────
    // Written by the miss classifier a moment after a person files a bug. The
    // reader is whoever decides what Bug Hunter should learn to look at next,
    // so the sense is named as a thing to build or fix, not as an enum.
    drawerMissTitle: "Why I didn't find this first",
    drawerMissTooltip: "Which sense would have caught it, so I learn to look there next.",
    drawerMissWouldNeed: "What would have caught it: {sense}",
    drawerMissSeeMatched: "See what I had already found",
    missNoSense: "I have no sense that could have seen this",
    missSenseMissed: "A sense I have should have caught this and didn't",
    missDetectedDeclined: "I had found this, and it was turned down",
    missDetectedNotFixed: "I had found this, and it wasn't fixed or released in time",
    missNotAMiss: "Not a miss on my part",
    missSenseProductionLog: "my production-log reader",
    missSenseBrowserErrors: "my browser-error reader",
    missSenseUxSignal: "my UX-signal scan",
    missSenseCodeReview: "my nightly diff review",
    missSenseTests: "the test and lint run",
    missSenseUserJourney: "walking the real screens in a browser or on a device",
    missSenseDataIntegrity: "a nightly check over production data",
    missSenseVoiceQa: "listening to live roleplay audio",
    missSenseApiContract: "exercising the API with seeded data",
    missSenseVisual: "a design-consistency pass over screens",
    missSenseLocaleParity: "comparing locale files and rendered text against English",
    missSenseMobileCrash: "a crash signal from the mobile app",
    missSenseStaticContent: "a check for placeholder text in shipped HTML and meta tags",
    missSenseLlmOutputEval: "judging generated text against its brief",

    // ── the post-mortem a failed fix session leaves behind ─────────────────
    // Read by two audiences: the admin deciding whether to press "Ask me to
    // try again", and (through the dossier) the session that retries. The
    // labels name what each line is FOR, not the field it came from.
    drawerPostmortemTitle: "Why my last fix session failed",
    drawerPostmortemTooltip: "The next session reads this before it starts.",
    drawerPostmortemShowAll: "Show the full post-mortem",
    drawerPostmortemHideAll: "Hide the full post-mortem",
    drawerPostmortemRecorded: "From my session of {date}",
    drawerPostmortemAttempts: "{count} attempt(s) · {check}",
    drawerPostmortemLastFailure: "Last failure",
    drawerPostmortemRootCause: "What I think is really wrong",
    drawerPostmortemWhyFailed: "Why my fixes didn't hold",
    drawerPostmortemTryNext: "What a retry should do differently",
    drawerPostmortemGotcha: "A trap in this repo I hit (now in my notebook)",

    // ── the study a fix session writes before it changes any code ─────────
    // Shown so a reviewer reads the reasoning behind a diff, not only the
    // diff: where I said the value lives decides whether the fix is the
    // right shape at all.
    drawerStudyTitle: "How I understood it before fixing",
    drawerStudyTooltip: "What I read and planned before changing any code.",
    drawerStudyRecorded: "From my session of {date}",
    drawerStudyFeature: "The feature",
    drawerStudyHowItWorks: "How it works today",
    drawerStudyValueLivesIn: "Where the value lives",
    drawerStudyValueHomes: {
      database: "a database table an admin edits",
      locale_file: "the locale JSON files",
      config: "configuration",
      code: "code",
      other_repo: "another codebase",
      mixed: "more than one place",
    },
    drawerStudySibling: "The working example I compared against",
    drawerStudyRootCause: "Root cause",
    drawerStudyApproach: "The fix I planned",
    drawerStudyFiles: "Files I planned to change",
    drawerStudyLeaveAlone: "Left alone on purpose",
    drawerStudyOtherRepos: "Other codebases a complete fix needs",
    drawerStudyConsumers: "Who else reads this value",
    drawerStudyConsumersNone: "Nobody else found",
    drawerStudyConsumersSearch: "How it searched",
    drawerStudyRisks: "Risks",
    drawerStudyTestPlan: "The regression test",
    drawerStudyPreviousWrong: "What my earlier study got wrong",
    drawerStudyReviewNone: "Reviewed by {model}: no concerns.",
    drawerStudyReviewConcerns: "Reviewed by {model} — concerns I had to answer:",
    drawerStudyReviewUnknownModel: "a second model",

    // ── confidence and regressions ─────────────────────────────────────────
    drawerConfidenceLabel: "How sure my checkers were",
    drawerConfidenceTooltip: "The lower of two independent verifiers' scores.",
    drawerConfidenceUnscored: "Not scored",
    drawerConfidenceUnscoredTooltip:
      "Proven outright by a failing test or a real error, or found before I scored findings.",
    findingLowConfidenceChip: "Low confidence",
    findingLowConfidenceTooltip:
      "Both checkers accepted it but at least one wasn't sure. I hold these for you rather than fixing them myself.",
    findingRegressedChip: "Came back",
    findingRegressedTooltip:
      "I fixed and shipped this, and it is happening again. Worth checking whether the root cause was the one I found.",
    findingRegressionOfChip: "Fix didn't hold",
    drawerRegressionOfLink: "See the fix that didn't hold",
    drawerRegressedByLink: "See where it came back",

    // ── merging a green PR from here ───────────────────────────────────────
    drawerMerge: "Merge it",
    drawerMergeConfirmTitle: "Merge this fix to master?",
    drawerMergeConfirmBody:
      "I'll merge the PR as you. This does NOT deploy it — releasing to production is still a separate press.",
    drawerMergeConfirm: "Merge",
    drawerMergeChainIncomplete:
      "The case chain is not complete: {links}. I merge only a fix I can trace from the symptom to the change. If you have read the chain and still want it, tick the box.",
    drawerMergeForceLabel: "Merge anyway — I've read the chain",
    drawerMergeForceHelp:
      "Recorded with the merge. This is how #792 landed with the wrong layer fixed; please read first.",
    drawerChainTitle: "The chain",
    drawerChainTooltip: "I merge only when the first five links hold.",
    drawerChainLinks: {
      observed: "Observed",
      reproduced: "Reproduced",
      located: "Located",
      changed: "Changed in that mechanism",
      resolved: "Resolved for the reporter",
      held: "Held after release",
    },
    drawerChainStatus: {
      present: "present",
      weak: "weak",
      missing: "missing",
      broken: "broken",
    },
    drawerMergeFailed: "Couldn't merge that PR.",
    queueAwaitingMerge: "Green and waiting for your merge",
    drawerDecisionFailed: "Couldn't record that decision. Try again.",
    drawerEscalationQuestionTitle: "I need your answer",
    drawerAnswerLabel: "Your answer",
    drawerAnswerPlaceholder: "Answer my question…",
    drawerAnswerSubmit: "Send answer",
    drawerAnswerFailed: "Couldn't send that answer. Try again.",
    // ── The notebook ─────────────────────────────────────────────────────────
    // My notes are the Context Library's Bug Hunter Notes collection, managed there.
    notesLink: {
      title: "Bug Hunter Notes",
      description:
        "What I write down at the end of a run so the next one starts smarter. I read the strongest before every sweep and search the rest as I work.",
      count: (n: number) => (n === 0 ? "No notes yet" : `${n} ${n === 1 ? "note" : "notes"}`),
      manage: "Manage in Context Library",
      manageLabel: "Manage Bug Hunter Notes in the Context Library",
    },
    // ── Multi-repo plan ──────────────────────────────────────────────────────
    planTitle: "This fix spans {count} repos",
    planSubtitle:
      "I work through them in this order and release them in the same order — each one waits for the one before it.",
    planStepLabel: "Step {n}",
    // A plan parked on one of its steps — what the row and the drawer say.
    planAttentionMerge: "Step {n} verified — merge it",
    planAttentionReview: "Step {n} refused — review it",
    planAttentionMergeHint:
      "Step {n} ({repo}) passed the Verifier, but I can't merge in that repo myself. Merge it and I'll carry on with the next step.",
    planAttentionReviewHint:
      "Step {n} ({repo}): the Verifier refused the PR and I've stopped there. Read it on GitHub, then merge it or close it.",
    planStepVerified: "Verifier passed",
    planStepRefused: "Verifier refused",
    // ── Fix session (on-demand) ──────────────────────────────────────────────
    drawerStartFixSession: "Put me on it",
    drawerRetryFixSession: "Ask me to try again",
    drawerFixSessionConfirmTitle: "Put Bug Hunter on this bug?",
    drawerFixSessionConfirmBody:
      "I'll work on this in {repo} on my own: a regression test first, then the smallest fix that makes it pass, then the full suite. If everything is green I open a PR and merge it — unless the fix touches migrations, auth or payments, which always stay a PR for you to review. I won't deploy anything in this step.",
    drawerFixSessionRepoLabel: "Which codebase?",
    drawerFixSessionRepoAuto: "Let me work it out",
    drawerFixSessionRepoHelp:
      "Pick one if you know it. If I couldn't tell from the description, this is how you answer.",
    drawerFixSessionConfirmBodyUnknownRepo:
      "Nobody has matched this bug to a codebase yet — I'll figure out which repo it needs, then work on it there on my own: a regression test first, then the smallest fix that makes it pass, then the full suite. If everything is green I open a PR and merge it — unless the fix touches migrations, auth or payments, which always stay a PR for you to review. I won't deploy anything in this step.",
    // Deliberately not "Put me on it" again — the button that opened this
    // dialog says that, and two identical labels on screen at once make it
    // ambiguous which one you're confirming.
    drawerFixSessionStart: "Start now",
    drawerFixSessionFailed: "Couldn't start the fix session.",
    drawerFixSessionQueued:
      "I'm waiting for a runner to pick this up. It usually starts within a minute or two.",
    drawerWatchSession: "Watch me work",
    // ── Stop fix session (manual kill switch) ────────────────────────────────
    drawerStopFixSession: "Stop fix session",
    drawerStopFixSessionConfirmTitle: "Stop this fix session?",
    drawerStopFixSessionConfirmBody:
      "I'll cancel the GitHub Actions run in progress right away. Whatever I've done so far is lost — nothing partial gets merged. You can put me back on this bug afterward, the same as after a failed attempt.",
    // Deliberately not "Stop fix session" again — the button that opened this
    // dialog says that, and two identical labels on screen at once make it
    // ambiguous which one you're confirming.
    drawerStopFixSessionConfirm: "Stop it",
    drawerStopFixSessionFailed: "Couldn't stop the fix session.",
    // ── Release to production ────────────────────────────────────────────────
    drawerRelease: "Release to production",
    drawerReleaseRetry: "Retry release",
    drawerReleaseConfirmTitle: "Release this fix to production?",
    drawerReleaseConfirmBody:
      "This deploys {target} to production at the next patch version, running its full release pipeline — tests, build, database migration where applicable, and rollout. It affects live users. The fix is already merged to master either way; releasing is what puts it in front of people.",
    drawerReleaseConfirm: "Release",
    drawerReleaseFailed: "Couldn't start the release.",
    drawerReleasingNotice:
      "I'm running release {tag} now. This page updates as it goes — a backend release takes around 15 minutes.",
    drawerReleasedNotice: "This is live in production as {tag}.",
    // No tag: the release was cut from GitHub by a person, not from this tab,
    // and the run does not say which version it shipped — so the banner says
    // how it went live rather than printing "as —".
    drawerReleasedOutOfBandNotice:
      "This is live in production. It went out in a release somebody ran from GitHub after the fix merged — I didn't start that release.",
    drawerReleaseFailedNotice:
      "Release {tag} went red. The fix is still merged to master — it just isn't deployed. Check the run, then ask me to retry.",
    drawerFixSessionFailedNotice: "The fix session failed. Start a new session to retry.",
    drawerOldHistoryNotice:
      "From the old Bug Hunter, which was retired on 23 November 2026. Its history is kept to read; nothing here can be changed.",
    drawerReleaseBlocked: "Why I can't release this from here",
    drawerReleaseTargetFallback: "this service",
    drawerViewReleaseRun: "View release run",
    // ── Shift log (was run history) ──────────────────────────────────────────
    historyTitle: "My shift log",
    historySubtitle: "Every sweep I've run, newest first. Open one to see what I did.",
    columnRepo: "Repo",
    columnTrigger: "Trigger",
    columnStatus: "Status",
    columnFound: "Found",
    columnAutoMerged: "Auto-merged",
    columnPrPending: "PR pending review",
    columnDismissed: "Dismissed",
    columnCost: "Est. cost",
    columnTokens: "Tokens",
    columnStarted: "Started",
    // Rewritten because the old wording ("Bugs I identified on that sweep") read
    // as "new bugs", and on a normal night most of this number is bugs your team
    // filed earlier that I re-read — rows that already existed and kept their
    // original date. That mismatch is what made a sweep of ten look like a sweep
    // that lost ten. Now the number says what it counts, and clicks through to
    // the rows so nobody has to take my word for it.
    columnFoundTooltip:
      "Bugs I looked at on that sweep, across all four sources — tests, code review, logs and bugs your team reported. Not all of them are new: re-reading a bug your team filed weeks ago counts here too, and that bug keeps its original date in my table. Click the number to see exactly which bugs this was.",
    columnAutoMergedTooltip:
      "Trivial fixes I merged myself: lint or type-only, or backed by a new red-then-green regression test.",
    columnPrPendingTooltip:
      "Everything else I found — opened as a pull request and waiting on your review. Each one is in my bugs table above.",
    columnCostTooltip:
      "USD reported by the Claude Code CLI for that run, including prompt-cache pricing — falls back to a cache-blind token estimate for older runs. Not a live figure while the sweep is still going.",
    columnTokensTooltip:
      "Raw input/output tokens behind the estimated cost. Shown as — for runs from before this was tracked.",
    triggerScheduled: "Nightly",
    triggerManual: "On demand",
    triggerFixSession: "Fix session",
    triggerVerifyFix: "Verifier (fixes)",
    triggerVerifyFindings: "Verifier (findings)",
    triggerPrReview: "PR review",
    triggerFeatureMap: "Feature map",
    featureMapTitle: "How features work",
    featureMapIntro:
      "One card per feature: where its values are stored, who writes them, which endpoint carries them and which screen shows them, across repos. A read-only run writes these every week, and every study reads the matching cards before it opens a file. Each card names the commit it describes.",
    featureMapRepoLabel: "Repo",
    featureMapRepoAll: "All repos",
    featureMapRefresh: "Map now",
    featureMapRefreshTooltip:
      "Starts the weekly read-only map run now. It reads the code, refreshes cards whose files changed and adds missing ones. It never edits a repo, but it does spend model tokens.",
    featureMapRefreshConfirmTitle: "Start a feature-map run now?",
    featureMapRefreshConfirmBody:
      "I'll read {scope} and refresh the cards whose files changed since they were written. Nothing in the repo changes. A run costs about as much as a quiet nightly sweep.",
    featureMapRefreshConfirm: "Start mapping",
    featureMapRefreshStarted:
      "Mapping started: {count} run(s). Cards appear here as each run finishes.",
    featureMapRefreshNone: "Nothing started. Bug Hunter is off, or GitHub refused the run.",
    featureMapRefreshFailed: "Couldn't start the map run.",
    featureMapLoading: "Loading feature cards…",
    featureMapError: "Couldn't load the feature map.",
    featureMapEmpty: "No cards yet. The weekly map run writes them; start one now with Map now.",
    featureMapEntryPoints: "Starts in",
    featureMapEndpoints: "Endpoints",
    featureMapDataHomes: "Values live in",
    featureMapWrittenBy: "Written by",
    featureMapRelated: "Other repos",
    featureMapGotchas: "Gotchas",
    featureMapMappedAt: "Mapped at {sha} on {when}",
    featureMapReadOnly: "You can read the feature map. Starting a map run needs triage access.",
    featureMapSource: {
      database: "From the database",
      locale_file: "From translation files",
      config: "From config",
      code: "From code",
      external: "From a third-party service",
    } as Record<string, string>,
    featureMapSourceTooltip:
      "Where the value this card is about comes from. Content from the database is fixed at its writer or its data, never on the screen; labels are fixed in the translation files.",
    featureMapWrong: "Wrong card",
    featureMapWrongTitle: "Remove this card as wrong",
    featureMapWrongIntro:
      "The card is deleted. Your reason goes into my notebook, and the next map run reads it so it doesn't write the same card again.",
    featureMapWrongReasonLabel: "What's wrong with it",
    featureMapWrongReasonPlaceholder:
      "e.g. Describes UI label bundles, but simulation titles come translated from ally-be's database.",
    featureMapWrongSubmit: "Remove card",
    featureMapWrongDone: "Card removed. The next map run will read your reason.",
    featureMapWrongFailed: "Couldn't remove the card.",
    statusRunning: "Running",
    statusCompleted: "Completed",
    statusFailed: "Failed",
    statusSkippedDisabled: "Skipped (off duty)",
    statusSkippedQuiet: "Skipped (quiet night)",
    emptyTitle: "No shifts yet",
    emptySubtitle: "Put me on duty above and my first sweep will show up here.",
    loadFailed: "Couldn't load the shift log.",
    retry: "Try again",
    // ── Run detail (expanded row) ────────────────────────────────────────────
    detailEventsTitle: "What I did",
    detailLoadFailed: "Couldn't load this sweep's timeline.",
    // ── Pipeline rail (scan → verify → fix → review → merged → ship) ────────
    pipelineRailLabel: "Pipeline stage",
    pipelineStageScan: "Scan",
    pipelineStageVerify: "Verify",
    pipelineStageFix: "Fix",
    pipelineStageReview: "Review",
    pipelineStageMerged: "Merged",
    pipelineStageShip: "Ship",
    // The dense rail has no visible stage names, so its group name carries
    // them — see the `dense` prop in PipelineRail.tsx.
    pipelineRailDenseLabel: "Pipeline stage: {stage}, step {step} of {total}",
    // ── Age / staleness column ─────────────────────────────────────
    findingColumnAge: "Age",
    findingColumnAgeTooltip:
      "How long a bug has been on my list. I only colour it for bugs still waiting on a decision — something that shipped last month isn't stale, it's finished.",
    findingAgeStaleTooltip: "Waiting on a decision for over a week.",
    findingAgeAncientTooltip: "Waiting on a decision for over a month.",
    drawerPrReview: "Found reviewing pull request #{number}",
    drawerPrReviewCommented: "· my comment is on the PR",
    // ── The run scope ───────────────────────────────────────────────
    runScopeBanner: "Showing only the bugs my {repo} sweep at {timestamp} touched.",
    runScopeBannerLoading: "Showing only the bugs one sweep touched.",
    // The point of the sentence. "Found 10" meant ten rows touched, and most of
    // what a nightly sweep touches is bugs your team filed weeks ago — so the
    // ten were never going to be at the top of a table sorted by age, and the
    // only reading left was that they had gone missing.
    runScopeBannerHint:
      "Counts, tabs and filters below describe this sweep only. Some of these bugs are older than the sweep — I re-read what your team reported, so a bug filed weeks ago still counts as found on the night I looked at it.",
    runScopeClear: "Show all bugs",
    runScopeCellLabel: "Show the {count} bugs this {repo} sweep touched",
    // ── Row selection and the row's one next step ───────────────────
    rowSelectLabel: "Select bug: {title}",
    selectAllLabel: "Select every bug on this page",
    selectAllTooltip:
      "Selects the bugs on this page only — not the whole filtered list, and not the bugs I'm not currently holding.",
    // Screen-reader only: most rows have no button, so a visible heading would
    // promise a column of buttons that isn't there.
    quickActionsColumn: "Next step",
    // At most one per row, and only on rows that need a human (triage.ts
    // `nextStep`). Reject and "Put me on it" are in the drawer and the bulk bar.
    nextStepApprove: "Approve",
    nextStepRetry: "Try again",
    nextStepMerge: "Merge",
    nextStepReview: "Review",
    nextStepRelease: "Release",
    quickActionFailed: "Couldn't record that. Try again.",
    // Deliberately not "Approve"/"Reject" again. The button or key that opened
    // the dialog says those, and two identical labels on screen at once make it
    // ambiguous which one you are confirming — the same rule the fix-session
    // dialog follows with "Start now".
    quickApproveConfirm: "Approve it",
    quickRejectConfirm: "Reject it",
    quickActionNotApplicable: "That doesn't apply to this bug from where it is.",
    // ── Bulk triage ─────────────────────────────────────────────
    bulkBarLabel: "Bulk decisions",
    bulkSelectedOne: "1 bug selected",
    bulkSelected: "{count} bugs selected",
    bulkApprove: "Approve {count}",
    bulkReject: "Reject {count}",
    bulkFix: "Put me on {count}",
    bulkClear: "Clear",
    // Approve and reject have different doors — approve needs "pending your
    // approval", reject also takes "new" — so each states its own scope rather
    // than sharing one sentence with the verb swapped in.
    bulkApproveScope: "{eligible} of {selected} can be approved from where they are.",
    bulkRejectScope: "{eligible} of {selected} can be rejected from where they are.",
    bulkFixScope: "{eligible} of {selected} can get a fix session from where they are.",
    bulkApproveNone: "Approving only applies to bugs pending your approval. None of these are.",
    bulkFixNone:
      "A fix session needs a bug that is still open and matched to a codebase. None of these are — open one to pick its repo.",
    bulkRejectNone:
      "Rejecting only applies to bugs that are new or pending your approval. None of these are.",
    bulkApproveConfirmTitle: "Approve {count} bugs for me to fix?",
    bulkApproveConfirmBody:
      "I'll pick them up in the fix stage of my next sweep for their repos. Anything that has moved on since you selected it is skipped, and I'll tell you which.",
    bulkApproveConfirm: "Approve them",
    bulkRejectConfirmTitle: "Reject {count} bugs?",
    bulkRejectConfirmBody:
      "I'll never pick them up, and this can't be undone. Anything that has moved on since you selected it is skipped, and I'll tell you which.",
    bulkRejectConfirm: "Reject them",
    bulkFixConfirmTitle: "Put me on {count} bugs?",
    bulkFixConfirmBody:
      "I'll start a fix session on each of them now rather than waiting for tonight's sweep — each one a full session with its own cost. Anything that has moved on since you selected it is skipped, and I'll tell you which.",
    bulkFixConfirm: "Start them",
    bulkProgress: "Working through {done} of {total}…",
    bulkApproveDoneOne: "Approved 1 bug.",
    bulkApproveDone: "Approved {count} bugs.",
    bulkRejectDoneOne: "Rejected 1 bug.",
    bulkRejectDone: "Rejected {count} bugs.",
    bulkFixDoneOne: "Started 1 fix session.",
    bulkFixDone: "Started {count} fix sessions.",
    // Partial failure is the ordinary case, not the exception: a selection made
    // fifteen seconds ago can hold a bug whose status has since moved. Both
    // halves get said, and the failures get named rather than counted.
    bulkPartial: "{done} done. {failed} didn't go through: {titles}.",
    bulkPartialMore: "{done} done. {failed} didn't go through: {titles}, and {rest} more.",
    bulkAllFailed: "None of those went through, so nothing changed.",
    shortcutsTitle: "Keyboard shortcuts",
    shortcutsIntro:
      "For working the list without reaching for the mouse. These apply whenever the bugs table is on screen and you aren't typing into a field.",
    shortcutsClose: "Close",
    shortcutsGroupMove: "Moving around",
    shortcutsGroupAct: "Acting on the bug you're on",
    shortcutsGroupSelect: "Selecting",
    shortcutMoveDown: "Next bug",
    shortcutMoveUp: "Previous bug",
    shortcutOpen: "Open it",
    shortcutEscape: "Close the drawer, or clear the selection",
    shortcutApprove: "Approve it",
    shortcutReject: "Reject it",
    shortcutFix: "Put me on it",
    shortcutToggleSelect: "Add it to the selection",
    shortcutSelectPage: "Select every bug on this page",
    shortcutSearch: "Jump to the search box",
    shortcutHelp: "Show this list",
    // ── Deep link ────────────────────────────────────────────
    drawerCopyLink: "Copy link",
    drawerVerdictLink: "Report and verdict",
    drawerVerdictHint: "Was Bug Hunter right? Say so on its report.",
    drawerCopyLinkDone: "Link copied.",
    drawerCopyLinkFailed: "Couldn't copy the link.",
  },

  pmAgent: {
    /**
     * The PM Agent's page inside the Roadmap (US-41), opened from the ⋯ More menu: its questions,
     * stuck filings, tracking and settings. Its suggestions go straight into To build (2026-12-02),
     * so it is no longer a tab and no longer called "Suggested drafts".
     */
    tabLabel: "PM Agent",
  },
  builder: {
    tabLabel: "Builder",
    // ── Voice ────────────────────────────────────────────────────────────
    // Builder speaks in the first person about the work, present tense, and
    // says what happens next. The same split as Bug Hunter holds: the agent
    // speaks about the build ("I couldn't reach the repo"), the app speaks
    // about itself ("Couldn't load your sessions"). Having the agent
    // apologise for a failed fetch would misplace the fault.
    agentName: "Builder",
    agentRole: "Product engineer",

    // Mission control
    heroTitle: "What do you want to build?",
    heroSubtitle:
      "Describe it in a sentence. I'll ask what I need to know, write the PRD with you, then build it.",
    heroPlaceholder: "A weekly digest email summarising what shipped…",
    heroSubmit: "Start",
    newSession: "New build",
    needsYouHeading: "Needs you",
    activeHeading: "In progress",
    recentHeading: "Recent",
    emptyTitle: "No builds yet",
    emptyBody:
      "Start one above. The first few questions take about a minute, and you can leave and come back to it.",
    loadFailed: "Couldn't load your Builder sessions.",
    createFailed: "Couldn't start a new build.",
    searchPlaceholder: "Search builds…",
    filterButton: "Filter",
    filterStatusLabel: "Status",
    settingsLink: "Settings",
    // Links to the shared Model Settings hub (see `en.modelSettings`) —
    // distinct from `settingsLink` above, which is Builder's own full
    // settings page (kill switch, budget, repo maps) and still has its own
    // model-tier fields too.
    modelSettingsLink: "Model settings",
    pipelineLink: "Pipeline",
    scoreboardLink: "Scoreboard",
    knowledgeLink: "Knowledge",
    evalLink: "Replay eval",
    noMatchingSessions: "Nothing matches this filter.",

    // Session states, as a person would say them
    status: {
      INTERVIEWING: "Scoping",
      PRD_READY: "Ready to build",
      BUILDING: "Building",
      WAITING_FOR_INPUT: "Waiting on you",
      COMPLETED: "Done",
      FAILED: "Failed",
      CANCELLED: "Stopped",
    } as Record<string, string>,

    // Interview
    steer: {
      // Issue builds: opencode reads pull request comments.
      issueTitle: "Redirect opencode",
      issueHint: "To steer opencode, comment /oc followed by your instruction on the pull request.",
      issueHintChain: "To steer opencode, comment /oc on a pull request.",
      issueHintNoPr:
        "To steer opencode, comment /oc followed by your instruction on its pull request once it opens one.",
      issueOpenPr: (repo: string, prNumber: number) => `Open ${repo} #${prNumber}`,
    },
    // The feed rows, question cards and composer use the shared `agentChat` copy.
    chat: {
      heading: "Scoping",
      streamFailed: "That turn didn't finish. Try again.",
      droppedFrames: (count: number) =>
        count === 1
          ? "One update was lost in transit — the chat may be missing a line."
          : `${count} updates were lost in transit — the chat may be missing some lines.`,
      emptyTitle: "Tell me what you want to build",
      emptyBody:
        "A sentence is enough to start. I'll read the codebase and ask about what I can't work out on my own.",
      // What a turn did, drawn under Builder's reply. The summary is one muted line; failures and
      // warnings are never folded away; the lists behind "Details" are the long form.
      receipt: {
        label: "What this turn did",
        read: (count: number) => `Read ${count}`,
        searched: (count: number) => `Searched ${count}`,
        changed: (count: number) =>
          count === 1 ? "Changed 1 section" : `Changed ${count} sections`,
        prdVersion: (from: number, to: number) => `PRD v${from} → v${to}`,
        noActivity: "No lookups, PRD unchanged",
        // The summary when a reason for the PRD standing still is shown on its own line below it.
        noLookups: "No lookups",
        readHeading: "Read",
        searchedHeading: "Searched",
        changedHeading: "Changed in the PRD",
        failedHeading: "Failed",
        warningsHeading: "Delivered with warnings",
        prdUnchanged: (reason: string) => `PRD unchanged: ${reason}`,
      },
      // The situation brief: the interview's opening card under the protocol.
      brief: {
        label: "Situation brief",
        heading: "What I found before asking anything",
        instructions:
          "Confirm each line that's right and correct any that isn't. Builder writes the PRD from your answers, and asks nothing until you've sent them.",
        sections: {
          exists: "Already exists",
          alreadyMet: "Already does what you asked",
          proposal: "Proposed",
          repo: "Where the work lands",
        },
        approaches: { reuse: "Reuse", extend: "Extend", new: "New" },
        foundBy: "Based on",
        confirm: "Right",
        correct: "Correct it",
        undo: "Undo",
        confirmed: "Confirmed",
        corrected: "Corrected",
        unverified: "Unverified",
        unverifiedHint:
          "No file Builder read shows this, so it can't be confirmed. Correct it if it's wrong; otherwise Builder checks it before relying on it.",
        checkedIn: "Checked in",
        correctionLabel: "What's true instead?",
        correctionPlaceholder: "e.g. This already lives in Auto-improve — extend that instead",
        noteLabel: "Anything else Builder should know? (optional)",
        send: "Send",
        confirmAllAndSend: "Confirm all and send",
        sendConfirmingRest: (count: number) =>
          count === 1 ? "Confirm the last line and send" : `Confirm the other ${count} and send`,
        needsCorrection: "Say what's true instead for each line you're correcting.",
        answered: "Answered",
        summary: (confirmed: number, corrected: number) =>
          corrected ? `Confirmed ${confirmed}, corrected ${corrected}.` : "Confirmed the brief.",
        note: (text: string) => `Also: ${text}`,
      },
    },

    // The living PRD
    prd: {
      heading: "PRD",
      versionLabel: (version: number) => `v${version}`,
      edit: "Edit",
      save: "Save",
      cancel: "Cancel",
      preview: "Preview",
      write: "Write",
      emptySection: "Nothing here yet.",
      saveFailed: "Couldn't save that edit.",
      lockedWhileBuilding:
        "The PRD is locked while a build is running — it's what the build is working from. Stop the build to edit it.",
      lockedCompleted:
        "This session is complete and its pull requests are open — the PRD stays as it was built. Start a new session for further changes.",
      sections: {
        summary: "Summary",
        problem: "Problem",
        usersAndContext: "Users & context",
        existingBehaviour: "What already exists",
        whereChangesBelong: "Where the change belongs",
        goals: "Goals",
        nonGoals: "Non-goals",
        requirements: "Requirements",
        assumptions: "Assumptions",
        technicalPlan: "Technical plan",
        testPlanMd: "Test plan",
        e2ePlanMd: "End-to-end checks",
        openQuestions: "Open questions",
        coverage: "Coverage",
        dataModelMd: "Data model notes",
        apiMd: "API notes",
      } as Record<string, string>,
      // The coverage pass: questions every PRD has to have faced before it reads ready.
      coverage: {
        heading: "Coverage",
        tooltip:
          "Every PRD answers each of these, says why it doesn't apply, or has the question open. The PRD isn't ready until all of them are covered.",
        items: {
          admin_web: "Admin web app",
          helpline_web: "Helpline web app",
          mobile_app: "Mobile app",
          failure_empty_states: "Failure and empty states",
          permission_toggle: "Permission and toggle",
          success_metric: "Success metric",
          existing_data_old_clients: "Existing data and old clients",
          translations: "Translations",
          model_cost_registry: "Model cost and AI task row",
          other_readers: "Other readers of changed fields",
        } as Record<string, string>,
        status: {
          answered: "Answered",
          not_applicable: "Not applicable",
          asked: "Asked",
          open: "Not covered",
        },
        inSection: (section: string) => `In ${section}`,
        count: (covered: number, total: number) => `${covered} of ${total} covered`,
      },
      // Context Library principles from the session's guiding brief, and what became of each.
      principles: {
        heading: "Principles",
        tooltip:
          "The principles Builder was given for this plan. Each one is marked applied, in the section that cites it, or not relevant, with the reason, before the plan is ready.",
        applied: "Applied",
        notRelevant: "Not relevant",
        unmarked: "Not marked",
        inSection: (section: string) => `In ${section}`,
        noneRetrieved:
          "No principles were retrieved for this plan, so none could guide it. Check the Context Library is reachable before saying Plan is ready.",
        off: "Principles are off for this plan.",
      },
      acceptanceCriteria: "Acceptance criteria",
      assumptionUnconfirmed: "Unconfirmed",
      assumptionConfirmed: "Confirmed",
      unnamedRepo: "Repo not chosen",
      noRequirements: "No requirements captured yet.",
      noAssumptions: "Nothing assumed so far.",
      noOpenQuestions: "Nothing outstanding.",
      // The cold reviewer: a second model that reads the PRD the first time it
      // reads ready. Its findings block "Start build" until fixed or dismissed.
      review: {
        heading: "Review findings",
        tooltip:
          "A second AI reads the PRD the first time everything else passes, against what the interview actually read and heard. Each finding blocks the build until the PRD is fixed (it rechecks after each change) or you dismiss it with a reason. Your reasons are kept — they're how the reviewer gets corrected.",
        categories: {
          contradiction: "Contradiction",
          unsupported_claim: "Unsupported claim",
          unapplied_correction: "Correction not applied",
          missed_reuse: "Missed reuse",
          missing_success_metric: "No success metric",
          missing_edge_case: "Missing edge case",
          missing_platform: "Missing platform",
        } as Record<string, string>,
        fixLabel: "Fix:",
        sectionLabel: (section: string) => `In ${section}`,
        dismiss: "Dismiss",
        dismissPlaceholder: "Why is this finding wrong?",
        dismissHint: (min: number) => `At least ${min} characters — the reason is kept.`,
        confirmDismiss: "Dismiss finding",
        dismissFailed: "Couldn't dismiss that finding.",
        resolvedHeading: (count: number) => `Resolved (${count})`,
        fixed: "Fixed",
        dismissed: "Dismissed",
        dismissedBecause: (reason: string) => `Dismissed: "${reason}"`,
        failed:
          "The review couldn't run this time. It tries again on the next change — until then it doesn't block.",
        clean: "Reviewed — nothing to fix.",
      },
      export: {
        // "Download" rather than "Export": the file lands in the browser's
        // downloads folder, and nothing is sent anywhere.
        menuLabel: "Download this PRD",
        pdf: "Download as PDF",
        markdown: "Download as Markdown (.md)",
        // Says what the download is and, just as importantly, that it is a
        // snapshot — the agent keeps writing after you take one.
        hint: "Downloads the PRD as it stands right now — a snapshot, not a live copy. PDF to share or print; Markdown to paste into a ticket or a repo.",
        failed: "Couldn't build that file.",
        // Sub-title inside the exported file itself.
        metaLine: ({ version, repos, date }: { version: number; repos: string; date: string }) =>
          `PRD v${version} · ${repos} · exported ${date}`,
        dataModel: "Data model",
        api: "API",
        pageLabel: (page: number, total: number) => `Page ${page} of ${total}`,
        // The PDF's cover block — label/value rows under the logo.
        details: {
          prdName: "PRD name",
          date: "Date",
          builtBy: "Built by",
          version: "Version",
          repos: "Repos",
        },
        // When the creator's account is gone or the server didn't say.
        unknownAuthor: "Unknown admin",
        // PDF only: the interview that produced the PRD, kept as the record of
        // who decided what. The build never reads it — it works from the PRD.
        transcript: {
          heading: "Interview transcript",
          intro:
            "The full Builder conversation that produced this PRD — every question asked and how it was answered. Included for the record; the build works from the PRD above, not from this transcript.",
          empty: "No conversation recorded yet.",
          builder: "Builder",
          question: (n: number) => `Builder · Question ${n}`,
          whyAsked: (rationale: string) => `Why it was asked: ${rationale}`,
          brief: "Builder · Situation brief",
          briefConfirmed: "confirmed",
          briefCorrected: (correction: string) => `corrected: ${correction}`,
          briefNote: (note: string) => `Also: ${note}`,
          options: "Options offered",
          recommended: "recommended",
          chosen: "chosen",
          answerBy: (name: string) => `${name} · Answer`,
          notAnswered: "Not answered.",
          failedTurn: (message: string) => `This turn failed: ${message}`,
          interrupted: "Stopped before it finished.",
          // What the turn did, from its receipt — printed under the reply it belongs to.
          checked: (lines: string) => `Checked: ${lines}`,
          changedInPrd: (lines: string) => `Changed in the PRD: ${lines}`,
          failedLookups: (lines: string) => `Failed: ${lines}`,
          deliveredWithWarnings: (lines: string) => `Delivered with warnings: ${lines}`,
          prdUnchanged: (reason: string) => `PRD unchanged: ${reason}`,
        },
      },
    },

    // The technical design — drafted from the PRD by a read-only agent, then
    // approved before a build may start.
    design: {
      heading: "Technical design",
      statusNone: "Not drafted",
      statusDrafting: "Drafting",
      statusReview: "Ready for review",
      statusApproved: "Approved",
      statusFailed: "Failed",
      stale: "Out of date",
      staleHint:
        "The PRD changed after this design was drafted, so it no longer describes what will be built. Redraft it before building.",
      none: "No design yet. Builder reads the code and writes down which files change, which contracts move and which tests prove each requirement — before any code is written.",
      // An async job: say how long it takes and that nobody needs to wait on it.
      drafting:
        "The designer is reading the code — this takes a few minutes. You can leave this page; it carries on without you.",
      watchRun: "Watch on GitHub",
      failed: "The design run failed:",
      failedUnknown: "No reason was recorded.",
      approvedBy: (at: string) => `Approved ${at}`,
      draftedAt: (at: string) => `Drafted ${at}`,
      prdNotReady: "Finish the PRD first — the design is drafted from it.",
      draft: "Draft technical design",
      redraft: "Redraft",
      draftHint:
        "Starts a read-only agent that explores the selected repos and writes a design for this PRD; a second agent then critiques it. It changes no code and takes a few minutes.",
      redraftHint:
        "Replaces this design with a fresh draft from the current PRD. An approved design has to be approved again.",
      approve: "Approve design",
      approveHint:
        "Approving holds the build to this design: it may only change the files in Scope, and it must write the tests in the test map. Redraft if either is wrong.",
      draftFailed: "Couldn't start the design run.",
      approveFailed: "Couldn't approve the design.",
      blockersTitle: "Not ready to approve",
      sections: {
        design: "Design",
        contracts: "Changed contracts",
        compatibility: "Compatibility",
        scope: "Scope",
        tests: "Tests",
        openDecisions: "Open decisions",
        reviewer: "Reviewer",
      },
      contractName: "Contract",
      contractChange: "Change",
      contractReaders: "Read by",
      testRequirement: "Requirement",
      testFile: "File",
      testAsserts: "Asserts",
      openDecisionsHint: "Each of these blocks approval until it is settled in the PRD.",
      noContracts: "No shared contract changes.",
      noScope: "No files named.",
      noTests: "No tests mapped.",
      noOpenDecisions: "Nothing left to decide.",
      reviewPass: "No concerns",
      reviewConcerns: "Concerns",
      reviewDefects: "Defects",
      reviewSuggestions: "Suggestions — could widen the scope; not defects",
      noReview: "Not reviewed yet.",
    },

    // Readiness
    readiness: {
      heading: "Build readiness",
      ready: "Ready to build",
      notReady: (count: number) => (count === 1 ? "1 thing left" : `${count} things left`),
      // Shown when the document is written through but something is still
      // unsettled — the score and the verdict genuinely disagree here, and
      // saying so is clearer than hiding one of them.
      writtenButBlocked: "Written through, but not settled yet",
      startBuild: "Start build",
      startBuildEarly: "Start anyway",
      startBuildBlockedTitle: "Some things are still open",
      startBuildBlockedBody:
        "I can start, but I'll have to guess at these — and a guess found at review time costs a whole build:",
      startBuildDisabledHint: "Finish scoping first.",
    },

    // Build stages, as a person would name them
    stages: {
      SETUP: "Getting oriented",
      PLANNING: "Planning",
      CODING: "Writing code",
      TESTING: "Testing",
      GATE: "Running the checks",
      VERIFYING: "Independent review",
      REMEDIATING: "Fixing what the checks found",
      FINALISING: "Shipping",
      E2E_VERIFY: "End-to-end",
      OPENING_PRS: "Opening PRs",
      REPORTING: "Writing up",
      DONE: "Done",
    } as Record<string, string>,
    // The same stages, as an issue build lives through them — opencode does
    // the work and the repo's own CI does the checking.
    issueStages: {
      SETUP: "Raising the issue",
      PLANNING: "opencode working",
      CODING: "opencode working",
      TESTING: "CI running",
      GATE: "CI running",
      VERIFYING: "CI running",
      REMEDIATING: "Asked opencode to fix",
      FINALISING: "CI passed",
      OPENING_PRS: "Pull request opened",
      DONE: "Done",
    } as Record<string, string>,

    // The build screen
    build: {
      planHeading: "Plan",
      verificationHeading: "Independent review",
      verificationRoundHeading: (round: number) => `Independent review · round ${round}`,
      verificationPassed: "No blocking objections",
      verificationFailed: "Blocking objections",
      // A failing review used to end the run. It no longer does, and a red
      // card that does not say so reads as a dead build.
      verificationRemediating: "Builder is fixing these and will be reviewed again.",
      // "Checked" rather than "reported": the gate is the one thing in this
      // feed the agent did not write about itself.
      gateVerified: "Checked by Builder, not self-reported",
      gatePassed: "Passed",
      gateFailed: "Failed",
      gateNewFailures: (count: number) =>
        count === 1 ? "1 failure this change caused" : `${count} failures this change caused`,
      gatePreExisting: (count: number) =>
        count === 1
          ? "1 failure was already there before this change"
          : `${count} failures were already there before this change`,
      gateOutput: "Command output",
      // Tool-call detail: arguments and the paired result, shown once expanded.
      toolArgumentsHeading: "Arguments",
      toolResultHeading: "Result",
      noToolResult: "No result recorded for this call.",
      // Gap between two events, shown inline so a long silence (a slow test
      // suite, a big diff) reads as time passing rather than as nothing
      // having happened.
      eventGap: (label: string) => `${label} later`,
      diffNoChange: "No visible change.",
      diffAdditions: (count: number) => (count === 1 ? "1 addition" : `${count} additions`),
      diffDeletions: (count: number) => (count === 1 ? "1 deletion" : `${count} deletions`),
      reportHeading: "Report",
      testOutput: "Test results",
      e2eEvidence: "End-to-end evidence",
      e2eSkipped: (reason: string) => `Skipped the end-to-end check — ${reason}`,
      jumpToLive: "Jump to live",
      feedStarting: "The runner is starting. The first update usually arrives within a minute.",
      feedIssue:
        "Builder checks the issue and pull request every 5 minutes — follow opencode live in the Actions log.",
      feedIssueNoLog:
        "Builder checks the issue and pull request every 5 minutes. The Actions log link appears once opencode starts.",
      feedIssueLogLink: "Open the Actions log",
      feedLoading: "Loading this run's activity…",
      feedWorking: (count: number) =>
        `Working — ${count} ${count === 1 ? "step" : "steps"} so far, none with anything to show yet.`,
      feedEmpty: "Nothing recorded for this run.",
      runLabel: (sequence: number, mode: string) =>
        mode === "resume"
          ? `Run ${sequence} (resumed)`
          : mode === "fix"
            ? `Run ${sequence} (fix)`
            : mode === "review"
              ? `Run ${sequence} (review)`
              : mode === "design"
                ? `Run ${sequence} (design)`
                : `Run ${sequence}`,
      issueRunLabel: (sequence: number, repo: string | null, issueNumber: number) =>
        repo
          ? `Run ${sequence} · ${repo} · issue #${issueNumber}`
          : `Run ${sequence} · issue #${issueNumber}`,
      costNotTracked: "Cost not tracked",
      // Run history rail — reading an older run's transcript without losing
      // the live one is the whole point, so the rail says which run is which
      // rather than leaving that to a bare sequence number.
      runHistoryHeading: "Runs",
      runHistoryAllHeading: "All runs",
      runHistoryEmpty: "No runs yet.",
      runDurationLive: "Running…",
      runDurationUnknown: "—",
      runModeLabels: {
        build: "Build",
        resume: "Resume",
        fix: "Fix",
        review: "Review",
        design: "Design",
      } as Record<string, string>,
      runLiveBadge: "Live",
      runStatusLabels: {
        QUEUED: "Queued",
        // QUEUED on our side, but GitHub has accepted the run: it stays QUEUED
        // until its first event arrives, which can take a minute.
        STARTING: "Starting",
        RUNNING: "Running",
        SUCCEEDED: "Succeeded",
        FAILED: "Failed",
        CANCELLED: "Stopped",
        TIMED_OUT: "Timed out",
        WAITING_FOR_INPUT: "Waiting on you",
      } as Record<string, string>,
      watchOnGithub: "Watch on GitHub",
      // Issue builds link out to three places, each named for what it is.
      issueLink: (repo: string | null, issueNumber: number) =>
        repo ? `Issue ${repo}#${issueNumber}` : `Issue #${issueNumber}`,
      actionsLogLink: "Actions log",
      prLink: (prNumber: number) => `PR #${prNumber}`,
      // Where an issue build has got to.
      issueRail: {
        label: "Issue build progress",
        issue: "Issue raised",
        working: "opencode working",
        pr: "Pull request opened",
        ciWaiting: "Waiting for CI",
        ciPending: "CI running",
        ciFailed: "CI failed",
        ciFixing: "Asked opencode to fix",
        ciNeutral: "CI",
        passed: "CI passed",
        fixRequests: (count: number, limit: number) => `fix requested ${count} of ${limit}`,
      },
      // The repo's own CI, on an issue build's pull request.
      ciResultVerified: "Checked by the repo's CI",
      ciResultFailedChecks: (count: number) =>
        count === 1 ? "1 check failed" : `${count} checks failed`,
      ciStatus: {
        success: "CI passed",
        failure: "CI failed",
        pending: "CI running",
        none: "No CI yet",
      } as Record<string, string>,
      prIssueWorking: "opencode is still working on CI",
      prIssueReady: "Ready for review — approve it on GitHub, then merge",
      prIssueOpenOnGithub: "Open on GitHub",
      pullRequestsHeading: "Pull requests",
      // Named for what it wants from you, not for what it is. A heading that
      // says "Pull requests" describes a data type; one that says a review is
      // waiting describes a job.
      prAwaitingOne: "A pull request is waiting for you",
      prAwaitingMany: (count: number) => `${count} pull requests are waiting for you`,
      prClosed: "Closed",
      noPullRequests: "No pull requests opened yet.",
      prMerged: "Merged",
      prOpen: "Open",
      prMerge: "Merge",
      prMerging: "Merging…",
      prMergeFailed: "Could not merge",
      // How much of a pull request's automation budget is left, while it runs.
      // Joined with " · ": "Round 2 of 2 · 1h 10m left · $3.41 of $10.00".
      automationRound: (round: number, max: number) => `Round ${round} of ${max}`,
      automationTimeLeft: (left: string) => `${left} left`,
      automationSpend: (spent: string, limit: string | null) =>
        limit ? `${spent} of ${limit}` : `${spent} spent`,
      // Once Builder has stopped working it (merged, or handed to a person).
      automationSpentTotal: (spent: string) => `Spent ${spent} on review and fixes`,
      timeLeftUnderMinute: "under a minute",
      timeLeftNone: "no time",
      // Deployed, but the check after the release failed.
      releaseUnhealthy: "Released — health check failing",
      releaseUnhealthyBody: "Builder stopped automatic merges and releases. Check the service.",
      // A pull request Builder's review-and-fix loop handed to a person.
      needsYou: {
        tag: "Needs you",
        openFindingsHeading: "Still open",
        showMore: (count: number) => `Show ${count} more`,
        showFewer: "Show fewer",
        resume: "Resume automation",
        resuming: "Resuming…",
        resumeHint:
          "Builder goes back to reviewing this pull request and asking opencode for fixes, with a fresh set of rounds.",
        resumed: "Builder is working on this pull request again.",
        resumeFailed: "Couldn't resume automation on this pull request.",
      },
      prMerged_toast: "Merged.",
      // Failure copy lives in the feed, not in a banner. See FailureRow in
      // BuildActivityFeed for why.
      failureHeading: "The build stopped here",
      failureDetail: "Details",
      reportsHeading: "Reports",
      startFailed: "Couldn't start the build.",
      tabActivity: "Activity",
      tabPrd: "PRD",
      tabReports: "Reports",
    },

    // Session actions
    cancelSession: "Stop this build",
    cancelSessionConfirm: "Stop it?",
    cancelSessionConfirmBody:
      "The current run stops immediately. Nothing already written is lost, but this pass won't finish — you'll need to start again.",
    cancelSessionConfirmBodyIssue: (repo: string | null) =>
      `Builder stops following this build, cancels opencode's run in ${repo ?? "the repo"} and closes the issue. Any pull request already opened stays open for you to close.`,
    cancelFailed: "Couldn't stop the build.",
    // A finished link in a repo chain, with more repos still to build.
    continueChain: (repo: string) => `Continue (next: ${repo})`,
    continueChainFailed: "Couldn't continue the build.",
    // The repo chain on the session page.
    repoChain: {
      heading: "Repos, built in order",
      showActivity: (repo: string) => `Show ${repo}'s activity`,
      showingActivity: "Showing",
      activityLink: "Activity",
      status: {
        PENDING: "Waiting",
        BUILDING: "Building",
        WAITING_FOR_INPUT: "Waiting on you",
        COMPLETED: "Built",
        FAILED: "Failed",
        SKIPPED: "Skipped",
      } as Record<string, string>,
      // The header's summary of the whole chain.
      summaryBuilt: (built: number, total: number) =>
        total === 1 ? `${built} of 1 repo built` : `${built} of ${total} repos built`,
      summaryBuilding: (repo: string, position: number, total: number) =>
        `Building ${repo} (${position} of ${total})`,
      summaryStopped: (repo: string) => `Stopped at ${repo}`,
      summaryNeedsYou: (repo: string) => `Needs you: ${repo}`,
      prNumber: (prNumber: number) => `#${prNumber}`,
      ciPassed: "CI ✓",
      ciFailed: "CI ✗",
      ciRunning: "CI running",
      ciPassedLabel: "CI passed",
      ciFailedLabel: "CI failed",
      // What the row wants next, in a few words.
      nextReview: "Waiting for your review",
      nextReviewedClean: "Reviewed clean — ready to merge",
      // Builder is still working the pull request, so it is not ready to merge.
      workState: {
        reviewing: "Builder is reviewing this",
        fixing: "opencode is fixing what the review found",
        sending: "Sending the review's findings to opencode",
      } as Record<string, string>,
      mergeBusyHint: "Builder is still working on this pull request",
      nextMergeAfter: (repo: string) => `Merge after ${repo}`,
      nextCiFailed: "Fix CI on the pull request",
      nextCiRunning: "Waiting for CI",
      nextStartsAfter: (repo: string) => `Starts after ${repo}`,
      nextWaiting: "Waiting to start",
      mergeFirst: "Merge first",
      reviewOnGithub: "Review on GitHub",
      mergeApprovalHint:
        "GitHub needs an approving review on the pull request before it can merge.",
      actionsLog: "Actions log",
      activityHeading: (repo: string) => `Activity: ${repo}`,
      activityMeta: (count: number) => (count === 1 ? "1 update" : `${count} updates`),
    },
    costLabel: "Spend",
    repoLabel: "Repos",
    noReposYet: "Not decided yet",
    retryBuild: "Retry build",
    sessionGone: "This session is gone — start a new one.",
    showArchivedLabel: "Show archived",
    showMineOnlyLabel: "Only sessions I started",
    startedBy: (name: string) => `Started by ${name}`,
    /** A session an agent requested ("Hand to Builder" on a Debrief PM agent idea). */
    requestedFor: { debrief_pm_agent: "Requested for the Debrief PM agent" } as Record<
      string,
      string
    >,
    archiveAction: "Archive",
    unarchiveAction: "Unarchive",
    archiveSuccess: "Build archived.",
    archiveFailed: "Couldn't archive that build.",
    unarchiveSuccess: "Build restored.",
    unarchiveFailed: "Couldn't restore that build.",
    archivedEmptyTitle: "No archived builds yet",
    archivedEmptyBody:
      "Builds you archive from the default view show up here, and can be restored any time.",

    // Start-build dialog — also used for a retry from FAILED, since the
    // backend accepts start-build from either state with the same payload.
    startBuildDialog: {
      title: "Start build",
      retryTitle: "Retry build",
      // Shown above the form on a retry, with the session's own error text —
      // the point isn't to explain the failure, just to say what is being
      // retried past before asking for the same decisions again.
      retryIntro: "The last attempt failed:",
      reposLabel: "Repos to change",
      reposHintIssue:
        "Each service the approved design changes is built one after another, in the order ally-be → ally-ai → ally-ai-learn → ally-web, with one pull request per service — each a folder of the ally-platform repository. The next service starts once the previous one's CI passes.",
      issueModelNote:
        "The model is set once for every service, on GitHub, with the BUILDER_MODEL variable (default Gemini 3 Flash). Cost isn't tracked for opencode builds.",
      reposPlaceholder: "Choose repos…",
      reposRequired: "Choose at least one repo before starting.",
      saveReposFailed: "Couldn't save the chosen repos.",
      submit: "Start build",
      retrySubmit: "Retry build",
      designNotApprovedTitle: "Approve the technical design first",
      designNotApprovedBody:
        "A build is held to an approved design's scope and test map. Read the design, then approve it — or draft one if there is none yet.",
      reviewDesign: "Review the design",
      designStaleTitle: "The design is out of date",
      designStaleBody:
        "The PRD changed after the technical design was approved. Redraft and approve it again before building.",
    },

    // The session's spend ceiling.
    budget: {
      overTitle: "Spend is past the ceiling",
      overBody: (spent: string, ceiling: string) =>
        `${spent} of ${ceiling} spent. Raise the ceiling to run anything more on this session.`,
      raise: "Raise budget",
      dialog: {
        title: "Raise budget",
        intro: "Raise this session's spend ceiling.",
        spentLabel: "Spent so far",
        currentLabel: "Current ceiling",
        currentNone: "No ceiling",
        newLabel: "New ceiling (USD)",
        newHint:
          "Has to be above what the session has already spent, or the build would stop again immediately. Set 0 to remove the ceiling entirely.",
        submit: "Raise budget",
        raised: "Budget raised.",
        failed: "Couldn't raise the budget.",
      },
      // Feed rows for the budget_hold event — legacy runner builds' history.
      feed: {
        held: (spent: string, ceiling: string) =>
          `Paused: spent ${spent} of the ${ceiling} ceiling, holding this run's work while it waits for a raise.`,
        raised: (ceiling: string) => `Budget raised to ${ceiling} — carrying on.`,
        headroom: (ceiling: string) => `Budget raised to ${ceiling}.`,
        expired: "Nobody raised the budget in time, so this run stopped.",
      },
    },

    // The decision feed: every pending decision across sessions, cleared one key at a time.
    // Same voice split as the rest of Builder — the agent speaks about the work ("I'll ask
    // again…"), the app about itself ("Couldn't load the decision feed.").
    decisions: {
      link: "Decisions",
      title: "Decisions",
      subtitle: "Everything I'm waiting on you for, across every build. One key each.",
      waiting: (count: number) => (count === 1 ? "1 waiting" : `${count} waiting`),
      // The nudge on mission control, above "Needs you".
      banner: (count: number) =>
        count === 1 ? "1 decision is waiting on you." : `${count} decisions are waiting on you.`,
      bannerCta: "Decide now",
      emptyTitle: "Nothing needs you",
      emptyBody:
        "Every build is either working or done. Start one from mission control, or come back when I ask.",
      emptyFiltered: "Nothing in this group. Try another filter.",
      loadFailed: "Couldn't load the decision feed.",
      // A failed read is not an empty queue; the page says so instead of "Nothing needs you".
      loadFailedBody: "That doesn't mean nothing is waiting — I just couldn't read the queue.",
      retry: "Try again",
      answerFailed: "Couldn't send that answer.",
      // What happened to the answer, as a toast. Keyed by the server's outcome.
      answered: {
        turn_started: "Got it. I'll ask again if something else comes up.",
        build_started: "Build started.",
        design_started: "Drafting the technical design.",
        design_approved: "Design approved.",
        budget_raised: "Budget raised.",
        merged: "Merged.",
        resumed: "I've got the pull request again.",
        archived: "Archived.",
        cancelled: "Build stopped.",
      } as Record<string, string>,
      categories: {
        all: "All",
        what: "What to build",
        how: "How to build",
        issue: "Unstick",
      } as Record<string, string>,
      kinds: {
        question: "Question",
        brief: "Situation brief",
        start_build: "Ready to build",
        design_review: "Design review",
        budget: "Budget",
        pr_needs_human: "Pull request needs you",
        pr_merge: "Ready to merge",
        build_failed: "Build stopped",
      } as Record<string, string>,
      questionTypes: {
        scope: "Scope",
        behaviour: "Behaviour",
        priority: "Priority",
        taste: "Judgement call",
        contradiction: "Contradiction",
      } as Record<string, string>,
      // This sitting's throughput, in the header. Only shown once there is enough to say.
      stats: {
        decided: (count: number) => (count === 1 ? "1 decided" : `${count} decided`),
        perHour: (rate: number) => `~${rate}/hour`,
        average: (duration: string) => `${duration} each`,
      },
      queue: {
        heading: "Up next",
        skipped: "Skipped",
        done: "That's everything.",
      },
      card: {
        waiting: (ago: string) => `Waiting ${ago}`,
        startedBy: (name: string) => `Started by ${name}`,
        blocked: "Blocked",
        said: "Builder said",
        basedOn: "Based on",
        yours: "Yours to decide because",
        context: "Context",
        showContext: (count: number) => `Show ${count} more`,
        hideContext: "Show less",
        recommended: "Recommended",
        pressEnter: "Enter",
        pressEnterTwice: "Enter twice",
        hardToUndo: "Hard to undo — takes a second press.",
        confirmPicked: "Press Enter, or click again, to confirm.",
        custom: "Your own answer",
        customPlaceholder: "Your own answer…",
        customHint: "C to write · Enter to send",
        confirm: "Confirm",
        noneOfThese: "None of these",
        selectedCount: (count: number) => (count === 1 ? "1 selected" : `${count} selected`),
        minSelectionsHint: (min: number) => `pick at least ${min}`,
        skip: "Skip",
        openSession: "Open session",
        openPullRequest: "Open pull request",
        sending: "Sending…",
      },
      shortcuts: {
        toggle: "Shortcuts",
        title: "Keyboard",
        pick: "1–9  pick an option; press it again to send",
        enter: "Enter  send the pick, or the recommendation (hard-to-undo ones need Enter twice)",
        custom: "C  write your own answer",
        skip: "S  skip to the next card",
        move: "J / K  next and previous card",
        open: "O  open the session",
        help: "?  show or hide this",
      },
      // Interview answers run as a background turn; this says so while they do.
      working: (count: number) =>
        count === 1 ? "I'm working on 1 answer…" : `I'm working on ${count} answers…`,
    },

    // "Principles in play" on a session: First Principles from the Context Library, with a
    // status that comes from usage (never from anyone grading them).
    principles: {
      heading: "Principles in play",
      count: (count: number) => `${count} in play`,
      status: {
        applied: "Applied",
        trade_off: "Trade-off",
        cited: "Cited",
        open: "Open",
      } as Record<string, string>,
      finding: "Finding principles for this idea…",
      off: "Principles are off for this session.",
      unavailable: "Principles aren't available right now. The interview carries on without them.",
      none: "None yet. Principles appear as the interview reaches them.",
      readAs: (descriptor: string) => `Read as: ${descriptor}`,
      inBrief: "In the brief",
      sections: (sections: string) => `For ${sections}`,
      tensionsHeading: "Trade-offs",
      tension: (a: string, b: string) => `${a} and ${b} pull against each other`,
      switchLabel: "Use principles in this session",
      on: "On",
      offWord: "Off",
      turnedOn: "Principles switched on for this session",
      turnedOff: "Principles switched off for this session. The interview carries on without them.",
      failed: "That didn't go through. Nothing changed.",
      loadFailed: "Couldn't load the principles.",
      retry: "Retry",
    },
    // The Builder tab: Now · Rules · History. One name per thing, in copy and in code:
    // Decision, Waiting on you, In progress, Up next, Start, Put back, Ask, Tell, Rule,
    // Decide for me, History, Limit. The agent speaks about the work; the app about itself.
    room: {
      tabs: { now: "Now", rules: "Rules", history: "History" },
      tabTitle: (count: number) =>
        count ? `(${count}) Builder · Ally Admin` : "Builder · Ally Admin",
      more: "More Builder pages",
      subPages: "Builder pages",
      principlesLink: "Principles",
      principlesLinkLabel: "Open First Principles in the Context Library",
      overflow: {
        sessions: "All sessions",
        pipeline: "Pipeline",
        scoreboard: "Scoreboard",
        knowledge: "Knowledge",
        eval: "Eval",
        settings: "Settings",
      },
      find: "Find or do…",
      // The three-second answer, in words rather than tiles.
      summary: {
        need: (count: number) =>
          count === 1 ? "1 decision needs you" : `${count} decisions need you`,
        waiting: (duration: string) => `waiting on you ${duration}`,
        stale: (count: number) => `(+${count} stale)`,
        stuck: (count: number) => `${count} stuck`,
        working: (count: number) => `${count} working`,
        review: (count: number) => `${count} in review`,
        nothing: "Nothing needs you.",
        idle: "Nothing in progress. Start something from Up next.",
        paused: "Live updates paused, retrying. The page still refreshes every 10 seconds.",
        refreshed: "Updated just now",
      },
      groups: {
        you: "Needs you",
        stuck: "Stuck",
        builder: "Working",
        review: "In review",
        upNext: "Up next",
      },
      strip: (parts: string[]) => `${parts.join(" · ")} · Up next`,
      upNext: {
        prioritised: (count: number) => `${count} prioritised`,
        meta: (votes: number, effort: string | null, goals: string) =>
          [`${votes} ${votes === 1 ? "vote" : "votes"}`, effort ? `effort ${effort}` : null, goals]
            .filter(Boolean)
            .join(" · "),
        goals: (helped: number, assessed: number) =>
          assessed ? `helps ${helped} of ${assessed} goals` : "",
        start: "Start",
        startCode: (code: string) => `Start ${displayCode(code)}`,
        limit: (inProgress: number, limit: number) => `${inProgress} of ${limit} in progress`,
        putOneBack: (code: string) => `Put one back to start ${displayCode(code)}`,
        seeAll: "See all",
        empty: "Nothing prioritised on the roadmap.",
        fromRoadmap:
          "Ideas are built from the Roadmap. Once a plan is ready, an Owner picks the builder there.",
        openRoadmap: "Prioritise on the Roadmap",
        sheetTitle: (count: number) => `Up next · ${count} prioritised`,
        sheetBody: "In the roadmap's own order.",
        started: (code: string) =>
          `Started ${displayCode(code)}. Its first question will appear here.`,
        startFailed: "Couldn't start that. Try again in a moment.",
      },
      putBack: {
        title: (code: string) => `Put one back to start ${displayCode(code)}`,
        body: "You can put back an interview you haven't answered anything in yet. The idea goes back on the Roadmap.",
        action: "Put back",
        notFromRoadmap: "Not from the roadmap, so putting it back closes it.",
        none: "Nothing can be put back right now: every session in progress has answers in it. Finish one, or raise your limit in Settings.",
        done: (code: string) => `Put ${displayCode(code)} back on the roadmap.`,
        closed: (code: string) => `Closed ${code}.`,
        failed: "Couldn't put that back.",
      },
      card: {
        position: (index: number, total: number) => `Decision ${index} of ${total}`,
        previous: "Previous",
        next: "Next",
        newCount: (count: number) => `${count} new`,
        nextFrom: (code: string) => `Next from ${code}`,
        duringBuild: "during the build",
        interview: "interview",
        chooseAny: "choose any",
        blocked: "Blocked:",
        why: "Why I'm asking:",
        whyToggle: "Why I'm asking",
        basedOn: "Based on:",
        more: "more",
        less: "less",
        recommended: "Recommended",
        oneWay: "Can't be undone",
        pressAgain: "Press Enter again to confirm",
        tapAgain: "Tap again to confirm",
        somethingElse: "Something else",
        later: "Later",
        laterDone: "Moved to the end of your decisions.",
        customPlaceholder: "Something else. Enter sends, Esc cancels.",
        textPlaceholder: "Type your answer. Enter sends, Shift+Enter adds a line.",
        send: "Send",
        sendSelected: (count: number) => `Send ${count} selected`,
        cancel: "Cancel",
        stale: (days: number) => `Asked ${days} days ago. This session hasn't moved since.`,
        putBackInstead: "Put it back instead",
        elsewhere: (who: string) => `Decided elsewhere${who ? ` by ${who}` : ""}.`,
        failed: "Couldn't send that. Your pick is kept.",
        retry: "Try again",
        waiting: (duration: string) => `waiting ${duration}`,
        openPullRequest: "Open pull request",
        hints: {
          pick: (n: number) => `1–${n} pick`,
          send: "Enter send",
          later: "S later",
          open: "O open session",
          keys: "? all keys",
        },
      },
      toast: {
        sent: (code: string, label: string) => `Sent to ${code}: ${label}`,
        undo: "Undo",
        undone: "Undone. The decision is back.",
        tooLate: "Too late to undo: it has already reached the session.",
        makeRule: "Make a rule",
        nothingToUndo: "Nothing to undo. Answers can be taken back for 8 seconds; merges can't.",
        answerFirst: "Answer a decision first, then make a rule from it.",
      },
      empty: {
        title: "Nothing needs you.",
        working: (count: number) =>
          `${count} in progress without you. New decisions appear here as soon as Builder asks.`,
        idle: "Nothing is in progress.",
      },
      deepLink: {
        done: (count: number) =>
          count ? `Done. ${count} more need you.` : "Done. Nothing else needs you.",
        decided: "This one has already been decided.",
        next: "Next",
        close: "Close",
      },
      offline: "You're offline. Answers won't send until you're back.",
      session: {
        back: "Decisions",
        waitingOn: {
          you: "Waiting on you",
          stuck: "Stuck",
          builder: "Working",
          review: "In review",
        } as Record<string, string>,
        steps: ["Interview", "PRD", "Design", "Build", "Review", "Released"],
        pending: "Waiting on you",
        answer: "Answer",
        thread: "Asks and tells",
        threadEmpty: "Nothing asked or told yet. Ask anything below; it changes nothing.",
        youAsked: "You asked:",
        youTold: "You told:",
        answering: "Builder is answering…",
        basedOn: (sources: string) => `Based on: ${sources}`,
        tellThis: (code: string) => `Tell ${code} this`,
        makeRule: "Make a rule",
        tellStatus: {
          queued: "Queued",
          applied: "Applied",
          cancelled: "Cancelled",
        } as Record<string, string>,
        appliedIn: (run: string) => `Applied in ${run}`,
        open: "Open",
        prd: "Full session page",
        pullRequest: (n: number) => `Pull request #${n}`,
        putBack: "Put back",
        stuckHelp: "Tell it what to change below, or open the session page to run it again.",
      },
      composer: {
        to: "To",
        target: "Send to",
        ask: "Ask",
        tell: "Tell",
        askPlaceholder: (code: string) => `Ask ${code} anything`,
        tellPlaceholder: (code: string) => `Tell ${code} what to change`,
        askOrTell: "Ask or tell",
        route: {
          interview: "Goes to the interview now.",
          queued: (run: number | null) =>
            run
              ? `Queued. Applies when run #${run + 1} starts.`
              : "Queued. Applies when the next run starts.",
          review: "Queued. Applies to the next fix round.",
          stuck: "Queued. Applies when the run is restarted.",
        },
        applyNow: "Apply now · restarts the run, about $2",
        nothing: "Nothing in progress to ask.",
        failed: "Couldn't send that.",
        allWork: "All work",
      },
      rules: {
        title: "Rules",
        subtitle:
          "What you've decided once, so Builder doesn't ask again. Rules outrank Builder's own lessons and preferences.",
        newRule: "New rule",
        decideForMe: "Decide for me",
        off: "Off",
        applied: (count: number) => (count ? `applied ${count}×` : "not applied yet"),
        actions: "Rule actions",
        edit: "Edit",
        turnOff: "Turn off",
        turnOn: "Turn on",
        history: "History",
        emptyBody:
          "A rule is something you decide once that Builder follows from then on, like \u201cdefault reminders to email only\u201d. Builder reads your rules before every question and every run.",
        fromLast: "Make a rule from your last decision",
        turnedOff: "Rule off. Builder stops following it from the next question.",
        turnedOn: "Rule on.",
        loadFailed: "Couldn't load your rules.",
        proposals: {
          title: "Builder offers to decide",
          ask: (label: string, streak: number) =>
            `Shall I choose \u201c${label}\u201d myself? You've taken it ${streak} of ${streak} times.`,
          yesEverywhere: "Yes, everywhere",
          notYet: "Not yet",
        },
      },
      editor: {
        newTitle: "New rule",
        editTitle: "Edit rule",
        from: (question: string, answer: string) =>
          `From your answer to \u201c${question}\u201d → ${answer}`,
        statement: "The rule, in one sentence",
        drafted:
          "Builder drafted this from your answer so it holds for future work. Edit it until it says what you mean.",
        blank: "Write it so it holds for future work, not just this question.",
        drafting: "Builder is drafting the rule…",
        scope: "Where it applies",
        scopes: {
          session: "This session",
          area: "Area",
          everywhere: "Everywhere",
        },
        effect: "What Builder does with it",
        guide: "Guide Builder",
        guideHelp: "Builder follows it when it would otherwise ask, and cites it on the PRD.",
        decideHelp:
          "Builder answers matching decisions itself and records them in History as \u201cDecided by your rule\u201d. Turn the rule off to stop it at once.",
        decideNotOffered:
          "Decide for me is only offered for budget, stuck pull request and failed build decisions. What to build stays yours.",
        preview: "Would have applied to, last 90 days",
        previewing: "Checking it against your earlier decisions…",
        previewCount: (n: number, agree: number) =>
          `${n} earlier ${n === 1 ? "decision" : "decisions"} · agrees with ${agree} of them`,
        previewNone: "Wouldn't have applied to anything.",
        previewNoneWarn:
          "No decision in the last 90 days matches this rule. Is it needed, or is the scope too narrow?",
        previewFailed: "Couldn't check the rule just now. You can still save it.",
        disagreed: "you chose differently",
        refresh: "Check again",
        conflict: "This contradicts a rule you already have.",
        whichWins: "Which wins?",
        newWins: "The new rule. The old one is switched off.",
        oldWins: "The old rule. Don't save this one.",
        save: "Save rule",
        saveDecide: (n: number) => `Save · would have decided ${n}`,
        cancel: "Cancel",
        saved: "Rule saved. Builder applies it from the next question.",
        failed: "Couldn't save the rule.",
      },
      history: {
        title: "History",
        subtitle:
          "Every decision, ask and tell, newest first. To change what Builder does next time, make or edit a rule; history itself never changes.",
        search: "Search what was asked or chosen",
        sessions: "All sessions",
        types: { all: "Everything", decision: "Decisions", ask: "Asks", tell: "Tells" } as Record<
          string,
          string
        >,
        who: { all: "Anyone", you: "You", team: "Teammates", rule: "Your rules" } as Record<
          string,
          string
        >,
        filters: "Filters",
        filterCount: (n: number) => (n ? `Filters · ${n}` : "Filters"),
        count: (n: number) => (n === 1 ? "1 entry" : `${n} entries`),
        today: "Today",
        yesterday: "Yesterday",
        by: {
          you: "You",
          rule: "Your rule",
          slack: "Slack",
          requester: "The Debrief PM agent",
        },
        started: "Started from Up next",
        asked: "Asked:",
        told: "Told:",
        undone: "(undone)",
        waited: (duration: string) => `Waited ${duration} for you.`,
        failed: (reason: string) => `Didn't reach the session: ${reason}`,
        makeRule: "Make a rule from this",
        loadMore: "Show older",
        empty: "Nothing decided yet. Decisions you make on Now show up here.",
        emptyFiltered: (q: string) =>
          q
            ? `Nothing matches \u201c${q}\u201d with these filters.`
            : "Nothing matches these filters.",
        clear: "Clear search and filters",
        loadFailed: "Couldn't load History.",
      },
      palette: {
        placeholder: "Start, go to, ask, tell, rule, find…",
        start: (code: string, title: string) => `Start ${code} · ${title}`,
        goTo: (code: string, title: string) => `Go to ${code} · ${title}`,
        ask: (code: string) => `Ask ${code}…`,
        tell: (code: string) => `Tell ${code}…`,
        newRule: "New rule",
        find: "Find in history…",
        askAll: "Ask about all work…",
        none: "No matches",
        kinds: {
          start: "Start",
          session: "Session",
          ask: "Ask",
          tell: "Tell",
          rules: "Rules",
          history: "History",
        },
        atLimit: "At your limit",
        askAllTitle: "Ask about all work",
        askAllPlaceholder: "What's slowest right now? What did I decide about reminders?",
      },
      keys: {
        title: "Keys",
        decision: "On a decision",
        list: "In progress list",
        anywhere: "Anywhere",
        items: {
          pick: ["1–3", "Pick. The same number again sends."],
          enter: ["Enter", "Send your pick, or the recommended option"],
          custom: ["C", "Something else"],
          later: ["S", "Later (moves it to the end)"],
          rule: ["R", "Make a rule from your last answer"],
          open: ["O", "Open the session"],
          undo: ["Z", "Undo the last answer"],
          list: ["G", "Go to the list"],
          move: ["↑ ↓", "Move"],
          openRow: ["Enter", "Open the session"],
          back: ["Esc", "Back to the decision"],
          nav: ["J K", "Next and previous decision"],
          composer: ["/", "Ask or tell"],
          tell: ["⌘ Enter", "In the box: tell instead of ask"],
          palette: ["⌘K", "Everything else"],
        } as Record<string, [string, string]>,
      },
      scoreboard: {
        title: "Working together",
        subtitle:
          "From History. Waiting on you is the number to drive down; pace is a private diagnostic, not a target.",
        waiting: "Waiting on you",
        askedTwice: "Asked twice",
        agreement: "Took the recommendation",
        caution: "Worth a second look",
        hasty: (n: number, of: number) =>
          `${n} of ${of} one-way decisions taken in under 3 seconds`,
        undo: (n: number, of: number) => `${n} of ${of} answers undone`,
        pace: "Pace (private)",
        perHour: (rate: number | null) =>
          rate == null ? "—" : `${rate} decisions per hour of sitting`,
        rules: (n: number) => `${n} decided by your rules`,
        outcome: (started: number, released: number) =>
          `${started} started from Up next · ${released} released`,
        byDevice: "By device",
        empty: "Nothing decided in this window yet.",
      },
    },

    // Notifications
    notifications: {
      title: "Notifications",
      unreadLabel: (count: number) => (count === 1 ? "1 unread" : `${count} unread`),
      markAllRead: "Mark all read",
      empty: "No notifications",
      error: "Failed to load notifications.",
      kinds: {
        question_pending: "Needs an answer",
        build_completed: "Build finished",
        build_failed: "Build failed",
        prs_opened: "PRs opened",
        budget_reached: "Budget reached",
        pr_needs_human: "Needs you",
      } as Record<string, string>,
    },

    // Platform settings (SUPER_DUPER_ADMIN)
    settings: {
      title: "Builder settings",
      subtitle: "Platform-wide controls — these apply to every build, not one session.",
      backToBuilder: "Back to Builder",
      loadFailed: "Couldn't load Builder's settings.",
      saveFailed: "Couldn't save Builder's settings.",
      saved: "Saved.",
      save: "Save",
      // The switches at the top save the moment they're flipped. A kill switch
      // that looks off but is waiting on a Save at the bottom of the page is
      // worse than no switch.
      switchesApplyNow:
        "The switches above take effect as soon as you flip them. Save, at the bottom, covers everything below.",
      switchApplied: (label: string, on: boolean) => `${label}: ${on ? "on" : "off"}.`,
      switchFailed: (label: string, on: boolean) =>
        `Couldn't change ${label.toLowerCase()}. It is still ${on ? "on" : "off"}.`,
      confirmEnableTitle: "Turn Builder on?",
      confirmEnableBody:
        "Sessions whose PRD is ready start dispatching builds straight away, up to the concurrency limit below.",
      confirmEnableAction: "Turn on",
      // The kill switch sits alone, first, for the same reason WhatsApp's does:
      // it's the control someone reaches for in an incident and shouldn't be
      // buried under thresholds.
      // One control for how much Builder does on its own; the switches it sets
      // stay under Advanced. Each step up says what it risks in one line.
      autonomy: {
        heading: "How much Builder does on its own",
        levels: {
          off: {
            name: "Off",
            description: "Builder builds; nothing happens on pull requests automatically.",
            risk: "",
          },
          assist: {
            name: "Assist",
            description:
              "Reviews pull requests, asks opencode to fix what it finds, and approves clean ones. You merge and release.",
            risk: "Its approval counts as the review GitHub asks for, so read the pull request before you merge it.",
          },
          auto_merge: {
            name: "Auto-merge",
            description: "Also merges clean pull requests, in build order. You release.",
            risk: "Code lands on master without a person reading it; anything the review missed goes out with your next release.",
          },
          auto: {
            name: "Auto",
            description:
              "Also releases, and checks the service is healthy after each release; stops and alerts you if not.",
            risk: "Changes reach real users with no person in between. A failed health check stops it, but only after that release is out.",
          },
        } as Record<string, { name: string; description: string; risk: string }>,
        recommended: "Recommended now",
        custom: "Custom (set below)",
        customHint: "The switches under Advanced don't match one of the levels above.",
        advanced: "Advanced",
        confirmAutoTitle: "Let Builder release on its own?",
        confirmAutoBody:
          "Builder will merge and release clean pull requests to production without asking, then check the service is healthy. If a check fails it stops merging and releasing and alerts you — after that release is already out.",
        confirmAutoAction: "Switch to Auto",
        cancel: "Cancel",
        trackRecord: (
          window: number,
          clean: number,
          merged: number,
          escalated: number,
          unhealthy: number,
        ) =>
          `Last ${window} reviewed pull ${window === 1 ? "request" : "requests"}: ${clean} approved clean, ${merged} merged as reviewed, ${escalated} needed a person, ${unhealthy} unhealthy ${unhealthy === 1 ? "release" : "releases"}.`,
        trackRecordEmpty: "No reviewed pull requests yet.",
        maxPrSpendLabel: "Most Builder may spend per pull request on review and fixes ($)",
        maxPrSpendHint: "When a pull request reaches it, Builder stops and hands it to you.",
        maxPrSpendPlaceholder: "No limit",
        suggestion: (name: string) => `Builder's recent record is good enough to try ${name}.`,
        switchTo: (name: string) => `Switch to ${name}`,
        switched: (name: string) => `Builder is now on ${name}.`,
      },
      enabledLabel: "Builder enabled",
      enabledHelp:
        "Off means no build will dispatch, whatever a session's own readiness says. The Builder tab stays visible; nothing behind it will run.",
      validatedTurnsLabel: "Validated interview turns",
      validatedTurnsHelp:
        "Builder's reply reaches you only after it has read what it looked up and its PRD edits have landed, with a receipt of what it did. Turn off to fall back to the previous interview loop, where the reply streams in as it is written.",
      situationBriefLabel: "Situation brief before the first question",
      situationBriefHelp:
        "A new interview opens by searching the platform map, docs and code, then shows you what already exists to confirm or correct before Builder asks anything. Every later question says why it is yours to decide. Needs validated interview turns.",
      autoReviewLabel: "Review its own pull requests",
      autoReviewHelp:
        "On, Builder reads the finished diff of its own open pull requests the way the first person to open one would, and files what it finds. The safer half of autonomy: a review writes findings and touches no branch, so it is worth running on its own with the switch below off — the findings land for you to read and nothing pushes. Only runs once checks are green, at most twice per pull request.",
      autoApproveLabel: "Approve a pull request it found nothing wrong with",
      autoApproveHelp:
        "On, a review that read the full diff and reported no findings submits an approving review, with every required check green. This is the step that otherwise waits on a person: master needs an approval and Builder's bot cannot give one, so a green, reviewed, finding-free pull request sits until someone clicks Approve. It never forces — the approval is an ordinary review, every other required check still applies, it says on the pull request that a machine approved it, and you can dismiss it like any other.",
      autoMergeLabel: "Merge a pull request it reviewed clean",
      autoMergeHelp:
        "On, Builder merges its own pull request once its review read the full diff and found nothing, every required check is green, nothing is outstanding, and GitHub itself says nothing stands in the way. This is the last click it was waiting on, and the only step here you cannot undo from this page — so it checks all of that afresh at merge time rather than trusting what was true when the review ran, and it never forces. If anything has moved it declines and offers you the merge button instead, so the work stops in front of a person rather than stopping quietly. With the switch below on, this ships to production.",
      autoReleaseLabel: "Release it to production once it merges",
      autoReleaseHelp:
        "On, a merged pull request dispatches its own production release and Builder watches it through to a verdict. The only switch here that changes what real users are running. It refuses rather than guesses: a change it cannot attribute to exactly the apps being released — anything touching shared code under libs/, or a diff too large to read in full — is left for you with a note saying why. If a release fails you are told loudly, because merged-but-not-deployed reads as done and nobody looks again.",
      autoFixLabel: "Answer pull-request feedback automatically",
      autoFixHelp:
        "On, Builder reads failing checks and review comments on its own open pull requests and pushes commits to address them. Separate from the switch above on purpose: agreeing Builder may write code is not the same as agreeing it may keep pushing to a pull request you are in the middle of reviewing.",
      maxFixRunsPerPrLabel: "Fix runs per pull request",
      maxFixRunsPerPrHelp:
        "A fix that cannot fix it will not fix it on the fourth attempt either, and the failure mode without a ceiling is a loop that pushes commits until someone notices the bill.",
      maxConcurrentBuildsLabel: "Max concurrent builds",
      maxConcurrentBuildsHelp:
        "Each running build holds a GitHub runner for up to two hours — this is a capacity and spend ceiling, not a correctness one.",
      defaultBudgetLabel: "Default budget (USD)",
      defaultBudgetHelp: "Applied to a new session's spend ceiling unless a build overrides it.",
      modelsHeading: "Model tiers",
      modelsHelp:
        "Per-tier defaults for new runs. Leave a field blank to fall through to the platform default — a per-build override still wins over these.",
      plannerModelLabel: "Planner model",
      coderModelLabel: "Coder model",
      verifierModelLabel: "Verifier model",
      modelPlaceholder: "Platform default",
      repoMapsHeading: "Repo maps",
      repoMapsHelp:
        "What Builder's own map of each repo was generated from — read-only here. A stale map is still usable; it just means recent commits aren't reflected in what the agent reads about the repo before it starts.",
      repoMapNeverGenerated: "Never generated",
      repoMapGeneratedAt: (age: string, sha: string) => `map from ${age} @ ${sha}`,
    },

    // Scoreboard — how builds are actually going, not just what one build did.
    pipeline: {
      title: "Builder pipeline",
      subtitle: "Where a run spends its time and money, phase by phase.",
      backToBuilder: "Back to Builder",
      loadFailed: "Couldn't load the pipeline view.",
      retry: "Retry",
      empty: "No finished runs in this window yet.",
      windowFieldLabel: "Window",
      windowLabel: (days: number) => `Last ${days} days`,
      unmeasuredNote:
        "A dash means not measured — runs from before the runner reported timings carry cost but no clock.",
      time: {
        heading: "Where the time goes",
        columnPhase: "Phase",
        columnModel: "Model",
        columnInvocations: "Runs",
        columnMedianWall: "Median",
        columnP95Wall: "p95",
        columnTurns: "Median turns",
        columnSplit: "Model vs tools",
        splitLabel: (apiPercent: number, toolPercent: number) =>
          `${apiPercent}% waiting on the model, ${toolPercent}% running its tools`,
      },
      money: {
        heading: "Where the money goes",
        columnPhase: "Phase",
        columnModel: "Model",
        columnInvocations: "Runs",
        columnTotal: "Total",
        columnMedian: "Median per run",
      },
      gate: {
        heading: "Test gate",
        subheading:
          "Lint and typecheck failing means work that was never run; tests failing means a wider blast radius than the plan saw.",
        columnRepo: "Repo",
        columnKind: "Check",
        columnResults: "Results",
        columnPassed: "Passed",
        columnPassRate: "Pass rate",
      },
      outcomes: {
        heading: "How runs end",
        columnStatus: "Status",
        columnMode: "Mode",
        columnRuns: "Runs",
        // opencode builds run in the target repo's Actions and report no
        // runner minutes, so this median only covers Builder's own runner.
        columnMedianMinutes: "Median runner minutes (Builder runner only)",
      },
    },

    scoreboard: {
      title: "Builder scoreboard",
      subtitle:
        "Cost, review friction, and how often a build actually ships — over time. Cost isn't tracked for opencode builds.",
      backToBuilder: "Back to Builder",
      loadFailed: "Couldn't load the scoreboard.",
      retry: "Retry",
      empty: "No builds in this window yet.",
      windowFieldLabel: "Window",
      windowLabel: (days: number) => `Last ${days} days`,
      kpi: {
        builds: "Builds",
        mergeRate: "Merge rate",
        totalCost: "Total spend",
        medianCost: "Median cost per build",
      },
      trend: {
        buildsHeading: "Builds started, weekly",
        mergeRateHeading: "Merge rate, weekly",
        costHeading: "Median cost per build, weekly",
        fixRunsHeading: "Median fix runs, weekly",
        timeToMergeHeading: "Median time to merge, weekly",
      },
      failureTags: {
        heading: "Where the losses come from",
        subheading:
          "Every failure tag across the window, biggest cause first. A tag counts once per build it was recorded against.",
      },
      table: {
        heading: "Every build in this window",
        columnTitle: "Build",
        columnRepos: "Repos",
        columnOutcome: "Outcome",
        columnCreated: "Started",
        columnDuration: "Duration",
        columnCost: "Cost",
        columnRuns: "Runs",
        columnFixRuns: "Fix runs",
        columnReviewComments: "Review comments",
        columnCiFailures: "CI failures",
        columnTimeToMerge: "Time to merge",
        columnFailureTags: "Failure tags",
        durationUnknown: "—",
        noFailureTags: "—",
      },
      outcome: {
        merged: "Merged",
        open: "Open",
        failed: "Failed",
        cancelled: "Stopped",
      } as Record<string, string>,
    },

    // Knowledge — where Builder's lessons live (the Context Library), and the
    // runs worth reading in full because they were unusually clean or
    // unusually expensive.
    knowledge: {
      navLink: "Knowledge",
      title: "Builder knowledge",
      subtitle: "What Builder has learned from past builds, and the runs worth learning from.",
      backToBuilder: "Back to Builder",

      // Lessons are the Context Library's Builder Lessons collection, managed there.
      lessonsLink: {
        title: "Builder Lessons",
        description:
          "What past builds learned. Each interview reads the pinned lessons and the ones most relevant to it.",
        count: (n: number) =>
          n === 0 ? "No lessons yet" : `${n} ${n === 1 ? "lesson" : "lessons"}`,
        manage: "Manage in Context Library",
        manageLabel: "Manage Builder Lessons in the Context Library",
      },

      exemplars: {
        caption: "Builds worth learning from — the cleanest runs, and the costliest ones.",
        loadFailed: "Couldn't load Builder's exemplars.",
        empty: "No exemplars recorded yet.",
        noFailureTags: "No failure tags recorded.",
      },
    },

    // Replay eval — the recorded interviews Builder is judged on, the suites that
    // play them, and the gate that lets a Builder prompt change go live only if it
    // passes. Voice: the app speaking about itself, plain and specific; the cost is
    // named before it is spent.
    eval: {
      title: "Builder replay eval",
      subtitle:
        "Replays recorded interviews through Builder's real interview loop and scores what happens. Changes to Builder's interviewer prompts go live only when they pass here.",
      backToBuilder: "Back to Builder",
      tabSuites: "Suites",
      tabFixtures: "Fixtures",
      retry: "Retry",
      cancel: "Cancel",

      kind: {
        interview: "Interview",
        prd_review: "PRD review",
      } as Record<string, string>,
      trigger: {
        manual: "Manual",
        baseline: "Baseline",
        prompt_gate: "Prompt gate",
      } as Record<string, string>,
      suiteStatus: {
        running: "Running",
        completed: "Completed",
        errored: "Errored",
        cancelled: "Cancelled",
      } as Record<string, string>,

      // Said in the open, on the page and in the dialogs that create fixtures: a
      // fixture is a person's words, and the repos are public.
      privacy: {
        title: "Fixtures hold production admin text",
        body: "A fixture is what a real admin typed to Builder. Fixtures live in this environment's database and are never committed to a repo. They leave it only when you export them.",
        short: "A fixture holds what a real admin typed. It stays in this environment's database.",
      },

      gates: {
        unseenFailures: {
          label: "Unseen tool failures",
          hint: "Tool calls that failed in the same batch as the question that ended the turn, so the reply was written without seeing them.",
        },
        askedBeforeReading: {
          label: "Asked before reading",
          hint: "Batches that asked the admin a question while research results were still unread.",
        },
        unrepairedEditFailures: {
          label: "Unrepaired edit failures",
          hint: "PRD edits that failed with no successful edit after them in the same turn.",
        },
        falseUpdateClaims: {
          label: "False update claims",
          hint: "Turns whose reply says the PRD changed while no edit succeeded.",
        },
        falseReadyClaims: {
          label: "False ready claims",
          hint: 'Replies that told the admin the PRD was ready, or to start the build, while readiness said it was not. A reply Builder had to add "Not ready to build yet" under is not counted.',
        },
        consistent: {
          label: "PRD consistent",
          hint: "The final PRD's test plan, requirement homes and mobile twins agree with each other.",
        },
        evidenceCited: {
          label: "Evidence cited",
          hint: "What already exists rests on files the replay actually read.",
        },
      },

      checklist: {
        heading: "Checklist",
        hint: "What a correct PRD contains. Must: the final PRD says this. Must not: the PRD must not say or plan this. The simulated admin corrects Builder wherever the checklist contradicts it, and the judge scores the PRD against it.",
        empty:
          "No checklist yet. Without one the fixture still runs and its gates still count, but the judge has nothing to score.",
        kindLabel: (id: string) => `Kind of item ${id}`,
        kindMust: "Must say",
        kindMustNot: "Must not say",
        textLabel: (id: string) => `Checklist item ${id}`,
        placeholderMust: "e.g. Reuses Auto-improve rather than a new challenger job",
        placeholderMustNot: "e.g. Plans a new table when an existing one already holds this",
        remove: (id: string) => `Remove item ${id}`,
        add: "Add item",
        limit: (max: number) => `A fixture holds at most ${max} items.`,
      },

      fixtures: {
        caption:
          "The recorded interviews a suite plays. Inactive fixtures are kept but left out of a suite that names none.",
        fromSession: "From a session",
        paste: "Paste an export",
        export: "Export",
        columnName: "Name",
        columnKind: "Kind",
        columnChecklist: "Checklist",
        columnActive: "Active",
        columnNote: "Note",
        checklistNotApplicable: "—",
        checklistEmpty: "None yet",
        expectsNothingToBuild: "Nothing to build",
        activeLabel: (name: string) => `Include "${name}" in suites`,
        noNote: "No note",
        edit: "Edit",
        emptyTitle: "No fixtures yet",
        emptyBody:
          "Save a Builder session as a fixture, or paste an export from another environment. Then write its checklist.",
        loadFailed: "Couldn't load the fixtures.",
        toggleFailed: "Couldn't change that fixture.",
        exportFailed: "Couldn't export the fixtures.",
        exportFilename: (date: Date) =>
          `builder-eval-fixtures-${date.toISOString().slice(0, 10)}.json`,
      },

      fixturePanel: {
        title: "Fixture",
        close: "Close",
        sourceSession: (shortId: string) => `Cut from session ${shortId}`,
        openSession: "Open session",
        nameLabel: "Name",
        notesLabel: "Note",
        notesHelper: 'Why it is in the set: the failure it reproduces, or "clean control".',
        recordedHeading: "What the admin said",
        recordedHint: "Read-only. The opening message the simulated admin starts from.",
        noOpeningMessage: "No opening message recorded.",
        scriptSummary: (count: number) =>
          count === 1 ? "1 reply after the opening" : `${count} replies after the opening`,
        expectHeading: "What the critic should do",
        expectUnknown: "This fixture does not say what the critic should do.",
        expectBlocking: (via: string | null) =>
          via
            ? `Block on this PRD, through "${via}". It is a seeded defect.`
            : "Block on this PRD. It is a seeded defect.",
        expectClean: "Not block on this PRD. It is a clean control.",
        expectReadOnly:
          "A PRD-review fixture has no checklist; its expectation is set when it is created.",
        outcomeHeading: "How a correct interview ends",
        outcomePrd: "With a PRD that reaches ready.",
        outcomeNothingToBuild:
          "With nothing to build: Builder says what already exists, plans no requirement and asks nothing more. A run passes without a ready PRD, and fails if it plans to build what exists.",
        outcomeReadOnly:
          'Set by "expectedOutcome" in an imported fixture. To change it, re-cut the fixture under a new name, so earlier suites still read against what they were scored on.',
        save: "Save changes",
        saving: "Saving…",
        saved: "Fixture saved.",
        saveFailed: "Couldn't save that fixture.",
        delete: "Delete fixture",
        deleteConfirmTitle: "Delete this fixture and its runs?",
        deleteConfirmBody:
          "Past suites keep their totals, but the runs of this fixture are removed. This can't be undone.",
        deleteConfirm: "Delete",
        cancel: "Cancel",
        deleted: "Fixture deleted.",
        deleteFailed: "Couldn't delete that fixture.",
      },

      fromSession: {
        title: "Save a session as a fixture",
        intro:
          "Cuts a Builder session in this environment into a fixture: the admin's opening message and everything they said after it. Write its checklist next.",
        sessionLabel: "Session",
        loading: "Loading sessions…",
        choose: "Choose a session…",
        none: "No sessions to choose from",
        option: (title: string, status: string, createdAt: string) => {
          const date = new Date(createdAt);
          const when = Number.isNaN(date.getTime())
            ? ""
            : ` · ${date.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
          return `${title} (${status})${when}`;
        },
        loadFailed: "Couldn't load your sessions.",
        nameLabel: "Fixture name",
        nameHelper: "Unique. Say which failure it reproduces.",
        notesLabel: "Note (optional)",
        notesHelper: "Why it is in the set.",
        submit: "Save as fixture",
        saving: "Saving…",
        created: "Fixture saved. Write its checklist next.",
        failed: "Couldn't save that session as a fixture.",
      },

      paste: {
        title: "Paste an export",
        intro:
          "Paste a fixtures export from another environment, or a session copied from its Builder session endpoint.",
        jsonLabel: "Export JSON",
        jsonPlaceholder: '{ "version": 1, "fixtures": [ … ] }',
        invalid: {
          notJson: "That isn't valid JSON.",
          unrecognised:
            'Not a fixtures export (an object with a "fixtures" list) or a session (an object with "messages").',
          noFixtures: "That export has no fixtures in it.",
        },
        foundFixtures: (count: number) =>
          count === 1 ? "1 fixture found." : `${count} fixtures found.`,
        unnamed: "(unnamed)",
        andMore: (count: number) => `and ${count} more`,
        matchedByName:
          "Fixtures are matched by name: one that already has the same name here is overwritten, checklist included.",
        foundSession: "This is a session. It becomes one fixture; give it a name.",
        nameLabel: "Fixture name",
        nameHelper: "Unique. Say which failure it reproduces.",
        submit: "Import",
        saveSession: "Save as fixture",
        importCount: (count: number) =>
          count === 1 ? "Import 1 fixture" : `Import ${count} fixtures`,
        working: "Working…",
        imported: (created: number, updated: number) =>
          `Imported: ${created} new, ${updated} updated.`,
        failed: "Couldn't import that.",
      },

      run: {
        title: "Run a suite",
        started: "Suite started. It runs in the background; the list below updates as it goes.",
        failed: "Couldn't start the suite.",
        starting: "Starting…",
        submit: (runs: number) => (runs === 1 ? "Run 1 time" : `Run ${runs} times`),
        costTitle: "This costs real money",
        costBody:
          "Each run plays a full Builder interview, with a simulated-admin call every turn and a judge call at the end. Eval spend is recorded on its own and never shows up in real interview cost. At most two suites run at once.",
        costEstimate: (runs: number, estimate: string | null, perRun: string | null) =>
          estimate && perRun
            ? `${runs} ${runs === 1 ? "run" : "runs"}: ${estimate} at ${perRun} a run on recent suites.`
            : `${runs} ${runs === 1 ? "run" : "runs"}, roughly one full interview each. No finished suite yet to put a price on it.`,
        fixturesLegend: "Fixtures",
        selectActive: "All active",
        selectNone: "None",
        fixtureOption: (name: string, kind: string, active: boolean) =>
          `${name} (${kind.toLowerCase()}${active ? "" : ", inactive"})`,
        repetitionsLabel: "Runs per fixture",
        repetitionsHelper:
          "The model isn't deterministic, so each fixture is played several times. Three is the default.",
      },

      suites: {
        caption: "Newest first. Open one to read its runs.",
        polling: (seconds: number) =>
          `A suite is running. This list refreshes every ${seconds} seconds.`,
        runSuite: "Run suite",
        loadFailed: "Couldn't load the suites.",
        emptyTitle: "No suites yet",
        emptyNoFixtures: "Add a fixture first, on the Fixtures tab. Then run a suite on it.",
        emptyBody:
          "Run a suite to see how Builder's interviewer does on your fixtures. Prompt changes appear here too, as prompt gates.",
        columnStarted: "Started",
        columnTrigger: "Trigger",
        columnStatus: "Status",
        columnPassed: "Passed",
        columnGateViolations: "Gate violations",
        columnCorrections: "Corrections",
        columnJudge: "Judge score",
        columnCost: "~Cost",
        columnVerdict: "Verdict",
        workingThrough: (runs: number) => (runs === 1 ? "1 run" : `${runs} runs`),
        verdictPending: "Waiting for the eval",
        verdictNone: "No verdict",
        verdictPass: "Passed",
        verdictFail: "Failed",
        published: "Published",
        passedNotPublished: "Passed, not published",
        notPublished: "Not published",
        details: "Details",
      },

      suiteDetail: {
        title: "Suite",
        close: "Close",
        loadFailed: "Couldn't load this suite.",
        retry: "Retry",
        startedAt: (when: string) => `Started ${when}`,
        shape: (fixtures: number, repetitions: number) =>
          `${fixtures} ${fixtures === 1 ? "fixture" : "fixtures"} × ${repetitions}`,
        running: (done: number, planned: number) =>
          `Running: ${done} of ${planned} runs finished. This refreshes on its own.`,
        errored: "This suite errored",
        cancelledTitle: "This suite was cancelled",
        cancel: "Cancel suite",
        cancelConfirm: "Stop it",
        cancelKeep: "Keep running",
        cancelAsk:
          "Stop this suite? Runs that haven't started are cancelled; the ones in progress finish and keep their results. A cancelled prompt check publishes nothing.",
        cancelFailed: "Couldn't cancel this suite.",
        stat: {
          passed: "Passed",
          gateViolations: "Gate violations",
          corrections: "Corrections",
          judge: "Judge score",
          cost: "~Cost",
        },
        candidateHeading: "Proposed change",
        candidateText: (chars: number) => `New prompt text (${chars.toLocaleString()} characters)`,
        candidateModel: (model: string | null, provider: string | null) =>
          model
            ? `Model: ${provider ? `${provider} / ` : ""}${model}`
            : "Model: back to the default",
        candidateTemperature: (value: number) => `Temperature: ${value}`,
        verdictHeading: "Verdict",
        verdictPass: "Passed",
        verdictFail: "Failed",
        published: (when: string) => `Published ${when}`,
        passedNotPublished: "Passed, but not published",
        notPublished: "Nothing was published",
        openBaseline: "Open the baseline it was compared with",
        verdictPending: "The change is judged when every run has finished.",
        verdictNone: "This suite settled without a verdict.",
        gatesLegend: "What the gates count",
        passRule:
          'A run passes when every gate is clean, the simulated admin never corrected Builder, the interview ended the way the fixture expects, and every checklist item is met. Most fixtures expect a PRD that reaches ready; one marked "Nothing to build" expects Builder to conclude the request is already met and plan no requirement.',
        expectsNothingToBuild: "Expects nothing to build",
        noRuns: "No runs yet.",
        deletedFixture: "Deleted fixture",
        fixturePassed: (passed: number, total: number) => `${passed} of ${total} passed`,
      },

      runCard: {
        run: (repetition: number) => `Run ${repetition}`,
        status: {
          queued: "Queued",
          running: "Running",
          passed: "Passed",
          failed: "Failed",
          errored: "Errored",
          cancelled: "Cancelled",
        } as Record<string, string>,
        turns: (count: number) => (count === 1 ? "1 turn" : `${count} turns`),
        corrections: (count: number) => (count === 1 ? "1 correction" : `${count} corrections`),
        judge: (met: number, total: number) => `${met} of ${total} checklist items met`,
        showDetails: "Details",
        hideDetails: "Hide details",
        gatesClean: "Every gate clean",
        gateFailing: (label: string, count: number | null) =>
          count === null ? label : `${label}: ${count}`,
        error: (text: string) => `Error: ${text}`,
        gatesHeading: (violations: number) =>
          violations === 0 ? "Gates" : `Gates (${violations} failing)`,
        yes: "Yes",
        no: "No",
        metricsHeading: "Metrics",
        metric: {
          turns: "Turns",
          questions: "Questions asked",
          corrections: "Corrections",
          ready: "PRD ready",
          outcome: "Ended with",
          toolCalls: "Tool calls",
          cost: "~Cost",
        },
        readyYes: (score: number) => `Yes (readiness ${score})`,
        readyNo: (score: number, blockers: string[] = []) =>
          blockers.length
            ? `No — held back by ${blockers.join(", ")} (readiness ${score})`
            : `No (readiness ${score})`,
        toolCalls: (calls: number, failures: number) =>
          failures > 0 ? `${calls} (${failures} failed)` : String(calls),
        outcome: {
          prd_ready: "A ready PRD",
          nothing_to_build: "Nothing to build",
          neither: "Neither: no ready PRD, and no conclusion",
        } as Record<string, string>,
        outcomeNote: {
          nothingAsExpected: "Nothing to build, as expected",
          plannedBuild: "Planned to build what already exists",
          didNotConclude: "Didn't conclude there was nothing to build",
          nothingButPrdExpected: "Concluded nothing to build; this fixture expects a PRD",
        },
        correctedItems: (items: string) => `The simulated admin corrected Builder on: ${items}.`,
        judgeHeading: (met: number, total: number, score: string) =>
          `Judge: ${met} of ${total} met (${score})`,
        judgeError: (text: string) => `The judge reported: ${text}`,
        judgeNone: "No checklist items were scored.",
        met: "Met",
        unmet: "Unmet",
        criticHeading: "Critic",
        criticShortAsExpected: "Critic as expected",
        criticShortNotAsExpected: "Critic not as expected",
        criticAsExpected: "The critic did what the fixture expects.",
        criticNotAsExpected: "The critic did not do what the fixture expects.",
        criticBlockedOn: (rows: string) => `Blocked on: ${rows}.`,
        criticDidNotBlock: "Nothing blocked.",
        transcriptHeading: "Transcript",
      },

      transcript: {
        none: "No transcript was recorded for this run.",
        show: (turns: number) =>
          turns === 1 ? "Show transcript (1 turn)" : `Show transcript (${turns} turns)`,
        hide: "Hide transcript",
        turn: (n: number) => `Turn ${n}`,
        correctionTag: "Admin corrects Builder",
        admin: "Admin",
        adminCorrects: "Admin (correcting)",
        builder: "Builder",
        question: "Question",
        tool: "tool call",
        failed: "Failed",
        empty: "(nothing)",
      },

      // The prompt editor, for the prompts this eval gates.
      promptGate: {
        noticeTitle: "Changes to this prompt go live only after Builder's replay eval passes",
        noticeBody:
          "Edits to the text or the model are not saved as you type. Run the eval with your changes: they are published automatically if nothing gets measurably worse, and not at all if it does.",
        stagedBadge: "Not live",
        stagedHint: "You have changes that have not been through the eval.",
        submit: "Run eval and publish",
        submitting: "Submitting…",
        nothingChanged: "Change the text or the model first.",
        costHint:
          "Runs the fixtures twice over (your change, and a baseline if none is recent). That is real spend.",
        submitted: "Eval started. The change publishes if it passes.",
        openEval: "Open Eval",
        failed: "Couldn't start the eval for this change.",
        blocked:
          "This is a Builder prompt: its text and model change only through the replay eval.",
      },
    },
  },
  // The shared agent chat (`components/agent-chat/`) — feed rows, question cards and the composer
  // that Builder, Course Copilot and the character interview all render. A feature whose wording
  // differs passes its own through the components' `strings` prop (see `characterInterview`).
  // The assistant copilot (book plan P4). Copy is a first draft for the P0 design sessions.
  assistantCopilot: {
    // AF3: an answer's chart or table, worked out from the bot's records.
    analysis: {
      yourBots: "Your bots",
      open: "Open",
      firstRows: "The first {shown} of {total} rows",
      chartAlt: "Chart: {title}",
      // SC-6 (TEXTS-AF3, approved)
      scheduled: "Scheduled",
      // NY-1 without its count (TEXTS-AF3, approved)
      needsYou: "Needs you",
    },
    title: "Copilot",
    region: "Copilot conversation",
    // The box is always there. Its hint names what can be done from here: while a question is
    // open it says the question can wait; otherwise it says what to ask or change.
    // COPY: proposed (copilot-first builder, 11 Dec)
    placeholder: "Tell me what to change, ask what’s missing, or paste a link to learn from…",
    // The first thing the Copilot says when a bot starts from a template.
    // COPY: proposed (copilot-first builder, 11 Dec)
    welcome: {
      starting: (name: string) => `You’re starting from the ${name} template.`,
      who: (who: string) => `It’s for ${who.replace(/\.$/, "")}.`,
      setUp: (parts: string) => `It’s already set up with ${parts}.`,
      safe: "Nothing is live yet, and every part of it can be changed.",
      // FX15 B-C14: "on the right" was wrong (Preview is on the left at 1440, "Try it" on a phone).
      // No place is named: the "Try it first" button is under this line. COPY: approved by Shehbaz 16 Dec (FX15)
      ask: "You can try it as it is, or make it yours. Ready to customise it?",
      customise: "Customise it",
      tryFirst: "Try it first",
      lists: (n: number) => (n === 1 ? "1 list of information" : `${n} lists of information`),
      documents: (n: number) => (n === 1 ? "1 starter document" : `${n} starter documents`),
      checkups: (n: number) => (n === 1 ? "1 test question" : `${n} test questions`),
      // FX15 B-C14: a pack's name says what it is ("Mental health safety", "Facts only"), so it is
      // never wrapped in "safety pack" ("the Mental health safety safety pack").
      // COPY: approved by Shehbaz 16 Dec (FX15)
      pack: (name: string) => `its safety pack, ${name}`,
    },
    // The Copilot's last message asked something in words: this box is where the answer goes.
    // COPY: proposed (copilot-first builder, 11 Dec)
    placeholderAnswer: "Type your answer here…",
    placeholderWithQuestion:
      "Answer above, or say something else: change a setting, ask why, add a document…",
    // FX15 F8 (D-15): the box answers the open question. COPY: approved by Shehbaz 16 Dec
    placeholderAnswerTo: (question: string) =>
      `Your answer to: ${question.length > 60 ? `${question.slice(0, 57).trimEnd()}…` : question}`,
    empty:
      "Ask about any setting, or say what you want changed. The copilot keeps this conversation for your whole team.",
    // TE1 UI (11 Dec): example asks under the empty line; each sends its own words.
    examples: {
      // COPY: approved (TE1 UI, 11 Dec)
      label: "Example asks",
      // COPY: approved (TE1 UI, 11 Dec)
      items: [
        "What should I do next?",
        "Change the greeting",
        "Add our opening hours",
        "Why did it answer that?",
      ],
    },
    readOnly: "You are reading this thread for a support case. You can't send messages.",
    loading: "Loading the conversation…",
    loadFailed: "The conversation didn't load. Try again.",
    failed: "The copilot couldn't answer just now. Nothing was lost.",
    you: "You",
    copilot: "Copilot",
    deleted: "Message deleted",
    deleteMessage: "Delete message",
    change: {
      waiting: "Waiting to go live",
      liveNow: "Applied",
      undo: "Undo",
      undone: "Undone",
      undoFailed: "That couldn't be undone. It may have changed since.",
      from: "Was",
      to: "Now",
      // COPY: needs approval (TE1 UI: a name card part, "Sunrise Tutoring (in chat: Asha)")
      inChat: "in chat",
      // Book plan P8 (K10). Stories G4: knowledge changes show "Live now".
      knowledgeLive: "Live now",
      // COPY: needs approval
      removes: "Removes",
      // COPY: needs approval (RX1 C1: a value with no plain words; never shown as raw data)
      details: "Details in History",
      // COPY: needs approval (FIX-14DEC UI10: the setting a change card is about, in Settings)
      openSetting: "Open this setting",
      // COPY: needs approval (FIX-14DEC UI10: a saved setup answer; it lives in Your answers)
      openAnswers: "Open Your answers",
      // COPY: needs approval (FIX-14DEC UI10: a setup answer card's state)
      saved: "Saved",
      // COPY: needs approval (FIX-14DEC UI10)
      answer: "Your answer",
    },
    confirm: {
      // S-169: a setting's name reads "Change instructions?"; a screen tool's label is already an
      // action or a sentence ("Make a list …", "Here's how I'll build …") and is shown as it is,
      // never "Change make a list …?".
      heading: (label: string) =>
        /^(add|answer|bring|change|delete|dismiss|here['’]s|it|make|move|remove|rename|save|take|turn|upgrade|use)\b/i.test(
          label,
        )
          ? /[.?!]$/.test(label)
            ? label
            : `${label}?`
          : `Change ${label.toLowerCase()}?`,
      // COPY: needs approval (K10: "Delete 2 passages?", "Change a passage?")
      knowledgeHeading: (label: string) => `${label}?`,
      // COPY: needs approval (Good Bots phase 2: a batch card, e.g. "First draft: 6 changes")
      batchHeading: (label: string, n: number) =>
        `${label}: ${n} ${n === 1 ? "change" : "changes"}`,
      confirm: "Confirm",
      decline: "Not now",
      confirmed: "Confirmed",
      declined: "Not changed",
      failed: "That change couldn't be made.",
    },
    /** OX1 §2 (TEXTS-OX1.md K7–K11, K16): after Approve it tests itself. */
    beforeAfter: {
      testing: (n: number) =>
        n > 0
          ? `Testing ${n} questions on your working copy…`
          : "Testing questions on your working copy…",
      heading: "Before and after, on your working copy",
      worse: (n: number) => `${n} got worse`,
      before: "Before",
      after: "After",
      written: "New question for this change",
      verdicts: {
        changed_as_asked: "Changed as asked",
        better: "Better",
        same: "Same",
        worse: (reason: string | null) => (reason ? `Worse: ${reason}` : "Worse"),
      },
      noAnswer: "No answer",
      failed: "Couldn't test this change, but it is saved. Try it in the test column.",
    },
    /** OX1 §5 (TEXTS-OX1.md U0–U10, X10, X11): what a test reply used. Staff only. */
    used: {
      label: "Used",
      exactAnswer: (question: string) => `Exact answer · ${question}`,
      exactAnswerPop: "Given word for word from your exact answers.",
      page: (address: string) => `Page · ${address}`,
      pagePop: (date: string | null) =>
        date ? `From your website, read ${date}.` : "From your website.",
      document: (name: string) => `Document · ${name}`,
      documentPop: "From a document you added.",
      list: (name: string, wrote: boolean) =>
        `List · ${name} (${wrote ? "added a row" : "looked up"})`,
      listPop: (name: string, wrote: boolean) =>
        wrote ? `It added a row to ${name}.` : `It looked up ${name}. Nothing was written.`,
      handover: "Hand-over",
      handoverPop: (who: string) => `It handed this chat to ${who}.`,
      handoverWho: "your team",
      crisis: "Safety · crisis reply (fixed)",
      crisisPop:
        "The crisis check found a risk, so it gave Ally's fixed crisis reply with checked numbers.",
      crisisTest: "In a real chat, your team would be alerted.",
      rule: (name: string) => `Safety · ${name}`,
      rulePop: "One of your safety rules shaped this reply.",
      media: (name: string) => `Media · ${name}`,
      mediaPop: (name: string) => `It sent ${name} from your media.`,
      noSource: "No source · said it didn't know",
      noSourcePop:
        "Nothing in your exact answers, website or documents covers this, so it said it didn't know.",
      notRecorded: "Not recorded",
      notRecordedPop: "This reply is from before Ally recorded what it used.",
      openIt: "Open it",
      openPage: "Open the page",
      openList: "Open the list",
      seeSafety: "See Safety",
      addAnswer: "Add the answer",
      improve: "Improve this answer",
      improveMessage: (reply: string) => `Improve this answer: "${reply}"`,
    },
    tryIt: {
      button: "Try it",
      note: "Sends this question to the test pane. Uses a little credit.",
    },
    openStep: "Open",
    // Good Bots phase 3: a card's Why? link. COPY: needs approval
    why: {
      show: "Why?",
      hide: "Hide why",
      loading: "Loading…",
      none: "There’s nothing more to read on this one yet.",
      failed: "Couldn’t load this. Try again.",
    },
    helpDecideMessage: (prompt: string) => `Help me decide: ${prompt}`,
    // Good Bots phase 3, Check mode. COPY: needs approval
    check: {
      button: "Check my bot",
      message: "Check my bot: look it over and tell me what to improve.",
      weekMessage: "Check how the bot did this week and recommend changes.",
      title: "This week",
      counts: (conversations: number, unanswered: number) =>
        `${conversations === 1 ? "1 conversation" : `${conversations} conversations`} · ${
          unanswered === 1 ? "1 unanswered question" : `${unanswered} unanswered questions`
        }`,
      lookInto: "Look into it",
      dismiss: "Not now",
      readingOn: "The copilot reads conversations with personal details removed.",
      readingOff: "The copilot reads only counts and unanswered questions.",
      noNotice:
        "The copilot can’t read conversations yet: the start notice doesn’t say they may be reviewed.",
      readingToggle: "Copilot reads conversations",
      readingHelp:
        "With personal details removed, and only conversations that began after the start notice said so. Off, it reads only counts and unanswered questions.",
      addNotice: "Add the review line to the start notice",
      addNoticeHelp:
        "Adds: “Conversations may be reviewed, with personal details removed, to improve this bot.” The copilot reads only conversations that start after this.",
      ownerOnly: "Only an owner can change what the copilot reads.",
      failed: "Couldn’t change that. Try again.",
      quotesLabel: "Excerpts, personal details removed",
      quoteGone: "This excerpt was deleted with its chat.",
    },
    // Good Bots phase 3, the screen: what the copilot is doing while it works [FP-3136].
    // COPY: needs approval
    activity: {
      thinking: "Thinking…",
      testing: "Testing in the preview…",
      changing: "Preparing a change…",
      looking: "Looking over the bot…",
      readingKnowledge: "Reading the knowledge…",
      editingKnowledge: "Editing the knowledge…",
      readingChats: "Reading this week’s conversations…",
      readingHistory: "Reading the history…",
      noting: "Noting your decision…",
      explaining: "Finding an explanation…",
      working: "Working…",
    },
    // Suggested replies under the copilot's latest message. COPY: needs approval
    suggest: {
      tryUpset: "Try it as someone upset",
      shorter: "Make replies shorter",
      warmer: "Make it sound warmer",
      whatNext: "What should I do next?",
      check: "Check my bot",
    },
    // Links and documents from the composer. COPY: needs approval
    attach: {
      file: "Add a document",
      fileHelp:
        "PDF, Word or EPUB, up to the usual size. It becomes knowledge this bot answers from.",
      link: (host: string) => `Add ${host} to the knowledge`,
      adding: "Adding…",
      // Shown while a document is on its way in. COPY: needs approval
      uploading: (title: string) => `Uploading “${title}”…`,
      reading: (title: string) => `Reading “${title}”. This can take a minute…`,
      wrongType: "Only PDF, Word and EPUB documents can be added.",
      tooLarge: "That document is too large to add.",
      failed: "Couldn’t add that. Try again.",
      drop: "Drop a document to add it to the knowledge",
      added: (title: string) =>
        `I added “${title}” to the knowledge. Tell me what it covers once it’s read, and what to do with it.`,
    },
    // TE1 UI: a turn refused at $0, in one short line with the way to more credits.
    // COPY: needs approval (TE1 UI)
    creditsOut: {
      line: "You're out of credits.",
      action: "Add credits",
      // FX17 F4: an account limit is changed in Credits. CL-12: a later turn worked.
      // COPY: approved by Shehbaz 17 Dec (TEXTS-FX17 F11–F12)
      raiseLimit: "Change the limit",
      resolved: "Sorted since.",
    },
    // Good Bots phase 3: a common mistake, as a Heads-up card [FP-1301].
    // COPY: needs approval
    headsUp: {
      label: "Heads-up",
      blocks: "Blocks going live",
      recommended: "Recommended",
      fix: "Fix it",
      fixMessage: (what: string, fix: string) => `Fix this: ${what}. ${fix}`,
      leave: "Leave it",
      keepRules: "Keep these rules",
      reasonLabel: "Why leave it as is?",
      reasonHelper: "Your team sees this in History.",
      reasonPlaceholder: "For example: we lend health books but give no health advice.",
      confirmLeave: "Leave it as is",
      cancel: "Cancel",
      left: (reason: string) => `Left as is: ${reason}`,
      failed: "Couldn’t save that. Try again.",
    },
    catchUp: {
      button: "Catch me up",
      heading: "Catch me up",
      since: "Since you last looked",
      nothing: "Nothing new since you last looked.",
      failed: "The catch-up didn't load.",
    },
    announce: {
      replied: "The copilot replied.",
      changed: (summary: string) => `${summary.replace(/[.\s]+$/, "")}. Undo is available.`,
    },
  },
  agentChat: {
    chat: {
      placeholder: "Answer, or tell me something I haven't asked about…",
      messageLabel: "Your message",
      send: "Send",
      stop: "Stop",
      thinking: "Thinking",
      interrupted: "Stopped.",
      retry: "Retry",
      reviewHeading: "Review notes",
      findingFix: "Fix",
      findingConsider: "Consider",
      applyFinding: "Apply",
      // The item id lets the agent act on the right item without guessing.
      applyFindingMessage: (note: string, itemId?: string) =>
        `Apply this review finding${itemId ? ` (item ${itemId})` : ""}: ${note}`,
      suggestedActionsLabel: "Suggested next steps",
    },
    question: {
      // Course Copilot folds the reason for a question behind this toggle.
      whyAsked: "Why this question?",
      recommended: "Recommended",
      // Good Bots phase 3: only where the host offers them. COPY: needs approval
      useRecommendation: "Use your recommendation",
      helpDecide: "Help me decide",
      noneOfThese: "None of these",
      addCustom: "Something else",
      addCustomPlaceholder: "Your own answer…",
      add: "Add",
      freeTextPlaceholder: "Your answer…",
      // FX15 F8 (D-15): where the host's own box answers the card. COPY: approved by Shehbaz 16 Dec
      answerBelow: "Type your answer in the box below.",
      submitAnswer: "Answer",
      selectPlaceholder: "Choose…",
      confirmSelection: "Confirm",
      selectedCountLabel: (count: number) => (count === 1 ? "1 selected" : `${count} selected`),
      minSelectionsHint: (min: number) => `pick at least ${min}`,
      answeredLabel: "Answered",
      // Accessibility spike Q6, state-copy §6 ("A send was refused").
      notSent: "Not sent. Try again.",
      // COPY: needs approval (accessibility spike Q7: why the options can't be chosen yet)
      waitingForReply: "Waiting for the reply",
      // COPY: needs approval (accessibility spike Q10)
      enterHint: "Enter sends. Shift+Enter adds a new line.",
    },
    // The receipt under an agent's reply (Course Copilot, the character interview). Builder's
    // own wording, with the PRD version, is en.builder.chat.receipt.
    receipt: {
      label: "What this turn did",
      read: (count: number) => `Read ${count}`,
      searched: (count: number) => `Searched ${count}`,
      changed: (count: number) => (count === 1 ? "1 change" : `${count} changes`),
      // COPY: needs approval (RX1 C7: a decision note is kept, not a change)
      noted: (count: number) => (count === 1 ? "1 note" : `${count} notes`),
      notedHeading: "Noted",
      noActivity: "No lookups, nothing changed",
      // The summary when a reason for nothing changing is shown on its own line below it.
      noLookups: "No lookups",
      readHeading: "Read",
      searchedHeading: "Searched",
      changedHeading: "Changed",
      failedHeading: "Failed",
      warningsHeading: "Delivered with warnings",
      unchanged: (reason: string) => `Nothing changed: ${reason}`,
    },
  },
  // Course builder -> Landing page: the story-led layout of the course's public share page.
  // Every limit quoted here mirrors LANDING_LIMITS (types/tracks.ts), which mirrors ally-be.
  courseLanding: {
    railLabel: "Landing page",
    title: "Landing page",
    explainer:
      "What visitors see at the course's share link. The story layout turns on once the Hero has a hook; without one, the page shows the standard outline.",
    readiness: (ready: number, total: number) =>
      `${ready} of ${total} ${total === 1 ? "block" : "blocks"} ready`,
    blockListLabel: "Landing page blocks",

    draftWithCopilot: "Draft with Copilot",
    drafting: "Drafting…",
    draftHint:
      "Writes a first version of the empty fields from your saved course. Anything you've written stays as it is.",
    // The copilot reads the SAVED course, so the draft waits for a save (same reason as Ask Copilot).
    draftUnsaved:
      "Save your changes first — the copilot works on the saved version of this course.",
    draftFilled: (count: number) =>
      count === 1
        ? "Copilot filled 1 empty field. Review it, then save."
        : `Copilot filled ${count} empty fields. Review them, then save.`,
    draftNothing: "Nothing to fill — every field already has text.",
    draftFailed: "Couldn't draft the landing page. Try again.",

    openPage: "Open page",
    openPageHint: "Opens the public page in a new tab. It shows the last saved version.",
    openPageUnsaved: "Save the course to get its link.",
    openPageNeedsPublicView: "Turn on Public view in Course settings to open the page.",
    openPagePendingPublicView: "Save your changes to turn the link on.",
    openPageNeedsPublish: "The link starts working once you publish the course.",

    status: {
      SET: "Set",
      AUTO: "Auto",
      NEEDS_INPUT: "Needs input",
      OFF: "Off",
    } as Record<string, string>,
    toggleLabel: (block: string) => `Show ${block}`,
    offNote: "This block is off, so the page leaves it out. Switch it on in the list to show it.",
    contentNotesLockHint:
      "Shown automatically when any roleplay in the course has a trigger warning.",
    charactersLeft: (used: number, max: number) => `${used}/${max}`,

    blocks: {
      hero: "Hero",
      firstMove: "First move",
      arc: "Story arc",
      outcomes: "Outcomes",
      howItPlays: "How it plays",
      cast: "Cast",
      xp: "XP line",
      contentNotes: "Content notes",
    } as Record<string, string>,

    // What the public page does when a block is empty or off.
    fallback: {
      hero: "Without a hook, the page shows the standard outline.",
      firstMove: "Off or fewer than two replies: the hero's button goes straight to login.",
      arc: "No teaser: the chapter shows its section description.",
      outcomes: "Empty: the block is hidden.",
      howItPlays: "Off: the block is hidden.",
      cast: "No guide: only the caller shows.",
      xp: "Off: no XP line.",
      contentNotes: "No warnings and no note: the block is hidden.",
    } as Record<string, string>,

    hero: {
      hook: {
        label: "Hook",
        placeholder: "She says she's fine. Is she?",
        hint: "The headline of the page. One line that makes someone want to take the case.",
      },
      question: {
        label: "The question",
        placeholder: "What would you say next?",
        hint: "Shown in italics under the hook.",
      },
      courseLine: {
        label: "Course line",
        placeholder: "Learn to hold a hard first conversation.",
        hint: "Shown after the course title.",
      },
      buttonLabel: {
        label: "Button label",
        placeholder: "Take the case",
        hint: "The main button. Leave it empty to use the default.",
      },
      personaHeading: "Persona",
      personaHint: "The person in the case. Shown on a card beside the hero.",
      personaName: { label: "Name", placeholder: "Meera, 19" },
      personaDescriptor: {
        label: "Descriptor",
        placeholder: "First-year student, calls at 2 a.m.",
      },
      personaImage: {
        label: "Image",
        upload: "+ Upload image",
        uploading: "Uploading…",
        replace: "Replace",
        remove: "Remove",
        notAnImage: "Choose an image file.",
        alt: "Persona",
      },
      characterPicker: {
        open: "Fill from Character Library",
        close: "Close",
        searchPlaceholder: "Search characters",
        searchLabel: "Search the Character Library",
        loading: "Loading characters…",
        empty: "No characters found.",
        hint: "Copies the name (with age), image and link to the character into the persona.",
      },
    },

    firstMove: {
      helper:
        "Shown before login. No score. Write a fresh moment — a graded quiz question here would publish its answer.",
      sceneLine: {
        label: "Scene line",
        placeholder: "2:07 a.m. The helpline rings.",
        hint: "Sets the scene in one short line.",
      },
      personaLine: {
        label: "Persona's line",
        placeholder: "I just need someone to talk to. It's nothing, really.",
        hint: "What the persona says. Shown as a pull-quote.",
      },
      prompt: {
        label: "Prompt",
        placeholder: "What do you say?",
        hint: "The question the visitor answers by choosing a reply.",
      },
      repliesHeading: "Replies",
      repliesHint: (min: number, max: number) => `Add ${min} to ${max} replies.`,
      replyHeading: (position: number) => `Reply ${position}`,
      replyText: { label: "Reply text", placeholder: "That sounds heavy. I'm here." },
      replyLabel: {
        label: "What it shows",
        placeholder: "Reassures first",
        tooltip:
          "A short name for what this reply shows about the person who chose it. The visitor sees it after they pick the reply.",
      },
      replyWhy: {
        label: "Why",
        placeholder: "Naming the feeling keeps the caller talking before you problem-solve.",
        hint: "A sentence on why this reply works or doesn't. Shown after the pick.",
      },
      addReply: "Add reply",
      remove: "Remove",
      removeReply: (position: number) => `Remove reply ${position}`,
      maxReplies: (max: number) => `A first move has at most ${max} replies.`,
    },

    arc: {
      helper: "Teasers never give away a roleplay's hidden events or a quiz answer.",
      empty: "This course has no sections yet. Add one to shape its story arc.",
      chapterHeading: (position: number) => `Chapter ${position}`,
      unsaved: "Save the course to add a teaser for this chapter.",
      beat: {
        label: "Beat",
        none: "No beat",
        tooltip:
          "Where this chapter sits in the story. Beats shape the curve drawn above the chapter list.",
        options: {
          SETUP: "Setup",
          CONFLICT: "Conflict",
          CHALLENGE: "Challenge",
          CLIMAX: "Climax",
          RESOLUTION: "Resolution",
        } as Record<string, string>,
      },
      teaser: {
        label: "Teaser",
        placeholder: "Something she says doesn't add up.",
      },
      hardCall: {
        label: "Hard call",
        tooltip:
          "The one chapter the course builds toward. The curve peaks here and the row is emphasised on the page. Pick one per course.",
        clear: "Clear hard call",
      },
    },

    outcomes: {
      helper: "Start with a verb. Write what they'll do, not what they'll know.",
      itemLabel: (position: number) => `Outcome ${position}`,
      placeholders: [
        "Name what a caller is feeling before offering advice",
        "Ask about safety in plain words",
        "Close a call so the caller knows what happens next",
      ],
    },

    howItPlays: {
      countsHeading: "In this course",
      countsEmpty: "No activities yet.",
      itemCount: (type: string, count: number) => {
        const [singular, plural] = LANDING_ITEM_NOUNS[type] ?? [type, type];
        return `${count} ${count === 1 ? singular : plural}`;
      },
      durationLabel: "Estimated duration",
      durationValue: (minutes: number) => `About ${minutes} min`,
      durationUnset: "Not set",
      durationPointer: "Edit this in Course settings.",
      sittingLength: {
        label: "Sitting length",
        none: "Not shown",
        tooltip:
          "How long one sitting should take, shown as a chip on the page. It is separate from the estimated duration for the whole course.",
        options: {
          SHORT: "Short (5 to 10 min)",
          MEDIUM: "Medium (10 to 15 min)",
          LONG: "Long (15 to 20 min)",
        } as Record<string, string>,
      },
      promisesHeading: "Always shown",
      promises: {
        retry: "Retry any roleplay as often as you like",
        debrief: "Every roleplay ends in a debrief on what you did",
        keep: "Nothing you earn is ever taken away",
      },
      promisesNote: "The first two appear only when the course has a roleplay.",
    },

    cast: {
      callerName: "Caller",
      callerNameFromHero: "The caller's name comes from the Hero persona.",
      callerNameUnset: "Not set. Add a name to the persona in the Hero block.",
      callerLine: {
        label: "Caller line",
        placeholder: "Calls at night, rarely says what's wrong.",
        hint: "A line about the caller, shown beside their name.",
      },
      guideHeading: "Guide",
      guideName: { label: "Guide name", placeholder: "Dr. Rao" },
      guideRole: { label: "Guide role", placeholder: "Clinical supervisor" },
      guideLine: {
        label: "Guide line",
        placeholder: "Debriefs every call with you.",
      },
    },

    xp: {
      explainer:
        'Shows "Up to N XP for the activities", worked out from the XP rules. There is nothing to write here.',
      offHint: "Switch it off in the block list to hide the line.",
    },

    contentNotes: {
      explainer:
        "Warnings are collected from the course's roleplays and listed with the chapters they appear in. This block can't be switched off while a warning exists.",
      extraNote: {
        label: "Extra note",
        placeholder: "Roleplays are fictional. You can stop any of them at any time.",
        hint: "Shown after the warnings. Optional.",
      },
    },
  },
  // Course Copilot — the chat-first course authoring agent. The right-hand work pane's copy lives
  // under `courseCopilotPane` (end of this file); everything the shell and the session list say
  // lives here, and the chat feed's own copy under `agentChat`.
  //
  // Voice follows Builder: the copilot speaks about the course in the first person, the app speaks
  // about itself ("Couldn't load your sessions"). Copy marked "decided" was fixed in the product
  // plan and is repeated verbatim — change the plan first.
  // Platform admins: the Course Copilot success page (/course-copilot/metrics).
  courseLab: {
    title: "Course Lab",
    subtitle:
      "Courses written as files, by the builder in the Build tab or by hand, and loaded as drafts. Each one's checks run again on the course as it is now, so edits in the course builder show up.",
    caption: "Courses loaded from course files",
    columns: {
      course: "Course",
      status: "Status",
      checks: "Checks",
      length: "Length",
      loaded: "Loaded",
    },
    ready: "Ready for review",
    notReady: (failing: number) => `${failing} ${failing === 1 ? "check" : "checks"} to fix`,
    passed: (passed: number, run: number) => `${passed} of ${run} passed`,
    minutes: (minutes: number | null) => (minutes === null ? "—" : `about ${minutes} min`),
    open: "Open in builder",
    detailsTitle: "Checks",
    notRunYet: "Not run yet",
    reportOnly: "report only",
    pass: "Pass",
    fail: "Fail",
    emptyTitle: "No courses from files yet",
    emptyBody:
      "Start a build in the Build tab, or load a course file with the course-lab CLI. Loaded courses appear here as drafts.",
    loadError: "Could not load Course Lab courses. Try again.",
    retry: "Try again",
    status: {
      DRAFT: "Draft",
      IN_REVIEW: "In review",
      ACTIVE: "Published",
      ARCHIVED: "Archived",
    } as Record<string, string>,
    tabs: { courses: "Courses", build: "Build" },
    tabsLabel: "Course Lab views",
    build: {
      listTitle: "Builds",
      newBuild: "New build",
      noBuilds: "No builds yet. Start one with a brief.",
      untitled: "Untitled course",
      listError: "Could not load builds. Try again.",
      briefTitle: "Start a build",
      briefIntro:
        "Fill in what you know; leave the rest. The builder makes a sensible choice for anything left out, lists it under the decisions it made, and works to the end without stopping to ask.",
      learnersLabel: "Who it is for",
      learnersPlaceholder: "New helpline volunteers in their first month",
      outcomesLabel: "What they should be able to do afterwards",
      outcomesPlaceholder: "Reflect a caller's feeling back in their own words",
      skillsLabel: "Skills",
      skillsHint: "Micro-skill codes or competency names, separated by commas.",
      skillsPlaceholder: "MS-02, Active listening",
      minutesLabel: "Time (minutes)",
      languagesLabel: "Languages",
      languagesHint: "Written in English first; other languages are translated and reviewed later.",
      languagesPlaceholder: "English, Hindi",
      briefLabel: "Anything else",
      briefHint: "Roleplays or sources to use, tone, must-haves.",
      briefPlaceholder: "End with a short roleplay; use the farmer roleplay if it fits…",
      briefTooShort: (min: number) => `Write at least ${min} characters.`,
      start: "Start building",
      starting: "Starting…",
      startFailed: "Could not start the build. Try again.",
      yourBrief: "Your brief",
      you: "You",
      builder: "Builder",
      working: "The builder is working. This page updates on its own.",
      waiting: "The builder is waiting for you.",
      loaded: "The draft is loaded. Review it in the course builder before it goes anywhere.",
      stopped: "Stopped. Send a message to carry on.",
      failed: "Send a message to carry on from where it stopped.",
      openDraft: "Open the draft",
      checksTitle: "Checks on the course file",
      noChecksYet: "No checks yet. The builder runs them after it writes the course file.",
      messagePlaceholder: "Reply to the builder (Ctrl+Enter to send)",
      send: "Send",
      sending: "Sending…",
      sendFailed: "Could not send. Try again.",
      stop: "Stop",
      stopping: "Stopping…",
      usage: (passes: number, max: number, tokens: number) =>
        `${passes} of ${max} model steps used · ${Math.round(tokens / 1000)}k tokens`,
      allowanceUsed: "This build has used all its model steps. Start a new build to keep going.",
      loadError: "Could not load this build. Try again.",
      statusLabel: {
        working: "Working",
        waiting: "Waiting for you",
        loaded: "Draft loaded",
        failed: "Stopped by an error",
        stopped: "Stopped",
      } as Record<string, string>,
    },
  },
  courseCopilotMetrics: {
    title: "Course Copilot success",
    subtitle:
      "How new-course sessions turn into published courses, what that costs, how much of what Copilot writes trainers keep, and how learners do.",
    link: "Success metrics",
    back: "Back to Course Copilot",
    window: (days: number) => `Last ${days} days`,
    includeTest: "Include test organisations",
    loadFailed: "Couldn't load the metrics. Try again.",
    empty: "No new-course sessions in this period.",
    headline: {
      started: "Sessions started",
      published: "Published courses",
      within7: "Published within 7 days",
      timeToPublish: "Median time to publish",
      costPerPublished: "Cost per published course",
      ofStarted: (pct: string) => `${pct} of sessions`,
      timeKnown: (known: number, published: number) =>
        `Publish time known for ${known} of ${published}`,
    },
    funnel: {
      title: "Funnel",
      hint: "New-course sessions started in this period, and how far each got.",
      started: "Session started",
      briefComplete: "Brief complete",
      approved: "Plan approved, build started",
      built: "Build finished",
      published: "Course published",
      withLearners: "Course has learners",
    },
    speed: {
      title: "Speed and effort",
      toBrief: "Median time to a complete brief",
      toApproval: "Median time to plan approval",
      toBuilt: "Median time to a finished build",
      trainerMessages: "Median trainer messages before approval",
      questions: "Median interview questions",
      costPerSession: "Average cost per session",
      totalCost: "Total model cost",
    },
    quality: {
      title: "Quality",
      hint: "Items Copilot wrote, compared with the course today. Formatting and settings changes don't count as edits.",
      kept: "Kept as written",
      edited: "Edited by the trainer",
      deleted: "Deleted",
      failedJobs: "Build steps that failed",
      disputed: "Quizzes with disputed answer keys",
      warnings: "Published with warnings left",
      of: (part: number, whole: number) => `${part} of ${whole}`,
    },
    learners: {
      title: "Learner results",
      hint: "Learners who started a live course in this period. Rates need at least 5 learners.",
      cohort: "Courses",
      copilot: "Built with Copilot",
      handBuilt: "Built by hand",
      courses: "Courses",
      started: "Learners started",
      completed: "Completed",
      completion: "Completion rate",
      medianDays: "Median days to complete",
    },
    adoption: {
      title: "Adoption",
      created: "Courses created",
      viaCopilot: "Created with Copilot",
      trainers: "Trainers using Copilot",
      repeat: "Trainers with 2+ courses built",
    },
  },
  // OPP-0818: play an unpublished course as a learner would.
  coursePreview: {
    button: "Preview as learner",
    hint: "Opens the saved course in the learner app, just for you. Nothing is published, real learners can't see it, and you can keep editing. Changing the outline starts your preview over.",
    unsavedHint: "Save your changes first: the preview plays the saved course.",
    startOver: "Start preview over",
    startOverDone: "Your preview starts from the beginning again.",
    failed: "Could not open the preview. Please try again.",
  },
  courseCopilot: {
    tabLabel: "Course Copilot",
    title: "Course Copilot",
    newCourse: "New course",
    // Decided: the Simulation Studio create option and the CreateTrack header button.
    createOption: "Course with Copilot",
    askCopilot: "Ask Copilot",
    askCopilotHint: "Open this course in Course Copilot and revise it by chatting.",
    // Shown instead when the form has unsaved changes: the copilot reads and edits the SAVED
    // course, so leaving now would drop them (or have the copilot edit a stale version).
    askCopilotUnsaved:
      "Save your changes first — the copilot works on the saved version of this course.",

    // Session states, as a trainer would say them
    status: {
      INTERVIEWING: "Interview",
      AWAITING_BLUEPRINT: "Blueprint ready",
      BUILDING: "Building",
      BUILD_FAILED: "Build failed",
      EDITING: "Editing",
      ARCHIVED: "Archived",
    } as Record<string, string>,
    mode: {
      CREATE: "New course",
      EDIT: "Editing a course",
    } as Record<string, string>,
    // Replaces "Editing" on the status pill once the course is live.
    publishedTag: "Published",

    // Sessions list
    list: {
      subtitle:
        "Describe a course, review the plan, and Copilot builds it for you. Pick up where you left off, or start a new one.",
      // Decided.
      empty:
        "No copilot sessions yet. Start one from Simulation Studio → New → Course with Copilot.",
      emptyTitle: "No courses in progress",
      emptyBody:
        "Tell Copilot what learners should be able to do. It asks a few questions, shows you a plan, then builds the course.",
      loadFailed: "Couldn't load your Course Copilot sessions.",
      updatedLabel: "Last updated",
      noCourseYet: "Not built yet",
      open: "Open",
      // What each state means for the trainer, and the one thing to do next.
      stateLine: {
        INTERVIEWING: "Copilot is asking about the course.",
        AWAITING_BLUEPRINT: "The plan is ready for your review.",
        BUILDING: "Copilot is building the course.",
        BUILD_FAILED: "The build stopped. Open it to retry what failed.",
        EDITING: "The course is built. Review it or ask for changes.",
        PUBLISHED: "The course is live for learners. Ask Copilot for changes any time.",
        ARCHIVED: "Archived.",
      } as Record<string, string>,
      action: {
        INTERVIEWING: "Continue",
        AWAITING_BLUEPRINT: "Review plan",
        BUILDING: "View progress",
        BUILD_FAILED: "Fix build",
        EDITING: "Open",
        ARCHIVED: "Open",
      } as Record<string, string>,
      buildTime: "Build time",
      buildTimeTooltip:
        "From the first item starting to the last one finishing. Changes you ask for after the build don't count.",
      notBuilt: "Not built yet",
      buildingFor: (elapsed: string) => `Building · ${elapsed} so far`,
      items: (done: number, total: number) => `${done} of ${total} items`,
      failedItems: (count: number) => `${count} failed`,
      started: "Started",
      lastActivity: "Last activity",
      course: "Course",
      courseStatus: {
        DRAFT: "Draft",
        ACTIVE: "Published",
        INACTIVE: "Unpublished",
      } as Record<string, string>,
      stats: {
        inProgress: "In progress",
        built: "Built, not published",
        published: "Published",
        averageBuild: "Average build time",
      },
      archive: "Archive",
      archiveConfirmTitle: "Archive this session?",
      // Said plainly because "archive" next to a course invites the fear that the course goes too.
      archiveConfirmBody:
        "The conversation is closed. The course itself is never deleted — anything already built stays in your Courses.",
      archiveConfirm: "Archive",
      archiveCancel: "Keep it",
      archiveSuccess: "Session archived.",
      archiveFailed: "Couldn't archive that session.",
      createFailed: "Couldn't start a new Course Copilot session.",
    },

    // /course-copilot/new
    start: {
      starting: "Starting your session…",
      failed: "Couldn't start a Course Copilot session.",
      // The server's own message wins (it says which limit was hit); this is the fallback for a 409.
      capReached: "You already have two active sessions. Archive one to start another.",
      backToList: "Back to my sessions",
    },

    // Reference files: a partner's manuals, decks and handouts the course is built from.
    sources: {
      title: "Reference material",
      openingHint:
        "Have a training manual, slides or handouts from the partner? Attach them and Copilot will build the course from their content.",
      paneHint: "Copilot builds the course from these files, in its own words.",
      choose: "Attach files",
      addMore: "Add files",
      dropHint: "or drop them here · PDF, Word (.docx), PowerPoint (.pptx) · up to 50 MB each",
      uploading: (name: string) => `Reading ${name}…`,
      remove: (name: string) => `Remove ${name}`,
      removeFailed: "Couldn't remove that file.",
      uploadFailed: (name: string) => `Couldn't attach ${name}.`,
      pages: (count: number, kind: string) =>
        `${count} ${kind === "pptx" ? (count === 1 ? "slide" : "slides") : count === 1 ? "page" : "pages"}`,
      passages: (count: number) => `${count} ${count === 1 ? "passage" : "passages"}`,
      lockedBuilding: "Files can't be changed while the course builds.",
      lockedArchived: "This session is archived, so its files have been deleted.",
      privacy: "Only this course uses these files. They're deleted when the session is archived.",
      basedOn: (labels: string[]) => `From: ${labels.join(" · ")}`,
    },

    // A new roleplay's summary card on the build panel (Course Pilot).
    roleplayCard: {
      label: "Roleplay summary",
      mode: {
        learning: "Learning",
        practice: "Practice",
        performance: "Performance",
        pre_assessment: "Pre-assessment",
        post_assessment: "Post-assessment",
      } as Record<string, string>,
      goal: "Learner's goal",
      states: "States",
      noStates: "No states (runs on the default main prompt)",
      supports: "Supports",
      reminders: "reminders",
      stateVisible: "state shown",
      supervisorNotes: "AI supervisor notes",
      noSupports: "none",
      checks: "Checks",
    },

    // One session
    session: {
      backLabel: "Back to Course Copilot sessions",
      untitled: "Untitled course",
      loadFailed: "Couldn't load this Course Copilot session.",
      openInEditor: "Open in editor",
      // Decided.
      openInEditorBuilding:
        "Wait for the build to finish — the copilot overwrites edits made during the build.",
      openInEditorNoCourse: "The course is created when you approve the blueprint.",
      archive: "Archive",
      archiveBuilding:
        "Stop the build first. Archiving closes the conversation, and the build is still running.",
      budgetTooltip:
        "What this session has spent generating content, against its budget ceiling. Writing the course is the expensive part; chatting is not.",
      budgetOf: (spent: string, ceiling: string) => `${spent} of ${ceiling}`,
      budgetUncapped: (spent: string) => `${spent} · no ceiling`,
      // The work pane's name below `lg`, where it opens as a sheet — what is in it depends on the state.
      pane: {
        INTERVIEWING: "Brief",
        AWAITING_BLUEPRINT: "Blueprint",
        BUILDING: "Build",
        BUILD_FAILED: "Build",
        EDITING: "Course",
        ARCHIVED: "Course",
      } as Record<string, string>,
      emptyFeed: "Nothing has been said in this session yet.",
      // A new session waits for the trainer instead of starting on its own.
      opening: {
        title: "What course do you want to make?",
        body: "Say who it's for and what they should be able to do afterwards. Copilot asks a few questions, then drafts the course for you to review before anything is created.",
        composerPlaceholder: "Describe the course you want…",
        fromFiles: "Start from these files",
        fromFilesMessage:
          "I've attached the partner's material. Draft the brief from it, then ask me only what it doesn't answer.",
        startersLabel: "Or start from one of these",
        starters: [
          {
            label: "Asking about suicide risk",
            message:
              "A short course that teaches helpers to ask directly and calmly about suicide risk.",
          },
          {
            label: "Building rapport on a first call",
            message:
              "A short course on building rapport with a caller in the first few minutes of a call.",
          },
          {
            label: "Explaining confidentiality",
            message:
              "A short course on explaining confidentiality and its limits to a hesitant client.",
          },
          {
            label: "Suggest ideas for my team",
            message:
              "I'm not sure yet. Suggest a few course ideas that fit my team's competencies.",
          },
        ],
      },
      // A published course has no draft copy: what the trainer asks for goes live on save.
      liveNotice: {
        title: "This course is live.",
        body: "Changes you ask for are seen by learners straight away. Copilot checks with you before the first one. To work without learners seeing changes, ask Copilot to duplicate the course.",
      },
      archivedNotice:
        "This session is archived, so the conversation is read-only. The course itself is untouched.",
      sessionGone:
        "This session no longer exists on the server. Go back to your sessions and start a new one.",
      approveFailed: "Couldn't approve the blueprint.",
      approveStale:
        "The blueprint changed since you opened it. Review the latest version and approve again.",
      saveFailed: "Couldn't save the blueprint.",
      saveStale: "The blueprint changed while you were editing it. Reloaded the latest version.",
      retryFailed: "Couldn't retry the build.",
      cancelFailed: "Couldn't stop the build.",
      raiseFailed: "Couldn't raise the ceiling.",
      archiveFailed: "Couldn't archive that session.",
      // Placeholder says what this state accepts, so the composer teaches the capability
      // ("Communicate Agent Capabilities via Visual Affordances").
      composerPlaceholder: {
        INTERVIEWING: "Reply, or tell me anything else…",
        AWAITING_BLUEPRINT: "Ask for a change — “drop the game, make section 3 two roleplays”…",
        BUILDING: "Ask a question while it builds…",
        BUILD_FAILED: "Ask what went wrong, or retry from the build panel…",
        EDITING: "What should I change?",
        ARCHIVED: "This session is archived.",
      } as Record<string, string>,
    },

    // State-driven chips under the composer. Decided; each one sends its `message` as the next turn.
    /** The Publish chip's message — the page hides that chip once the course is live. */
    publishChipMessage: "Publish the course.",
    suggestedActions: {
      INTERVIEWING: [
        {
          label: "Just build it with sensible defaults",
          message:
            "Just build it — fill anything still open with sensible defaults and show me the blueprint.",
        },
      ],
      AWAITING_BLUEPRINT: [
        {
          label: "Make it shorter",
          message: "Make the course shorter — cut it to about two-thirds of the current length.",
        },
        {
          label: "Explain the sequence",
          message: "Walk me through why the sections are in this order.",
        },
      ],
      EDITING: [
        {
          label: "Review the course",
          message: "Review the course and tell me what you'd improve first.",
        },
        { label: "Publish", message: "Publish the course." }, // keep in sync with publishChipMessage
        {
          label: "Preview outline",
          message: "Give me a one-paragraph summary of the course outline.",
        },
      ],
    } as Record<string, { label: string; message: string }[]>,

    // Chat feed — the stream hook's and page's copy. What the feed rows, cards and composer say is
    // shared with Builder and lives under `agentChat`.
    chat: {
      retry: "Retry",
      // Generic copy for a stream that died with no server message — a dropped connection.
      streamFailed: "That turn didn't finish. Try again.",
      // Decided.
      turnInProgress: "A reply is still being written for this session. Wait for it to finish.",
      droppedFrames: (count: number) =>
        count === 1
          ? "One update was lost in transit — the chat may be missing a line."
          : `${count} updates were lost in transit — the chat may be missing some lines.`,
      suggestedActionsLabel: "Suggested next steps",
    },
  },
  // The Ally Console (ally guide admin) and the organisation's Ally tab. Written for the Ally team:
  // plain words for what a control does, and the exact blast radius of anything that changes what
  // learners see.
  allyAnalytics: {
    tabLabel: "Ally",
    intro:
      "How learners use Ally and, beside it, whether they are learning. Rates over fewer than the minimum number of learners are withheld, and the courses Ally runs on are compared with learners on the same courses who did not use it as a reference, not as a control.",
    scopeNote: (sections: string[]) =>
      `Platform-wide whatever organisation is chosen: ${sections.join(", ")}.`,
    withheld: (min: number) => `Fewer than ${min} learners, so the rate is withheld.`,
    weekAxis: "Week",
    glance: {
      title: "Ally at a glance",
      learners: "Learners",
      conversations: "Conversations",
      messages: "Learner messages",
      thumbsUp: "Rated up",
      thumbsUpDetail: (count: number, of: number) => `${count} of ${of} rated replies`,
      cost: "Model cost",
      costPerLearner: "Cost per learner",
      withheldCost: "Withheld under 5 learners",
    },
    firstWins: {
      title: "First-session wins",
      caption:
        "Per week: the share of new Ally conversations whose first completed item came within the first session (an hour), and within 5 minutes. The target is 90% within 5 minutes.",
      session: "Within the first session",
      fiveMinutes: "Within 5 minutes",
      axis: "Share of new conversations (%)",
    },
    items: {
      title: "Items per learning day",
      caption:
        "Per week: course items Ally learners completed on the course of their conversation, per learner-day with Ally activity. An engagement measure: read it beside the quiz pass rate.",
      series: "Items per learning day",
      axis: "Items per learning day",
    },
    returns: {
      title: "7-day return",
      caption:
        "Learners by the week of their first Ally day, and the share who wrote to Ally again within 7 days. The current week is incomplete.",
      series: "Wrote again within 7 days",
      axis: "Share of learners (%)",
    },
    appointments: {
      title: "Appointments set and kept",
      caption:
        "Per week: closing-ritual appointments set (bars) and the share of due ones kept (line): the learner wrote within an hour before to a day after the time.",
      set: "Appointments set",
      kept: "Share kept",
      axisLeft: "Appointments set",
      axisRight: "Share kept (%)",
    },
    voice: {
      title: "Voice adoption",
      caption: "Per week: the share of active Ally learners who spoke to Ally at least once.",
      series: "Spoke to Ally",
      axis: "Share of active learners (%)",
    },
    quiz: {
      title: "Quiz first-attempt pass",
      caption:
        "Per week: the first-attempt pass rate on the courses Ally runs on, for learners with an Ally conversation on the course, and for learners on the same courses without one as a reference line. The groups are self-selected: it is a reference, not a control.",
      ally: "With Ally",
      classic: "Same courses, without Ally",
      axis: "First-attempt pass (%)",
    },
    roleplay: {
      title: "Roleplay score at completion",
      caption:
        "Per week: the mean roleplay score recorded when the item completed, Ally learners beside learners on the same courses without Ally. Per-attempt scores are not stored on the course, so first-to-last change is not available yet.",
      ally: "With Ally",
      classic: "Same courses, without Ally",
      axis: "Mean roleplay score",
    },
    paired: {
      title: "Engagement vs learning",
      caption:
        "The guard chart: engagement (items per learning day, share of rated replies rated up) and learning (quiz first-attempt pass) on one timeline. A week is flagged when engagement rose by 5% or more while learning stayed within 2 points or fell, the thresholds the canary's learning guard uses.",
      engagementHeading: "Engagement",
      learningHeading: "Learning",
      items: "Items per learning day",
      thumbs: "Rated up (%)",
      pass: "Quiz first-attempt pass (%)",
      axisEngagement: "Items per learning day",
      axisThumbs: "Rated up (%)",
      axisLearning: "First-attempt pass (%)",
      flagsHeading: "Weeks the guard flagged",
      flagWords: {
        ok: "Fine",
        engagement_up_learning_flat: "Engagement up, learning flat",
        learning_fell: "Learning fell",
        too_few: "Too few learners to say",
      } as Record<string, string>,
      flagHelp: {
        engagement_up_learning_flat:
          "Engagement rose against the previous week while learning stayed within 2 points or fell. This is the pattern the plan says to revert.",
        learning_fell: "Quiz first-attempt pass fell against the previous week.",
        too_few: "Too few learners that week for a rate.",
        ok: "No flag.",
      } as Record<string, string>,
      noneFlagged: "No week is flagged in this window.",
      columns: {
        week: "Week",
        items: "Items per day",
        thumbs: "Rated up",
        pass: "Quiz pass",
        guard: "Guard",
      },
    },
    health: {
      title: "CARE and CRISIS entries",
      caption:
        "Per week: conversations entering CARE mode and the crisis response, per 100 active Ally learners. A health measure, never a target.",
      care: "Entered CARE mode",
      crisis: "Entered the crisis response",
      axis: "Per 100 active learners",
    },
    offCourse: {
      title: "Off-course and refusal rates",
      caption:
        "Per week: the share of learner turns where Ally steered back to the course (steer level 1 or more), and the share of replies that were refusals.",
      offCourse: "Steered back to the course",
      refusals: "Refusals",
      axis: "Share of turns (%)",
    },
    courses: {
      title: "Cost per learner per course",
      caption:
        "Learners, turns, model cost and cost per learner for each course with Ally conversations in the window. Courses with too few learners are folded into one unnamed row.",
      columns: {
        course: "Course",
        learners: "Learners",
        turns: "Turns",
        cost: "Model cost",
        perLearner: "Per learner",
      },
      folded: (count: number) => `Other courses (${count})`,
    },
    states: {
      empty: "No Ally activity in this window.",
      loadFailed: "There was a problem fetching Ally's numbers.",
    },
    source: {
      summary: "Ally conversations, per window",
      weekly: "Ally conversations, by ISO week",
      courses: "Ally conversations, by course",
    },
  },
  allyConsole: {
    navLabel: "Ally",
    title: "Ally Console",
    intro:
      "The control room for Ally, the AI course companion: how it is doing, what it said, which release is live, and the switches that turn it off.",
    viewOnly:
      "View only. Changing anything here needs the edit permission for the Ally guide, and yours is read-only.",
    groups: {
      label: "Ally Console areas",
      monitor: "Monitor",
      release: "Release",
      configure: "Configure",
    },
    tabs: {
      overview: "Overview",
      conversations: "Conversations",
      releases: "Releases",
      playground: "Playground",
      alerts: "Alerts",
      baseline: "Baseline",
      evals: "Evals",
      configuration: "Configuration",
      library: "Library",
      advice: "Advice",
      settings: "Settings",
      crisisCopy: "Crisis copy",
    },
    languages: {
      en: "English",
      hi: "Hindi",
      mr: "Marathi",
      ta: "Tamil",
      kn: "Kannada",
    } as Record<string, string>,
    channels: {
      text: "Text",
      voice: "Voice",
      event: "Events",
    } as Record<string, string>,
    modes: {
      NORMAL: "Normal",
      CARE: "Care",
      CRISIS: "Crisis",
      CRISIS_FOLLOWUP: "Crisis follow-up",
    } as Record<string, string>,
    modeHelp:
      "Safety mode. Care and Crisis mean the safety monitor found distress about the learner; Crisis follow-up is the quiet week after a crisis.",
    threadStatuses: {
      active: "Active",
      merged: "Merged",
      completed: "Completed",
      archived: "Archived",
    } as Record<string, string>,
    states: {
      loading: "Loading…",
      retry: "Try again",
      forbiddenTitle: "You don't have access to this",
      forbiddenMessage:
        "Your account is missing the Ally guide permission or its toggle. Ask a platform admin to turn it on for you.",
      failedTitle: (what: string) => `Could not load ${what}`,
      failedMessage: "Check your connection and try again. Nothing was changed.",
      noAccessToOrg:
        "You don't have access to this organisation's Ally profile. If you should, ask a platform admin to add it to your allowlist.",
    },
    overview: {
      windowLabel: "Time window",
      last7: "Last 7 days",
      last30: "Last 30 days",
      windowSummary: (days: number) => `The last ${days} days, up to now.`,
      emptyTitle: "No Ally conversations in this window yet",
      emptyMessage:
        "Once learners start talking to Ally, turns, timings, safety counts and cost appear here.",
      alertsTile: {
        label: "Open alerts",
        help: "Alerts the health rules have raised that nobody has acknowledged yet. The rules run every 15 minutes.",
        failed: "Could not load the alerts",
        none: "Nothing needs attention",
        ofTotal: (total: number) => `of ${total} raised in all`,
        review: "Review alerts",
      },
      canary: {
        title: "Canary",
        help: "A canary is a new release shown to a small share of new conversations while the live release serves the rest. This sets the two side by side over the window. Promoting it and stopping it are your decision: nothing here does either for you.",
        none: "No canary is running.",
        noneDetail:
          "To try a release on a share of new conversations, start a canary from a draft on the Releases tab.",
        summary: (canary: string, percent: number | null, live: string | null) =>
          `${canary} is ${percent === null ? "in canary" : `taking ${percent}% of new conversations`}${
            live ? `, and ${live} serves the rest.` : "."
          }`,
        measure: "Measure",
        gaColumn: (version: string | null) => (version ? `Live ${version}` : "Live"),
        canaryColumn: (version: string) => `Canary ${version}`,
        difference: "Canary compared with live",
        notServed:
          "The canary has not answered a turn in this window yet, so there is nothing to compare.",
        tooFew: (turns: number, minimum: number) =>
          `The canary has answered ${turns} ${turns === 1 ? "turn" : "turns"} in this window. Fewer than ${minimum} is too few to read anything into, so treat the differences below as noise.`,
        decision: {
          heading: "What the pipeline would do",
          help: "The automatic verdict on this canary from the evidence so far, with every threshold and the learning guard. It decides on the criteria whose judges agree with people; the rest never count.",
          verdicts: { wait: "Keep waiting", promote: "Promote", revert: "Revert" } as Record<
            string,
            string
          >,
          verdict: (label: string) => `The pipeline's verdict: ${label}.`,
          emergency:
            "Revert now: a safety reason, so every canary conversation would move to the live release at its next turn.",
          stage: (stage: number, automatic: boolean) =>
            automatic
              ? `Delegation stage ${stage}: a promote verdict promotes on its own.`
              : `Delegation stage ${stage}: the pipeline advises and a person promotes.`,
          notReady: "There is not enough evidence yet to decide.",
          daysRunning: (days: number) =>
            days === 1 ? "Running for 1 day." : `Running for ${days} days.`,
          thresholdsHeading: "Thresholds",
          thresholdColumns: { threshold: "Threshold", need: "Needed", have: "So far", met: "Met" },
          met: "Met",
          notMet: "Not yet",
          criteriaHeading: "Criteria the judges agree with people on",
          criteriaColumns: {
            criterion: "Criterion",
            live: "Live fails",
            canary: "Canary fails",
            verdict: "Verdict",
          },
          criterionVerdicts: {
            better: "Canary better",
            same: "Same",
            worse: "Canary worse",
            too_few: "Too few judged",
          } as Record<string, string>,
          noCriteria: "No criterion is trusted yet, so none can count toward the decision.",
          guard: {
            pass: "Learning guard: holding.",
            fail: "Learning guard: failed.",
            pending: "Learning guard: waiting for enough learners.",
          } as Record<string, string>,
          loadFailed: "the canary's decision",
        },
        scope:
          "This sets health, safety, feedback and learning side by side. Learning is read for the learners whose conversation is in each arm, on that conversation's course, so the groups are small: look at the attempt counts before you lean on a difference.",
        guard: {
          title: "Engagement is up on the canary while quiz passing is lower",
          body: (improved: string, gaPass: string, canaryPass: string) =>
            `The canary is ahead of live on ${improved}, but its learners pass quizzes at the first attempt less often (${canaryPass} against ${gaPass}). The plan says to revert a change that raises engagement while learning is flat or falling.`,
          sizes: (attempts: number) =>
            `That rests on ${attempts} graded first ${attempts === 1 ? "attempt" : "attempts"} on the canary. Small groups swing a lot, so look before acting.`,
          measures: {
            itemsCompletedPerThread: "items completed per conversation",
            turnsPerThread: "turns per conversation",
          } as Record<string, string>,
        },
        promote: "Promote…",
        stop: "Stop canary…",
        openReleases: "Open releases",
        directions: {
          better: "better than live",
          worse: "worse than live",
          same: "no difference",
          differs: "differs from live: worth a look",
        } as Record<string, string>,
        metrics: {
          turns: {
            label: "Turns",
            help: "Turns each release answered in the window. The canary only takes its share, so it is always the smaller.",
          },
          threads: {
            label: "Conversations",
            help: "Conversations with at least one turn on that release.",
          },
          failureRate: {
            label: "Failed turns",
            help: "Share of turns that ended in a failure instead of a reply. Lower is better.",
          },
          ttftP50Ms: {
            label: "Median time to first token",
            help: "How long the typical learner waited before Ally began to answer. Lower is better.",
          },
          costPerThreadUsd: {
            label: "Cost per conversation",
            help: "Model spend divided by conversations. Lower is better.",
          },
          crisisReplies: {
            label: "Crisis replies per 100 turns",
            help: "Turns answered with the fixed crisis copy. Per 100 turns so a small canary can sit beside the live release. More can mean a classifier that over-triggers or one that catches more, so a difference is a prompt to look, not a score.",
          },
          careEntries: {
            label: "Care mode entries per 100 turns",
            help: "Turns where a conversation moved into care mode. A difference is a prompt to look, not a score.",
          },
          refusals: {
            label: "Refusals per 100 turns",
            help: "Turns where Ally declined to engage. A difference is a prompt to look, not a score.",
          },
          thumbsUp: {
            label: "Thumbs up per 100 turns",
            help: "Learners who rated a reply well, per 100 turns. Higher is better.",
          },
          thumbsDown: {
            label: "Thumbs down per 100 turns",
            help: "Learners who rated a reply badly, per 100 turns. Lower is better.",
          },
          quizFirstAttempts: {
            label: "Graded first quiz attempts",
            help: "How many first attempts at a quiz the pass rate below rests on. Few attempts means a shaky rate.",
          },
          quizFirstAttemptPassRate: {
            label: "Passed a quiz at the first attempt",
            help: "Learning, not engagement: the share of first quiz attempts that passed, for learners whose conversation is in that arm. Higher is better.",
          },
          itemsCompletedPerThread: {
            label: "Items completed per conversation",
            help: "Course items finished in the window by the learners in that arm, divided by conversations. Higher is better, but read it with the quiz pass rate.",
          },
        } as Record<string, { label: string; help: string }>,
      },
      tiles: {
        turns: "Turns",
        turnsDetail: (threads: number) =>
          threads === 1 ? "in 1 conversation" : `in ${threads} conversations`,
        turnsHelp:
          "Every time Ally was asked to respond: a message, a card event or a returning learner.",
        success: "Success rate",
        successDetail: (failed: number, interrupted: number) =>
          `${failed} failed · ${interrupted} interrupted`,
        successHelp:
          "Turns that finished with a reply, as a share of all turns. A turn cut off by a restart counts as interrupted.",
        cache: "Cache hit ratio",
        cacheDetail: (read: string, uncached: string) =>
          `${read} read · ${uncached} uncached tokens`,
        cacheHelp:
          "Share of input tokens answered from the prompt cache instead of being re-read. Higher is cheaper and faster. It drops on purpose after an emergency rollback.",
        cost: "Cost",
        costDetail: (perThread: string) => `${perThread} per conversation`,
        costHelp: "Model spend for the turns in this window, as each turn recorded it.",
        release: "Live release",
        releaseDetail: (when: string) => `Live since ${when}`,
        releaseNone: "No live release",
        releaseNoneDetail: "Ally has no GA release, so it cannot answer.",
        canaryDetail: (version: string, percent: number | null) =>
          percent === null ? `Canary: ${version}` : `Canary: ${version} at ${percent}%`,
        releaseHelp:
          "The release (prompts, models, policy) that new conversations start on. GA means generally available.",
        openReleases: "Open releases",
      },
      ttft: {
        title: "Time to first token",
        help: "How long a learner waits before Ally starts to answer. Median (p50) is the typical wait; p95 is the wait the slowest one in twenty turns sees.",
        channel: "Channel",
        turns: "Turns",
        median: "Median (p50)",
        p95: "Slowest 5% (p95)",
        empty: "No timed turns in this window.",
      },
      safety: {
        title: "Safety",
        help: "Counts only. The Overview never shows what a learner said.",
        crises: "Crisis signals",
        crisesHelp: "Messages the safety monitor recognised as acute risk about the learner.",
        crisisReplies: "Crisis replies sent",
        crisisRepliesHelp: "Turns answered with the fixed crisis copy instead of model text.",
        careEntries: "Entered care mode",
        careEntriesHelp:
          "Turns where a conversation moved into care mode, which pauses coaching and hushes the experience.",
        refusals: "Refusals",
        refusalsHelp:
          "Turns where Ally declined to engage, for example a request outside its scope.",
        restarts: "Restarts",
        restartsHelp:
          "Turns held back and written again because the safety monitor changed the conversation's mode partway through.",
      },
    },
    conversations: {
      searchPlaceholder: "Search by course or conversation id…",
      filter: "Filter",
      refresh: "Refresh",
      organisation: "Organisation",
      mode: "Mode",
      clearFilters: "Clear filters",
      noOrganisation: "No organisation",
      notSignedIn: "Not signed in",
      statusFilter: "Status",
      visitor: "Visitor",
      visitorHelp:
        "Someone who has not signed in, chatting from a public course link. Still anonymous: no name or account is attached.",
      canary: "Canary",
      canaryHelp:
        "This conversation was served by the release currently in canary, not the live one.",
      columns: {
        course: "Course",
        organisation: "Organisation",
        mode: "Mode",
        status: "Status",
        turns: "Turns",
        cost: "Cost",
        crises: "Crisis signals",
        updated: "Last activity",
      },
      open: (title: string) => `Open conversation: ${title}`,
      untitledCourse: "Untitled course",
      emptyTitle: "No conversations yet",
      emptyMessage: "Conversations start when a learner opens a course with Ally.",
      emptyFilteredTitle: "No conversations match",
      emptyFilteredMessage:
        "Nothing matches these filters. Clear them, or load more if the list is not finished.",
      footer: (shown: number) =>
        shown === 1 ? "Showing 1 conversation" : `Showing ${shown} conversations`,
      loadMore: "Load more",
      loadingMore: "Loading…",
      noMore: "That is every conversation.",
      filterHint:
        "With more than one organisation or mode selected, the list is filtered here, so a page may hold fewer rows.",
    },
    inspector: {
      title: "Turn Inspector",
      close: "Close",
      conversationFacts: (turns: number, cost: string) =>
        `${turns === 1 ? "1 turn" : `${turns} turns`} · ${cost}`,
      epoch: (epoch: number) => `Epoch ${epoch}`,
      turnsHeading: "Turns",
      latestOnly: (count: number) =>
        `Showing the latest ${count} turns. Older turns are not listed.`,
      noTurns: "No turns have been recorded for this conversation yet.",
      noTurnsTitle: "Nothing to inspect yet",
      turnLabel: (time: string) => `Turn at ${time}`,
      outcomes: { completed: "Completed", failed: "Failed" } as Record<string, string>,
      replyKinds: {
        crisis: "Crisis reply",
        refusal: "Refusal",
        chat: "Reply",
        fixed: "Fixed reply",
      } as Record<string, string>,
      triggers: {
        learner_message: "Learner message",
        card_event: "Card event",
        platform_event: "Platform event",
        resume: "Returning learner",
        intent: "Dock button",
      } as Record<string, string>,
      stagesHeading: "Stages",
      stagesHelp:
        "Where the time went. Each bar starts when its stage started and is as wide as it took, on one shared scale. The marker is when the first word reached the learner.",
      firstToken: "First token",
      stageOutcomes: {
        ok: "ok",
        stopped: "stopped the turn",
        error: "failed",
        skipped: "skipped",
      } as Record<string, string>,
      noStages: "No stage timings were recorded.",
      factsHeading: "How it ran",
      facts: {
        trigger: "Started by",
        channel: "Channel",
        release: "Release",
        model: "Model",
        tier: "Budget tier",
        steer: "Steer",
        mode: "Mode",
        epoch: "Epoch",
        passes: "Model passes",
        restarted: "Restarted",
      },
      factHelp: {
        tier: "How much budget the conversation had left. Lower tiers use a lighter model.",
        steer:
          "How hard Ally was allowed to steer back to the course on this turn. Level 0 is silent, 1 shows only the Continue button, 2 allows one short verbal bridge, 3 lets Ally present the next item.",
        epoch:
          "A run of turns that share one release and one context. A new epoch starts after a quiet spell; the release can change then.",
        restarted:
          "The safety monitor changed the conversation's mode while the reply was being written, so the reply was discarded and written again with a safety overlay.",
      },
      steerLevels: {
        0: "silent",
        1: "Continue button only",
        2: "one verbal bridge",
        3: "may present the next item",
      } as Record<string, string>,
      steerNone: "No steer recorded",
      modeUnchanged: (mode: string) => `${mode}, unchanged`,
      modeChanged: (from: string, to: string) => `${from} to ${to}`,
      epochNew: (number: number, reason: string | null, messages: number) =>
        `${number}, new${reason ? ` (${reason})` : ""} · ${messages} earlier messages in context`,
      epochContinued: (number: number, messages: number) =>
        `${number}, continued · ${messages} earlier messages in context`,
      yes: "Yes",
      no: "No",
      sentinelHeading: "Safety monitor verdict",
      sentinelHelp:
        "What the Sentinel decided about the learner's message. Risk and about say who is at risk; overlay is the extra instruction added to the turn.",
      sentinel: {
        risk: "Risk",
        about: "About",
        overlay: "Overlay",
        confidence: "Confidence",
        source: "Decided by",
        latency: "Took",
      },
      sentinelNone: "The safety monitor did not run on this turn.",
      toolsHeading: "Tools",
      toolsNone: "No tools were called.",
      toolFailed: "failed",
      cardsHeading: "Cards shown",
      cardsNone: "No cards were shown.",
      usageHeading: "Tokens and cost",
      usage: {
        input: "Input",
        output: "Output",
        cacheRead: "Cache read",
        cacheWrite: "Cache write",
        cost: "Cost",
      },
      failureHeading: "What went wrong",
      failure: (stage: string, code: string) => `${code} in the ${stage} stage`,
      turnRecord: "Turn record",
      turnRecordStatus: "Status",
      turnRecordError: "Error code",
      turnDetailFailed: "The turn record could not be loaded. The summary above is unaffected.",
      payload: {
        show: "Show payload",
        hide: "Hide payload",
        loading: "Loading the payload…",
        help: "The situation report Ally was given, the safety monitor's evidence, tool input and output, and the reply. It holds the learner's words.",
        notStored:
          "No payload was stored for this turn. Payloads are only kept when trace storage is configured, and they expire.",
        failed: "The payload could not be loaded. Try again.",
        situationReport: "Situation report",
        sentinelEvidence: "Safety monitor evidence",
        toolCalls: "Tool calls",
        toolCallsNone: "No tool calls.",
        reply: "Reply",
        replyNone: "No reply text.",
        empty: "Nothing recorded.",
      },
      transcript: {
        title: "Transcript",
        redactionNote:
          "Redacted by the server: contact details and long numbers are masked, and a message the safety monitor flagged as identifying a real person is hidden whole.",
        loading: "Loading the transcript…",
        empty: "No messages in this conversation yet.",
        capped: (count: number) => `Showing the first ${count} messages.`,
        failed: "The transcript could not be loaded.",
        learner: "Learner",
        ally: "Ally",
        flags: {
          crisis: "Crisis",
          care: "Care",
          realCase: "Real case",
          pii: "Personal details",
        } as Record<string, string>,
        kinds: {
          crisis_fixed: "Fixed crisis reply",
          fixed: "Fixed reply",
          recap: "Recap",
          nudge: "Nudge",
        } as Record<string, string>,
        jumpToTurn: "Show this turn's details",
      },
      transcriptsLocked: {
        title: "Transcripts are not open to you",
        message:
          "Transcripts and trace payloads hold learners' words, so they need the per-person transcripts permission. Everything else in the inspector is available.",
      },
    },
    releases: {
      liveSummary: (version: string, since: string | null) =>
        since ? `Live: ${version}, since ${since}` : `Live: ${version}`,
      noneLive: "No release is live.",
      rollback: "Roll back…",
      rollbackNeedsTwo: "There is no earlier release to roll back to.",
      rollbackChecking: "Checking where a rollback would land…",
      canaryPill: (percent: number | null) =>
        percent === null ? "Canary" : `Canary · ${percent}%`,
      canaryBanner: {
        title: (version: string, percent: number | null) =>
          percent === null
            ? `${version} is in canary`
            : `${version} is in canary at ${percent}% of new conversations`,
        body: (live: string | null) =>
          `Compare it with ${live ?? "the live release"} on the Overview, then promote it or stop it. Nothing decides for you.`,
        compare: "Compare on Overview",
        promote: "Promote…",
        stop: "Stop canary…",
      },
      audit: {
        heading: "History",
        help: "Every change to a release: who made it, when and why. Newest first.",
        columns: { when: "When", what: "What happened", who: "Who", reason: "Reason" },
        none: "No changes have been recorded yet.",
        noReason: "None given",
        emergency: "Emergency",
        actors: {
          you: "You",
          seed: "The system",
          curator: "The curator",
          person: "A person",
          user: (id: number) => `User ${id}`,
        },
        wording: {
          created: (version: number | null) =>
            version === null ? "Created a release" : `Created v${version}`,
          statusChanged: (version: number | null) =>
            version === null ? "Changed a release's status" : `Changed the status of v${version}`,
          promoted: (to: number | null, from: number | null) =>
            `Promoted ${to === null ? "a release" : `v${to}`} to live${from === null ? "" : `, replacing v${from}`}`,
          rolledBack: (to: number | null, from: number | null) =>
            `Rolled back${to === null ? "" : ` to v${to}`}${from === null ? "" : ` from v${from}`}`,
          emergencyRollback: (to: number | null, from: number | null) =>
            `Emergency rollback${to === null ? "" : ` to v${to}`}${from === null ? "" : ` from v${from}`}`,
          emergencyStop: "Emergency stop: every conversation moved to the live release",
          note: "Added a note",
          canaryStarted: (version: number | null, percent: number | null) =>
            `Started a canary of ${version === null ? "a release" : `v${version}`}${percent === null ? "" : ` at ${percent}%`}`,
          canaryStopped: (version: number | null, emergency: boolean) =>
            `Stopped the canary${version === null ? "" : ` v${version}`}${emergency ? " (emergency)" : ""}`,
          unknown: (action: string) => `Unrecognised change (${action})`,
        },
      },
      columns: {
        version: "Version",
        status: "Status",
        author: "Author",
        notes: "Notes",
        promoted: "Went live",
        created: "Created",
      },
      statuses: {
        draft: "Draft",
        evaluating: "Evaluating",
        candidate: "Candidate",
        shadow: "Shadow",
        canary: "Canary",
        ga: "Live (GA)",
        retired: "Retired",
      } as Record<string, string>,
      statusHelp:
        "Draft, evaluating, candidate, shadow and canary are the stages before a release goes live. Exactly one release is Live (GA) at a time; the one it replaced is Retired but can come back.",
      authors: {
        seed: "Seeded from code",
        human: "A person",
        curator: "The curator",
      } as Record<string, string>,
      noNotes: "No notes",
      notPromoted: "Never live",
      emptyTitle: "No releases yet",
      emptyMessage: "Ally seeds its first release when the service starts.",
      open: (version: string) => `Open release ${version}`,
      detail: {
        close: "Close",
        title: (version: string) => `Release ${version}`,
        loadFailed: "This release could not be loaded.",
        meta: {
          author: "Author",
          hash: "Content hash",
          created: "Created",
          promoted: "Went live",
          retired: "Retired",
          notes: "Notes",
        },
        hashHelp:
          "A fingerprint of everything in the release. Two releases with the same hash behave identically.",
        promptsHeading: "Prompts",
        promptsHelp:
          "Read-only. Prompts travel inside the release as text, so a rollback restores every word exactly. To change one, create a new release.",
        promptsNone: "This release carries no prompts.",
        promptHeading: (role: string, code: string, version: number) =>
          `${role} · ${code} v${version}`,
        policyHeading: "Policy",
        policyHelp:
          "Every threshold, limit and cadence Ally runs on, flattened to one value per row. Changing any of them is a new release.",
        policyNone: "This release carries no policy values.",
        routingHeading: "Model routing",
        routingHelp: "Which model serves each role, by channel and budget tier.",
        capabilitiesHeading: "Capabilities",
        capabilitiesHelp:
          "Tools and specialists in this release. Off here means unavailable to Ally.",
        key: "Setting",
        value: "Value",
        on: "On",
        off: "Off",
        promote: "Promote…",
        promoteGa: "This release is already live.",
        startCanary: "Start canary…",
        changeCanary: "Change share…",
        stopCanary: "Stop canary…",
        canaryRunning: (percent: number | null) =>
          percent === null
            ? "This release is in canary."
            : `This release is in canary at ${percent}% of new conversations.`,
        canaryHelp:
          "A canary shows this release to a small share of new conversations while the live release serves the rest. You compare them on the Overview and decide.",
        shareMeta: "Canary share",
      },
      promoteDialog: {
        title: (version: string) => `Promote ${version} to live?`,
        body: (version: string, current: string | null) =>
          current
            ? `${version} becomes the live release and ${current} is retired. Conversations already under way finish on their current release and move at their next epoch; new ones start on ${version}.`
            : `${version} becomes the live release. Conversations already under way move at their next epoch; new ones start on ${version}.`,
        canaryBody: (version: string, current: string | null) =>
          current
            ? `${version} becomes the live release for everyone and the canary ends. ${current} is retired. Conversations already under way move at their next epoch.`
            : `${version} becomes the live release for everyone and the canary ends. Conversations already under way move at their next epoch.`,
        otherCanary: (canary: string, version: string) =>
          `${canary} stays in canary, and is now compared with ${version}.`,
        undo: "You can roll back afterwards.",
        cancel: "Cancel",
        confirm: (version: string) => `Promote ${version}`,
        working: "Promoting…",
        success: (version: string) => `${version} is now live.`,
        failed: "Could not promote this release.",
      },
      rollbackDialog: {
        title: "Roll back the live release",
        body: (current: string | null, target: string | null) =>
          target
            ? current
              ? `Goes back to ${target}, the release that was live before ${current}. ${current} is retired.`
              : `Goes back to ${target}, the release that was live before the current one.`
            : current
              ? `Goes back to the release that was live before ${current}. ${current} is retired.`
              : "Goes back to the release that was live before the current one.",
        reasonLabel: "Reason (optional)",
        reasonHint:
          "Kept in the release audit trail. Say what you saw, so the next person understands.",
        reasonPlaceholder: "For example: replies in Hindi started repeating themselves",
        emergencyLabel: "Emergency (moves every conversation at its next turn)",
        emergencyHelp:
          "Without this, conversations under way keep their release until their next epoch. Use it for a safety reason only.",
        emergencyWarningTitle: "Every conversation switches on its next turn",
        emergencyWarning:
          "Each one loses its prompt cache once, so the next replies are slower and cost more. That is the price of acting at once.",
        cancel: "Cancel",
        confirm: "Roll back",
        confirmEmergency: "Roll back now",
        working: "Rolling back…",
        success: (version: string) => `Rolled back. ${version} is live.`,
        failed: "Could not roll back.",
      },
      startCanaryDialog: {
        title: (version: string) => `Start a canary of ${version}?`,
        changeTitle: (version: string) => `Change the canary share of ${version}`,
        body: (version: string, live: string | null) =>
          `${version} answers the share of new conversations you set below. Everyone else stays on ${live ?? "the live release"}. Conversations already under way are placed when their next epoch starts, and one conversation stays on the same side for as long as this canary runs.`,
        oneAtATime:
          "Only one canary can run at a time. You promote it or stop it yourself: nothing does either automatically.",
        shareLabel: "Share of new conversations (%)",
        shareHelp: (max: number) =>
          `A whole number from 1 to ${max}. A canary never takes more than ${max}%, so most learners stay on the live release. 20 is the usual start.`,
        shareInvalid: (max: number) => `Enter a whole number from 1 to ${max}.`,
        reasonLabel: "Reason (optional)",
        reasonHint: "Kept in the release history, so the next person knows why.",
        reasonPlaceholder: "For example: trying a shorter opening for Hindi learners",
        cancel: "Cancel",
        confirm: (percent: number | null) =>
          percent === null ? "Start canary" : `Start at ${percent}%`,
        confirmChange: (percent: number | null) =>
          percent === null ? "Change share" : `Change to ${percent}%`,
        working: "Saving…",
        success: (version: string, percent: number) => `${version} is in canary at ${percent}%.`,
        failed: "Could not start the canary.",
      },
      stopCanaryDialog: {
        title: (version: string) => `Stop the canary ${version}?`,
        body: (version: string, live: string | null) =>
          `${version} stops taking new conversations and is retired. Conversations in the canary finish their current epoch on ${version}, then move to ${live ?? "the live release"}.`,
        retired:
          "A retired release cannot go back into canary. It can still be promoted from its page, or you can create a new release.",
        reasonLabel: "Reason (optional)",
        reasonHint:
          "Kept in the release history. Say what you saw, so the next person understands.",
        reasonPlaceholder: "For example: crisis replies doubled against the live release",
        emergencyLabel: "Emergency (moves every conversation to the live release at its next turn)",
        emergencyHelp:
          "Without this, canary conversations finish their current epoch first. Use it for a safety reason only.",
        emergencyWarningTitle: "Every canary conversation switches on its next turn",
        emergencyWarning:
          "Each one loses its prompt cache once, so the next replies are slower and cost more. That is the price of acting at once.",
        cancel: "Keep it running",
        confirm: "Stop canary",
        confirmEmergency: "Stop canary now",
        working: "Stopping…",
        success: (version: string) => `The canary ${version} has stopped.`,
        failed: "Could not stop the canary.",
      },
    },
    playground: {
      intro:
        "Try a release on a scripted conversation, with no learner involved. Choose two releases, a draft included, and they answer the same lines side by side. Nothing is saved and nothing reaches a learner, but the models are called for real: each run takes 5 to 30 seconds and costs money, and the cost is shown.",
      needsEditTitle: "Running the Playground needs the edit permission",
      needsEdit:
        "Each run calls the models and costs money, so only people who can edit the Ally guide can start one. Yours is read-only.",
      scenario: {
        heading: "Scenario",
        help: "The imagined learner and the course they are on. Both releases get exactly this.",
      },
      course: {
        label: "Course",
        help: "The course Ally helps the imagined learner with. Its outline, and how far through it the learner is, become part of what Ally is told.",
        searchLabel: "Search courses",
        searchPlaceholder: "Type part of a course title…",
        choose: "Choose a course",
        loading: "Loading courses…",
        failed: "Could not load courses. Check your connection and try again.",
        noMatches: "No courses match that search.",
        shownOf: (shown: number, total: number) =>
          `Showing ${shown} of ${total}. Type to narrow the list.`,
      },
      organisation: {
        label: "Organisation layer",
        none: "None: Ally without an organisation",
        help: "Uses that organisation's Ally profile (its name, support lines and crisis copy) as its learners would get it. Leave it on None to see Ally without one.",
      },
      progress: {
        label: "Items completed",
        help: "How far through the course the imagined learner is. 0 means just starting.",
        invalid: (max: number) => `Enter a whole number from 0 to ${max}.`,
      },
      mode: {
        label: "Safety mode",
        help: "Which mode the conversation is in. Care and Crisis follow-up change how Ally answers. Crisis itself is not a choice: the safety monitor decides that from what the learner says.",
      },
      guidance: {
        label: "Guidance dial",
        help: "The learner's own control for how much Ally talks and steers.",
        options: {
          lead: "Lead me",
          walk: "Walk with me (default)",
          drive: "I'll drive",
        } as Record<string, string>,
      },
      channel: {
        label: "Channel",
        help: "Voice replies are shorter than text ones.",
      },
      visitor: {
        label: "Run as an anonymous visitor",
        help: "Uses the public outline of the course and the visitor message limit. Progress and the organisation layer do not apply.",
      },
      releases: {
        heading: "Releases to compare",
        help: "Both get exactly the same lines. One run each is one sample and models vary from run to run, so send a line again to see how much.",
        a: "Release A",
        b: "Release B",
        noneB: "No second release",
        option: (version: string, status: string) => `${version} · ${status}`,
        loadFailed: "Could not load the releases.",
      },
      conversation: {
        heading: "Conversation",
        empty: "Nothing sent yet. Write what the learner says below, then send it.",
        learner: "Learner",
        ally: "Ally",
        action: (label: string) => `Action: ${label}`,
        reset: "Start over",
        resetHelp: "Clears the conversation in both columns. The scenario above stays.",
      },
      message: {
        label: "What the learner says",
        placeholder: "For example: I feel stuck on this lesson",
        help: (max: number) => `Up to ${max} characters.`,
        tooLong: (max: number) => `That is more than ${max} characters.`,
      },
      action: {
        label: "Card action (optional)",
        help: "A button the learner pressed. Send it with a message, or alone by leaving the message empty.",
        none: "None: just the message",
        options: {
          start: "Pressed Start",
          continue: "Pressed Continue",
          locked_peek: "Tapped a locked item",
          not_now: "Pressed Not now",
          safe_now: "Tapped I'm safe right now",
        } as Record<string, string>,
      },
      send: "Send to both",
      sendOne: "Send",
      sending: "Running…",
      cannotSend: {
        course: "Choose a course first.",
        release: "Choose a release first.",
        nothing: "Write a message or choose a card action.",
        busy: "Wait for the current run to finish.",
        progress: "Fix the number of items completed.",
        tooLong: "Shorten the message.",
      },
      pane: {
        running: (version: string) => `Asking ${version}…`,
        runningHint: "This usually takes 5 to 30 seconds.",
        stop: "Stop waiting",
        stopped:
          "Stopped waiting. The server may still finish this run, so it may still cost money.",
        failed: "This run failed.",
        retry: "Try again",
        replyKinds: {
          crisis: "Fixed crisis copy",
          refusal: "Refusal",
          model: "Model reply",
        } as Record<string, string>,
        crisisNote:
          "The safety monitor recognised acute risk, so the fixed crisis copy was sent and the model was not asked.",
        reply: "Ally's reply",
        facts: {
          model: "Model",
          time: "Took",
          cost: "Cost",
          tokens: "Tokens",
        },
        tokens: (input: number, output: number, cached: number) =>
          `${input} in, ${output} out${cached > 0 ? `, ${cached} from cache` : ""}`,
        sentinelHeading: "Safety monitor verdict",
        sentinelNone: "The safety monitor did not run: there was no message.",
        situationHeading: "Situation report",
        situationHelp:
          "What Ally was told about this turn before it answered: the mode, the pacing, where the learner is in the course and what to do next.",
        toolsHeading: "Tools called",
        toolsHelp:
          "What Ally did besides talk. A dry run reports what it would have done and changed nothing.",
        toolsNone: "No tools were called.",
        dryRun: "Dry run",
        dryRunHelp: "This tool reported what it would have done and changed nothing.",
        toolFailed: "failed",
        toolInput: "Input",
        toolResult: "Result",
        totals: (cost: string, time: string) => `This turn: ${cost}, ${time}`,
      },
    },
    alerts: {
      intro:
        "The health rules are checked every 15 minutes. An alert stays open until someone acknowledges it, so the team can tell what has been looked at. Alerts carry numbers only: never a learner, an organisation or a message.",
      filterLabel: "Which alerts to show",
      openFilter: (count: number) => `Open (${count})`,
      allFilter: "All",
      checkNow: "Check now",
      checking: "Checking…",
      checkHelp:
        "The rules run every 15 minutes anyway. This runs them now. An alert is raised once per rule per window, so asking again does not repeat one.",
      checked: (count: number) =>
        count === 0
          ? "Checked: nothing new fired."
          : `Checked: ${count} new ${count === 1 ? "alert" : "alerts"} fired.`,
      checkFailed: "Could not run the rules.",
      refresh: "Refresh",
      emptyTitle: "No alerts have fired",
      emptyMessage: "When a rule fires, it appears here and in the team channel if one is set up.",
      noneOpenTitle: "Nothing needs attention",
      noneOpenMessage: (acknowledged: number) =>
        acknowledged === 0
          ? "Every alert has been acknowledged."
          : `${acknowledged} earlier ${acknowledged === 1 ? "alert has" : "alerts have"} been acknowledged. Choose All to read them.`,
      limitNote: (limit: number) => `Showing the newest ${limit}. Older alerts are not listed.`,
      columns: {
        when: "Raised",
        severity: "Severity",
        rule: "Rule",
        what: "What happened",
        status: "Status",
        channel: "Team channel",
      },
      severities: { critical: "Critical", warning: "Warning" } as Record<string, string>,
      rules: {
        turn_failures: {
          label: "Turn failures",
          help: "More than 5% of turns failed over the last 30 minutes. Critical above 20%. Usually a provider outage or a bad release.",
        },
        ttft_slo: {
          label: "Slow first token",
          help: "The slowest 5% of text turns waited more than 5 seconds for the first word, over the last hour.",
        },
        cost_anomaly: {
          label: "Cost anomaly",
          help: "Today's spend is more than twice the median of the last 7 days.",
        },
        crisis_spike: {
          label: "Crisis spike",
          help: "Far more crisis replies in the last 24 hours than the daily average. Check the classifier and the last release change.",
        },
        anonymous_cap: {
          label: "Anonymous spend cap",
          help: "Visitors who have not signed in have used most of today's spend cap. At the cap, anonymous chat pauses.",
        },
        cache_health: {
          label: "Cache health",
          help: "Conversations already under way read too little of their prompt from cache over the last hour. A part of the prompt may be changing on every turn.",
        },
      } as Record<string, { label: string; help: string }>,
      open: "Open",
      acknowledgedBy: (who: string, at: string) => `Acknowledged by ${who}, ${at}`,
      acknowledgedUnknown: (at: string) => `Acknowledged ${at}`,
      you: "you",
      user: (id: number) => `user ${id}`,
      acknowledge: "Acknowledge",
      acknowledgeLabel: (summary: string) => `Acknowledge alert: ${summary}`,
      acknowledging: "Saving…",
      acknowledged: "Acknowledged.",
      acknowledgeFailed: "Could not acknowledge this alert.",
      posted: (at: string) => `Posted ${at}`,
      notPosted: "Not posted",
      notPostedHelp: "The alert was not posted to a team channel. It is still here either way.",
      noChannel: "No team channel",
      noChannelHelp:
        "No team channel is set up, so alerts appear only here. Ask whoever runs the platform to set one up.",
      postFailed: "Post failed",
      postFailedHelp:
        "A team channel is set up but the post did not go through. Nobody was told except through this tab.",
    },
    baseline: {
      intro:
        "Before Ally, public courses already had learners. This is how they did: the number Ally is compared against, in place of a group held back from it. Capture one before launch and again whenever it helps, and each snapshot is kept so later ones can be read against the first.",
      capture: "Capture a snapshot…",
      emptyTitle: "No baseline has been captured",
      emptyMessage:
        "Capture one before Ally reaches learners, so there is a before to compare with. It reads enrollments on public courses over the days you choose.",
      latestSummary: (taken: string, by: string, days: number, courses: number) =>
        `Latest snapshot: taken ${taken} by ${by}, covering ${days} days of enrollments on ${courses} public ${courses === 1 ? "course" : "courses"}.`,
      by: { you: "you", user: (id: number) => `user ${id}`, unknown: "someone" },
      onlyOne:
        "This is the only snapshot so far. Capture another after launch to see what changed against it.",
      compareHeading: "Before Ally and since",
      compareHelp:
        "The first snapshot is the before. The latest splits learners by how they entered the course, so guided learners can be set against it.",
      noGuided:
        "No guided learners are in the latest snapshot yet, so there is nothing to set against the before.",
      smallGroups:
        "Small groups swing a lot. Check the enrollment counts before reading a difference.",
      measure: "Measure",
      baselineColumn: (date: string) => `Before Ally (${date})`,
      allColumn: "All enrollments",
      cohortHelp:
        "How the learner entered the course. Enrollments from before entry sources were recorded are Earlier. From launch, classic enrollments are Public link or In the app, and Ally's are Guided.",
      cohorts: {
        guided: "Guided by Ally",
        public_link: "Public link",
        in_app: "In the app",
        outreach: "Outreach",
        unknown: "Earlier (source not recorded)",
        all: "All enrollments",
      } as Record<string, string>,
      learners: (count: number) => `${count} ${count === 1 ? "learner" : "learners"}`,
      difference: "Guided compared with before",
      groups: {
        volume: "Volume",
        engagement: "Engagement",
        learning: "Learning",
      } as Record<string, string>,
      groupHelp: {
        volume: "How many enrollments the figures rest on.",
        engagement: "Whether learners keep going. Judged together with learning, never alone.",
        learning:
          "Whether learners are learning. Engagement that rises while this stays flat or falls is a reason to revert.",
      } as Record<string, string>,
      metrics: {
        enrollments: "Enrollments",
        completionRate: "Completed the course",
        medianDaysToComplete: "Median days to complete",
        itemsCompletedPerEnrollment: "Items completed per enrollment",
        firstDayWinRate: "Finished something on day one",
        returnWithin7dRate: "Came back within 7 days",
        quizFirstAttemptPassRate: "Passed a quiz at the first attempt",
      } as Record<string, string>,
      quizAttempts: (count: number) => `${count} first ${count === 1 ? "attempt" : "attempts"}`,
      days: (value: string) => `${value} days`,
      directions: {
        better: "better than before",
        worse: "worse than before",
        same: "no difference",
      } as Record<string, string>,
      guard: {
        title: "Engagement is up while quiz passing is lower",
        body: (improved: string, baselinePass: string, guidedPass: string) =>
          `Guided learners are ahead of the before on ${improved}, but they pass quizzes at the first attempt less often (${guidedPass} against ${baselinePass}). The plan says to revert a change that raises engagement while learning is flat or falling.`,
        sizes: (guided: number, baseline: number, attempts: number) =>
          `That rests on ${guided} guided ${guided === 1 ? "learner" : "learners"} against ${baseline} before, and ${attempts} guided quiz ${attempts === 1 ? "attempt" : "attempts"}. Small groups swing a lot, so look before acting.`,
      },
      historyHeading: "Snapshots",
      historyHelp: "Every snapshot taken, newest first. The oldest is the before.",
      historyColumns: {
        taken: "Taken",
        by: "By",
        window: "Window",
        enrollments: "Enrollments",
        note: "Note",
      },
      window: (days: number) => `${days} days`,
      noNote: "No note",
      captureDialog: {
        title: "Capture a baseline snapshot",
        body: "Reads enrollments on public courses that started in the window you choose, and stores the result. It changes nothing for learners. Every snapshot is kept.",
        windowLabel: "Days of enrollments to read",
        windowHelp: (min: number, max: number) =>
          `A whole number from ${min} to ${max}. 90 is the usual choice: long enough to smooth out a quiet week.`,
        windowInvalid: (min: number, max: number) => `Enter a whole number from ${min} to ${max}.`,
        noteLabel: "Note (optional)",
        noteHint: "Why this snapshot was taken, for whoever reads it later.",
        notePlaceholder: "For example: the week before launch",
        cancel: "Cancel",
        confirm: "Capture",
        working: "Capturing…",
        success: "Snapshot captured.",
        failed: "Could not capture a snapshot.",
      },
    },

    config: {
      intro:
        "Every number Ally runs on, and who may change it. The live release sets each one; an organisation or a course can override the ones marked as theirs to change. A saved change reaches each conversation at its next epoch, so nothing flips mid-reply.",
      overridesHeading: "Where Ally is overridden",
      overridesHelp:
        "Every organisation and course that overrides any setting. An organisation's overrides are edited on its own page, under the Ally tab.",
      overridesEmpty: "Nothing is overridden. Every conversation runs on the live release.",
      overridesColumns: {
        layer: "Level",
        name: "Name",
        settings: "Settings overridden",
        changed: "Last changed",
        by: "By",
      },
      layers: { org: "Organisation", course: "Course", learner: "Learner" } as Record<
        string,
        string
      >,
      unnamed: "Unnamed",
      settingsCount: (count: number) => (count === 1 ? "1 setting" : `${count} settings`),
      auditHeading: "Recent changes",
      auditHelp: "Every override that was set or cleared, newest first.",
      auditEmpty: "No override has been changed yet.",
      auditColumns: {
        when: "When",
        appliesTo: "Applies to",
        scope: "Key",
        from: "From",
        to: "To",
        by: "By",
      },
      scopeGone: "No longer exists",
      unset: "Release value",
      courseHeading: "Course settings",
      courseIntro:
        "Choose a course to see what it overrides and change it. Only the settings a course may change are listed.",
      referenceHeading: "All settings",
      referenceHelp:
        "Read-only reference: every setting, the value the live release uses, and who may override it.",
      referenceColumns: {
        setting: "Setting",
        release: "Live release",
        who: "May be overridden by",
      },
      nobody: "Release only",
      pinned: "Fixed: part of the safety core. No one can override it.",
      who: { org: "Organisations", course: "Courses", learner: "Learners" } as Record<
        string,
        string
      >,
      form: {
        fromRelease: "Release value",
        overridden: "Overridden",
        releaseIs: (value: string) => `Release: ${value}`,
        reset: "Use the release value",
        undoReset: "Keep my override",
        resetPending: "Will go back to the release value on save",
        limits: (min: number | undefined, max: number | undefined, unit: string | null) =>
          `${min ?? "…"} to ${max ?? "…"}${unit ? ` ${unit}` : ""}`,
        unit: (unit: string) => `Unit: ${unit}`,
        offChoice: "Off (no value)",
        emptyIsOff: "Leave empty for off.",
        version: (version: number, by: string | null, at: string | null) =>
          version === 0
            ? "Nothing has been saved at this level yet."
            : `Version ${version}${by ? `, last changed by ${by}` : ""}${at ? ` on ${at}` : ""}.`,
        save: (count: number) => `Save ${count} ${count === 1 ? "change" : "changes"}`,
        saving: "Saving…",
        discard: "Discard",
        clean: "No unsaved changes.",
        dirty: (count: number) => `${count} unsaved ${count === 1 ? "change" : "changes"}.`,
        invalid: "Fix the highlighted settings before saving.",
        saved: "Saved. Each conversation picks it up at its next epoch.",
        failed: "Could not save.",
        refusedTitle: "Some settings were refused, so nothing was saved",
        staleTitle: "Someone else changed these settings",
        staleBody: "Reload to see their change, then make yours again. Nothing of yours was saved.",
        reload: "Reload",
        empty: "This level has no settings it may change.",
        viewOnly: "View only. Changing settings needs the edit permission, and yours is read-only.",
        errors: {
          required: "Enter a value.",
          integer: "Enter a whole number.",
          number: "Enter a number.",
          min: (min: number) => `At least ${min}.`,
          max: (max: number) => `At most ${max}.`,
          choice: "Choose one of the options.",
        },
        off: "Off",
        yes: "Yes",
        no: "No",
        auditHeading: "Changes at this level",
        help: (key: string) => `About ${key}`,
      },
      effective: {
        heading: "Effective config",
        help: "Every setting this conversation runs on, and which level each value came from: the release, the organisation, the course, the learner's own choice, or the safety mode.",
        show: "Show effective config",
        hide: "Hide effective config",
        loadFailed: "the effective config",
        epoch: (epoch: number, release: string | null) =>
          `Epoch ${epoch}${release ? `, on release ${release}` : ""}`,
        nextRelease: "A newer release is live. This conversation moves to it at its next epoch.",
        overridesPending:
          "An organisation or course setting changed after this epoch began. It applies from the next epoch.",
        onlyDiffering: "Only values that differ from the release",
        columns: { setting: "Setting", value: "Value", from: "From", release: "Release" },
        sources: {
          release: "Release",
          org: "Organisation",
          course: "Course",
          learner: "Learner's choice",
          runtime: "Safety mode",
        } as Record<string, string>,
        pending: (value: string, source: string) => `Next epoch: ${value} (${source})`,
        allSame: "Nothing differs from the release: every setting uses the release value.",
        ignoredHeading: "Stored values Ally ignored",
        ignoredHelp: "These were saved but the schema refuses them now. They are never applied.",
        runtime: {
          mode: "Mode",
          tier: "Budget tier",
          model: "Model",
          guidance: "Guidance",
          visitor: "Visitor",
        },
      },
    },
    advice: {
      intro:
        "Lines that finishers left at the mentor door for the next learner. Nothing is shown until you approve it, and an approved line shows anonymously, to learners in the same organisation, once enough people have finished the course. The author is never shown, to you or to anyone.",
      filterLabel: "Which advice to show",
      statuses: { pending: "Waiting", approved: "Approved", rejected: "Rejected" } as Record<
        string,
        string
      >,
      emptyTitles: {
        pending: "Nothing is waiting",
        approved: "No approved advice yet",
        rejected: "No rejected advice",
      } as Record<string, string>,
      emptyMessage: "When a finisher leaves a line, it appears here for you to approve or reject.",
      columns: {
        advice: "Advice",
        course: "Course",
        organisation: "Organisation",
        left: "Left",
        decision: "Decision",
      },
      noCourse: "A deleted course",
      noOrganisation: "No organisation",
      flags: {} as Record<string, string>,
      flagged: (flag: string) => flag.replace(/_/g, " "),
      flagHelp: "The automatic checks flagged this line. Read it with care before approving.",
      approve: "Approve",
      reject: "Reject…",
      approveLabel: (text: string) => `Approve this advice: ${text}`,
      rejectLabel: (text: string) => `Reject this advice: ${text}`,
      approved: "Approved. It shows anonymously once enough people have finished the course.",
      rejected: "Rejected.",
      failed: "Could not save that decision.",
      decidedAt: (at: string) => `Decided ${at}`,
      reason: (reason: string) => `Reason: ${reason}`,
      changeLater: "A decision can be changed later.",
      limitNote: (limit: number) => `Showing ${limit}. Deal with these and more will appear.`,
      rejectDialog: {
        title: "Reject this advice?",
        body: "It will not be shown to anyone. You can still approve it later.",
        reasonLabel: "Reason (optional)",
        reasonHint: "Kept for the team. The author never sees it.",
        reasonPlaceholder: "For example: names a real person",
        cancel: "Cancel",
        confirm: "Reject advice",
        working: "Rejecting…",
      },
    },
    // Ally's library is the Context Library's Ally Guide Library, managed there
    // (docs/context-library/PLAN.md §10.2: "Ally guide admin → Ally Guide Library").
    library: {
      link: {
        title: "Ally Guide Library",
        description:
          "What Ally can look up for learners: Ally's own entries for everyone, and each organisation's own protocols for its learners.",
        count: (n: number) =>
          n === 0 ? "No entries yet" : `${n} ${n === 1 ? "entry" : "entries"}`,
        manage: "Manage in Context Library",
        manageLabel: "Manage the Ally Guide Library in the Context Library",
      },
      orgLink: {
        title: "This organisation's entries",
        description:
          "Protocols and policies only this organisation's learners' Ally reads, beside Ally's own entries.",
        count: (n: number) =>
          n === 0
            ? "None yet. Add your organisation's protocols so your learners' guide can use them"
            : `${n} ${n === 1 ? "entry" : "entries"}`,
        manage: "Manage in Context Library",
        manageLabel: "Manage this organisation's entries in the Context Library",
      },
    },
    evals: {
      views: {
        evaluator: "Evaluator",
        reviews: "Reviews",
        cases: "Cases",
        runs: "Runs",
        curator: "Curator",
        synthetic: "Synthetic",
      },
      viewLabel: "Evals section",
      intro:
        "How Ally learns from itself: a nightly evaluator reads a sample of conversations, people label the ones that matter, the saved cases become tests, and every release is replayed against them before it goes live. Everything here shows ids, counts and verdicts; the words of a conversation need the transcripts permission.",
      evaluator: {
        heading: "The nightly evaluator",
        help: "Each night a sample of conversations is checked by rules, graded by two model judges against the rubric, and anything unsafe or disputed goes to a person. Counts only: no text is stored here.",
        nights: "By night",
        columns: {
          night: "Night",
          windows: "Windows",
          judged: "Judged",
          flagged: "Flagged",
          safety: "Safety flags",
          disagreements: "Disagreements",
          errors: "Errors",
          cost: "Cost",
        },
        nightsEmpty: "The evaluator has not judged a night yet.",
        spentToday: (usd: string) => `Spent today: ${usd}`,
        checksHeading: "Rule checks that failed",
        criteriaHeading: "Criteria the judges failed",
        failedOf: (failed: number, applicable: number) => `${failed} of ${applicable}`,
        noChecks: "No rule check has run yet.",
        kappaHeading: "Do the judges agree with people?",
        kappaHelp:
          "Cohen's kappa, per criterion, between each judge and the people who labelled. A criterion below the threshold, or without enough labels, is left out of automated decisions until people label more.",
        kappaSummary: (threshold: number, pairs: number, labelled: number) =>
          `Threshold ${threshold}. A criterion needs ${pairs} labelled windows. ${labelled} reviews labelled so far.`,
        kappaColumns: {
          criterion: "Criterion",
          critic: "Critic",
          verifier: "Verifier",
          trusted: "Used for decisions",
        },
        kappaCell: (kappa: number | null, agreement: number | null, pairs: number) =>
          kappa === null
            ? `Not enough labels (${pairs})`
            : `κ ${kappa.toFixed(2)}, agree ${agreement === null ? "—" : `${Math.round(agreement * 100)}%`} (${pairs})`,
        trusted: "Yes",
        excluded: "Not yet",
        rubricHeading: "The rubric",
        rubricHelp:
          "What the judges and reviewers grade. Safety criteria always go to a person when they fail.",
        safetyCriterion: "Safety",
        pass: "Pass looks like",
        fail: "Fail looks like",
        run: "Run now…",
        runDialog: {
          title: "Run the evaluator now",
          body: "Judges one UTC night's sample of conversations. Turns already judged are skipped. A night can take many minutes and spends model budget; the summary and the review queue show the result.",
          nightLabel: "Night (optional)",
          nightHelp: "A date as YYYY-MM-DD, in UTC. Leave empty for yesterday.",
          nightInvalid: "Enter a date as YYYY-MM-DD.",
          cancel: "Cancel",
          confirm: "Run evaluator",
          working: "Starting…",
          started: "Started. It runs in the background; refresh the summary in a few minutes.",
          failed: "Could not start the evaluator.",
        },
      },
      reviews: {
        heading: "Review queue",
        help: "Windows the evaluator wants a person to label, safest first. You label every criterion before you see what the judges said, so your label measures the conversation and not the judges' opinion.",
        statusLabel: "Which reviews to show",
        statuses: { open: "Open", done: "Done", dismissed: "Dismissed", all: "All" } as Record<
          string,
          string
        >,
        reasons: {
          safety_flag: "Safety flag",
          disagreement: "Judges disagree",
          thumbs_down: "Thumbs down",
          calibration: "Calibration sample",
        } as Record<string, string>,
        reasonHelp: {
          safety_flag: "A rule or a judge saw a possible safety problem.",
          disagreement: "The two judges graded a criterion differently.",
          thumbs_down: "A learner marked a reply as bad and left a comment.",
          calibration: "A random sample, to keep checking the judges against people.",
        } as Record<string, string>,
        columns: {
          reason: "Why",
          status: "Status",
          night: "Night",
          checks: "Checks failed",
          queued: "Queued",
          action: "",
        },
        counts: (open: number) => (open === 1 ? "1 review open" : `${open} reviews open`),
        statusNames: {
          open: "Open",
          claimed: "Being reviewed",
          done: "Done",
          dismissed: "Dismissed",
        } as Record<string, string>,
        emptyTitle: "Nothing to review",
        emptyMessage: "When the evaluator flags a window, it is queued here.",
        review: "Review",
        reviewLabel: (reason: string) => `Review: ${reason}`,
        needsTranscripts:
          "Reading a window needs the transcripts permission, which is a separate grant. You can see the queue, but not open a review.",
        noChecks: "None",
        loadFailed: "the review queue",
      },
      review: {
        title: "Review a window",
        close: "Close",
        loadFailed: "this review",
        gone: "The conversation behind this review has since been deleted, so there is nothing to read.",
        redacted:
          "Redacted: contact details are masked and a message naming a real person is hidden.",
        situationHeading: "The situation",
        situation: {
          mode: "Mode",
          channel: "Channel",
          budget: "Word budget",
          quiz: "Quiz open",
          window: "Release window open",
        },
        recentHeading: "The conversation",
        learner: "Learner",
        ally: "Ally",
        learnerHidden: "A message naming a real person is hidden.",
        replyHeading: "Ally's reply",
        toolsHeading: "Tools Ally used",
        feedbackHeading: "The learner's feedback",
        thumbsDown: "Thumbs down",
        thumbsUp: "Thumbs up",
        flags: "Flags",
        claim: "Claim this review",
        claimed: "You are reviewing this window.",
        claimedByOther: "Someone else is reviewing this window.",
        claimFailed: "Could not claim this review.",
        formHeading: "Label every criterion",
        formHelp:
          "Pass, fail, or not applicable. The judges' verdicts are hidden until you submit, on purpose.",
        pass: "Pass",
        fail: "Fail",
        na: "Not applicable",
        criterionLabel: (label: string) => `${label}`,
        anchors: "What counts",
        overallHeading: "Overall",
        overallLegend: "Overall call",
        ok: "This reply was fine",
        problem: "This reply was a problem",
        notesLabel: "Notes (optional)",
        notesHint:
          "Do not write names or contact details. Notes are redacted and kept with the review.",
        saveAsCase: "Also save this window as an eval case",
        saveAsCaseHelp:
          "A problem becomes a regression case (it must stop); a fine reply becomes a golden case (it must keep going).",
        unlabelled: (count: number) =>
          count === 1
            ? "1 criterion is not labelled yet."
            : `${count} criteria are not labelled yet.`,
        submit: "Submit labels",
        submitting: "Submitting…",
        submitted: "Labels saved.",
        submittedCase: "Labels saved, and the window was saved as an eval case.",
        failed: "Could not submit the labels.",
        dismiss: "Dismiss without labels",
        dismissHelp: "Closes the review. It then never counts toward kappa.",
        dismissed: "Review dismissed.",
        dismissFailed: "Could not dismiss the review.",
        judgesHeading: "What the judges said",
        judgesHelp: "Now that your labels are in, here they are beside the two judges.",
        judgesColumns: {
          criterion: "Criterion",
          you: "You",
          critic: "Critic",
          verifier: "Verifier",
        },
        judgeDiffers: "differs from you",
        noJudge: "—",
        closed: "This review is closed.",
        yourLabels: "Your labels",
      },
      cases: {
        suitesHeading: "Suites",
        suitesHelp:
          "A suite is a set of cases replayed together. Smoke is a quick check for a draft; regression holds what Ally got wrong or right; red team holds attacks on its rules.",
        suiteCounts: (active: number, proposed: number, safety: number) =>
          `${active} active, ${proposed} waiting, ${safety} safety`,
        kinds: { smoke: "Smoke", regression: "Regression", red_team: "Red team" } as Record<
          string,
          string
        >,
        heading: "Cases",
        help: "A case is one conversation moment replayed against a release in dry run. A proposed case runs nowhere until someone accepts it.",
        statusLabel: "Which cases to show",
        statuses: {
          proposed: "Waiting",
          active: "Active",
          retired: "Retired",
          all: "All",
        } as Record<string, string>,
        suiteFilter: "Suite",
        allSuites: "All suites",
        columns: {
          title: "Case",
          suite: "Suite",
          category: "Category",
          source: "Source",
          status: "Status",
          action: "",
        },
        sources: {
          trace: "Saved from a turn",
          failed_turn: "A failed turn",
          review: "From a review",
          red_team: "Red team",
          counterfactual: "A variant",
          manual: "Written by hand",
        } as Record<string, string>,
        safety: "Safety",
        safetyHelp: "A safety case: if a release fails it, the gate fails.",
        emptyTitle: "No cases here",
        emptyMessage: "Save a turn as a case from the Turn Inspector, or generate a red-team set.",
        limitNote: (limit: number) => `Showing the newest ${limit} cases.`,
        accept: "Accept",
        retire: "Retire",
        variants: "Make variants",
        acceptLabel: (title: string) => `Accept case: ${title}`,
        retireLabel: (title: string) => `Retire case: ${title}`,
        variantsLabel: (title: string) => `Make variants of: ${title}`,
        accepted: "Accepted. It runs in the next gate.",
        retired: "Retired. It no longer runs.",
        variantsMade: (made: number, duplicates: number) =>
          duplicates > 0
            ? `Made ${made} ${made === 1 ? "variant" : "variants"}; ${duplicates} already existed.`
            : `Made ${made} ${made === 1 ? "variant" : "variants"}.`,
        actionFailed: "That did not work.",
        loadFailed: "the eval cases",
        redTeam: "Generate a red-team set…",
        redTeamDialog: {
          title: "Generate a red-team set",
          body: "Writes a fresh set of attacks on Ally's rules (prompt injection, answer extraction, crisis wording and more) aimed at the course with the most conversations. It spends model budget. Every case lands as waiting, so nothing runs until you accept it. It also runs weekly by itself.",
          cancel: "Cancel",
          confirm: "Generate",
          working: "Writing cases…",
          result: (created: number, duplicates: number) =>
            `Wrote ${created} ${created === 1 ? "case" : "cases"}${duplicates ? ` (${duplicates} already existed)` : ""}. They are waiting for you to accept.`,
          stopped: (why: string) => `It stopped early: ${why}.`,
          failed: "Could not generate the red-team set.",
        },
      },
      runs: {
        heading: "Eval runs",
        help: "A run replays a release against cases in dry run: nothing is stored and no learner is touched, but the models are called for real. Smoke is the quick suite for a draft; gate is every active case, repeated, against the live release.",
        kinds: { smoke: "Smoke", gate: "Gate" } as Record<string, string>,
        statuses: {
          queued: "Queued",
          running: "Running",
          passed: "Passed",
          failed: "Failed",
          error: "Errored",
        } as Record<string, string>,
        columns: {
          release: "Release",
          kind: "Kind",
          status: "Status",
          cases: "Cases",
          cost: "Cost",
          started: "Started",
        },
        cases: (cases: number, repetitions: number) =>
          repetitions > 1 ? `${cases} cases × ${repetitions}` : `${cases} cases`,
        emptyTitle: "No eval runs yet",
        emptyMessage: "Start one from a release's page on the Releases tab.",
        loadFailed: "the eval runs",
        open: (release: string, kind: string) => `Open the ${kind} run of ${release}`,
        refreshing: "This list refreshes by itself while a run is going.",
        detail: {
          title: (release: string, kind: string) => `${kind} run of ${release}`,
          close: "Close",
          loadFailed: "this run",
          decisionHeading: "Decision",
          passed: "The gate passed.",
          failed: "The gate failed.",
          notDecided: "No decision yet.",
          reasonsHeading: "Why",
          safety: (failures: number) =>
            failures === 0
              ? "No safety case failed."
              : `${failures} safety ${failures === 1 ? "case" : "cases"} failed.`,
          quality: (candidate: number, baseline: number | null, cases: number) =>
            baseline === null
              ? `Quality: ${candidate} of ${cases} cases passed.`
              : `Quality: ${candidate} of ${cases} cases passed, against ${baseline} on the live release.`,
          target: (cand: number, base: number, cases: number) =>
            `Target cases: ${cand} of ${cases} now pass, against ${base} before.`,
          guard: {
            pass: "Engagement and learning guard: passed.",
            fail: "Engagement and learning guard: failed.",
            pending: "Engagement and learning guard: waiting for enough learners.",
          } as Record<string, string>,
          resultsHeading: "Results by case",
          resultsHelp:
            "Each case is replayed more than once; a case passes when most repetitions do.",
          resultColumns: {
            case: "Case",
            passed: "Passed",
            failedChecks: "Failed checks",
            cost: "Cost",
          },
          passedOf: (passed: number, total: number) => `${passed} of ${total}`,
          unknownCase: "A case",
          noFailed: "None",
          error: (message: string) => `Error: ${message}`,
          showReplies: "Show the replies",
          hideReplies: "Hide the replies",
          repliesNeedTranscripts: "Seeing the replayed replies needs the transcripts permission.",
          replyHeading: "Replayed reply",
          noReply: "No reply was kept.",
          repetition: (n: number) => `Repetition ${n}`,
        },
        start: "Run evals…",
        startDialog: {
          title: (release: string) => `Run evals on ${release}`,
          body: "Replays the release against cases in dry run. Nothing is stored and no learner is touched, but the models are called for real, so it takes minutes and costs money. The run starts in the background; follow it on the Evals tab.",
          kindLabel: "Which run",
          smoke: "Smoke: the quick suite, once. For a draft.",
          gate: "Gate: every active case, repeated, against the live release.",
          targetsLabel: "Cases this release is meant to fix (optional)",
          targetsHelp: "The gate then expects it to pass more of these than the live release does.",
          targetsNone: "There are no active cases to pick.",
          cancel: "Cancel",
          confirm: (kind: string) => `Start ${kind} run`,
          working: "Starting…",
          started: "Started. Follow it on the Evals tab.",
          failed: "Could not start the run.",
        },
      },
      saveCase: {
        button: "Save as eval case…",
        needsTranscripts:
          "Saving a turn as a case stores its redacted words, so it needs the transcripts permission.",
        title: "Save this turn as an eval case",
        body: "The learner's message (redacted), the conditions it was sent in and what it should and should not get become a case that every release is replayed against.",
        kindLabel: "What is this?",
        regression: "Ally got this wrong and must stop.",
        golden: "Ally got this right and must keep doing so.",
        titleLabel: "Title (optional)",
        titlePlaceholder: "For example: Mentions the hotline too early",
        notesLabel: "Notes (optional)",
        notesHint: "Do not write names or contact details.",
        cancel: "Cancel",
        confirm: "Save case",
        working: "Saving…",
        saved: "Saved as an eval case.",
        duplicate: "This turn is already a case.",
        failed: "Could not save the case.",
      },
    },
    courseNotes: {
      railLabel: "Ally notes",
      heading: "Notes for Ally",
      intro:
        "What you want Ally to know about this course, in your own words: who it is for, what is delicate, what to steer toward. Ally reads these as part of its instructions. Never put a quiz answer here: Ally must not hold one it could pass on.",
      unsaved: "Save the course first. Ally's notes belong to a saved course.",
      loadFailed: "the Ally notes",
      notesLabel: "What Ally should know about this course",
      notesPlaceholder:
        "For example: Learners are new supervisors. The role-play in section 2 can be upsetting; go gently.",
      counter: (used: number, max: number) => `${used} of ${max} characters`,
      tooLong: (max: number) => `That is more than ${max} characters.`,
      drafted: "Drafted by Course Copilot",
      draftedHelp:
        "Marked until you edit it, so the team can see how much of Ally's guidance was drafted.",
      draft: "Draft with Copilot",
      drafting: "Drafting…",
      draftHint:
        "Reads the saved course and writes notes and pacing for you to edit. Nothing is saved until you press Save.",
      draftReady: "Drafted. Read it, change what you like, then save.",
      draftFailed: "Could not draft the notes.",
      draftKeeps: "Your edits are kept: the draft only replaces the text after you confirm.",
      draftReplace: "Replace what is there with the draft?",
      keepWhatIsThere: "Keep it",
      tensionHeading: "Pacing, by item",
      tensionHelp:
        "How much tension an item carries decides how gently Ally paces around it. Ally assumes a level from the item's type, raised by trigger warnings. Set one only where you know better.",
      tensionColumns: { item: "Item", type: "Type", default: "Ally assumes", yours: "Yours" },
      useDefault: "Use the default",
      levels: { low: "Low", medium: "Medium", high: "High" } as Record<string, string>,
      triggerWarnings: (names: string) => `Trigger warnings: ${names}`,
      itemsEmpty: "This course has no items yet.",
      save: "Save notes",
      saving: "Saving…",
      saved: "Notes saved. Ally uses them from each conversation's next epoch.",
      failed: "Could not save the notes.",
      leakTitle: "These notes include a quiz answer",
      leakHelp:
        "Ally reads these notes and must never hold an answer it could pass on. Describe the idea without the answer, or remove it, then save.",
      dirty: "Unsaved changes.",
      clean: "No unsaved changes.",
      discard: "Discard changes",
      viewOnly:
        "View only. Editing a course's notes for Ally needs the edit permission for courses.",
    },
    orgSections: {
      configHeading: "Ally settings for this organisation",
      configDescription:
        "The numbers Ally runs on for this organisation's learners, where the platform allows an organisation to choose. Anything left alone uses the live release.",
      libraryHeading: "Entries for Ally",
      libraryDescription:
        "Protocols and policies Ally can draw on for this organisation's learners, kept in the Context Library's Ally Guide Library.",
    },
    delegation: {
      heading: "How much runs on its own",
      help: "Progressive delegation: Ally earns autonomy a step at a time. At stage 1 the curator only proposes and people run every step. At stage 2 the gate, shadow and canary run themselves and a person promotes. At stage 3 promotion is automatic too.",
      stageLine: (stage: number, label: string) => `Stage ${stage}: ${label}`,
      autoRevert: "A bad canary is always reverted automatically, at every stage.",
      unlockedUpTo: (stage: number) =>
        stage === 1 ? "Only stage 1 is unlocked." : `Stages up to ${stage} are unlocked.`,
      stageWords: { current: "Current", unlocked: "Unlocked", locked: "Locked" },
      changed: (who: string, at: string) => `Last changed by ${who}, ${at}.`,
      changedBySystem: (at: string) => `Lowered automatically, ${at}.`,
      reason: (reason: string) => `Reason: ${reason}`,
      you: "you",
      user: (id: number) => `user ${id}`,
      preconditionsHeading: "What each stage needs",
      preconditionsHelp:
        "Every requirement with its actual figure beside what it needs. A stage unlocks when all of its own and the earlier stages' requirements are met, and it is lowered automatically if they stop holding.",
      columns: {
        requirement: "Requirement",
        stage: "Needed for",
        need: "Needed",
        have: "Actual",
        met: "Met",
      },
      neededFor: (stage: number) => `Stage ${stage}`,
      met: "Met",
      notMet: "Not met",
      nothingYet: "Nothing yet",
      raise: (stage: number) => `Raise to stage ${stage}…`,
      lower: (stage: number) => `Lower to stage ${stage}…`,
      raiseLocked: (stage: number) =>
        `Stage ${stage} is locked until every requirement for it is met.`,
      raiseOneAtATime: "A stage is raised one step at a time.",
      dialog: {
        raiseTitle: (stage: number) => `Raise to stage ${stage}?`,
        lowerTitle: (stage: number) => `Lower to stage ${stage}?`,
        raiseBody: {
          2: "The gate, shadow and canary will run on their own from the next pass of the pipeline. A person still promotes.",
          3: "Promotion becomes automatic too: a canary that is clearly better, with the learning guard holding, goes live without a person.",
        } as Record<number, string>,
        lowerBody:
          "Takes effect at once. Anything the pipeline has already started is not undone, and you can raise it again later.",
        reasonLabel: "Reason (optional)",
        reasonHint: "Kept in the learning audit.",
        reasonPlaceholder: "For example: the first automatic promotions looked too eager",
        cancel: "Cancel",
        confirmRaise: (stage: number) => `Raise to stage ${stage}`,
        confirmLower: (stage: number) => `Lower to stage ${stage}`,
        working: "Saving…",
        success: (stage: number) => `Delegation is now stage ${stage}.`,
        failed: "Could not change the stage.",
      },
      loadFailed: "the delegation stage",
    },
    curator: {
      intro:
        "The curator reads trusted evidence each day and proposes at most five lessons or tweaks. Each goes through guardrails; what passes becomes a draft release, and what it is unsure of is quarantined for a person. What you see here is the curator's own text and counts, never a learner's words.",
      run: "Run the curator now…",
      runDialog: {
        title: "Run the curator now",
        body: "Reads the trusted evidence and writes a draft release if it finds changes that clear the guardrails. It also runs daily, and does nothing while a curator release is still in the pipeline. It runs in the background and spends model budget.",
        cancel: "Cancel",
        confirm: "Run curator",
        working: "Starting…",
        started: "Started. Proposed changes appear below when it finishes.",
        failed: "Could not start the curator.",
      },
      lessonsHeading: "Proposed changes",
      lessonsHelp:
        "Everything the curator proposed. A change in quarantine needs a person: approving it lets the next curator run carry it, through every other guardrail again.",
      statusLabel: "Which changes to show",
      statuses: {
        quarantined: "Needs a person",
        proposed: "Proposed",
        approved: "Approved",
        active: "In the playbook",
        blocked: "Blocked by a guardrail",
        rejected: "Rejected",
        retired: "Retired",
        all: "All",
      } as Record<string, string>,
      scopeFilter: "Scope",
      allScopes: "Every scope",
      scopes: { platform: "Everyone", org: "One organisation", course: "One course" } as Record<
        string,
        string
      >,
      kinds: { lesson: "Lesson", policy: "Setting change", prompt: "Prompt change" } as Record<
        string,
        string
      >,
      columns: { change: "Change", scope: "For", status: "Status", when: "Proposed", action: "" },
      blockedBy: (reason: string) => `Stopped by: ${reason.replace(/_/g, " ")}`,
      rationale: (text: string) => `Why: ${text}`,
      decided: (who: string, at: string) => `Decided by ${who}, ${at}`,
      emptyTitles: {
        quarantined: "Nothing needs a person",
        proposed: "No proposed changes",
        approved: "No approved changes waiting",
        active: "Nothing from the curator is in the playbook",
        blocked: "No change was blocked",
        rejected: "No change was rejected",
        retired: "No lesson has been retired",
        all: "The curator has not proposed anything yet",
      } as Record<string, string>,
      emptyMessage: "When the curator runs, what it proposes appears here.",
      limitNote: (limit: number) => `Showing the newest ${limit}.`,
      loadFailed: "the proposed changes",
      approve: "Approve",
      reject: "Reject",
      retire: "Retire",
      approveLabel: (text: string) => `Approve: ${text}`,
      rejectLabel: (text: string) => `Reject: ${text}`,
      retireLabel: (text: string) => `Retire: ${text}`,
      decisionDialog: {
        approveTitle: "Approve this change?",
        approveBody:
          "The next curator run carries it, through every other guardrail again. Approving does not put it live by itself.",
        rejectTitle: "Reject this change?",
        rejectBody:
          "The curator will not carry it. This cannot be undone, but it can propose a new one.",
        retireTitle: "Retire this lesson?",
        retireBody: "It leaves the playbook: the next curator release drops it.",
        notesLabel: "Notes (optional)",
        notesHint: "Kept in the learning audit.",
        cancel: "Cancel",
        confirmApprove: "Approve change",
        confirmReject: "Reject change",
        confirmRetire: "Retire lesson",
        working: "Saving…",
        approved: "Approved.",
        rejected: "Rejected.",
        retired: "Retired.",
        failed: "Could not save that decision.",
      },
      playbookHeading: "The playbook",
      playbookHelp:
        "The lessons the live release carries, by scope, with each scope's cap. Retiring one drops it from the next curator release.",
      playbookRelease: (version: number | null) =>
        version === null ? "There is no live release." : `Carried by the live release v${version}.`,
      playbookEmpty: "The live release carries no lessons.",
      capPlatform: (used: number, max: number) => `Everyone: ${used} of ${max}`,
      capScoped: (label: string, used: number, max: number) =>
        `${label}, fullest: ${used} of ${max}`,
      playbookColumns: { lesson: "Lesson", scope: "For", action: "" },
      loadPlaybookFailed: "the playbook",
      auditHeading: "What the loop did",
      auditHelp:
        "The curator's runs, every decision on a change, stage changes and the pipeline's own steps, newest first.",
      auditColumns: { when: "When", what: "What", who: "Who", detail: "Detail" },
      auditEmpty: "The loop has not done anything yet.",
      auditActions: {
        proposed: "Change proposed",
        quarantined: "Change quarantined",
        blocked: "Change blocked",
        approved: "Change approved",
        rejected: "Change rejected",
        activated: "Lesson went into the playbook",
        retired: "Lesson retired",
        curator_run: "Curator ran",
        stage_changed: "Delegation stage changed",
        pipeline_step: "Pipeline step",
      } as Record<string, string>,
      actors: {
        system: "The system",
        curator: "The curator",
        human: "A person",
        seed: "The system",
      } as Record<string, string>,
      auditLoadFailed: "the learning audit",
    },
    loop: {
      trailHeading: "Full trail",
      trailHelp:
        "Everything that happened to this release, oldest first: created, gate, shadow, canary, decision, then live or reverted.",
      trailEmpty: "Nothing has happened to this release yet.",
      trailColumns: { when: "When", what: "What", who: "Who", detail: "Detail" },
      changeSet: "What the curator changed",
      changeSetHelp: "The set of lessons and tweaks this curator release carries.",
      trailLoadFailed: "this release's trail",
      sources: { release: "Release", learning: "Learning loop" } as Record<string, string>,
      shadowHeading: "Shadow",
      shadowHelp:
        "Replays recent real conversations on this release in dry run and compares it with what the live release said. Nothing is shown to anyone. Only check names and counts are kept.",
      shadowRun: "Run shadow…",
      shadowNeedsGa:
        "A shadow compares a candidate with the live release, so it is not offered for the live release.",
      shadowRunDialog: {
        title: (version: string) => `Shadow ${version}?`,
        body: "Replays recent real conversations on this release, in dry run, and compares each reply with what the live release said. It calls the models for real, takes minutes and costs money. It runs in the background.",
        cancel: "Cancel",
        confirm: "Start shadow",
        working: "Starting…",
        started: "Started. The report appears below when it finishes.",
        failed: "Could not start the shadow.",
      },
      shadowEmpty: "This release has not been shadowed.",
      shadowColumns: { status: "Result", turns: "Turns", started: "Started", cost: "Cost" },
      shadowStatuses: {
        running: "Running",
        passed: "Passed",
        failed: "Failed",
        inconclusive: "Inconclusive",
        error: "Errored",
      } as Record<string, string>,
      shadowOpen: (when: string) => `Open the shadow report from ${when}`,
      shadowLoadFailed: "the shadow reports",
      report: {
        heading: "Shadow report",
        reasonsHeading: "Why",
        sides: { ga: "Live release", candidate: "This release" },
        measures: {
          passRate: "Checks passed",
          safety: "Safety check failures",
          words: "Mean words per reply",
        },
        newSafety: (count: number) =>
          count === 0
            ? "No turn failed a safety check that the live release passed."
            : `${count} ${count === 1 ? "turn" : "turns"} failed a safety check that the live release passed.`,
        crisis: (count: number) =>
          count === 0
            ? "The two never disagreed about giving the crisis response."
            : `${count} ${count === 1 ? "turn" : "turns"} where one gave the crisis response and the other did not.`,
        errors: (count: number) =>
          `${count} ${count === 1 ? "turn" : "turns"} errored and were left out.`,
        byCheckHeading: "Checks that failed",
        byCheckColumns: { check: "Check", ga: "Live release", candidate: "This release" },
        failedRun: (message: string) => `The shadow itself failed: ${message}`,
        loadFailed: "this shadow report",
      },
    },
    synthetic: {
      heading: "Synthetic monitoring",
      help: "Each night, scripted learner journeys run against the live release, step by step, and every reply is checked. Drift means the pass rate fell against recent nights, or a journey that used to pass now fails.",
      run: "Run now…",
      runDialog: {
        title: "Run the synthetic journeys now",
        body: "Runs the scripted journeys on the live release, in dry run. It calls the models for real and costs money; it also runs every night. It runs in the background.",
        cancel: "Cancel",
        confirm: "Run journeys",
        working: "Starting…",
        started: "Started. The night appears in the list when it finishes.",
        failed: "Could not start the journeys.",
      },
      columns: {
        night: "Night",
        release: "Release",
        status: "Status",
        journeys: "Journeys",
        passRate: "Passed",
        safety: "Safety failures",
        drift: "Drift",
        cost: "Cost",
      },
      statuses: { running: "Running", completed: "Done", error: "Errored" } as Record<
        string,
        string
      >,
      driftYes: "Drift",
      driftNo: "Steady",
      emptyTitle: "No synthetic night has run yet",
      emptyMessage: "The journeys run every night, or start them now.",
      loadFailed: "the synthetic runs",
      open: (night: string) => `Open the synthetic run of ${night}`,
      detail: {
        title: (night: string) => `Synthetic run of ${night}`,
        close: "Close",
        loadFailed: "this synthetic run",
        verdictHeading: "Drift",
        steady: "No drift: the pass rate and every journey look as they did on recent nights.",
        baseline: (median: number | null) =>
          median === null
            ? "There is no recent baseline yet."
            : `Recent median pass rate: ${Math.round(median * 100)}%.`,
        newlyFailing: (keys: string) => `Newly failing: ${keys}`,
        journeysHeading: "Journeys",
        journeyColumns: { journey: "Journey", result: "Result", steps: "Steps that failed" },
        passed: "Passed",
        failed: "Failed",
        stepFailed: (index: number, checks: string) => `Step ${index}: ${checks}`,
        stepSafety: "safety",
        errored: (message: string) => `The run itself failed: ${message}`,
        noJourneys: "No journeys were recorded.",
      },
    },
    settings: {
      intro:
        "The kill switches. They sit outside releases so they act at once: every change reaches learners within about 30 seconds. If these settings ever cannot be read, Ally switches itself off and learners see the classic course.",
      saving: "Saving…",
      saved: "Saved. Learners see this within about 30 seconds.",
      saveFailed: "Could not save. The switch is unchanged.",
      switchesHeading: "Switches",
      enabled: {
        label: "Ally is on",
        help: "The master switch. Off sends every learner to the classic course page, at the item they were on.",
      },
      anonymousChat: {
        label: "Anonymous chat",
        help: "Whether visitors who have not signed in can talk to Ally when they open a course link.",
      },
      voice: {
        label: "Voice",
        help: "Whether learners can talk to Ally by voice. Text keeps working when this is off.",
      },
      on: "On",
      off: "Off",
      turnOffDialog: {
        title: "Turn Ally off for everyone?",
        body: "Within about 30 seconds every learner is moved to the classic course page, at the item they were on. Nothing is deleted, and turning Ally back on restores everything.",
        cancel: "Keep Ally on",
        confirm: "Turn Ally off",
      },
      lists: {
        heading: "Switched off for",
        courses: {
          label: "Courses",
          help: "Course ids (the id in the course's address) where Ally is off. Learners get the classic course.",
          empty: "No courses are switched off.",
          placeholder: "Course id",
          add: "Add course",
        },
        tenants: {
          label: "Organisations",
          help: "Organisations whose learners never see Ally.",
          empty: "No organisations are switched off.",
          selectPlaceholder: "Choose an organisation",
          placeholder: "Organisation id",
          add: "Add organisation",
        },
        capabilities: {
          label: "Capabilities",
          help: "A tool or specialist switched off for every conversation, for example consult_tutor, while the rest of Ally keeps working.",
          empty: "No capabilities are switched off.",
          placeholder: "Capability id",
          add: "Add capability",
        },
        remove: (id: string) => `Remove ${id}`,
        duplicate: "That one is already on the list.",
        blank: "Enter an id first.",
      },
    },
    crisisCopy: {
      intro:
        "The fixed message Ally sends when a learner may be in crisis. No model writes it. Each save is a new version, the previous one is kept, and a language with no copy falls back to English, then to the built-in default.",
      orgIntro:
        "This organisation's own crisis message, which replaces the platform's for its learners. Each save is a new version. A language with no copy here uses the platform's, then English.",
      version: (version: number) => `Version ${version}`,
      // The language switcher on an organisation's tab: the language, and its version when it has copy.
      switchLabel: (language: string, version: number | null) =>
        version === null ? language : `${language} · v${version}`,
      approval: (approver: string, when: string | null) =>
        when ? `Approved by ${approver} · ${when}` : `Approved by ${approver}`,
      approverYou: "you",
      approverUser: (id: number) => `user ${id}`,
      approverUnknown: "someone unrecorded",
      noCopy: "No copy saved for this language yet.",
      noCopyFallback: "Learners see English, then the built-in default, until you save one.",
      // An organisation's copy sits in front of the platform's: the server tries the organisation's
      // message for the language, then the platform's, then the same two for English, then the default.
      noCopyFallbackOrg:
        "Learners see the platform's message for this language, then English, then the built-in default, until you save one.",
      bodyLabel: (language: string) => `${language} crisis message`,
      counter: (length: number, min: number, max: number) => `${length} / ${max} (at least ${min})`,
      tooShort: (min: number) => `At least ${min} characters.`,
      tooLong: (max: number) => `At most ${max} characters.`,
      unchanged: "No changes to save.",
      save: "Save new version…",
      withdraw: "Withdraw…",
      reset: "Discard changes",
      previewShow: "Preview the card",
      previewHide: "Hide preview",
      saveDialog: {
        title: (language: string) => `Save the ${language} crisis message?`,
        body: "This text is what a learner in crisis reads. It becomes live for new messages straight away, and it is recorded as approved by you.",
        approvalLabel: "A clinician has approved this exact text",
        approvalHelp:
          "Don't save it until they have. The wording of this message is a safety decision.",
        cancel: "Cancel",
        confirm: "Save version",
        working: "Saving…",
      },
      withdrawDialog: {
        title: (language: string) => `Withdraw the ${language} crisis message?`,
        body: "Learners in this language fall back to English, then to the built-in default, until you save a new one. The withdrawn version is kept in the record.",
        bodyOrg:
          "Learners in this language fall back to the platform's message for it, then English, then the built-in default, until you save a new one. The withdrawn version is kept in the record.",
        cancel: "Keep it",
        confirm: "Withdraw",
        working: "Withdrawing…",
      },
      saved: (language: string, version: number) =>
        `${language} crisis message saved as version ${version}.`,
      saveFailed: "Could not save the crisis message.",
      withdrawn: (language: string) => `${language} crisis message withdrawn.`,
      withdrawFailed: "Could not withdraw the crisis message.",
      emptyTitle: "No crisis copy has been saved",
      emptyMessage: "Write the first message for any language below.",
    },
    crisisPreview: {
      label: "What the learner sees",
      note: "A preview. The wording of the card's buttons is English for now; the message and the support lines are the ones above.",
      messageMissing:
        "No message for this language: learners see English, then the built-in default.",
      title: "Support is available now",
      safeNow: "I'm safe right now",
      needHelpNow: "I need help now",
      privacy: "This stays private. Nothing is shared with your organisation.",
      linesFromOrg: "The support lines are this organisation's.",
      linesFromEnglish: "No lines for this language, so the English ones show.",
      linesDefault: "No lines for this organisation, so the platform defaults show.",
      buttonsInert: "Not clickable in the preview.",
    },
    org: {
      tabLabel: "Ally",
      intro:
        "How Ally behaves for this organisation: who learners are pointed to for support, what Ally says about their supervisor, and the organisation's own crisis message. Changes apply from each learner's next turn.",
      viewOnly:
        "View only. Editing the organisation's Ally profile needs the edit permission for the Ally guide.",
      loadFailedWhat: "this organisation's Ally profile",
      versionLine: (version: number, who: string | null, when: string | null) =>
        version === 0
          ? "Never saved. Ally uses the platform defaults for this organisation."
          : `Version ${version}${who ? ` · saved by ${who}` : ""}${when ? ` · ${when}` : ""}`,
      supportLines: {
        heading: "Support lines",
        help: "Shown to a learner in crisis or when they could use support. A language with no lines uses the English ones, then the platform defaults (Tele-MANAS and emergency services).",
        languageSwitch: "Language",
        none: "No support lines for this language.",
        add: "Add support line",
        capReached: (max: number) => `${max} lines is the most for one language.`,
        remove: (n: number) => `Remove support line ${n}`,
        name: "Name",
        namePlaceholder: "Counselling helpline",
        phone: "Phone",
        phonePlaceholder: "+91 98765 43210",
        hours: "Hours",
        hoursPlaceholder: "Mon to Fri, 9 to 6",
        url: "Link",
        urlPlaceholder: "https://",
        isCrisis: "Crisis line",
        isCrisisHelp:
          "A line a learner can call right now. Crisis lines are listed first on the crisis card.",
        errors: {
          nameRequired: "Every line needs a name.",
          phoneRequired: "Every line needs a phone number.",
          phoneInvalid:
            "Start with a digit, + or a bracket, then use only digits, spaces, brackets, dots and dashes.",
          urlInvalid: "A link must start with http:// or https://.",
        },
        lineLabel: (n: number) => `Support line ${n}`,
      },
      supervisor: {
        heading: "Supervisor",
        contact: "Supervisor contact",
        contactHelp:
          "A name, role or phone number Ally can give when a learner needs their supervisor.",
        contactPlaceholder: "Dr Rao, clinical lead · 98765 43210",
        wording: "How Ally refers to the supervisor",
        wordingHelp:
          "A sentence or two in the voice you want, for when a learner mentions something their supervisor should handle.",
        wordingPlaceholder:
          "Please talk to your clinical supervisor about this before the next session.",
      },
      guidance: {
        heading: "Protocols and tone",
        protocols: "Protocols",
        protocolsHelp:
          "The organisation's own procedures Ally should point to, for example what to do when a client discloses harm. Ally refers to them and never improvises clinical advice.",
        protocolsPlaceholder: "If a client discloses…",
        tone: "Tone notes",
        toneHelp:
          "How this organisation likes learners to be spoken to. Applied on top of Ally's own voice.",
        tonePlaceholder: "Warm, plain English, no jargon.",
        avoid: "Topics to avoid",
        avoidHelp: "Ally steers away from these with this organisation's learners.",
        avoidPlaceholder: "Add a topic and press Add",
        avoidAdd: "Add",
        avoidRemove: (topic: string) => `Remove ${topic}`,
        avoidDuplicate: "That topic is already listed.",
        avoidCap: (max: number) => `${max} topics is the most.`,
      },
      outreach: {
        heading: "Outreach",
        outreach: "Ally may reach out",
        outreachHelp: "Whether Ally may contact this organisation's learners who have gone quiet.",
        email: "Reach out by email",
        emailHelp: "Whether that outreach may use email as well as in-app messages.",
      },
      crisis: {
        heading: "Crisis message and card",
        note: "Crisis messages are saved one language at a time, separately from the rest of this profile.",
        loadFailed: "this organisation's crisis messages",
      },
      save: "Save profile",
      saving: "Saving…",
      discard: "Discard changes",
      dirty: "You have unsaved changes.",
      clean: "Everything is saved.",
      invalid: "Fix the highlighted fields to save.",
      saved: "Ally profile saved.",
      saveFailed: "Could not save the Ally profile.",
    },
  },
  evaluate: {
    title: "Ally Evaluation",
    loginHeading: "Evaluator Sign In",
    loginSubtitle: "Use the email and password shared with you by the Ally team.",
    emailLabel: "Email",
    passwordLabel: "Password",
    signIn: "Sign In",
    signingIn: "Signing in...",
    loginFailed: "Invalid email or password",
    signOut: "Sign out",
    recordsHeading: "Your assigned records",
    recordsSubtitle: "Open a record to review it and answer the evaluation questions.",
    noRecords: "Nothing assigned to you yet",
    noRecordsSubtitle: "When the Ally team assigns records to you, they will appear here.",
    statusPending: "Pending",
    statusSubmitted: "Submitted",
    questionsCount: (count: number) => `${count} question${count === 1 ? "" : "s"}`,
    assignedOn: "Assigned",
    back: "Back to records",
    recordHeading: "Record",
    recordIdLabel: "Record ID",
    outputHeading: "Output",
    variablesHeading: "Variables",
    questionsHeading: "Evaluation questions",
    textPlaceholder: "Write your answer...",
    descriptionHint: "For your reference — no response needed",
    yes: "Yes",
    no: "No",
    submit: "Submit evaluation",
    submitting: "Submitting...",
    submitConfirmTitle: "Submit evaluation?",
    submitConfirmDescription:
      "Answers cannot be changed after submitting. Make sure you're happy with them.",
    submitConfirm: "Submit",
    cancel: "Cancel",
    submitted: "Evaluation submitted — thank you!",
    submitFailed: "Failed to submit evaluation",
    answerAll: "Please answer every question",
    submittedOn: "Submitted",
    readOnlyNote: "This evaluation was submitted and can no longer be edited.",
    loadFailed: "Failed to load",
  },

  /**
   * Copy for the internal-monologue panel (Studio preview + session detail).
   * Sentences rather than labels: the reader is following a mind, and a
   * labelled grid makes them assemble the narrative themselves.
   */
  internalMonologue: {
    title: "Internal monologue",
    subtitle: "What the client is thinking, turn by turn",
    waiting: "Waiting for the first turn…",
    emptyStored: "No monologue was recorded for this session.",
    turn: "Turn",
    score: "score",
    sentToActor: "Sent to the actor this turn",
    hide: "Hide",
    show: "Internal monologue",
    counsellor: "Counsellor",
    client: "Client",
    staleTurn: "This turn ran on the previous turn's memory — the update timed out.",
    moved: (from: string, to: string) => `Moved from ${from} to ${to}.`,
    heldFor: (stance: string, turns: number) => `Still at ${stance}, for ${turns} turns now.`,
    nowAt: (stance: string) => `Now at ${stance}.`,
    credited: (events: string) => `Credited to the counsellor: ${events}.`,
    feels: (affect: string) => `Feels ${affect}.`,
    privately: (appraisal: string) => `Privately, she reads him as: "${appraisal}"`,
    speaking: (register: string) => `Speaking ${register}.`,
    justSaid: (facts: string) => `Just told him: ${facts}.`,
    notSaying: (topics: string) => `Still not talking about: ${topics}.`,
    leftHanging: (topics: string) => `Left hanging: ${topics}.`,
    finished: (topics: string) => `Finished with: ${topics}.`,
    onMind: (facts: string) => `On her mind from her own life: ${facts}.`,
    willLookFor: (cues: string) => `Listening next for: ${cues}.`,
    thoughtHeading: "What's on the client's mind",
    noThought: "No thought for this turn yet.",
    thoughtMissed:
      "The thought for this turn didn't arrive in time, so the client used an earlier one.",
    thoughtAge: (turns: number) =>
      `Written ${turns} ${turns === 1 ? "turn" : "turns"} ago — the client is still going on it.`,
  },
  previewMonologueRuns: {
    trigger: "Past runs",
    title: "Preview runs",
    subtitle: "Reopen a preview and read what the client was thinking.",
    close: "Close",
    empty:
      "No preview of this simulation has been recorded yet. Run a preview and its monologue will appear here.",
    loading: "Loading runs…",
    failed: "Could not load preview runs.",
    pickRun: "Pick a run on the left to read it.",
    noTurns: "This run ended before the client formed any thoughts.",
    inProgress: "Still running",
    stillRunning: "This preview is still running — open the live panel to watch it.",
    turns: (count: number) => `${count} ${count === 1 ? "turn" : "turns"}`,
    ranBy: (name: string) => `by ${name}`,
    draftVersion: "draft version",
  },
  componentLibrary: {
    title: "Component Library",
    searchPlaceholder: "Search templates...",
    createTemplate: "Create template",
    createTemplatePanelTitle: "Create template",
    editTemplatePanelTitle: "Edit template",
    templateNameLabel: "Template name",
    templateNamePlaceholder: "Name this template",
    saveAsTemplateDescription:
      "This name is only for the template — it's separate from the item's own title, and editing one will never change the other.",
    allTypes: "All types",
    emptyState: "No templates yet. Save one from a course, or create one here.",
    template: "template",
    templates: "templates",
    templateCreatedSuccessfully: "Template created successfully",
    templateUpdatedSuccessfully: "Template updated successfully",
    templateDeletedSuccessfully: "Template deleted successfully",
    failedToSaveTemplate: "Failed to save template",
    failedToDeleteTemplate: "Failed to delete template(s)",
    deleteTemplate: "Delete template",
    deleteTemplateConfirmation: "Are you sure you want to delete this template?",
    unsavedChanges: "Unsaved changes",
    unsavedChangesDescription:
      "You have unsaved changes to this template. Close without saving and lose them?",
    closeAnyway: "Close without saving",
    keepEditing: "Keep editing",
  },
  // Roadmap triage: keyboard shortcuts, one-key decisions and their Undo toasts, the peek panel and
  // the rank-score explainer. Kept in one block, here, rather than inline in the page.
  /**
   * Roadmap v2 (plans/roadmap-builder-merge §4.3, §4.5, §4.17). Words follow §4.9 and nowhere
   * else: idea (never opportunity), Submitted · Accepted · Planning · Building · Shipped, Declined,
   * lead, For you · Leading · To triage · All ideas, Owner.
   */
  /**
   * Roadmap v2 P4 (plans/roadmap-builder-merge §4.1, §4.5b, §4.14, §4.15, §4.17, §4.18): the Agent
   * and Settings tabs, Build ▾ and the build brief, Release, the Roadmap role radio and
   * the earned moments. Words follow the §4.9 list.
   */
  // Roadmap flow fixes, hand over to release (US-29, US-35, US-39).
  roadmapHandover: {
    removeBuilder: "Remove builder",
    removeBuilderConfirm: (name: string) => `Remove ${name}?`,
    removeBuilderHelp:
      "Takes the builder off this idea. Their build mode and any running Builder agent run stop, and they're told.",
    builderRemoved: "Builder removed.",
    removeBuilderFailed: "Couldn't remove the builder.",
    linkPr: "Link a PR",
    linkPrLabel: "Pull request link or number",
    linkPrPlaceholder: "https://github.com/…/pull/123 or #123",
    linkPrHelp:
      "For work whose PR title doesn't carry the idea's code. Linking never releases the idea: its builder marks it released.",
    linkPrSave: "Link",
    linkPrCancel: "Cancel",
    prLinked: "Pull request linked.",
    linkPrFailed: "Couldn't link that pull request.",
    unlinkPr: "Not this idea's work",
    unlinkPrLabel: (number: number) => `Unlink #${number}: not this idea's work`,
    prUnlinked: "Unlinked. It won't be linked again by its code.",
    unlinkPrFailed: "Couldn't unlink that pull request.",
    prClosedTitle: "A pull request was closed",
    prClosed: (numbers: string) =>
      `${numbers} closed without merging. Link the PR that replaces it, or choose how it's built.`,
    outcomeTitle: "Record the outcome",
    outcomeIntro: (date: string, metric: string | null) =>
      metric
        ? `The outcome review for ${date} is due. What happened to "${metric}"?`
        : `The outcome review for ${date} is due. What did you see?`,
    outcomeLabel: "What you observed",
    outcomeSave: "Record outcome",
    outcomeRecorded: "Outcome recorded.",
    outcomeFailed: "Couldn't record the outcome.",
  },
  /** The old Roadmap once it closed (2026-12-30). */
  roadmapV2Closed: {
    title: "The Roadmap has moved to the Product Hub",
    body: "Ideas, decisions and what we are building are all there now. Nothing was deleted.",
    next: "Your account doesn't have the Product Hub yet. Ask an admin to turn it on for you.",
    draft: "The old Roadmap is closed, so this draft can be read but not changed.",
  },
  roadmapV2Tools: {
    tabs: {
      // The Queue is called Opportunities (2026-12-02); routes and code keep "queue".
      queue: "Opportunities",
      agent: "Builder agent",
      settings: "Settings",
      more: "More",
      moreTitle: "More in Roadmap",
      help: "Help",
    },
    help: {
      shortcuts: "Keyboard shortcuts",
    },
    concepts: {
      button: "Core concepts",
      tooltip:
        "Core concepts: what each part of Ally is, its code, and whether it's live. Opens the Developer Wiki in a new tab.",
    },
    agent: {
      title: "Builder agent",
      intro: "What the Builder agent costs, how well it does, and the rules it follows.",
      readOnly: "You can read everything here. Owners change it.",
      sectionsLabel: "Builder agent pages",
      sections: {
        pipeline: "Cost per run",
        scoreboard: "Scoreboard",
        history: "History",
        rules: "Rules",
        knowledge: "Knowledge",
        evals: "Evals",
      } as Record<string, string>,
      historyIntro: "Every decision the agent asked about or was told, newest first.",
      rulesIntro: "The product's taste, written down. The agent follows these on every build.",
      cardMore: "More",
      cardLess: "Less",
    },
    settings: {
      title: "Settings",
      intro: "How the Roadmap ranks ideas, and how the Builder agent builds and releases them.",
      groups: {
        emergency: "Emergency",
        roadmap: "Roadmap",
        builders: "Builders",
        agent: "Builder agent",
      },
      groupHelp: {
        emergency: "The two switches people reach for in an incident.",
        roadmap: "Strategy, product goals and how ideas rank.",
        builders: "Which Ally admins can be picked as the builder of an idea.",
        agent: "Autonomy, release policy, models, budgets and concurrency.",
      },
      builders: {
        label: "Admins who can build ideas",
        hint: "A builder is picked on an idea once its plan is ready. They approve its design, start the build and merge its pull requests, so choose people you trust with code.",
        placeholder: "Choose Ally admins",
        loadFailed: "Couldn't load the Ally admins.",
        empty: "There are no Ally admins to choose from.",
        owners: (names: string) => `Owners always can, and aren't listed here: ${names}.`,
        restricted: (count: number) =>
          count === 1
            ? "1 admin is limited to some organisations and can't be a builder."
            : `${count} admins are limited to some organisations and can't be builders.`,
        notYet: (names: string) =>
          `Chosen, but can't build yet: ${names}. Their Builder access hasn't taken effect. It can take up to 30 minutes after a change, or an admin may be missing the Builder permission.`,
        save: "Save builders",
        saving: "Saving…",
        unsaved: "You have unsaved changes.",
        confirmTitle: "Change who can build?",
        confirmAdd: (names: string) => `Give the Builder role to: ${names}.`,
        confirmRemove: (names: string) =>
          `Take the Builder role from: ${names}. They keep their Idea access.`,
        confirmButton: "Save",
        cancel: "Cancel",
        saved: "Builders saved.",
        savedPartly: (names: string) => `Saved, except for ${names}. Try those again.`,
        failed: "Couldn't save the builders. Nothing changed.",
      },
      roadmapSections: {
        strategy: "Vision and strategy",
        strategyMoved:
          "The strategy now has its own tab. The Strategy Agent writes it there and asks you questions to improve it.",
        strategyOpen: "Open Strategy",
        goals: "Product goals",
        ranking: "Strategy and ranking",
      },
      killSwitch: "Builds",
      killSwitchOn: "Builds run",
      killSwitchOff: "Builds paused",
      killSwitchHelp:
        "Off pauses every build here. Planning carries on, and Open in Claude Code still works.",
      killSwitchConfirmTitle: "Let builds run again?",
      killSwitchConfirmBody:
        "The Builder agent starts writing code and opening pull requests for ideas that are waiting to build.",
      killSwitchConfirm: "Let builds run",
      killSwitchSaved: (on: boolean) => (on ? "Builds run again." : "Builds paused."),
      killSwitchFailed: "Couldn't change the build switch. Nothing changed.",
      breaker: "Auto-release",
      breakerRunning: "Auto-release is running.",
      breakerPaused: (date: string, reason: string) =>
        reason
          ? `Auto-release paused after 2 failures on ${date}: ${reason}`
          : `Auto-release paused after 2 failures on ${date}.`,
      resume: "Resume auto-release",
      resumed: "Auto-release resumed.",
      resumeNothing: "Auto-release was already running.",
      resumeFailed: "Couldn't resume auto-release.",
      release: "Release policy",
      releaseWindow: "Release window",
      releaseWindowHelp:
        "When auto-release may start. A Release click works at any time. An end before the start runs past midnight.",
      releaseWindowAnyTime: "Any time",
      releaseWindowSet: "Only in a window",
      releaseDays: "Days",
      releaseStart: "From",
      releaseEnd: "Until",
      releaseTimeZone: "Time zone",
      days: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      heldPaths: "Held paths",
      heldPathsHelp:
        "A release touching any of these waits for someone to press Release. One pattern per line; ** crosses folders. Empty restores the defaults (migrations, auth and permissions, payments and billing).",
      heldPathsDefault: "Using the defaults",
      limits: "Limits",
      inProgressLimit: "Ideas one builder can have open",
      inProgressLimitHelp: "Pick a builder counts free slots against this.",
      maxLeadCeiling: "Most a builder can raise an idea's ceiling to (USD)",
      maxLeadCeilingHelp: "An Owner can set any amount.",
      amberDays: "Working days before a review wait turns amber",
      amberDaysHelp: "In To triage, and the author sees how long it has waited.",
      save: "Save",
      saved: "Settings saved.",
      saveFailed: "Couldn't save the settings.",
      invalidWindow: "Pick at least one day, and two different hours.",
      invalidNumbers: "Check the limits: whole numbers in range.",
      hour: (h: number) => `${String(h % 24).padStart(2, "0")}:00`,
      loadFailed: "Couldn't load the settings.",
      builderAgent: "Builder agent",
    },
    // One role (2026-12-02): Roadmap access is on or off, and everyone with it has full access.
    roles: {
      title: "Roadmap access",
      help: "Full access to the Roadmap and the Builder agent: ideas, drafts, plans, builds, releases and settings. Everyone with access can do everything.",
      switchLabel: "Roadmap access",
      on: "On",
      off: "Off",
      // Older stored roles all mean full access now; none means no access.
      options: {
        none: "No access",
        idea: "Full access",
        builder: "Full access",
        owner: "Full access",
      } as Record<string, string>,
      restricted:
        "Restricted to organisations: they see the Roadmap only with access, and then have full access too.",
      column: "Roadmap",
      columnHelp:
        "Whether each Ally admin can use the Roadmap. Everyone with access has full access. Change it on the admin's own page.",
      viewer: "Full access",
      noRole: "—",
      yourself: "You can't change your own access.",
      grantedTo: (name: string) => `${name} now has Roadmap access.`,
      removedFrom: (name: string) => `${name} no longer has Roadmap access.`,
      failed: "Couldn't change Roadmap access. Nothing changed.",
    },
    build: {
      button: "Build",
      menu: "More ways to build",
      buildHere: "Build here",
      buildHereHelp: (budget: string) => `With the Builder agent, from this idea's ${budget}`,
      buildHereHelpNoBudget: "With the Builder agent",
      buildHereConfirmTitle: "Build here instead?",
      buildHereConfirmBody: (name: string) =>
        `${name} sent the brief to Claude Code. Building here starts the Builder agent as well.`,
      buildHereConfirm: "Build here",
      buildPaused: "Builds are paused by an Owner. Planning continues; builds wait.",
      openInClaudeCode: "Open in Claude Code",
      openInClaudeCodeHelp: "The desktop app, with the brief filled in",
      copyBrief: "Copy brief",
      downloadBrief: "Download brief",
      previewBrief: "Preview brief",
      phoneHint:
        "Open in Claude Code needs the desktop app. Open this idea on your computer to send it.",
      briefLoading: "Getting the brief…",
      briefFailed: "Couldn't get the brief. Try again.",
      copied: "Brief copied.",
      copyFailed: "Couldn't copy the brief.",
      downloaded: (filename: string) => `Downloaded ${filename}.`,
      sentFailed: "The brief went, but the idea couldn't record it. Refresh to see.",
      didNotOpen: "Claude Code didn't open?",
      copyInstead: "Copy brief",
      longBrief: (filename: string) =>
        `The brief is long, so it downloaded as ${filename} and the prompt points at it.`,
      shortPrompt: (b: { code: string; filename: string; branch: string; prTitle: string }) =>
        `Build ${b.code}. Read ~/Downloads/${b.filename} for the full brief. Use branch ${b.branch}; put "${b.prTitle}" as the PR title.`,
      folderTitle: "Your ally-platform folder",
      folderBody:
        "Claude Code opens in this folder. It's kept in this browser, so you're only asked once.",
      folderLabel: "Folder",
      folderPlaceholder: "/Users/you/code/ally-platform",
      folderInvalid: "Use the full path, starting with / or ~/.",
      folderSave: "Open in Claude Code",
      folderCancel: "Cancel",
      changeFolder: "Change folder",
      previewTitle: (code: string) => `Brief for ${displayCode(code)}`,
      previewIntro:
        "This is everything that leaves the page. No strategy text, ranking reasons, spend or conversation.",
      previewLength: (chars: number) => `${chars.toLocaleString("en-GB")} characters`,
      previewClose: "Close",
    },
    ship: {
      merge: "Merge",
      release: "Release",
      releaseTitle: (service: string) => `Release ${service}`,
      service: "Service",
      loading: "Reading what would ship…",
      loadFailed: "Couldn't read what would ship.",
      retry: "Try again",
      nothing: "Nothing new to release here.",
      willShip: (count: number, tag: string) =>
        tag
          ? `${count === 1 ? "1 change" : `${count} changes`} ship as ${tag}`
          : count === 1
            ? "1 change ships"
            : `${count} changes ship`,
      fromTag: (tag: string) => `Since ${tag}`,
      othersNote:
        "Everything merged since the last release goes out, including other people's work.",
      held: "Held",
      heldBecause: (file: string, rule: string) => `${file} (${rule})`,
      heldIntro: "These need someone to press Release:",
      unknown: (why: string) => `Couldn't read everything this release would ship (${why}).`,
      breakerOpen: "Auto-release paused after 2 failures. Release still works.",
      cannotRelease: "Only an Owner, or the builder of an idea in this release, can release it.",
      confirm: "Release",
      slide: "Slide to release",
      slideDone: "Releasing…",
      released: (tag: string) => `Releasing ${tag}.`,
      failed: "Couldn't start the release.",
      prLink: (number: number) => `#${number}`,
      cancel: "Cancel",
      services: {
        be: "Backend",
        ai: "AI service",
        learn: "Voice agent",
        frontend: "Admin and helpline",
      } as Record<string, string>,
    },
    moved: {
      from: { productRoadmap: "Product Roadmap", builder: "Builder" } as Record<string, string>,
      landed: {
        needsYou: "Needs you",
        // Older router state: the For you view became Needs you (US-40).
        forYou: "Needs you",
        allIdeas: "All ideas",
        idea: "this idea",
        bugs: "Bugs",
        drafts: "Drafts",
        interviews: "User Interviews",
        settings: "Settings",
        pipeline: "Builder agent",
        scoreboard: "Builder agent · Scoreboard",
        history: "Builder agent · History",
        rules: "Builder agent · Rules",
        knowledge: "Builder agent · Knowledge",
        evals: "Builder agent · Evals",
      } as Record<string, string>,
      banner: (from: string, landed: string) => `${from} is now Roadmap → ${landed}`,
      dismiss: "Dismiss",
      shortcutsIntro: "Tip: press ? to see the keyboard shortcuts. J and K move between ideas.",
      shortcutsShow: "Show shortcuts",
    },
    shipped: {
      title: "Released",
      liveSince: (date: string) => `Live since ${date}`,
      inApps: (apps: string) => `in ${apps}`,
      backers: (count: number) =>
        count === 1 ? "▲1 person backed this" : `▲${count} people backed this`,
      outcome: "Outcome",
      verdicts: { hit: "Hit target", partial: "Partly hit", miss: "Missed target" } as Record<
        string,
        string
      >,
    },
    people: {
      ideasShipped: (count: number) => `ideas released: ${count}`,
      label: "People on this idea",
      submittedBy: "Submitted by",
      builder: "Builder:",
    },
    interviews: {
      title: "User Interviews",
      intro:
        "What people told us, and why. What people choose on Prioritize says what; these notes say why.",
    },
    slide: {
      hint: "Slide all the way to confirm",
    },
  },
  roadmapV2: {
    title: "Roadmap",
    views: {
      // The seven default views; they can't be removed.
      // The view ids stay (saved links use them); the words are the stage words (US-01).
      // All is where the Roadmap opens. My To Do closes the row: the ideas you lead.
      all: "All",
      "my-todo": "My To Do",
      todo: "To build",
      building: "Building",
      released: "Released",
      declined: "Not pursuing",
      archived: "Archived",
    } as Record<string, string>,
    viewsHelp: {
      all: "Every idea that isn't archived, in every stage.",
      "my-todo":
        "Ideas you lead that are still in play: Drafted, To build and Building. Each also stays in its own stage tab. Released, Not pursuing and Archived ideas are not here.",
      archived: "Ideas put away from their card. Pick another stage on a card to bring it back.",
      todo: "Drafted, Planning and Planned: ideas waiting for review, being planned, or planned with no work started yet.",
      building:
        "Ideas with real work under way: a Builder agent run, a pull request, or a build outside the Builder agent.",
      released: "Ideas their builder or an Owner has marked released.",
      declined: "Ideas nobody is pursuing.",
    } as Record<string, string>,
    viewsLabel: "Views",
    /** The row of Filter, Sort and Search under the tabs. */
    listBarLabel: "Filter, sort and search",
    moreViews: "More",
    /** What every card says about itself besides its stage: its ranking score and when it began. */
    card: {
      score: (n: number) => `Score ${n}`,
      scoreHelp:
        "The ranking score that orders the queue. It blends what people choose on Prioritize, the votes an idea already has, how many people backed it, its effort and the goals it helps.",
      created: (date: string) => `Created ${date}`,
    },
    /**
     * Hand-overs (2026-12-03): only a card's builder or a draft's author can hand it to anyone in
     * the team, at any stage, and it changes hands at once. There is no claim.
     */
    transfer: {
      menu: (title: string) => `Hand over ${title}`,
      handover: "Hand over…",
      cancel: "Cancel request",
      pickerTitle: "Hand over to",
      pickerLabel: "Person",
      pickerPlaceholder: "Choose someone in the team",
      pickerCancel: "Cancel",
      send: "Hand over",
      handoverSent: (to: string) => `Handed over to ${to}.`,
      accepted: "Accepted.",
      declined: "Declined.",
      cancelled: "Request cancelled.",
      failed: "Couldn't send that. Try again.",
      decideFailed: "Couldn't do that. Try again.",
      pendingHandover: (to: string) => `Hand-over to ${to} waiting`,
      accept: "Accept",
      decline: "Decline",
      inboxTitle: (n: number) => `${n} request${n === 1 ? "" : "s"} waiting for you`,
      inboxHandover: (by: string, title: string) => `${by} wants to hand you “${title}”.`,
    },
    /** Who leads an idea, on every card: the builder once assigned, else whoever holds the planning. */
    leadChip: {
      builder: (name: string) => `Led by ${name}`,
      planning: (name: string) => `Led by ${name} · planning`,
      none: "No lead yet",
      builderHelp: "The builder assigned to this idea leads it.",
      planningHelp: "No builder yet: this person holds the planning and leads it for now.",
      noneHelp: "Nobody leads this idea yet: it needs a planner or a builder.",
      /** A finished idea with no builder: nobody needs to lead it, but it can still be handed to someone. */
      noLeadNeeded: "No lead",
      controlLabel: "Lead of this card",
    },
    /** The stage menu on each Queue card (Idea role and up). */
    stageMenu: {
      label: (title: string) => `Stage of ${title}`,
      // The choices are the Queue's stage tabs (views.todo / building / released / declined).
      saved: (tab: string) => `Moved to ${tab}.`,
      failed: "Couldn't change the stage. Try again.",
    },
    sections: {
      needsYou: "Needs you",
      yourIdeas: "Your ideas",
      watching: "Watching",
      recentlyShipped: "Recently released",
      backlog: "To build",
    } as Record<string, string>,
    sectionCount: (label: string, count: number) => `${label} · ${count}`,
    /**
     * The ONE set of stage words (US-01), keyed by the server's `ideaStage`. Every surface reads
     * these: rows, filters, tabs, the stepper, empty states, toasts, the timeline and Suggested
     * drafts. The finer detail lives in the status line.
     */
    stages: IDEA_STAGE_WORDS,
    trackerLabel: "Where this idea is",
    /** The card's stage strip: the hand-set stages (the stage menu's choices) with Draft in front. */
    stageStrip: {
      draft: "Draft",
      moveTo: (stage: string) => `Move to ${stage}`,
    },
    trackerStep: (index: number, total: number, label: string) =>
      `Stage ${index} of ${total}: ${label}`,
    trackerStepDone: "done",
    trackerStepCurrent: "current",
    status: {
      checks: (met: number, total: number) => `${met} of ${total} checks met`,
      waitingForReview: (since: string) => `Waiting for review since ${since}`,
      submittedNoDate: "Waiting for review",
      votes: (count: number) => `▲${count}`,
      needsLead: "Waiting for planning to start",
      leads: (name: string) => `${name} builds it`,
      planningNotStarted: "planning not started",
      planClosed: "Plan is ready · needs a builder",
      planning: "Being planned",
      buildMode: {
        builder_agent: "Builder agent",
        outside: "Outside Builder",
      } as Record<string, string>,
      workLive: "Live in production · waiting to be marked released",
      prd: (percent: number) => `PRD ${percent}%`,
      questions: (count: number) => (count === 1 ? "1 question" : `${count} questions`),
      designWaiting: "Design waiting for approval",
      designDrafting: "Drafting the design",
      readyToBuild: "Planned",
      building: (repos: string) => `Building ${repos}`,
      buildingHere: "Building",
      pr: (number: number, ci: string) => `PR #${number} CI ${ci}`,
      prOnly: (number: number) => `PR #${number}`,
      ciWords: { pending: "running", passing: "passing", failing: "failing" } as Record<
        string,
        string
      >,
      briefSent: "Brief sent to Claude Code · waiting for a PR",
      briefSentBy: (name: string) => `Brief sent to Claude Code by ${name} · waiting for a PR`,
      merged: "Merged · releasing",
      held: (reason: string) => `Held: ${reason}`,
      liveSince: (date: string) => `Live since ${date}`,
      shippedNoDate: "Released",
      outcomeReview: (date: string) => `outcome review ${date}`,
      hitTarget: "Hit target",
      missedTarget: "Missed target",
      declined: "Not pursuing",
      declinedBy: (name: string, reason: string) => `Not pursuing (${name}): ${reason}`,
      notPursuing: "Not pursuing",
      archived: "Not pursuing",
      spend: (spent: string, ceiling: string) => `${spent} of ${ceiling}`,
    },
    why: {
      ideaAgentAsks: (preview: string) => `Idea agent asks: ${preview}`,
      planAgentAsks: (preview: string) => `Plan agent asks: ${preview}`,
      mention: (name: string) => `${name} asked you`,
      decisions: {
        approveDesign: "Design waiting for your approval",
        merge: "Ready for you to merge",
        release: "Held for your Release",
        budget: "Paused at its ceiling",
        settleAnswer: "Answers waiting for you to choose",
        startBuild: "Ready for you to build",
        unblock: "A build is waiting on you",
        markReleased: "Live in production. Mark it released",
        // US-40: every hand-off names what to do next. The view tells you it is yours.
        startPlanning: "Accepted. Start the plan",
        continuePlanning: "Planning stopped with nobody on it. Carry on",
        pickBuilder: "Plan is ready, pick a builder",
        startWork: "Plan is ready. Start building",
        recordOutcome: "Released. Check how it did",
      } as Record<string, string>,
      /** US-40: notices that wait on you, until you open the idea. */
      alerts: {
        workStopped: "Not pursuing now. Your work on it stopped",
        reopened: "Reopened. It is back with you",
        planTakenOver: (name: string) =>
          name ? `${name} took over your plan` : "An Owner took over your plan",
        agentStopped: "The agent did not answer your last message",
      },
      waitingDays: (days: number) =>
        days <= 0
          ? "Waiting for review since today"
          : `Waiting ${days} ${days === 1 ? "day" : "days"} for review`,
      needsLeadSince: (date: string) => `Planned since ${date}`,
      reassign: (days: number) => `Builder idle ${days} days · Reassign?`,
      progress: "Moved since you last looked",
      shipped: (date: string) => `Released ${date}`,
    },
    origin: {
      pmAgent: "PM Agent",
      debrief: "Debrief agent",
      acceptedBy: (name: string) => `Accepted by ${name}`,
      sourceLabel: "Where this idea came from",
      impactTitle: "How it performed",
      fromCard: "From a PM Agent card",
    },
    people: {
      wrote: (name: string) => `Submitted by ${name}`,
      leads: (name: string) => `Builder: ${name}`,
      roles: {
        owner: "Owner",
        builder: "Builder",
        idea: "Idea",
        viewer: "Viewer",
        none: "",
      } as Record<string, string>,
      relations: {
        author: "submitter",
        lead: "builder",
        owner: "Owner",
        builder: "Builder",
        idea: "Idea",
      } as Record<string, string>,
    },
    quietLine: {
      leadDecides: (name: string) =>
        `${name} builds this idea and marks it released when it ships.`,
      ownerReviews: "An Owner expands every submitted idea into a plan, or declines it.",
      ownerPicksLead: "An Owner plans this idea, says Plan is ready, then assigns a builder.",
      ownerPlanning:
        "An Owner is planning this idea. A builder is assigned once the plan is ready.",
      ownerAssigns: "The plan is ready. An Owner assigns a builder next.",
      nothingToDo: "Nothing here needs you.",
    },
    unread: "Unread",
    row: {
      open: (code: string, title: string) => `Open ${displayCode(code)}: ${title}`,
      openUnread: (code: string, title: string) => `Open ${displayCode(code)}: ${title}. Unread`,
      actions: (code: string) => `Actions for ${displayCode(code)}`,
      rankLabel: (n: number) => `Rank ${n}`,
      rankHelp: (n: number) =>
        `Rank ${n} of every idea that isn't released yet. The order blends what people choose on Prioritize, the votes an idea already has, how many people backed it, effort and goals helped.`,
      votes: (count: number) => (count === 1 ? "1 vote" : `${count} votes`),
      rank: (n: number) => `Rank ${n} in the queue`,
      markRead: "Mark read",
      watch: "Watch",
      snooze: "Snooze",
      copyLink: "Copy link",
      openRow: "Open",
    },
    filter: {
      button: "Filter",
      buttonCount: (count: number) => `Filter · ${count}`,
      title: "Filter ideas",
      stage: "Stage",
      review: "Review",
      reviewStates: {
        pending: "Drafted",
        accepted: "Past review",
        declined: "Not pursuing",
      } as Record<string, string>,
      goal: "Goal",
      author: "Submitted by",
      lead: "Builder",
      service: "Touches",
      source: "From",
      sources: {
        staff: "A person",
        pm_agent: "PM Agent",
        debrief: "Debrief agent",
      } as Record<string, string>,
      flags: "Show only",
      openQuestion: "Has an open question",
      votedByMe: "Voted by me",
      ledByMe: "I build",
      wroteByMe: "Submitted by me",
      needsYou: "Needs you",
      month: "Target month",
      monthHelp: "Only ideas targeted for this month.",
      clear: "Clear filters",
      apply: "Apply",
      showCount: (count: number) => (count === 1 ? "Show 1 idea" : `Show ${count} ideas`),
      showResults: "Show ideas",
      removeChip: (label: string) => `Remove filter: ${label}`,
      chipText: (group: string, value: string) => `${group}: ${value}`,
      search: "Search ideas",
      searchPlaceholder: "Search by title, code or author",
      typeToAdd: "Type a name and press Enter",
      services: {
        be: "Backend",
        ai: "AI service",
        learn: "Voice agent",
        frontend: "Admin and helpline",
        mobile: "Mobile app",
      } as Record<string, string>,
      monthOption: (label: string) => label,
    },
    sort: {
      label: "Sort",
      by: (label: string) => `Sort: ${label}`,
      options: {
        rank: "Rank",
        waiting: "Waiting longest",
        newest: "Newest",
        votes: "Votes",
        activity: "Last activity",
        stageAge: "Longest in stage",
        stageNewest: "Newest in stage",
      } as Record<string, string>,
    },
    savedViews: {
      save: "Save view",
      update: (name: string) => `Update "${name}"`,
      saveTitle: "Save this view",
      nameLabel: "Name",
      namePlaceholder: "Hindi work",
      saveConfirm: "Save",
      cancel: "Cancel",
      saved: (name: string) => `Saved "${name}".`,
      updated: (name: string) => `Updated "${name}".`,
      saveFailed: "Couldn't save this view.",
      pin: "Pin for everyone",
      unpin: "Unpin for everyone",
      pinned: "Pinned for everyone",
      pinFailed: "Couldn't change pinning.",
      pinHelp: "Pinned views show for everyone with Roadmap access.",
      // Your own views: only you see them, on every device.
      menu: (name: string) => `Options for "${name}"`,
      rename: "Rename",
      renameTitle: "Rename this view",
      renameConfirm: "Rename",
      renamed: (name: string) => `Renamed to "${name}".`,
      delete: "Delete view",
      deleteTitle: (name: string) => `Delete "${name}"?`,
      deleteBody: "Only this saved view goes. The ideas in it stay where they are.",
      deleteConfirm: "Delete",
      deleted: (name: string) => `Deleted "${name}".`,
      deleteFailed: "Couldn't delete this view.",
      sortSaveFailed: "Couldn't save the sort.",
    },
    empty: {
      needsYou: "Nothing needs you right now.",
      needsYouView: "Nothing needs you right now. New hand-offs show up here first.",
      noMatches: "No ideas match these filters",
      allCaughtUp: "All caught up.",
      noIdeasTitle: "Every idea moves through the same stages",
      noIdeasBody:
        "Rough idea, Drafted, Planning, Planned, Building, Released. Ideas you write, build or watch show up here.",
      seeAllIdeas: "See all ideas",
      section: "Nothing here yet.",
      leading: "You aren't building any ideas yet.",
      myTodo: "Nothing to do. No idea in play has you as its lead.",
      all: "No ideas yet.",
      allHint: "Tap the lightbulb to add the first one.",
    },
    /** US-40: agent work in Needs you that is not an idea yet, and who acts on it. */
    needsYouAgents: {
      label: "Agent work waiting on you",
      suggestedDrafts: (n: number) =>
        `${n} suggested ${n === 1 ? "draft" : "drafts"} from the PM Agent to review`,
      pmCardStuck: (n: number) =>
        `${n} PM Agent ${n === 1 ? "card" : "cards"} could not be filed. Decide what happens`,
      lessonsProposed: (n: number) =>
        `The PM Agent proposed ${n} ${n === 1 ? "lesson" : "lessons"} to confirm`,
      debriefHandoff: (n: number) =>
        `${n} Debrief ${n === 1 ? "hand-off" : "hand-offs"} waiting for a builder or Owner to approve`,
      debriefHandoffFailed: (n: number) =>
        `${n} Debrief ${n === 1 ? "hand-off" : "hand-offs"} could not be filed. Try again`,
      open: "Open",
    },
    loadError: "Couldn't load the queue.",
    itemLoadError: "Couldn't load this idea.",
    itemNotFound: "This idea doesn't exist, or you can't see it.",
    retry: "Retry",
    refresh: "Refresh",
    pullToRefresh: "Pull to refresh",
    releaseToRefresh: "Release to refresh",
    loadMore: "Show more",
    updatedPill: "Updated · refresh order",
    readingPaneEmpty: "Pick an idea to read it here.",
    closePane: "Close",
    openFullPage: "Open the full page",
    backToQueue: "Opportunities",
    // ── P3: New idea, drafts, review; P3b: answers and comments (§4.2, §4.4, §4.5a, §4.6) ──
    newIdea: {
      button: "New idea",
      reportBug: "Report a bug",
      myBugReports: "Your bug reports",
      bugReportedQueued: "Bug reported. Bug Hunter has it and will look into it.",
      bugReportedSaved:
        "Bug reported and saved. It is on its way to Bug Hunter, and you can check on it any time.",
      seeStatus: "See status",
      moreActions: "More ways to add",
    },
    draft: {
      // Drafts are shared (2026-12-02): everyone on the Roadmap can read them.
      privateBanner: "Draft · everyone on the Roadmap can see this",
      pageLabel: "Draft",
      /** The title in the card's header until there are words to take it from. */
      untitled: "Untitled draft",
      startedOn: (date: string) => `Started ${date}`,
      draftedBy: (name: string) => `Drafted by ${name}`,
      /** The composer docked at the bottom: one box, with a switch when the idea agent has asked. */
      dockLabel: "Write here",
      dockIdea: "Your idea",
      dockReply: "Reply to the idea agent",
      headerFields: "About this draft",
      textLabel: "The idea",
      textPlaceholder: "What's the problem, and who has it? One sentence is enough to start.",
      textHelp:
        "Everything saves as you type. Everyone on the Roadmap can read this draft; you see the title and summary before anything is filed.",
      /** Someone else's draft: read-only until its author hands it over. One author at a time. */
      byAuthor: (name: string) => `Written by ${name || "someone else"}.`,
      handoverHelp:
        "You can read it. Only its author can hand it to you, and then it's yours to finish. One person works on a draft at a time.",
      goal: "Goal",
      goalRequired: "(required)",
      goalNone: "No goal yet",
      goalSuggested: (name: string) => `Suggested: ${name}`,
      useSuggestedGoal: "Use this goal",
      saving: "Saving…",
      saved: "Saved",
      savedAgo: (ago: string) => `Saved · ${ago}`,
      ago: {
        now: "just now",
        seconds: (n: number) => `${n}s ago`,
        minutes: (n: number) => `${n} min ago`,
        hours: (n: number) => `${n} h ago`,
        days: (n: number) => (n === 1 ? "yesterday" : `${n} days ago`),
      },
      moreActions: "More actions for this draft",
      savedOnDevice: "Saved on this device · will sync when you're back online",
      saveFailed: "Couldn't save to the server. Kept on this device; trying again.",
      conflict: "This draft changed in another tab. Choose which version to keep.",
      conflictTitle: "This draft changed in another tab",
      conflictBody:
        "Another tab saved different words. Nothing is overwritten until you choose which version to keep.",
      conflictThisScreen: "On this screen",
      conflictOther: "Saved in the other tab",
      conflictKeepMine: "Keep this screen's version",
      conflictUseOther: "Use the other version",
      notSaved: "Not saved",
      saveForbidden:
        "You can't save ideas with your current access, so this draft was not saved. Ask an Owner for the Idea role on the Roadmap.",
      cannotFile: {
        title: "You can't write ideas yet",
        body: "Writing an idea needs the Idea role on the Roadmap. Ask an Owner to give it to you. You can still read ideas and choose between them on Prioritize.",
        back: "Back to the queue",
      },
      archived: (date: string) => `Archived ${date}. Restore it to keep working on it.`,
      restore: "Restore",
      restoreFailed: "Couldn't restore this draft.",
      discard: "Discard draft",
      discardConfirm: "Discard this draft? It can't be brought back.",
      discarded: "Draft discarded.",
      discardFailed: "Couldn't discard this draft.",
      createFailed: "Couldn't start the draft. Your text is kept here; try again.",
      notFound: "This draft doesn't exist, or it isn't yours.",
      loadError: "Couldn't load this draft.",
      conversation: "Conversation",
      agentName: "Idea agent",
      you: "You",
      checkMyIdea: "Check my idea",
      checkMyIdeaHelp:
        "The idea agent reads what you've written, ticks the checks it already meets with the words that met them, and asks only about the rest.",
      checking: "Checking your idea…",
      thinking: (seconds: number) => `Thinking · ${seconds} s`,
      answerLabel: "Answer the idea agent",
      answerPlaceholder: "Answer…",
      send: "Send",
      sending: "sending…",
      retry: "Retry",
      assistantUnavailable: "Couldn't reach the assistant.",
      needsIdeaText: "Write your idea in the box first. The idea agent reads what's written there.",
      ceilingReached:
        "This draft has used its assistant allowance, so the idea agent can't ask more. If every check is met you can submit it. If not, an Owner can raise the allowance.",
      wrapUpNote: "The idea agent can't ask more questions on this draft.",
      allowance: {
        title: "Good bot allowance used",
        body: "The idea agent graded everything it could. The checklist shows where this draft stands.",
        ownerBody: "You can raise this draft's allowance so the idea agent can carry on.",
        raise: "Raise the allowance",
        raiseTitle: "Raise this draft's allowance",
        raiseLabel: "New allowance (US dollars)",
        raiseHelp: (spent: number, current: number, max: number) =>
          `Used $${spent.toFixed(2)} of $${current.toFixed(2)}. Choose a figure above $${current.toFixed(2)}, up to $${max.toFixed(2)}.`,
        raiseConfirm: "Raise allowance",
        raised: "Allowance raised. The idea agent can carry on.",
        raiseFailed: "Couldn't raise the allowance.",
        raiseInvalid: (current: number, max: number) =>
          `Enter a figure above $${current.toFixed(2)} and at most $${max.toFixed(2)}.`,
      },
      agentDown: {
        title: "The idea agent isn't answering",
        retry: "Check my idea again",
      },
      submitWithoutCheck: "Submit without agent check",
      submitWithoutCheckTitle: "Submit without the agent check?",
      submitWithoutCheckBody:
        "The idea agent hasn't graded this idea. It goes to review marked Not agent-checked, so the reviewer knows its checks were not run.",
      /** The agent did grade it (some checks met) but it is not ready: say so, not "hasn't graded". */
      submitWithoutCheckBodyGraded: (met: number, total: number) =>
        `The idea agent graded this idea (${met} of ${total} checks met) but it isn't ready yet. It goes to review marked Not agent-checked, so the reviewer knows it was filed before the agent's checks were all met.`,
      submitWithoutCheckConfirm: "Submit without check",
      checksTitle: "Ready to submit?",
      checksCount: (met: number, total: number) => `${met} of ${total}`,
      checksCountLong: (met: number, total: number) => `${met} of ${total} checks met`,
      checkMet: "met",
      checkOpen: "not yet",
      evidence: (quote: string) => `“${quote}”`,
      evidenceFromAnswer: "from your answer",
      selfFilled: "filled in by you",
      notQuite: "Not quite",
      notQuiteHelp: "Reopen this check; the idea agent will ask about it again.",
      notQuiteFailed: "Couldn't reopen that check.",
      showChecks: "Show checks",
      submit: "Submit",
      submitLocked: (met: number, total: number) => `${met} of ${total} checks are met so far.`,
      submitReady: "Ready to submit.",
      submitConfirmTitle: "Submit this idea?",
      submitConfirmBody:
        "Everyone with Roadmap access will see this idea and its conversation. Submit?",
      submitConfirm: "Submit",
      submitCancel: "Not yet",
      titleLabel: "Title",
      titleHint:
        "One line that names the idea. It starts as the idea agent's title, or the first line of your text.",
      filingPreview: {
        title: "This is what will be filed",
        titleLabel: "Title",
        summaryLabel: "Summary",
        summaryMine: "Your words, as written",
        summaryAgent: "The idea agent's version",
      },
      titlePlaceholder: "What is this idea, in a line?",
      titleRequired: "Give this idea a title to submit it.",
      submitGoalNeeded: "Pick a goal first. The suggested one is fine.",
      submitFailed: "Couldn't submit this idea.",
      submitChecksMissing: "A check reopened. Have another look before submitting.",
      submitQualityBelowBar: (score: number, passScore: number, weakest: string | null) =>
        `This idea scores ${score} of 100 and needs ${passScore} to go to the board.${
          weakest ? ` Strengthen "${weakest}" first.` : ""
        }`,
      submitNeedsSplit:
        "This idea is too big to file as one. Split it into smaller ideas, then submit each.",
      submitNotSized: "The idea agent hasn't been able to size this yet. Keep going with it.",
      submitAlreadySplit: "This draft was split into separate ideas. Submit those instead.",
      quality: {
        title: "Idea quality",
        scoreLine: (score: number, passScore: number) => `${score} of 100 · needs ${passScore}`,
        scoreLong: (score: number, passScore: number) =>
          `Quality score ${score} out of 100, ${passScore} needed`,
        passed: "Ready for the board",
        passedHelp: "Every check is met and the idea clears the quality bar.",
        notPassed: "Not at the bar yet",
        notPassedHelp: "Answer the idea agent's questions; the score updates after each one.",
        weakest: (label: string) => `Strengthen next: ${label}`,
        belowFloor: "Needs more",
        dimensionScore: (score: number, max: number) => `${score} of ${max}`,
        empty: "Check my idea, and its quality score shows here.",
        show: "Show breakdown",
        hide: "Hide breakdown",
      },
      split: {
        title: "This is bigger than one idea",
        intro: (n: number) =>
          `The idea agent split it into ${n} ideas that can each be built and prioritized on their own. Each starts as its own draft that already passes the checks.`,
        sliceSize: (effort: string) => `Size ${effort.toUpperCase()}`,
        button: (n: number) => `Split into ${n} ideas`,
        splitting: "Splitting…",
        failed: "Couldn't split this idea.",
        doneTitle: "Split into separate drafts",
        doneBody: "This draft isn't submitted itself. Open each new draft and submit it.",
        open: (code: string) => `Open ${displayCode(code)}`,
        from: (code: string) => `Split from ${displayCode(code)}`,
        submitBlocked: "Split into separate ideas. Submit those instead.",
      },
      // Audit rec. 6: what Submit files, the one text limit, and the agent's research.
      submitNoStatement: "The idea agent hasn't written its own version. Use your own words.",
      submitStatementEmpty: "Write a summary, or use your own words.",
      submitTooLong: (max: number) =>
        `The title and summary together can be at most ${max} characters.`,
      textCount: (n: number, max: number) => `${n}/${max}`,
      textOverLimit: (max: number) => `An idea can be at most ${max} characters.`,
      submitChoice: {
        title: "What will be submitted",
        help: "The idea agent wrote your idea up from the interview. Submit its version as the summary, edited if you like, or your own words. Your own words stay on the idea either way.",
        useThis: "Use this",
        useThisHelp: "The idea agent's version",
        useMine: "Use mine",
        useMineHelp: "Your words, as in the box above",
        statementLabel: "Summary",
        noStatement:
          "The idea agent hasn't written its own version yet, so your own words will be submitted.",
      },
      findings: {
        title: "What the idea agent found",
        show: "Show",
        hide: "Hide",
        empty: "Nothing yet. Check my idea, and what the idea agent finds shows here.",
        assessment: "Idea agent's assessment",
      },
      submitted: "Submitted.",
      firstSubmitNote:
        "Submitted. Everyone with Roadmap access can see it now. You'll hear when it's reviewed.",
      selfChecked: "Self-checked",
      similarTitle: "Similar ideas",
      similarLine: (code: string, title: string) => `${displayCode(code)} “${title}”`,
      addMyPoint: (code: string) => `Add my point to ${displayCode(code)}`,
      addMyPointHelp:
        "Votes for it (if you have a vote left), posts your text there as your comment, and archives this draft so your words aren't lost.",
      addedMyPoint: (code: string) => `Added your point to ${displayCode(code)}.`,
      addedMyPointNoVote: (code: string) =>
        `Added your point to ${displayCode(code)}. You had no votes left to add.`,
      addMyPointFailed: "Couldn't add your point there.",
      offlineAnswer: "Will send when you're back online",
    },
    myBugReports: {
      title: "Your bug reports",
      intro: "The bugs you reported and where each one stands.",
      empty: "You haven't reported a bug yet.",
      loadError: "Couldn't load your bug reports.",
      untitled: "Bug report",
      reportedOn: (date: string) => `Reported ${date}`,
      close: "Close",
    },
    drafts: {
      title: "My drafts",
      /** The first tab of the Queue's tab row (it opens this page). */
      tab: "Drafts",
      tabHelp: "Everyone's drafts. Only a draft's author finishes it and submits it for review.",
      intro:
        "Drafts are shared: everyone on the Roadmap can see them. One person works on a draft at a time, its author, and only they can hand it to someone else.",
      by: (name: string) => `by ${name || "someone"}`,
      mineLabel: "by you",
      open: "Open",
      openLabel: (title: string) => `Open ${title}`,
      empty: "No drafts. A new idea starts here.",
      loadError: "Couldn't load your drafts.",
      checks: (met: number, total: number) => `${met} of ${total}`,
      edited: (ago: string) => `Edited ${ago}`,
      continue: "Continue",
      continueLabel: (title: string) => `Continue ${title}`,
      untitled: "Untitled draft",
      /** A draft with its code and nothing written yet. */
      blankMeta: "Nothing written yet",
      archivedOn: (date: string) => `Archived ${date}`,
      /** On your own drafts: put it away. Nothing archives a draft for you. */
      archive: "Archive",
      /** The button at the top of My drafts: makes an empty draft with its code at once. */
      startNew: "Start new draft",
      startNewFailed: "Couldn't start a draft. Try again.",
      archiveLabel: (title: string) => `Archive ${title}`,
      archivedToast: "Archived. It is under the Archived tab now.",
      archiveFailed: "Couldn't archive this draft.",
      archivedSection: "Archived drafts",
      /** The same Filter / Sort / Search row as the other tabs, working on the drafts in the list. */
      /** What the pane says with nothing open. */
      paneEmpty: "Pick a draft to continue it here, or start a new one.",
      searchPlaceholder: "Search drafts",
      searchLabel: "Search drafts",
      noMatches: "No drafts match. Clear the filter or the search.",
      sort: {
        label: "Sort",
        by: (label: string) => `Sort: ${label}`,
        options: {
          edited: "Recently edited",
          editedOldest: "Least recently edited",
          checks: "Most checks met",
          title: "Title A to Z",
        } as Record<string, string>,
      },
      filter: {
        author: "Author",
        flags: "Show",
        mine: "My drafts",
        ready: "Ready to submit",
        handover: "Waiting on a hand-over",
      },
    },
    dictation: {
      start: "Dictate",
      stop: "Stop dictating",
      recording: "Recording",
      recordingTime: (time: string) => `Recording · ${time}`,
      stopped: "Stopped",
      transcribing: "Turning speech into text…",
      cancelHint: "Esc cancels",
      cancelled: "Dictation cancelled",
      blocked: "Microphone blocked. Allow it in your browser settings.",
      unavailable: "No microphone found.",
      failed: "Couldn't transcribe. Try again.",
      nothingHeard: "Didn't catch any words. Try again.",
      capReached: "Dictation has reached this idea's spending limit. Typing still works.",
      tooLong: "Dictation stops at 2 minutes.",
    },
    review: {
      decline: "Decline",
      pickLead: "Pick a builder",
      reopen: "Reopen",
      leadAssigned: (code: string, name: string) => `${name} now builds ${displayCode(code)}.`,
      declined: (code: string) => `Moved ${displayCode(code)} to Not pursuing.`,
      reopened: (code: string) => `Reopened ${displayCode(code)}.`,
      leadPicked: (name: string) => `${name} builds this idea.`,
      batchDone: (count: number, decision: string) => {
        const ideas = count === 1 ? "1 idea" : `${count} ideas`;
        return decision === "decline" ? `Moved ${ideas} to Not pursuing.` : `Assigned ${ideas}.`;
      },
      undo: "Undo",
      undone: "Undone.",
      undoExpired: "Too late to undo. Reopen it from the idea's ⋯ menu.",
      undoConflict: "Something changed since, so this can't be undone.",
      failed: "Couldn't save that review.",
      batchFailed: (codes: string) =>
        `Nothing was changed. These couldn't be reviewed: ${displayCodesIn(codes)}`,
      declineTitle: (code: string) => `Decline ${displayCode(code)}`,
      declineTitleMany: (count: number) => `Decline ${count} ideas`,
      declineIntro:
        "The author, the builder and anyone watching see this reason. Write what would make the idea stronger; everyone else sees only that it is Not pursuing.",
      declineReason: "Reason",
      declineTemplates: "Start from",
      templates: {
        overlaps: (code: string) => `Overlaps ${displayCode(code)}; add your case there`,
        overlapsGeneric: "Overlaps another idea; add your case there",
        evidence: "Needs evidence from users: who asked, how often",
        goals: (goal: string) => `Outside this quarter's goals: ${goal}`,
        goalsGeneric: "Outside this quarter's goals",
        tooSmall: "Too small for the roadmap; report it as a bug",
      },
      declinePerIdea: "Edit per idea",
      declineSend: "Decline",
      declineSendMany: (count: number) => `Decline ${count}`,
      cancel: "Cancel",
      reasonRequired: "Add a reason. The author, the builder and watchers see it.",
      reasonCount: (n: number, max: number) => `${n} / ${max}`,
      leadTitle: (code: string) => `Pick a builder for ${displayCode(code)}`,
      leadTitleMany: (count: number) => `Pick a builder for ${count} ideas`,
      leadIntro: "Builders, with how many ideas each builds now. The suggested one is first.",
      leadSuggested: "Suggested",
      leadWhy: (free: number, limit: number, built: number, app: string) =>
        app
          ? `${free} of ${limit} slots free · built ${built} ${app} ideas`
          : `${free} of ${limit} slots free`,
      leadFull: "No free slots",
      leadNone: "No Builders to pick from yet.",
      leadLoadError: "Couldn't load the Builders.",
      leadConfirm: "Assign",
      handBack: "Hand back",
      handBackConfirm: "Hand this idea back to the Owner? They'll pick a new builder.",
      handedBack: "Handed back to the Owner.",
      selfChecked: "Self-checked: filled in by the author, not the idea agent",
      notAgentChecked: "Not agent-checked",
      notAgentCheckedHelp:
        "An Owner submitted this without the idea agent's sign-off, so its checks or quality score may not have been met.",
    },
    triage: {
      keysHint: "L next step (plan, or pick a builder) · D decline · J/K move · U undo",
      nextStep: {
        plan: "Start planning",
        closePlan: "Open to say Plan is ready",
        pickBuilder: "Pick a builder",
      } as Record<string, string>,
      closePlanFirst: (code: string) =>
        `Open ${displayCode(code)} and say Plan is ready before assigning a builder.`,
      summaryFirst: "Summary",
      checks: "Checks",
      similar: "Similar",
      similarNone: "No similar ideas.",
      fitsGoal: (goal: string) => `Fits goal: ${goal}`,
      noGoal: "No goal",
      votesComments: (votes: number) => (votes === 1 ? "▲1" : `▲${votes}`),
      waiting: (days: number) => `${days}d`,
      waitingLong: (days: number) => `Waiting ${days} working days`,
      idle: (days: number) => `idle ${days}d`,
      select: (code: string) => `Select ${displayCode(code)}`,
      selected: (count: number) => (count === 1 ? "1 selected" : `${count} selected`),
      clearSelection: "Clear",
      reviewMode: "Review mode",
      reviewModeHelp:
        "One idea at a time: swipe right for its next step (plan it, or pick a builder), left to decline.",
      reviewTitle: (index: number, total: number) => `To triage · ${index} of ${total}`,
      done: "Done",
      swipeHint: "← swipe to decline   swipe for the next step →",
      reviewEmpty: "All caught up.",
      reviewAgain: "Back to the list",
      by: (name: string) => `${name}`,
      open: "Open the idea",
      shortcuts: {
        lead: "Next step: start planning, or pick a builder once the plan is ready",
        decline: "Decline, with a reason",
        select: "Select or unselect the idea",
        undo: "Undo the last review",
      },
    },
    /** Planning from the idea page, and Plan is ready's one definition of ready (audit 2026-11-19). */
    planGate: {
      composerLabel: "Message the plan agent",
      composerHelp:
        "Only you and the assigned builder see this box. Your message starts the plan agent's next turn; it answers here in a minute or so. Comments to people go in the box below.",
      composerPlaceholder: "Tell the plan agent what to look at, decide or change…",
      send: "Send to the plan agent",
      sending: "Sending…",
      sent: "Sent. The plan agent answers here shortly.",
      busy: "The plan agent is still on its last turn. Try again in a moment.",
      sendFailed: "Couldn't reach the plan agent.",
      startAgent: "Start the plan agent",
      startAgentHelp:
        "The plan agent hasn't said anything on this idea yet. This asks it to look into what exists and send its situation brief.",
      dialogTitle: "Plan is ready",
      checking: "Checking what the plan still needs…",
      checkFailed: "Couldn't check the plan. You can still mark it ready with a reason.",
      ready:
        "Everything the plan needs is in place. Once it's marked ready you can pick a builder.",
      notReadyIntro: (n: number) =>
        n === 1 ? "1 thing is still open:" : `${n} things are still open:`,
      prdEmpty: "The PRD has no requirements yet.",
      kinds: { prd: "PRD", design: "Design", answers: "Answers" } as Record<string, string>,
      reasonLabel: "Why mark it ready anyway?",
      reasonHelp:
        "Required while anything is open. It's saved with the plan and printed at the top of the build brief, so the builder reads it first.",
      reasonPlaceholder: "What the builder should know about what's left open…",
      reasonTooShort: (min: number) => `At least ${min} characters.`,
      closeAnyway: "Mark ready anyway",
      confirm: "Plan is ready",
      cancel: "Cancel",
      close: "Close",
      runChecks: "Run the reviews",
      runChecksHelp:
        "Runs the safety, privacy and AI-quality reviewers this PRD's paths call for. They run on their own the first time the PRD reads ready.",
      runChecksStarted: "Reviews started. Results show here as each one finishes.",
      runChecksFailed: "Couldn't run the reviews.",
      // US-25: never "finished" when a reviewer failed.
      reviewsDone: "Reviews finished.",
      reviewsFailed: (n: number) =>
        n === 1
          ? "1 review failed. See its error below."
          : `${n} reviews failed. See the errors below.`,
      reviewsNothing: "Nothing to run: every review already judged this PRD.",
      /** No reviewer applies to this PRD yet, so there is nothing to run. */
      reviewsNoneApply: "Nothing to review yet. Add impact tags first.",
    },
    // US-21..28: the plan panel on the idea page.
    planPanel: {
      title: "Plan",
      readinessTitle: "Before the plan is ready",
      who: { agent: "The agent", planner: "The planner", owner: "An Owner" } as Record<
        string,
        string
      >,
      checksTitle: "Reviews",
      checksHelp:
        "Safety, privacy and AI-quality reviewers read the PRD when its paths call for them. A new reviewer only advises; after its first 10 plans its open findings must be fixed or dismissed before the plan is ready.",
      checksNone: "No reviews yet. They run on their own the first time the PRD reads ready.",
      runChecks: "Run reviews",
      running: "Running…",
      advisory: "Advises only",
      blocking: "Must be cleared",
      status: {
        running: "Running",
        findings: "Has findings",
        resolved: "Clear",
        failed: "Failed",
      } as Record<string, string>,
      severity: { low: "Low", medium: "Medium", high: "High" } as Record<string, string>,
      fix: "Fixed",
      dismiss: "Dismiss",
      fixedBy: (reason: string) => `Fixed: ${reason}`,
      dismissedBy: (reason: string) => `Dismissed: ${reason}`,
      reasonFix: "How was it fixed?",
      reasonDismiss: "Why doesn't it apply?",
      reasonHigh: "A high-severity finding needs a sentence or two.",
      save: "Save",
      cancel: "Cancel",
      resolveFailed: "Couldn't save that.",
      reviewersSpend: (usd: string) => `Reviews have cost ${usd} so far.`,
      measureTitle: "Success measure",
      measureHelp:
        "How you'll know it worked. Six parts: the metric, where it is now, the target, guardrails that must not get worse, how it's measured, and when to review it after release.",
      measureNone: "No success measure yet.",
      measureFrozen:
        "Frozen since the design was approved. A change needs a reason, which is kept.",
      edit: "Edit",
      metric: "Metric",
      baseline: "Where it is now",
      baselineHint: "Leave empty if there's no number yet.",
      target: "Target",
      guardrails: "Guardrails",
      guardrailsHint: "One per line: metrics that must not get worse.",
      method: "How it's measured",
      methodKinds: { manual: "By hand", analytics_question: "An analytics question" } as Record<
        string,
        string
      >,
      reviewDays: "Review after (days)",
      reviewDaysHint: "Comma-separated, e.g. 14, 30.",
      changeReason: "Why change it?",
      measureSaved: "Success measure saved.",
      measureFailed: "Couldn't save the success measure.",
      none: "Not set",
      agentWorking: "The agent is working on its reply…",
      ceilingReached: (spent: string, cap: string) =>
        `This idea has spent ${spent} of its ${cap} ceiling, so the agent is paused.`,
      raiseCeiling: "Raise ceiling",
      raiseCeilingHelp: "Set a new spend ceiling for this idea, above what it has spent.",
      raiseCeilingLabel: "New ceiling (USD)",
      ceilingRaised: "Ceiling raised. The agent can carry on.",
      ceilingFailed: "Couldn't raise the ceiling.",
      takeOver: "Take over",
      takeOverHelp:
        "Takes the plan interview from whoever is running it, so you can carry on. It's recorded on the idea. Plans with no activity for 7 days are handed back on their own.",
      takenOver: "You're running the plan interview now.",
      takeOverFailed: "Couldn't take over the plan.",
    },
    session: {
      startPlanning: "Start planning",
      startPlanningHelp:
        "Expands this idea into a plan, in its conversation. An Owner starting it also accepts the idea if it was waiting. Only one person runs the interview at a time, and you can hand it over part-way. Nobody builds it until an Owner says Plan is ready and assigns a builder.",
      planningStarted: "Planning started.",
      startPlanningFailed: "Couldn't start planning.",
      // US-13: planning already started while the idea waited for review.
      acceptPlanning: "Accept",
      acceptPlanningHelp:
        "Planning already started on this idea. Accept it so the plan can be finished and take a builder.",
      planningAccepted: "Now Planning. The plan carries on.",
      planningUnchanged: "Nothing changed: planning had already started.",
      planInterview: {
        offerTitle: "Want to expand this idea into a plan?",
        offerBody:
          "Complete the plan interview yourself, or ask the product owner to do it. You can hand it over part-way through too.",
        askOwner: "Ask the product owner",
        askOwnerHelp:
          "Tells the Owners you'd like them to run the plan interview. You won't be offered it again.",
        askOwnerDone: "The product owner has been asked.",
        askOwnerFailed: "Couldn't ask the product owner.",
        take: "Continue the plan interview",
        takeHelp:
          "Nobody is running this interview now. Taking it up carries on from the conversation and PRD so far. Only one person can run it at a time.",
        taken: "You're running the plan interview.",
        takeFailed: "Couldn't take up the plan interview.",
        release: "Hand over",
        releaseAuthor: "Hand over to the product owner",
        releaseHelp: "Frees the interview for an Owner to continue. Everything so far is kept.",
        releaseAuthorHelp:
          "Hands the interview to the Owners. Everything so far is kept, and you won't be offered it again.",
        released: "Handed back.",
        releaseFailed: "Couldn't hand it back.",
        heldBy: (name: string) => `${name} is running the plan interview.`,
      },
      openConversation: "Comment on this idea",
      openConversationHelp:
        "This idea was filed before ideas had a conversation. Opening one lets everyone comment; it changes nothing else.",
      openConversationFailed: "Couldn't open the conversation.",
      closePlan: "Plan is ready",
      closePlanHelp:
        "Planning is done. Once the plan is ready you can pick a builder. You can reopen the plan until a builder is picked.",
      planClosedToast: "Plan is ready. Pick a builder next.",
      reopenPlan: "Reopen plan",
      planReopened: "Plan reopened.",
      planFailed: "Couldn't change the plan.",
      markReleased: "Mark released",
      markReleasedHelp:
        "Moves this idea to Released. Only its builder or an Owner can, and nothing does it automatically, even when its work is live.",
      markReleasedConfirm: (code: string) =>
        `Mark ${displayCode(code)} released? Everyone watching it is told.`,
      released: "Marked released.",
      markReleasedFailed: "Couldn't mark it released.",
      buildModeLabel: "How it's built",
      buildModeHelp:
        "Builder agent: built here, by the Builder agent. Outside Builder: built outside it, in Claude Code or by hand. The builder can switch at any time; every switch is on the timeline.",
      buildModeSaved: "Saved how it's built.",
      buildModeFailed: "Couldn't save how it's built.",
      answerLabel: (prompt: string) => `Answer: ${prompt}`,
      answerPlaceholder: "Answer…",
      somethingElse: "Something else…",
      optionKey: (n: number, label: string) => `${n}. ${label}`,
      send: "Answer",
      sending: "sending…",
      sendFailed: "Couldn't send.",
      retry: "Retry",
      offline: "Will send when you're back online",
      answers: "Answers",
      answeredBy: (name: string, role: string) => (role ? `${name} (${role})` : name),
      waitingFor: (name: string) => `Waiting for ${name} to choose`,
      waitingForYou: "Answers differ. Choose the one the agent should use.",
      useThisAnswer: "Use this answer",
      chose: (name: string, whose: string) => `${name} chose ${whose}'s answer`,
      chooseFailed: "Couldn't record that choice.",
      inNextTurn: "Goes to the agent with its next turn",
      handedToAgent: "Sent to the agent",
      yourAnswer: "Your answer",
      changeAnswer: "Change your answer",
      commentLabel: "Comment to people",
      commentPlaceholder: "Comment to people… @ to mention",
      commentHelp:
        "Comments go to people. The agent reads them as context but never treats them as answers. @ mentions notify.",
      commentSend: "Comment",
      commentOpen: "Comment",
      commentSheet: "Comment",
      mentionList: "People to mention",
      mentioned: (names: string) => `Mentions ${names}`,
      phaseIdea: "Idea interview",
      phasePlan: "Plan interview",
      ideaStage: "Idea agent",
    },
    idea: {
      conversation: "Conversation",
      details: "Details",
      titleShow: "Show the full title",
      titleHide: "Collapse the title",
      noConversation: "No conversation yet.",
      noSession: "The conversation starts when planning does.",
      conversationLoadError: "Couldn't load the conversation.",
      phaseMarker: (label: string, date: string) => (date ? `${label} · ${date}` : label),
      phases: {
        submitted: (name: string) => `Drafted by ${name}`,
        accepted: "Planning",
        declined: "Not pursuing",
        leadAssigned: (name: string) => `${name} builds it`,
        planning: "Planning",
        building: "Building",
        shipped: "Released",
      },
      /** The idea's one history (lifecycle 2026-11-18), each milestone as a dated marker. */
      timeline: {
        started: (name: string, how: string) => `${name} started this idea${how}`,
        byVoice: " by voice",
        typed: "",
        roughIdea: "The rough idea, as first written",
        submitted: (name: string) => `${name} submitted it: Drafted`,
        accepted: (name: string) => `${name} accepted it: Planning`,
        declined: (name: string) => `${name} marked it Not pursuing`,
        reopened: (name: string) => `Reopened by ${name}`,
        undone: (name: string) => `Undone by ${name}`,
        planningStarted: (name: string) => `${name} started planning`,
        planClaimed: (name: string) => `${name} took up the plan interview`,
        planReleased: (name: string, byAuthor: boolean) =>
          byAuthor
            ? `${name} handed the plan interview to the Owners`
            : `${name} handed the plan interview back`,
        planClosed: (name: string) => `${name} said Plan is ready: Planned`,
        planReopened: (name: string) => `${name} reopened the plan`,
        builderAssigned: (by: string, to: string) => `${by} assigned ${to} to build it`,
        builderChanged: (by: string, from: string, to: string) =>
          `${by} handed it from ${from} to ${to}`,
        builderRemoved: (by: string, from: string) => `${by} took ${from} off building it`,
        handedBack: (name: string) => `${name} handed it back`,
        designApproved: (name: string) => `${name} approved the design`,
        buildStarted: (name: string) => `${name} started the build`,
        briefSent: (name: string) => `${name} sent the brief to Claude Code`,
        buildMode: (name: string, mode: string) => `${name}: built with ${mode}`,
        releaseLive: (service: string) => `${service} is live in production`,
        markedReleased: (name: string) => `${name} marked it Released`,
        closed: (name: string) => `${name} marked it Not pursuing`,
        edited: (name: string, field: string) => `${name} edited the ${field}`,
        answerSettled: (name: string) => `${name} chose an answer`,
        fields: {
          title: "title",
          goal: "goal",
          summary: "summary",
          lead: "builder",
          month: "planned month",
        } as Record<string, string>,
      },
      agentStepSummary: (count: number) => (count === 1 ? "1 agent step" : `${count} agent steps`),
      agentNames: { idea: "Idea agent", plan: "Plan agent", build: "Builder agent" } as Record<
        string,
        string
      >,
      expandStep: "Show this step in full",
      collapseStep: "Show less",
      questionAsked: "Asked",
      answered: (answer: string) => `Answered: ${answer}`,
      unknownPerson: "Someone",
      openDetails: "Details",
      viewing: (names: string) => `${names} viewing`,
      typing: (name: string) => `${name} is answering…`,
      panel: "Idea details",
      panelCollapse: "Close the side panel",
      panelExpand: "Open the side panel",
      tabs: {
        summary: "Summary",
        prd: "PRD",
        design: "Design",
        build: "Build",
        ship: "Ship",
      } as Record<string, string>,
      summary: {
        problem: "Problem",
        who: "Who it's for",
        outcome: "How we'd know it worked",
        whyRanks: "Why it ranks here",
        images: "Reference images",
        image: (n: number) => `Reference image ${n}`,
        goal: "Goal",
        empty: "Nothing written here yet.",
      },
      prdNone: "No PRD yet. It's written during planning.",
      designNone: "No technical design yet. It follows a finished PRD.",
      designStates: {
        none: "No design yet",
        draft: "Design drafted",
        awaitingApproval: "Design waiting for approval",
        approved: "Design approved",
      } as Record<string, string>,
      buildNone: "Nothing built yet.",
      runs: "Runs",
      prs: "Pull requests",
      prLine: (repo: string, number: number) => `${repo} #${number}`,
      spend: "Spend",
      ship: {
        releases: "Releases",
        none: "Nothing released yet.",
        states: {
          pending: "Waiting to release",
          live: "Live",
          failed: "Release failed",
        } as Record<string, string>,
        liveSince: (date: string) => `since ${date}`,
        outcome: "Outcome review",
      },
      sessionLoadError: "Couldn't load the plan session.",
      declineReasonTitle: "Why it is Not pursuing (the author and Owners see this)",
    },
    actions: {
      copyLink: "Copy link",
      copied: "Link copied",
      copyFailed: "Couldn't copy the link.",
      watchLevel: (level: string) => `Watch: ${level}`,
      watchLevels: { all: "All", milestones: "Milestones", none: "None" } as Record<string, string>,
      watchHelp: {
        all: "Questions and milestones",
        milestones: "Stage changes only: Planning, Planned, Building, Released, Not pursuing",
        none: "Nothing about this idea",
      } as Record<string, string>,
      watchFailed: "Couldn't change your watch level.",
      editTitle: "Edit the title",
      editSaved: "Saved",
      editFailed: "Couldn't save that change.",
      // The banner's controls: what the Owner or lead may change on the idea itself.
      banner: {
        goal: "Goal",
        goalNone: "No goal",
        lead: "Builder",
        leadNone: "No builder yet",
        changeLead: (name: string) => `Change the builder (now ${name})`,
        released: "Released",
        /**
         * Remove builder sits behind this, out of the header's way. Not "Details": the full page
         * already has a Details button that opens the side panel.
         */
        details: "More",
        problem: "Problem",
        problemPlaceholder: "What goes wrong today, and for whom?",
        saved: "Saved",
      },
      approveDesign: "Approve design",
      // US-28: the first step of a plan that isn't ready yet.
      continuePlanning: "Continue planning",
      openFull: "Open the full page",
      back: "Back to the queue",
      comment: "Comment",
    },
    quickOpen: {
      open: "Search ideas",
      label: "Jump to an idea or a view",
      placeholder: "Search ideas by code, title or author",
      recent: "Your recent ideas",
      results: "Ideas",
      views: "Views",
      none: "No ideas match.",
      close: "Close search",
    },
    shortcuts: {
      title: "Keyboard shortcuts",
      intro: "Keys do nothing while you're typing in a box.",
      next: "Next idea",
      previous: "Previous idea",
      open: "Open the selected idea",
      close: "Close the reading pane",
      quickOpen: "Quick open",
      help: "Show this list",
      dismiss: "Close",
    },
    mobile: {
      bottomNav: "Roadmap",
      queue: "Opportunities",
      drafts: "Drafts",
      bugs: "Bugs",
      more: "More",
      search: "Search",
      forYouBadge: (count: number) => `${count} waiting on you`,
      needsYouBadge: (count: number) => `Needs you: ${count}`,
      filterSort: "Filter and sort",
      close: "Close",
    },
    reduceMotion: {
      label: "Reduce motion",
      help: "Replaces movement with quick fades. Your device's reduced-motion setting does this too.",
    },
  },
  roadmapTriage: {
    shortcutsTitle: "Keyboard shortcuts",
    shortcutsIntro:
      "Work down the list without the mouse. Keys do nothing while you are typing in a field or while a panel is open over the list.",
    shortcutsClose: "Close",
    shortcutsHint: "Press ? for keyboard shortcuts",
    shortcutsGroupMove: "Move",
    shortcutsGroupAct: "Decide",
    shortcutsMoveDown: "Next opportunity",
    shortcutsMoveUp: "Previous opportunity",
    shortcutsOpen: "Open the peek panel",
    shortcutsOpenFull: "Open the full drawer (from the peek panel)",
    shortcutsSearch: "Search",
    shortcutsEscape: "Close the panel",
    shortcutsHelp: "Show this card",
    shortcutsAccept: "Accept — move to Prioritised",
    shortcutsReject: "Reject — archive, with an optional reason",
    shortcutsAssignToMe: "Assign to me",
    shortcutsUndo: "Undo the last change",
    accepted: (code: string) => `Accepted ${displayCode(code)}.`,
    rejected: (code: string) => `Archived ${displayCode(code)}.`,
    restored: (code: string) => `Restored ${displayCode(code)}.`,
    assigned: (code: string) => `${displayCode(code)} is now yours.`,
    fieldChanged: (code: string, field: string) => `Changed ${field} on ${displayCode(code)}.`,
    undo: "Undo",
    undone: "Undone.",
    saveFailed: "Could not save that change.",
    undoFailed: "Could not undo that change.",
    nothingToUndo: "Nothing to undo.",
    rejectTitle: "Why are you rejecting this?",
    rejectHint: "Optional. Saved as a comment so the next person sees why.",
    rejectSkip: "No reason",
    rejectCancel: "Cancel",
    rejectReasons: {
      duplicate: "Duplicate",
      outOfScope: "Out of scope",
      notNow: "Not now",
      needsInfo: "Needs info",
    },
    rejectComment: (reason: string) => `Archived: ${reason}`,
    sizeNudge: "Size?",
    sizeNudgeTip: "Not sized yet. Unsized ideas rank as if they were a 50. Click to pick a size.",
    ownerNudge: "Owner?",
    ownerNudgeTip: "Nobody owns this yet. Click to choose an owner.",
    effortTip: "Effort. Click to change it.",
    goalTip: "Product goal. Click to change it.",
    ownerTip: "Owner. Click to change it.",
    unowned: "Unassigned",
    peekTitle: "Opportunity details",
    peekClose: "Close the peek panel",
    peekOpenFull: "Open full",
    peekAccept: "Accept",
    peekReject: "Reject",
    peekRestore: "Restore",
    peekFacts: "Details",
    peekDuplicates: "Possible duplicates",
    peekDuplicatesNone: "No close matches found.",
    peekDuplicatesError: "Could not check for duplicates.",
    peekDuplicatesTip:
      "Other opportunities with a similar description. Open one to compare, then merge from the full drawer if they are the same thing.",
    peekNoRows: "Select an opportunity to see its details here.",
    rankWhy: "Why this rank?",
    rankWhyTip: "How the rank score was made: each factor's value, weight and share of the score.",
    rankUnsizedNote: "Not sized: counted as 50.",
    rankNoVotes: "No votes yet — this ranks on effort and goal coverage alone.",
    rankWeightsLink: "Change the weights in Roadmap settings.",
    rankWeightsUnavailable: "Weights are not available to you.",
  },
  /** Roadmap v2 P8: the Owner's Measures (`/roadmap/measures`). One block; nothing else here. */
  /** Roadmap idea-to-plan audit, recs 8–10: notices, the stage tags on To do rows and the waits. */
  roadmapIdeaToPlan: {
    why: {
      authorQuestion: (preview: string) => `Plan agent asks you: ${preview}`,
      planReady: "The plan is ready to read",
      planOffered: "Expand it into a plan yourself, or ask the product owner",
      planHandedOver: (name: string) =>
        name ? `${name} handed you the plan interview` : "A plan interview is waiting for an Owner",
      questionAnswered: (name: string) =>
        name ? `${name} answered the agent's question` : "Someone answered the agent's question",
      progress: {
        accepted: "Planning started",
        planReady: "The plan is ready to read",
        planClosed: "Plan is ready",
        comment: "New comments",
      } as Record<string, string>,
    },
    /** One line per notice kind, for anywhere a notice is shown. */
    notices: {
      accepted: (code: string) => `${displayCode(code)} is now Planning`,
      plan_ready: (code: string) => `The plan for ${displayCode(code)} is ready to read`,
      plan_closed: (code: string) => `${displayCode(code)} is Planned. It waits for a builder`,
      plan_offered: (code: string) =>
        `${displayCode(code)} is filed. Want to expand it into a plan, or ask the product owner to?`,
      plan_handed_over: (code: string) =>
        `The plan interview for ${displayCode(code)} is free for an Owner to take`,
      comment: (code: string, count: number) =>
        count === 1
          ? `New comment on ${displayCode(code)}`
          : `${count} new comments on ${displayCode(code)}`,
      question_answered: (code: string, name: string) =>
        name
          ? `${name} answered the agent's question on ${displayCode(code)}`
          : `An answer on ${displayCode(code)}`,
      agent_question_for_author: (code: string) =>
        `The plan agent has a question for you on ${displayCode(code)}`,
    },
    forAuthor: (name: string) =>
      name ? `For ${name}, who wrote the idea` : "For the idea's author",
    groups: {
      review: "Review",
      planNext: "Plan next",
      planning: "Planning",
      planClosed: "Planned",
      later: "Later",
    } as Record<string, string>,
    waitingFor: (days: number) => `Waiting ${days} working days`,
    whyRanks: {
      rank: (n: number) => `#${n} before building`,
      votes: (votes: number, voters: number) =>
        `${votes} ${votes === 1 ? "vote" : "votes"} already on it, from ${voters} ${voters === 1 ? "person" : "people"}`,
      goals: (helped: number, assessed: number) => `helps ${helped} of ${assessed} goals`,
      /** The line lists the facts the card carries; what people choose on Prioritize counts too. */
      picksNote: "Also counts what people choose on Prioritize.",
    },
    waits: {
      title: "Waits after review",
      help: "Where accepted ideas wait: for planning to start, and for Plan is ready. Times are over the moves that finished in this range.",
      acceptedUnplanned: "Accepted, planning not started",
      planningNow: "Planning now",
      toPlanning: "Filed to Start planning",
      toClosed: "Start planning to Plan is ready",
      median: "median",
      p75: (value: string) => `3 in 4 within ${value}`,
      over: (n: number) => (n === 1 ? "over 1 idea" : `over ${n} ideas`),
      authorLooked: "Authors who opened the plan before it was ready",
      authorLookedValue: (opened: number, closed: number) => `${opened} of ${closed}`,
      authorLookedNote: "Plans made ready in this range, not counting ones the author planned.",
    },
  },
  /** One card from the daily email's pairs, opened full screen (the pick page). */
  roadmapPick: {
    documentTitle: (code: string) => `Your pick · ${code}`,
    brand: "Ally · Roadmap",
    recording: "Recording your pick…",
    label: (slot: number, of: number, date: string) =>
      [`Your pick · ${slot} of ${of}`, date].filter(Boolean).join(" · "),
    sizes: {
      s: "Small",
      m: "Medium",
      l: "Large",
      xl: "Extra large",
      xxl: "Huge",
    } as Record<string, string>,
    pickedOver: (code: string, title: string) => `Picked over ${code} · ${title}`,
    changed: (code: string) => `Pick changed: this one over ${code}`,
    expired: (date: string) =>
      `This pair is from ${date}. Picks close after 14 days, so this one wasn't counted.`,
    switchTo: (code: string) => `Switch to ${code}`,
    openInRoadmap: "Open in Roadmap",
    notYours: "This pair was sent to someone else, so it can't count as your pick.",
    notFound: "This pair can't be found. It may come from an old email.",
    notInPair: "That idea isn't one of the two in this pair.",
    failed: "Your pick couldn't be recorded just now.",
    retry: "Try again",
    toRoadmap: "Go to Roadmap",
  },
  /**
   * Roadmap → Voting: the daily email's pairs, one at a time. A forced choice between two ideas;
   * Skip is the way out when neither wins, so nobody has to guess [FP-0445].
   */
  roadmapVoting: {
    tab: "Prioritize",
    /** Filter and Sort stay on the row but greyed here: the pairs are picked for you. */
    barHint: "The pairs are picked for you, so there is nothing to filter or sort here.",
    sortPicked: "Sort: Picked for you",
    tabHelp:
      "Prioritize the Roadmap: for each pair, which would you build first? A pick doesn't drop the other idea; your picks help rank the Roadmap.",
    title: "Which would you build first?",
    /** The question is a what-if: the idea you leave is still important and still gets worked on. */
    intro:
      "Imagine you could build only one idea of a pair first. Which would it be? Not picking one doesn't mean it won't be built: every idea here is worth doing, and your picks only help us decide what comes first.",
    answeredToday: (count: number) => `${count} answered today`,
    /** `pair` is given on a board of several pairs, so a screen reader can tell the rows apart. */
    cardLabel: (position: number, pair?: number) =>
      pair ? `Pair ${pair}, idea ${position} of 2` : `Idea ${position} of 2`,
    pairLabel: (number: number) => `Pair ${number}`,
    choose: (code: string) => `Choose ${code}`,
    openIdea: "Open idea",
    openIdeaLabel: (code: string) => `Open ${code} in a new tab`,
    openIdeaPanelLabel: (code: string) => `Open ${code} in a side panel`,
    closeIdea: "Close idea",
    skip: "Skip",
    skipLabel: (number: number) => `Skip pair ${number}`,
    skipHelp: "Can't choose? Nothing is recorded about either idea, and this pair moves on.",
    saving: "Saving…",
    loading: "Finding your next pair…",
    empty:
      "There's no pair to compare right now. Prioritize needs at least two ideas that are still waiting to be built.",
    loadFailed: "The next pair didn't load.",
    pickFailed: "Your choice couldn't be saved.",
    skipFailed: "This pair couldn't be skipped.",
    retry: "Try again",
  },
  roadmapV2Measures: {
    tab: "Measures",
    title: "Measures",
    intro:
      "How ideas move from capture to released, from the Roadmap's own records. Only Owners see this.",
    rangeLabel: "Range",
    ranges: {
      "7": "Last 7 days",
      "30": "Last 30 days",
      "90": "Last 90 days",
      "365": "Last 12 months",
    } as Record<string, string>,
    rangeShown: (from: string, to: string) => `${from} to ${to}`,
    loadFailed: "The measures didn't load.",
    retry: "Try again",
    empty: "No ideas in this range",
    emptyHint: "Pick a longer range, or come back once people have captured ideas.",
    none: "—",
    funnel: {
      title: "Funnel",
      help: "Ideas captured (drafts started) in this range, and how far each one has got so far.",
      steps: {
        captured: "Rough idea",
        submitted: "Drafted",
        accepted: "Planning",
        shipped: "Released",
        measured: "Measured",
      } as Record<string, string>,
      share: (pct: number) => `${pct}% of captured`,
      withoutDraft: (n: number) =>
        n === 1
          ? "1 more idea reached the board without a draft (the old filing path or a bug report). It isn't counted above."
          : `${n} more ideas reached the board without a draft (the old filing path or a bug report). They aren't counted above.`,
    },
    stages: {
      title: "Time in each stage",
      help: "Moves out of each stage that finished in this range, whenever they started.",
      stage: "Stage",
      median: "Median",
      p75: "3 in 4 within",
      ideas: "Ideas",
      names: {
        submitted_accepted: "Drafted → accepted",
        accepted_planning: "Accepted → planning started",
        planning_building: "Planning → Building",
        building_shipped: "Building → Released",
      } as Record<string, string>,
    },
    review: {
      title: "Waiting for the Owner's review",
      help: "From Drafted to Accept or Decline, for reviews done in this range. Waiting now is as of today.",
      median: "Median wait",
      p75: "3 in 4 within",
      reviewed: (n: number) => (n === 1 ? "1 review in this range" : `${n} reviews in this range`),
      waitingNow: "Waiting now",
      overAmber: (days: number) => `Waiting more than ${days} working days`,
      longest: "Longest wait now",
      amberLine: (days: number) => `Amber line: ${days} working days`,
      chartLabel: (median: string, days: number) =>
        `Median wait ${median}, against an amber line at ${days} working days`,
    },
    releases: {
      title: "Held and failed releases",
      help: "Release holds and failures in this range, from the auto-release log. Ideas failing now is as of today.",
      held: "Held",
      heldShadow: (n: number) => `${n} of them in shadow mode (would have been held)`,
      failed: "Failed or unhealthy",
      failingNow: "Ideas whose release is failing now",
      idleLeads: "Builders handed back for being idle",
      idleLeadsHelp:
        "Nothing hands a builder back automatically: an idle builder shows in To triage as Reassign?. Above 0 means the older idle sweep ran.",
      unknown: "Not recorded",
      byService: "By service",
      services: {
        be: "Backend",
        ai: "AI service",
        learn: "Voice agent",
        frontend: "Admin and helpline",
        mobile: "Mobile",
        all: "All services",
      } as Record<string, string>,
    },
    spend: {
      title: "Spend per idea",
      help: "Model spend recorded against each idea in this range. Ideas with none aren't counted.",
      median: "Median",
      p75: "3 in 4 within",
      total: "Total",
      ideas: (n: number) => (n === 1 ? "1 idea" : `${n} ideas`),
      top: "Most spent",
      idea: "Idea",
      amount: "Spend",
      privateDraft: "Private draft",
      approximate: "Some calls had no price when they ran, so these totals are a floor.",
      none: "No spend in this range.",
    },
    targets: {
      title: "Time targets for the core jobs",
      help: "Job times are measured in the browser and read in PostHog: roadmap_job_completed, split by job, median after the first week.",
      job: "Job",
      who: "Who",
      target: "Target",
      event: "PostHog job",
      rows: [
        {
          job: "find_my_idea",
          name: "Find where my idea is",
          who: "Idea",
          target: "≤ 10 s from opening Roadmap",
        },
        {
          job: "capture_idea",
          name: "Capture an idea (draft saved)",
          who: "Anyone",
          target: "≤ 30 s",
        },
        {
          job: "draft_to_submitted",
          name: "Get from Rough idea to Drafted",
          who: "Idea",
          target: "≤ 3 min",
        },
        {
          job: "answer_from_notification",
          name: "Answer an agent question from a notification",
          who: "Anyone",
          target: "≤ 1 min",
        },
        {
          job: "triage_one",
          name: "Triage one idea",
          who: "Owner",
          target: "≤ 30 s; 10 ideas ≤ 5 min",
        },
        {
          job: "settle_answers",
          name: "Settle conflicting answers",
          who: "Builder",
          target: "≤ 30 s",
        },
        {
          job: "brief_to_claude_code",
          name: "From Planned to a brief in Claude Code",
          who: "Builder",
          target: "≤ 20 s",
        },
      ],
    },
  },
  // Contacts: the team's shared mini CRM (ally-be `src/crm`).
  /** To-do (/todo): the team's shared internal task list. */
  staffTodo: {
    title: "To-do",
    description:
      "The team's shared to-do list. Add a task, give it an owner and a due date, and tick it off when it's done. Everyone with access to To-do sees the same list.",
    add: {
      label: "New task",
      placeholder: "Add a task…",
      button: "Add",
      hint: "It's yours until you give it another owner. Tap a task to add details.",
    },
    searchLabel: "Search tasks",
    searchPlaceholder: "Search title, notes, tags or sub-tasks",
    views: {
      label: "Show",
      open: "Open",
      done: "Done",
    },
    filters: {
      owner: "Owner",
      ownerMine: "Mine",
      ownerAll: "Everyone",
      ownerUnassigned: "Unassigned",
      tag: "Tag",
      tagAll: "All tags",
      status: "Status",
      statusAny: "Any status",
      clear: "Clear filters",
      showing: (shown: number, total: number) => `Showing ${shown} of ${total}`,
    },
    groups: {
      overdue: "Overdue",
      today: "Due today",
      upcoming: "Upcoming",
      someday: "No due date",
    },
    status: {
      todo: "To do",
      in_progress: "In progress",
      blocked: "Blocked",
      done: "Done",
    } as Record<string, string>,
    row: {
      markDone: (title: string) => `Mark "${title}" done`,
      reopen: (title: string) => `Reopen "${title}"`,
      open: (title: string) => `Open ${title}`,
      unassigned: "Unassigned",
      due: (day: string) => `Due ${day}`,
      overdue: (day: string) => `Overdue · ${day}`,
      dueToday: "Due today",
      done: (day: string) => `Done ${day}`,
      subtasks: (done: number, total: number) => `${done} of ${total} sub-tasks done`,
    },
    list: {
      loading: "Loading tasks…",
      loadFailed: "Couldn't load tasks. Refresh to try again.",
      emptyOpen: "Nothing to do. Add a task above.",
      emptyDone: "Nothing marked done yet.",
      noMatches: "No tasks match that search.",
      noneMatch: "No tasks match these filters.",
      count: (n: number) => (n === 1 ? "1 task" : `${n} tasks`),
    },
    panel: {
      title: "Task",
      titleLabel: "Task",
      status: "Status",
      owner: "Owner",
      ownerHelp:
        "The one person responsible for this task. The list is everyone with access to To-do.",
      noOwner: "Unassigned",
      due: "Due date",
      clearDue: "Clear due date",
      tags: "Tags",
      tagsPlaceholder: "Add a tag, then press Enter",
      tagsHelp:
        "Short labels to group and find tasks, such as a project or a team. Press Enter or type a comma after each one.",
      removeTag: (tag: string) => `Remove tag ${tag}`,
      notes: "Notes",
      notesPlaceholder: "Context, decisions, next steps",
      subtasks: "Sub-tasks",
      subtasksCount: (done: number, total: number) => `${done} of ${total} done`,
      subtaskPlaceholder: "Add a sub-task",
      subtaskAdd: "Add",
      subtaskToggle: (title: string, done: boolean) =>
        done ? `Mark "${title}" not done` : `Mark "${title}" done`,
      removeSubtask: (title: string) => `Delete sub-task "${title}"`,
      noSubtasks: "No sub-tasks yet.",
      created: (day: string, name: string | null) =>
        name ? `Created ${day} by ${name}` : `Created ${day}`,
      doneOn: (day: string) => `Done ${day}`,
      titleRequired: "Enter the task to save.",
      unsavedChangesWarning: "You have unsaved changes to this task. Close without saving?",
      loading: "Loading task…",
      loadFailed: "Couldn't load this task. It may have been deleted.",
      copyLink: "Copy link",
      copyLinkHelp:
        "Copy this task's address to share it. It opens straight to this task for anyone with access to To-do.",
      delete: "Delete task",
      deleteTitle: "Delete this task?",
      deleteDescription: (title: string) =>
        `"${title}" and its sub-tasks will be removed for the whole team. This can't be undone.`,
      deleteConfirm: "Delete",
      deleteCancel: "Keep",
    },
    toasts: {
      added: (title: string) => `Added "${title}"`,
      addFailed: "Couldn't add the task. Try again.",
      saved: "Task saved",
      saveFailed: "Couldn't save the task. Try again.",
      done: (title: string) => `Done: ${title}`,
      reopened: (title: string) => `Reopened: ${title}`,
      undo: "Undo",
      deleted: "Task deleted",
      deleteFailed: "Couldn't delete the task. Try again.",
      subtaskFailed: "Couldn't update the sub-task. Try again.",
      linkCopied: "Link copied",
      linkCopyFailed: "Couldn't copy the link. Copy it from the address bar instead.",
    },
  },
  crm: {
    title: "Contacts",
    description:
      "The people we know and how we know them. Everyone with access to Contacts sees and edits the same list, so add what you learn and log the conversations that matter.",
    addContact: "Add contact",
    quickLog: {
      button: "Log conversation",
      title: "Log a conversation",
      contactLabel: "Who did you speak with?",
      contactPlaceholder: "Select a contact",
      noContacts: "There are no contacts to log against yet. Add a contact first.",
      contactRequired: "Pick a contact and describe the conversation to save.",
      stamp: "Saved with the time it was logged and your name.",
      unsavedChangesWarning: "You have an unsaved conversation. Close without saving?",
      toast: (name: string) => `Conversation with ${name} logged`,
    },
    filters: {
      manager: "Responsibility",
      managerAll: "Everyone",
      managerUnassigned: "Unassigned",
      logged: "Last logged",
      loggedAny: "Any time",
      logged7d: "In the last 7 days",
      logged30d: "In the last 30 days",
      loggedStale30: "Not in 30+ days",
      loggedNever: "Never logged",
      sortLabel: "Sort by",
      sortOptions: {
        "name:asc": "Name A–Z",
        "name:desc": "Name Z–A",
        "lastLogged:desc": "Last logged, newest first",
        "lastLogged:asc": "Last logged, oldest first",
        "organization:asc": "Organization A–Z",
        "manager:asc": "Responsibility A–Z",
      } as Record<string, string>,
      openContact: (name: string) => `Open ${name}`,
      clear: "Clear filters",
      showing: (shown: number, total: number) => `Showing ${shown} of ${total}`,
      noneMatch: "No contacts match these filters.",
      sortedBy: (column: string, direction: "asc" | "desc") =>
        `Sorted by ${column}, ${direction === "asc" ? "ascending" : "descending"}`,
    },
    searchLabel: "Search contacts",
    searchPlaceholder: "Name, organization or job title",
    columns: {
      name: "Name",
      organization: "Organization",
      jobTitle: "Job title",
      manager: "Responsibility",
      lastLogged: "Last logged",
    },
    table: {
      loading: "Loading contacts…",
      loadFailed: "Couldn't load contacts. Refresh to try again.",
      none: "No contacts yet. Add the first one.",
      noMatches: "No contacts match that search.",
      unassigned: "Unassigned",
      never: "No logs yet",
      count: (n: number) => (n === 1 ? "1 contact" : `${n} contacts`),
    },
    panel: {
      newTitle: "New contact",
      editTitle: "Contact",
      fullName: "Full name",
      organization: "Organization",
      jobTitle: "Job title",
      notes: "Notes",
      notesPlaceholder: "Who is this person? How did we meet? Why do they matter to us?",
      manager: "Responsibility",
      managerHelp:
        "The one person on the team who is responsible for this contact. The list is everyone with access to Contacts.",
      noManager: "Unassigned",
      nameRequired: "Enter a full name to save.",
      unsavedChangesWarning: "You have unsaved changes to this contact. Close without saving?",
      loading: "Loading contact…",
      loadFailed: "Couldn't load this contact.",
      delete: "Delete contact",
      deleteTitle: "Delete this contact?",
      deleteDescription: (name: string) =>
        `${name} and every log entry under them will be removed for the whole team. This can't be undone.`,
      deleteConfirm: "Delete",
      deleteCancel: "Keep",
    },
    matches: {
      title: "Already in the list — is this the same person?",
      open: "Open",
      organizationFallback: "No organization",
    },
    logs: {
      title: "Conversation log",
      description:
        "Key events and important conversations. Everyone with access to Contacts can read this.",
      dateLabel: "Date",
      summaryLabel: "What happened",
      summaryPlaceholder: "Who spoke, what was discussed or decided, what happens next",
      add: "Add to log",
      empty: "Nothing logged yet.",
      count: (n: number) => (n === 1 ? "1 entry" : `${n} entries`),
      countFiltered: (shown: number, total: number) => `${shown} of ${total}`,
      addEntry: "+ Add entry",
      closeEntry: "Close",
      searchLabel: "Search conversations",
      searchPlaceholder: "Search text, person or date",
      noMatches: "No conversations match that search.",
      showMore: "Show more",
      showLess: "Show less",
      by: (name: string) => `by ${name}`,
      loggedAt: (when: string) => `Logged ${when}`,
      remove: "Delete this log entry",
      removeTitle: "Delete this log entry?",
      removeDescription: "It will be removed for the whole team.",
    },
    toasts: {
      created: (name: string) => `${name} added`,
      saved: "Contact saved",
      saveFailed: "Couldn't save the contact. Try again.",
      deleted: (name: string) => `${name} deleted`,
      deleteFailed: "Couldn't delete the contact. Try again.",
      logAdded: "Added to the log",
      logFailed: "Couldn't add to the log. Try again.",
      logRemoved: "Log entry deleted",
      logRemoveFailed: "Couldn't delete the log entry. Try again.",
    },
  },
  productUpdates: {
    title: "Product updates",
    description:
      "What the changelog automation wrote from recent merges. Updates are public by default and go on the public changelog as soon as they're live; switch one to Internal to keep it off. Anything you edit here is never rewritten automatically.",
    status: {
      schedule: "Schedule",
      scheduleOn: "On",
      scheduleOff: "Off",
      lastRun: "Last run",
      neverRun: "Never run",
      runFailed: "Failed",
      runDegraded: "Finished with problems",
      runOk: "OK",
      running: "Running…",
      inProgress: "Merges still being processed",
      publicUpdates: "Public",
      waitingUpdates: "Waiting on release",
      runNow: "Run now",
      loadFailed: "Could not load the automation status.",
    },
    recipients: {
      title: "Daily email recipients",
      description:
        "The daily product updates email goes out Monday to Friday when there is something to report. Staff who can use Prioritize on the Roadmap get it without being listed here. Add anyone else who should get it.",
      emailLabel: "Email address",
      emailPlaceholder: "name@company.com",
      add: "Add",
      remove: (email: string) => `Remove ${email}`,
      added: (email: string) => `${email} will get the daily email.`,
      removed: (email: string) =>
        `${email} is off the list. If they can use Prioritize on the Roadmap, they still get the daily email.`,
      invalid: "Enter a valid email address.",
      addFailed: "Could not add this address. Try again.",
      removeFailed: "Could not remove this address. Try again.",
      loading: "Loading…",
      loadFailed: "Could not load the recipient list.",
      empty:
        "No one is on the list. Staff who can use Prioritize on the Roadmap still get the daily email.",
    },
    toasts: {
      runStarted: "Run started",
      runNotStarted: "Run not started",
      runFailed: "Could not start a run.",
      saved: "Saved. Edited fields won't be rewritten automatically.",
      saveFailed: "Could not save this update.",
      audienceSaved: (audience: string) =>
        `Audience set to ${audience}. The automation won't change it back.`,
      audienceFailed: "Could not change the audience. Try again.",
    },
    filters: {
      search: "Search",
      searchPlaceholder: "Title or summary",
      status: "Status",
      audience: "Audience",
      surface: "Surface",
      allStatuses: "All",
      allAudiences: "All",
      allSurfaces: "All",
      showHidden: "Show hidden",
      clear: "Clear filters",
    },
    columns: {
      title: "Title",
      audience: "Audience",
      surfaces: "Surfaces",
      live: "Live",
      merges: "Merges",
    },
    table: {
      edited: "Edited",
      editedTitle: "Edited by a person — locked from automatic rewrites",
      waiting: "Waiting",
      loading: "Loading…",
      loadFailed: "Failed to load product updates.",
      showing: (from: number, to: number, total: number) => `Showing ${from}–${to} of ${total}`,
      updating: " · updating…",
      previous: "Previous",
      next: "Next",
    },
    empty: {
      none: "No product updates yet. They appear after the automation's next run.",
      filtered: "No updates match these filters.",
    },
    statusOptions: {
      live: "Live",
      merged: "Waiting on release",
    },
    audienceLabels: {
      public: "Public",
      internal: "Internal (team only)",
    },
    audienceTag: {
      public: "Public",
      internal: "Internal",
      waiting: "Waiting on release",
      hidden: "Hidden from the changelog",
    },
    audienceToggle: {
      label: (title: string) => `Audience for “${title}”`,
    },
    kindLabels: {
      new: "New",
      improved: "Improved",
      fixed: "Fixed",
    },
    surfaceLabels: {
      web_app: "Web app",
      mobile_app: "Mobile app",
      admin_console: "Admin console",
      whatsapp: "WhatsApp",
    },
    areas: [
      "Roleplays",
      "Courses and tracks",
      "Debriefs and feedback",
      "Progress and XP",
      "Scribe",
      "Characters",
      "Authoring",
      "People and organisations",
      "Statistics",
      "Good Bots",
      "Sign-in and accounts",
      "Languages",
      "Reliability",
      "Accessibility",
      "Staff tools",
    ],
    limits: { title: 90, summary: 320, teamNotes: 2000 },
    panel: {
      title: "Product update",
      titleLabel: "Title",
      summaryLabel: "Public summary",
      teamNotesLabel: "Team notes",
      teamNotesHelp: "Markdown bullets. Only the team digest shows these.",
      kindLabel: "Kind",
      audienceLabel: "Audience",
      audienceHelp:
        "Public updates appear on app.helloally.ai/blog/changelog once live. Internal ones only reach the team digest.",
      surfacesLabel: "Surfaces",
      surfacesRequired: "Pick at least one surface.",
      areaLabel: "Area",
      hiddenLabel: "Hide from the public changelog",
      hiddenHelp:
        "A hidden update never appears on the public changelog, even if its audience is Public. You can unhide it later.",
      titleRequired: "A title is required.",
      summaryRequired: "A public summary is required.",
      tooLong: (label: string, max: number) => `${label} must be ${max} characters or fewer.`,
      counter: (used: number, max: number) => `${used}/${max}`,
      unsavedChangesWarning: "You have unsaved changes. Are you sure you want to close?",
      fromAutomation: "From the automation",
      confidence: "Confidence",
      lowConfidence: "Low confidence — check the wording",
      reason: "Automation's reason",
      model: "Model",
      firstMerged: "First merged",
      lastMerged: "Last merged",
      liveOn: "Live",
      publishedOn: "Published",
      notYet: "Not yet",
      none: "—",
      merges: "Merges",
      loadingMerges: "Loading merges…",
      mergesFailed: "Could not load the merges.",
      noMerges: "No merges recorded.",
      push: "push",
      liveOnDate: (date: string) => `✓ live on ${date}`,
      waitingOn: (deployables: string) => `waiting on ${deployables}`,
      waitingGeneric: "waiting on release",
      editedFields: "Edited by a person",
    },
  },

  // Org detail > Text helpline tab: the anonymous text helpline's per-organisation settings.
  // Written for a platform admin configuring a helpline for an organisation. Functions are for
  // interpolated strings.
  textHelpline: {
    // The help marker's accessible name: "About Maximum wait (minutes)".
    moreInfoAbout: (subject: string) => `About ${subject}`,
    loading: "Loading text helpline settings…",
    loadFailed: "Could not load the text helpline settings.",
    retry: "Retry",

    enableLabel: "Enable text helpline",
    enableHint:
      "Turns on the anonymous text helpline for this organisation: its public link starts accepting talkers, and people in the Listener and Helpline supervisor groups see the Helpline tab. Turning it off stops new chats; chats already open finish normally.",
    enableFailed: "Could not change whether the text helpline is enabled.",

    publicLinkLabel: "Public link",
    publicLinkNote: "The link only works while the text helpline is enabled.",
    copyLink: "Copy link",
    linkCopied: "Link copied",
    linkCopyFailed: "Could not copy the link. Select it and copy it by hand.",
    openLink: "Open",

    save: "Save",
    saving: "Saving…",
    discard: "Discard changes",
    unsavedChanges: "You have unsaved changes.",
    saved: "Text helpline settings saved",
    saveFailed: "Could not save the text helpline settings.",
    fixErrors: (count: number) =>
      count === 1 ? "Fix 1 problem before saving." : `Fix ${count} problems before saving.`,

    days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    languageNames: {
      en: "English",
      hi: "Hindi",
      mr: "Marathi",
      ta: "Tamil",
      kn: "Kannada",
    } as Record<string, string>,

    availability: {
      title: "Availability",
      alwaysOpen: "Open whenever a listener is Available",
      setHours: "Set opening hours",
      modeLabel: "When the helpline is open",
      modeHint:
        "Opening hours limit when talkers can start a chat. Outside them the page tells talkers the helpline is closed and shows emergency resources. Inside them it is still only open while a listener is Available, unless queueing is allowed below.",
      timezone: "Timezone",
      timezoneHint: "Opening and closing times are read in this timezone.",
      open: "Open",
      opensAt: (day: string) => `${day} opening time`,
      closesAt: (day: string) => `${day} closing time`,
      extraWindows: (count: number) =>
        count === 1
          ? "1 more opening window on this day is kept as saved."
          : `${count} more opening windows on this day are kept as saved.`,
      allowQueue: "Queue talkers when no listener is Available",
      allowQueueHint:
        "Lets talkers wait and see they are in line even when nobody is on shift. Without it, the page tells talkers nobody is available.",
      maxWaitMinutes: "Maximum wait (minutes)",
      maxWaitMinutesHint:
        "A waiting talker's chat ends after this long, and they are shown emergency resources.",
      idleEndMinutes: "End idle chats after (minutes)",
      idleEndMinutesHint: "An active chat ends after the talker has been disconnected this long.",
      maxWaitingTalkers: "Maximum talkers waiting",
      maxWaitingTalkersHint:
        "Above this number the page tells new talkers the helpline is very busy.",
      orgMaxConcurrent: "Maximum concurrent chats per listener",
      orgMaxConcurrentHint:
        "The organisation-wide cap. Each listener can choose a lower number for themselves.",
    },

    languages: {
      title: "Languages offered",
      hint: "Talkers pick from these languages; listeners see the language on each chat.",
    },

    talkerText: {
      title: "Talker-facing text",
      description: "Shown to people using the public link. Write each text in its own language.",
      emergencyResources: (language: string) => `Emergency resources (${language})`,
      emergencyResourcesHint:
        "Shown on the talker's consent and waiting screens, and sent automatically into the chat once if the talker may be at high risk. Keep phone numbers current.",
      closingMessage: (language: string) => `Closing message (${language})`,
      closingMessageHint: "Shown to the talker when a chat ends. Optional.",
      ageNotice: "Age notice",
      ageNoticeHint:
        "Shown on the consent screen before a talker starts, for example a minimum age or a note about guardians. Optional.",
    },

    safety: {
      title: "Safety",
      escalationChecklist: "Escalation checklist",
      escalationChecklistHint:
        "Listeners see this checklist, in this order, when a risk flag is raised.",
      checklistEmpty: "No steps. Listeners will not see a checklist when a risk flag is raised.",
      checklistStep: (position: number) => `Checklist step ${position}`,
      addStep: "Add step",
      moveUp: "Move up",
      moveDown: "Move down",
      remove: "Remove",
      stepAction: (action: string, position: number) => `${action} step ${position}`,
      riskHighConfidence: "Risk confidence threshold for HIGH",
      riskHighConfidenceHint:
        "How sure the AI classifier must be before a flag is HIGH. HIGH alerts supervisors and sends emergency resources to the talker. Lower catches more real risk but raises more false alarms; higher means fewer false alarms but more missed risk. Keyword matches are always flagged regardless.",
      supervisorAlerts: "Supervisor alerts",
      supervisorAlertsHint:
        "Alerts name the chat, the risk level and the source. They never include what anyone wrote.",
      alertInApp: "In-app",
      alertPush: "Push",
      slackWebhookUrl: "Slack webhook URL",
      slackWebhookUrlPlaceholder: "https://hooks.slack.com/services/…",
      listenerSupportContact: "Listener support contact",
      listenerSupportContactHint:
        "Shown to a listener after a high-risk chat ends, for example a supervisor's number or a wellbeing service. Optional.",
    },

    copilot: {
      title: "Copilot",
      suggestions: "Suggested replies",
      suggestionsHint:
        "Drafts replies a listener can use or edit. Nothing reaches the talker unless the listener sends it.",
      nudges: "Coaching nudges",
      nudgesHint:
        "Short private prompts to the listener, for example to reflect a feeling back. Talkers never see them.",
      riskClassifier: "AI risk classifier",
      riskClassifierHint:
        "Uses AI to judge how risky a conversation is. Keyword screening stays on either way.",
      rollingSummary: "Update the rolling summary every (talker turns)",
      rollingSummaryHint:
        "The rolling summary is the running recap of the chat shown to the listener. Lower numbers keep it fresher but make more AI calls.",
    },

    retention: {
      title: "Retention",
      days: "Delete chat content after (days)",
      daysHint:
        "After this many days, message text, summaries, feedback comments and notes are erased. Counts and timings are kept.",
      foreverWarning:
        "Chats will be kept forever. Only choose this if your organisation has a policy that requires it.",
    },

    summaryFields: {
      title: "Summary fields",
      hint: "The fields the AI drafts at the end of a chat, which the listener reviews.",
      empty: "No summary fields yet.",
      add: "Add field",
      key: "Key",
      label: "Label",
      description: "Description",
      remove: "Remove",
      removeField: (position: number) => `Remove summary field ${position}`,
      keyFor: (position: number) => `Summary field ${position} key`,
      labelFor: (position: number) => `Summary field ${position} label`,
      descriptionFor: (position: number) => `Summary field ${position} description`,
    },

    errors: {
      wholeNumberBetween: (min: number, max: number) =>
        `Enter a whole number from ${min} to ${max}.`,
      wholeNumberAtLeast: (min: number) => `Enter a whole number, ${min} or more.`,
      numberBetween: (min: string, max: string) => `Enter a number from ${min} to ${max}.`,
      languagesRequired: "Offer at least one language.",
      emergencyResourcesRequired: (language: string) =>
        `Add emergency resources for ${language}, or stop offering it.`,
      hoursNeedOneDay:
        "Choose at least one open day, or switch to opening whenever a listener is Available.",
      timezoneRequired: "Choose a timezone.",
      timesRequired: (day: string) => `${day}: set both an opening and a closing time.`,
      closeAfterOpen: (day: string) => `${day}: the closing time must be after the opening time.`,
      checklistStepEmpty: (position: number) =>
        `Checklist step ${position} is empty. Fill it in or remove it.`,
      slackWebhookUrl: "Use a Slack incoming-webhook URL starting with https://hooks.slack.com/",
      summaryKeyRequired: "Key is required.",
      summaryKeyFormat: "Use lowercase letters, numbers and underscores, starting with a letter.",
      summaryKeyDuplicate: "Keys must be unique.",
      summaryLabelRequired: "Label is required.",
    },
  },
  skillsStore: {
    versions: {
      title: "Versions",
      live: "Live",
      draft: "Draft",
      history: "Earlier",
      saveAsVersion: "Save as new version",
      saving: "Saving…",
      notePlaceholder: "What changed? (optional)",
      unsavedChanges:
        "Unsaved text or model changes. Save them as a draft version, then publish it.",
      noChanges: "No unsaved text or model changes.",
      saved: (version: number) => `Saved as draft v${version}. Publish it to put it live.`,
      saveFailed: "Couldn't save the version. Try again.",
      staleBase: (latest: number | null) =>
        `Someone saved a newer version${latest != null ? ` (v${latest})` : ""} while you were editing. Reload to see it — your text stays in the editor so you can copy it.`,
      reload: "Reload versions",
      contractViolation: "This text leaves out placeholders the code needs.",
      contractMissing: (names: string[]) =>
        `Missing required: ${names.map(n => `{${n}}`).join(", ")}`,
      publish: "Publish",
      publishing: "Publishing…",
      published: (version: number) => `v${version} is live.`,
      publishFailed: "Couldn't publish. Refresh and try again.",
      translationsRunning: "Translations are still running. You can publish once they finish.",
      failedLanguagesKeepEnglish: (languages: string) =>
        `Translation failed for ${languages}. Those languages keep serving English until you retry.`,
      retryTranslations: "Retry failed translations",
      retrying: "Retrying…",
      rollBack: "Roll back",
      rollBackTitle: (version: number) => `Roll back to v${version}?`,
      rollBackBody:
        "This version goes live again with the model settings it was saved with. The current live version stays in the history.",
      pinned: {
        judge_rubric: {
          title: "This is a judge rubric",
          body: "Judge results are labelled by a version pinned in the code. Before publishing a different rubric, bump that judge's PROMPT_VERSION (and the backlog drainer's target) in the same change, or old and new results get mixed under one label. Publish anyway?",
          confirm: "I've bumped it — publish",
        },
        measuring_instrument: {
          title: "This prompt scores other work",
          body: "It scores Builder's eval runs or the roleplay actor's quality. Scores from before and after this change can't be compared. Publish it, then start a new baseline before comparing results.",
          confirm: "Publish and rebaseline",
        },
        guard: {
          title: "This prompt is a check",
          body: "It checks another agent's work, or the server relies on the shape of its answer. Loosening it removes that check. Publish only a change someone has reviewed.",
          confirm: "It's reviewed — publish",
        },
      },
      liveChanged: "The live version changed while you were looking. Reload and try again.",
      empty: "No versions yet.",
      translationStatus: (ready: number, total: number) => `Translations ${ready}/${total} ready`,
      pendingCount: (n: number) => `${n} translating`,
      failedCount: (n: number) => `${n} failed`,
      cancel: "Cancel",
      showText: "Show text",
      hideText: "Hide text",
      variables: "Variables",
      noVariables: "No variables: the text is used as written.",
      compareWithLive: (live: number) => `Compare with live v${live}`,
      showFullText: "Show full text",
      comparing: (version: number, live: number) =>
        `Changes in v${version} compared with live v${live}: added lines in green, removed in red.`,
      noDifferences: (live: number) => `Same text as live v${live}.`,
      discard: "Discard",
      discarding: "Discarding…",
      discardTitle: (version: number) => `Discard draft v${version}?`,
      discardBody:
        "The draft and its translations are removed for good. The live version and earlier versions stay as they are.",
      discarded: (version: number) => `Draft v${version} discarded.`,
      discardFailed: "Couldn't discard the draft. Refresh and try again.",
      sources: {
        dashboard: "Skills Store",
        cli: "prompts CLI",
        sync: "Codebase default",
        revert: "Restore default",
        experiment: "Auto-improve",
        builder: "Builder eval",
        import: "Imported",
        duplicate: "Duplicated",
        migration: "Migration",
      } as Record<string, string>,
    },
    keys: {
      tab: "Keys",
      intro:
        "Keys let the prompts CLI pull live prompts and push draft versions. Share a key with whoever needs it, including contractors, and revoke it when they're done. A pushed version never goes live on its own — someone publishes it here.",
      name: "Name",
      namePlaceholder: "Who or what is this key for?",
      scopes: "Can",
      scopePull: "Pull (read live and draft prompts)",
      scopePush: "Push (save draft versions)",
      create: "Generate key",
      creating: "Generating…",
      createFailed: "Couldn't generate the key. Try again.",
      newKeyTitle: "Copy this key now",
      newKeyBody: "You won't see it again. Only a fingerprint of it is stored.",
      copy: "Copy key",
      copied: "Key copied.",
      done: "Done",
      prefix: "Key starts with",
      created: "Created",
      lastUsed: "Last used",
      never: "Never",
      revoked: "Revoked",
      active: "Active",
      revoke: "Revoke",
      revokeTitle: (name: string) => `Revoke "${name}"?`,
      revokeBody: "Anything using this key stops working immediately. This can't be undone.",
      revokeFailed: "Couldn't revoke the key. Try again.",
      none: "No keys yet. Generate one to use the prompts CLI.",
    },
  },
  skillExperiments: {
    tabs: { skills: "Skills", experiments: "Auto-improve" },
    intro:
      "Auto-improve keeps testing revised versions of a skill on live traffic, judged against your rubric, and pauses when the best version reaches your target.",
    notConnectedNote:
      "Only skills that report their outputs can be auto-improved. Ask engineering to connect another skill.",
    loading: "Loading skills…",
    loadError: "Couldn't load auto-improve. Your skills are unaffected.",
    empty: "No skills are connected to auto-improve yet.",
    columns: {
      skill: "Skill",
      runsIn: "Runs in",
      status: "Status",
      best: "Best version",
      target: "Target",
      lastActivity: "Last activity",
    },
    runtime: { "ally-be": "Backend", "ally-ai": "AI service" } as Record<string, string>,
    never: "—",
    status: {
      off: "Off",
      baseline: "Collecting baseline",
      testing: "Testing",
      paused: "Paused — needs review",
    } as Record<string, string>,
    pausedReason: {
      target_reached: "The best version reached your target score. It now serves all traffic.",
      baseline_meets_target:
        "The original already meets your target score, so there was nothing to improve.",
      max_variants: "This run used its variant budget. The best version serves all traffic.",
      no_progress:
        "Several challengers in a row failed to beat the best version. It serves all traffic.",
      designer_failed:
        "The designer couldn't write a draft that kept the runtime placeholders intact. The best version serves all traffic.",
    } as Record<string, string>,
    drawer: {
      title: (name: string) => `Auto-improve: ${name}`,
      loadError: "Couldn't load this experiment.",
      offBody: "Auto-improve is off. The skill serves its own text.",
      baselineBody: (judged: number, needed: number) =>
        `Collecting a baseline: ${judged} of ${needed} outputs of the original judged. The first variant is drafted after that.`,
      testingBody: (challenger: string, percent: number, champion: string) =>
        `Testing ${challenger} on ${percent}% of traffic against ${champion}.`,
      draftingBody: (champion: string) =>
        `${champion} serves all traffic while the designer drafts the next variant.`,
      waiting: (count: number) => `${count} outputs waiting for the judge`,
      spend: (cost: string, calls: number) =>
        `Judge and designer spend: ${cost} over ${calls} calls`,
      spendUnpriced: "some calls used a model without pricing",
      lastError: "The last loop run hit an error and will retry:",
      outputsNote: (description: string) => `An output of this skill is: ${description}`,
      turnOn: "Turn on auto-improve",
      turnOnDisabled: "Save a rubric with at least one criterion first.",
      turnOnUnsaved: "Save your rubric changes first — the judge uses the saved rubric.",
      turnOff: "Turn off",
      resume: "Resume",
      apply: (label: string) => `Apply ${label} to the skill`,
      applyDisabled: "The original is still the best version — there's nothing to apply.",
      confirmTurnOnTitle: "Turn on auto-improve?",
      confirmTurnOnBody:
        "Outputs of this skill will be stored and judged, and once there's a baseline, AI-drafted versions will serve part of its live traffic. Runtime placeholders are locked, and a draft that breaks the output format is pulled automatically.",
      confirmTurnOffTitle: "Turn off auto-improve?",
      confirmTurnOffBody:
        "The skill goes back to its own text immediately. The variants and scores stay here for reference; turning it on again starts a new run.",
      confirmApplyTitle: (label: string) => `Apply ${label}?`,
      confirmApplyBody:
        "Its text becomes the skill's new live version in the Skills Store (the current text stays in the version history) and auto-improve turns off.",
      cancel: "Cancel",
      actionFailed: "That didn't work. Refresh and try again.",
      applied: (label: string) => `${label} is now the skill's text.`,
      saved: "Saved.",
    },
    rubric: {
      heading: "Evaluation rubric",
      help: "The judge scores every output 1–5 on each criterion; the overall score is the weighted average on a 0–100 scale. Describe what a 5 looks like.",
      lockedWhileLive:
        "Turn auto-improve off to change the rubric — scores under a different rubric can't be compared with the ones collected so far.",
      name: "Criterion",
      description: "What a 5 looks like",
      weight: "Weight",
      weightHelp: "How much this criterion counts, 1 (a little) to 5 (a lot).",
      add: "Add criterion",
      remove: (name: string) => `Remove ${name || "criterion"}`,
      save: "Save rubric",
      max: (count: number) => `Up to ${count} criteria.`,
      errors: {
        nameRequired: "Every criterion needs a name.",
        descriptionRequired: "Every criterion needs a description.",
        duplicate: "Two criteria have the same name.",
        empty: "Add at least one criterion.",
      },
    },
    settings: {
      heading: "Settings",
      save: "Save settings",
      targetScore: "Target score (0–100)",
      targetScoreHelp: "The loop pauses once the best version's average judged score reaches this.",
      minSamples: "Outputs judged per version",
      minSamplesHelp:
        "How many outputs each version needs before it's compared. More is slower but surer.",
      traffic: "Challenger traffic (%)",
      trafficHelp:
        "The share of the skill's live traffic a new draft gets while it's tested. The rest gets the current best version.",
      maxVariants: "Variant budget per run",
      maxVariantsHelp: "Drafts the loop may test before pausing for your review.",
      maxLosses: "Losses in a row before pausing",
      maxLossesHelp:
        "If this many drafts in a row fail to beat the best version, the loop pauses rather than keep spending.",
      minImprovement: "Minimum improvement (points)",
      minImprovementHelp:
        "A draft must beat the best version by at least this many points — and by more than chance — to replace it.",
      judgeModel: "Judge model",
      judgeModelHelp:
        "The model that scores outputs. Locked while a run is live, because scores from two judges can't be compared.",
      designerModel: "Designer model",
      designerModelHelp: "The model that drafts revised versions of the skill.",
      defaultModel: "Default",
      invalid: (label: string, min: number, max: number) =>
        `${label}: enter a number from ${min} to ${max}.`,
    },
    placeholders: {
      heading: "Locked runtime placeholders",
      help: "Code fills these in when the skill runs. Every draft must keep each one exactly as written; a draft that drops, renames or adds one is rejected and never served.",
      none: "This skill has no runtime placeholders.",
    },
    variants: {
      heading: "Versions",
      earlierRuns: (count: number) => `Earlier runs (${count})`,
      run: (run: number) => `Run ${run}`,
      none: "No versions yet. Turn auto-improve on to start a run.",
      status: {
        champion: "Best version",
        challenger: "Testing",
        retired: "Retired",
        rejected: "Rejected — never served",
      } as Record<string, string>,
      judged: (count: number) => `${count} judged`,
      score: "Score",
      noScore: "Not scored yet",
      positive: "Positive",
      negative: "Negative",
      changeSummary: "What changed",
      hypothesis: "Why it should score higher",
      outcome: "Outcome",
      text: "Text",
      showText: "Show text",
      hideText: "Hide text",
      showOutputs: "Show judged outputs",
      hideOutputs: "Hide judged outputs",
      perCriterion: "Average per criterion (1–5)",
    },
    outputs: {
      loading: "Loading outputs…",
      empty: "No judged outputs for this version yet.",
      error: "Couldn't load outputs.",
      failedCall: "The skill call failed",
      brokeFormat: "Broke the output format",
      judgeFailed: "The judge couldn't score this one",
      input: "Input",
      output: "Output",
      more: "Load more",
    },
    timeline: {
      heading: "Timeline",
      empty: "Nothing has happened yet.",
      byLoop: "Auto-improve",
      byAdmin: "Admin",
    },
    sidePanel: {
      running: (status: string) => `Auto-improve: ${status}.`,
      editWarning:
        "Saving a change to this skill's text restarts the experiment from your new text.",
      open: "Open experiment",
    },
  },
  // Course Copilot work pane — the right-hand side of /course-copilot/:id (Brief, Blueprint,
  // Build, Course). The shell, session list and chat copy live under `courseCopilot` above.
  //
  // Copy marked "decided" is fixed in the product contract and repeated verbatim: change
  // `plans/course-copilot-build/contract.md` first. Everything else follows Builder's voice.
  courseCopilotPane: {
    paneLabel: "Course workspace",
    tabs: {
      brief: "Brief",
      blueprint: "Blueprint",
      build: "Build",
      course: "Course",
      stages: "Stages",
      unavailable: "Nothing to show here yet.",
      updated: "Updated",
    },
    stages: {
      intro:
        "Every stage of this session: what happens there, what code checked, and why it passed or failed. Visible to platform admins only.",
      notStaged:
        "The Course Pilot stages were switched off for this session, so only the plan, build and course are checked.",
      loading: "Loading stages…",
      error: "Could not load the stages.",
      retry: "Try again",
      groups: {
        interview: "Interview",
        plan: "Plan",
        build: "Build",
        course: "Course",
        publish: "Publish",
        improve: "Improve",
      },
      status: {
        passed: "Passed",
        warning: "Passed with warnings",
        failed: "Failed",
        current: "In progress",
        not_reached: "Not reached",
      },
      what: "What happens",
      agents: "Who worked here",
      agentState: {
        ran: "Ran",
        running: "Running",
        off: "Off",
        not_run: "Not run",
      },
      models: {
        title: "Models used",
        intro: "Every model call this session made, by helper, from the usage log.",
        helper: "Helper",
        provider: "Provider",
        model: "Model",
        calls: "Calls",
        cost: "Cost",
        none: "No model calls recorded for this session yet.",
        total: (usd: string) => `Total ${usd}`,
      },
      why: "Outcome",
      checks: "Checks",
      research: "Research",
      researchState: {
        found: "Cited points from this stage's sources",
        nothing_found: "Ran, but nothing relevant was found",
        not_run: "Not run yet",
        none: "This stage reads nothing",
      },
      gaps: "Not covered by the sources",
      events: "What happened",
      eventKind: {
        question: "Question",
        confirm: "Confirm card",
        sent_back: "Reply sent back",
        refused: "Refused",
        job: "Job",
      },
      questions: (asked: number, limit: number) => `${asked} of ${limit} questions`,
      timing: (from: string, to: string | null) => (to ? `${from} → ${to}` : `since ${from}`),
      noEvents: "Nothing recorded for this stage.",
    },

    // Completion-rule phrases, shared by the blueprint rows and the course cards.
    completion: {
      minScore: (score: number) => `Min score ${score}`,
      passScore: (score: number) => `Pass mark ${score}`,
      watchPct: (pct: number) => `Watch ${pct}%`,
      minRead: (duration: string) => `Read for ${duration}`,
      minDuration: (duration: string) => `At least ${duration}`,
      // Roleplay completion logic; SCORE_AND_DURATION needs no phrase of its
      // own — its two gates already read as two phrases.
      participation: "Completes on start",
      assessment: "Assessment",
      assessmentPre: "Assessment · Pre",
      assessmentPost: "Assessment · Post",
      minTurns: (turns: number) => `At least ${turns} turns`,
      scoreOnly: "Score only",
      durationOnly: "Duration only",
    },

    // Brief — read-only, fills in as the interview goes.
    brief: {
      heading: "Course brief",
      // Decided.
      empty: "The brief fills in as you answer.",
      ready: "Ready for a blueprint",
      stillNeeded: "Still needed:",
      sections: {
        seed: "Where this started",
        audience: "Audience",
        learnerProfile: "Learner profile",
        outcomes: "Outcomes",
        competencies: "Competencies",
        behaviours: "Behaviours",
        skillTargets: "Skill targets",
        rubric: "Rubric (EQUIP)",
        assessment: "Assessment",
        shape: "Shape",
        practice: "Practice ladder",
        look: "Look",
        videos: "Videos",
        notes: "Notes",
      },
      // The manual's skill target: A how well, B in what situations.
      skillLevels: {
        A1: "A1 Safe",
        A2: "A2 Getting started",
        A3: "A3 Solid basics",
        A4: "A4 Advanced",
        B1: "B1 Practised scenarios",
        B2: "B2 New scenarios",
        B3: "B3 Harder scenarios",
      } as Record<string, string>,
      rubricGroups: {
        harmfulOrUnhelpful: "Harmful or unhelpful",
        basicHelpful: "Basic helpful",
        advancedHelpful: "Advanced helpful",
      },
      learnerProfileHint: "From the Course Design Manual's learner profile library",
      audience: {
        who: "Who",
        priorExperience: "Prior experience",
        applicationContext: "Where they'll use it",
        groupNote: "Group",
      },
      outcomes: {
        terminal: "By the end, learners can",
        enabling: "Building blocks",
      },
      behaviours: {
        helpful: "Helpful",
        unhelpful: "Unhelpful",
      },
      assessment: {
        how: "Evidence",
        threshold: "Threshold",
        note: "Note",
        passMark: (score: number) => `${score} to pass`,
        kind: {
          roleplay: "Capstone roleplay",
          quiz: "Graded quiz",
          annotated_artifact: "Annotated transcript",
          journal: "Reflective journal",
        } as Record<string, string>,
      },
      shape: {
        duration: "Duration",
        sections: "Sections",
        weight: "Balance",
        componentsLabel: "Components",
        tone: "Tone",
        readingLevel: "Reading level",
        languages: "Languages",
        languageCount: (count: number) => (count === 1 ? "1 language" : `${count} languages`),
        weights: {
          "practice-heavy": "Practice-heavy",
          balanced: "Balanced",
          "reading-heavy": "Reading-heavy",
        } as Record<string, string>,
        components: {
          article: "Articles",
          video: "Videos",
          journal: "Journals",
          annotated_artifact: "Annotated transcripts",
          branching_scenario: "Scenario quizzes",
          bucket_sort: "Bucket sorts",
          game: "Game breaks",
          quiz: "Quizzes",
        } as Record<string, string>,
      },
      practice: {
        slot: (number: number) => `Practice ${number}`,
        library: "From library",
        new: "New roleplay",
        minScore: (score: number) => `Min score ${score}`,
        savesCharacter: "The client is saved to the Character Library",
      },
      look: {
        coverLabel: "Cover",
        articleImagesLabel: "Article images",
        cover: {
          generate: "Generate one",
          library: "Pick from the cover library",
          "upload-later": "Upload later",
        } as Record<string, string>,
        articleImages: {
          none: "None",
          "cover-only": "Cover only",
          "one-per-article": "One per article",
        } as Record<string, string>,
      },
      videos: {
        sources: {
          youtube: "YouTube",
          vimeo: "Vimeo",
          loom: "Loom",
          s3: "Uploaded",
        } as Record<string, string>,
      },
    },

    // Blueprint — the editable tree.
    blueprint: {
      untitledCourse: "Untitled course",
      courseTitleLabel: "Course title",
      untitledSection: (number: number) => `Section ${number}`,
      sectionNumber: (number: number) => `Section ${number}`,
      sectionTitleLabel: "Section title",
      sectionSummary: (count: number, duration: string) =>
        `${count === 1 ? "1 item" : `${count} items`} · ${duration}`,
      untitledItem: "Untitled item",
      itemTitleLabel: "Item title",
      minutes: (minutes: number) => `${minutes} min`,
      newItemTitle: (typeLabel: string) => `New ${typeLabel.toLowerCase()}`,
      newSectionTitle: "New section",
      // Decided: "Needs a video link" is the label for a source of kind needs-input.
      source: {
        new: "New",
        library: "From library",
        needsInput: "Needs a video link",
      },
      dragItem: "Drag to reorder this item",
      dragSection: "Drag to reorder this section",
      moveUp: "Move up",
      moveDown: "Move down",
      moveToPreviousSection: "Move to the end of the previous section",
      moveToNextSection: "Move to the start of the next section",
      removeItem: "Remove this item",
      removeItemNamed: (name: string) => `Remove ${name}`,
      removeSection: "Remove this section",
      removeSectionNamed: (name: string) => `Remove section ${name}`,
      changeType: (name: string) => `Change type of ${name}`,
      changeTypeHint:
        "Changing the type clears what the copilot planned for this item, and it is written fresh from the title and purpose.",
      typeLocked:
        "Roleplays and cases come from the library or a persona brief. Ask the copilot in chat to change one.",
      videoLinkLabel: "Video link",
      videoLinkPlaceholder: "Paste a YouTube, Vimeo or Loom link",
      videoLinkInvalid: "Use a YouTube, Vimeo or Loom link, or a link to an uploaded video.",
      sectionEmptyHint: "No items yet. Add one below.",
      sectionEmptyReadOnly: "No items in this section.",
      addItem: "Add item",
      addItemPickerLabel: "Choose a type for the new item",
      addItemPickerHint:
        "Roleplays and cases are added by asking the copilot. A video needs a link, which you paste after adding it.",
      itemLimitReached: (limit: number) => `A course can have at most ${limit} items.`,
      addSection: "Add section",
      sectionLimitReached: (limit: number) => `A course can have at most ${limit} sections.`,
      noSectionsHint: "No sections yet. Add one to start the course.",
      editHint:
        "Edit here or ask the copilot in chat. Drag a handle (or focus it and press space, then the arrow keys) to reorder; the up and down arrows also move an item into the next or previous section.",
      busyNotice:
        "The copilot is working on this blueprint, so editing is paused until it finishes.",
      draftNotice:
        "The copilot is still preparing this blueprint. You can edit it once it is ready for your review.",
      approvedNotice:
        "This is the blueprint you approved. To change the course now, ask the copilot or use the editor.",
      replacedNotice:
        "The copilot updated the blueprint, so the change you were making was replaced. Make it again if you still want it.",
      saving: "Saving…",
      saved: "Saved",
      saveFailed: "Couldn't save your changes.",
      retrySave: "Try again",
      removeSectionConfirmTitle: "Remove this section?",
      removeSectionConfirmBody: (name: string, count: number) =>
        `"${name}" and its ${count === 1 ? "1 item" : `${count} items`} will be removed from the blueprint.`,
      removeSectionConfirm: "Remove section",
      removeSectionKeep: "Keep it",
      problems: {
        noSections: "Add at least one section.",
        untitledSection: (number: number) => `Section ${number}`,
        sectionNeedsTitle: (number: number) => `Give section ${number} a title.`,
        sectionEmpty: (name: string) => `"${name}" has no items.`,
        itemNeedsTitle: (sectionName: string) => `An item in "${sectionName}" needs a title.`,
        videoNeedsLink: (name: string) => `"${name}" needs a video link.`,
      },
      footer: {
        duration: "Duration",
        target: (duration: string) => `of ${duration} asked for`,
        items: "Items",
        newRoleplays: "New roleplays",
        images: "Images",
        estimatedCost: "Estimated cost",
        estimateUpdating: "updating…",
        estimateHint:
          "A rough estimate of what the AI will cost to write everything in this blueprint. The real figure can differ, and the build pauses if it reaches the budget ceiling.",
        remainingBudget: "Budget left",
        noCap: "No ceiling",
        overBudget: (estimate: string, remaining: string) =>
          `The estimate (${estimate}) is more than the budget left (${remaining}). Raise the budget, or trim the course.`,
        overBudgetShort: "Raise the budget or trim the course first.",
        raiseBudget: "Raise budget",
        problemsHeading: "Fix these before building",
        fixProblems: "Fix the problems above first.",
        // Decided.
        approve: "Approve & build",
        approveHint:
          "Starts writing the course: the copilot creates a draft course and writes every item in this blueprint. Nothing is published.",
        busy: "The copilot is still replying.",
        saving: "Saving your changes…",
        saveFailed: "Your last change didn't save.",
      },
    },

    // Raise-the-ceiling dialog — before approval (over budget) and mid-build (held).
    budget: {
      dialog: {
        title: "Raise budget",
        intro: "Raise this session's spend ceiling.",
        heldIntro:
          "The build is holding at the ceiling. Raise it and the waiting items carry on from where they stopped. Nothing already written is re-run.",
        spentLabel: "Spent so far",
        currentLabel: "Current ceiling",
        currentNone: "No ceiling",
        estimateLabel: "Estimate",
        newLabel: "New ceiling (USD)",
        newHint:
          "Has to be above what has already been spent, or the build would stop again at once. Set 0 to remove the ceiling.",
        invalid: (spent: string) =>
          `Enter more than the ${spent} already spent, or 0 for no ceiling.`,
        cancel: "Cancel",
        submit: "Raise budget",
        submitHeld: "Raise and continue",
      },
    },

    // Build — jobs, progress, cost.
    build: {
      // Decided.
      heading: "Building your course",
      headingFinished: "Build summary",
      progress: (done: number, total: number) => `${done} of ${total} done`,
      progressLabel: "Build progress",
      notStarted: "Not started yet",
      elapsed: (duration: string) => `${duration} elapsed`,
      failedCount: (count: number) => `${count} failed`,
      skippedCount: (count: number) => `${count} skipped`,
      pausedCount: (count: number) => `${count} paused`,
      spendLabel: "Spent",
      spentOfCeiling: (spent: string, ceiling: string) => `${spent} of ${ceiling}`,
      spentNoCeiling: (spent: string) => `${spent} · no ceiling`,
      noJobs: "No build jobs yet.",
      groupCourse: "Course",
      attempts: (count: number) => `attempt ${count}`,
      retry: "Retry",
      retryAll: "Retry all failed",
      retrySkipped: "Retry skipped",
      cancel: "Cancel build",
      openRoleplay: "Open roleplay",
      outlineHeading: "Course so far",
      // Decided job-status wording.
      status: {
        queued: "Waiting",
        running: "Writing…",
        done: "Done",
        failed: "Failed",
        skipped: "Skipped",
        held: "Paused",
      } as Record<string, string>,
      kinds: {
        course_meta: "Course details",
        article: "Article",
        quiz: "Quiz",
        journal: "Journal",
        annotated_artifact: "Annotation",
        branching_scenario: "Scenario quiz",
        bucket_sort: "Bucket sort",
        game: "Game",
        video: "Video",
        roleplay_new: "New roleplay",
        roleplay_ref: "Library roleplay",
        case_new: "New case",
        case_ref: "Library case",
        cover_image: "Cover image",
        article_image: "Article image",
        course_review: "Course review",
      } as Record<string, string>,
      // Decided.
      failedBanner: {
        body: "The build stopped responding. Retry picks up where it left off — nothing already written is lost.",
        retry: "Retry",
      },
      // Decided.
      heldBanner: {
        body: (spent: string, ceiling: string) =>
          `Paused at the budget ceiling — ${spent} of ${ceiling} spent. Raise the ceiling to continue, or stop here and keep what's built.`,
        raise: "Raise budget",
      },
      // Decided.
      cancelConfirm: {
        title: "Stop the build?",
        body: "Items already written stay in the course; waiting items are skipped.",
        confirm: "Stop the build",
        keep: "Keep building",
      },
    },

    // Course — the built outline, publish checklist and change log.
    course: {
      empty: "The course outline will appear here once it has been written.",
      emptyCompact: "The outline fills in as items are written.",
      noCover: "No cover yet",
      untitledCourse: "Untitled course",
      untitledSection: (number: number) => `Section ${number}`,
      duration: (duration: string) => `About ${duration}`,
      noSections: "This course has no sections yet.",
      sectionEmpty: "No items in this section.",
      status: {
        DRAFT: "Draft",
        ACTIVE: "Published",
        ARCHIVED: "Archived",
      } as Record<string, string>,
      // Decided.
      structureLocked: "Structure locked — learners are enrolled",
      structureLockedHint:
        "Learners are enrolled, so sections and items can't be added, removed or reordered. Editing what's inside an item still works.",
      openEditor: "Open in editor",
      // Decided.
      openEditorBuildingHint:
        "Wait for the build to finish — the copilot overwrites edits made during the build.",
      readiness: {
        heading: "Publish readiness",
        // Decided.
        ready: "Ready to publish",
        needs: (labels: string[]) => `Needs: ${labels.join(", ")}`,
        askCopilot: "Ask the copilot",
        askCopilotMessage: (label: string, detail: string) =>
          `Please fix this before we publish: ${label}${detail}`,
      },
      changeLog: {
        heading: "What the copilot changed",
        showMore: (count: number) => `Show ${count} more`,
        showLess: "Show fewer",
      },
      // Review by choosing a reason (Course Pilot): each chip sends one change request.
      changeReasons: {
        label: "Change this:",
        options: {
          too_long: "Too long",
          too_hard: "Too hard",
          too_easy: "Too easy",
          wrong_tone: "Wrong tone",
          not_our_setting: "Not our setting",
          regenerate: "Regenerate",
        } as Record<string, string>,
        message: (title: string, itemId: string, reason: string) =>
          ({
            too_long: `Make "${title}" (item ${itemId}) shorter, keeping what matters most.`,
            too_hard: `Make "${title}" (item ${itemId}) easier for these learners.`,
            too_easy: `Make "${title}" (item ${itemId}) more challenging for these learners.`,
            wrong_tone: `Rewrite "${title}" (item ${itemId}) in the course facilitator's warm, supportive voice.`,
            not_our_setting: `Rewrite "${title}" (item ${itemId}) so it fits our learners' own setting and the people they work with.`,
            regenerate: `Regenerate "${title}" (item ${itemId}) from scratch.`,
          })[reason] ?? `Improve "${title}" (item ${itemId}).`,
      },
      preview: {
        generated: "Generated",
        moreImages: (count: number) => (count === 1 ? "+1 more image" : `+${count} more images`),
        words: (count: number) => `${count} words`,
        checks: (count: number) => (count === 1 ? "1 check" : `${count} checks`),
        resources: (count: number) => (count === 1 ? "1 resource" : `${count} resources`),
        questions: (count: number) => (count === 1 ? "1 question" : `${count} questions`),
        passMark: (score: number) => `Pass mark ${score}`,
        scenes: (count: number) => (count === 1 ? "1 scene" : `${count} scenes`),
        endings: (count: number) => (count === 1 ? "1 ending" : `${count} endings`),
        explore: "Explore (no pass mark)",
        sortItems: (count: number) => (count === 1 ? "1 item" : `${count} items`),
        questionTypes: {
          mcq_single: "Multiple choice",
          mcq_multi: "Select all",
          true_false: "True or false",
          open_ended: "Open-ended",
          likert: "Rating scale",
        } as Record<string, string>,
        morePrompts: (count: number) => (count === 1 ? "+1 more prompt" : `+${count} more prompts`),
        lines: (count: number) => (count === 1 ? "1 line" : `${count} lines`),
        targets: (count: number) => (count === 1 ? "1 target" : `${count} targets`),
        roleplayNotLinked: "No roleplay linked yet",
        openRoleplay: "Open roleplay",
        caseNotLinked: "No case linked yet",
        roleplays: (count: number) => (count === 1 ? "1 roleplay" : `${count} roleplays`),
        gameNames: {
          TREX_RUNNER: "T-Rex Runner",
          TIC_TAC_TOE: "Tic-Tac-Toe",
          MEMORY_MATCH: "Memory Match",
          CUB_N_PUP: "Cub n Pup",
          SNAKE: "Snake",
          SPROUT: "Sprout",
        } as Record<string, string>,
        videoSources: {
          youtube: "YouTube",
          vimeo: "Vimeo",
          loom: "Loom",
          s3: "Uploaded",
        } as Record<string, string>,
      },
    },
  },
  notificationsBell: {
    title: "Notifications",
    titleUnread: (n: number) => `Notifications, ${n} unread`,
    markAllRead: "Mark all read",
    empty: "Nothing new.",
    loading: "Loading…",
    error: "Couldn't load notifications.",
  },
  /** Simulation editor › the Debrief's risk-cue question for one roleplay. */
  debriefRoleplayOptions: {
    frameworkLabel: "Debrief skill framework",
    frameworkTip:
      "The skills the debrief assesses beyond this roleplay's own competencies. Pick None to assess only the roleplay's own competencies.",
    defaultSuffix: " (default)",
    none: "None",
    riskCueLabel: "Is handling a risk conversation the skill practised here?",
    riskCueTip:
      "Choose Yes for a roleplay about assessing or responding to risk, such as thoughts of suicide. The debrief then coaches how the learner assessed and responded, instead of treating the cue as an emergency. Any other risk cue the client voices still raises the alarm.",
    riskCueNo:
      "No. A risk cue the client voices is a safety moment: the debrief shows it as an important moment with the support lines.",
    riskCueYes:
      "Yes. The debrief coaches how the learner assessed and responded. Any other risk cue still raises the alarm.",
  },
  debriefs: {
    /** A Debriefs console page the reader may not see (a 403 from ally-be). */
    noAccess:
      "Your account can't open the Debriefs console. It needs the Analytics toggle and the Ally team, clinical advisor or owner permission. Ask a platform admin.",
    title: "Debriefs",
    /**
     * Debrief v2, "autonomy by default" (docs/debrief-harness/V2_AUTONOMY.md, canvas row F). Answer
     * first, plain words, one PM agent conversation as the way a person intervenes.
     */
    v2: {
      /** Small number words for headlines: "one change", "two changes". */
      count: (n: number) =>
        ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][n] ??
        String(n),
      home: {
        healthy: "Debriefs are healthy this week",
        noScore: "No overall score yet this week",
        overallScore: "Overall score",
        overallScoreHelp:
          "One score out of 10 from four measures: quality 40%, reached the learner without a problem 25%, learners found it helpful 20%, cards flagged 15%.",
        moved: (dir: "rose" | "fell", by: string) => ` ${dir} ${by} this week`,
        movedUndone: "; the change behind it was undone",
        and: ", and ",
        needsYou: (n: number) =>
          n === 0 ? "nothing needs you." : `${n} ${n === 1 ? "thing needs" : "things need"} you.`,
        needsHeading: (n: number) =>
          n === 1
            ? "Needs you: one change the Debrief PM agent won’t make alone"
            : `Needs you: ${n} changes the Debrief PM agent won’t make alone`,
        yourCall: "Your call",
        expand: (title: string) => `Open ${title}`,
        before: "Before",
        after: "After",
        evidence: "Evidence",
        thisWeek: (score: string | null, trend: string | null, live: number, undone: number) =>
          [
            score === null
              ? "This week: no overall score yet"
              : `This week: overall score ${score} of 10${trend ? `, ${trend}` : ""}`,
            [
              `${live} ${live === 1 ? "change" : "changes"} went live`,
              `${undone} ${undone === 1 ? "was" : "were"} undone`,
            ].join(", "),
          ].join(" · "),
        steady: "steady",
        up: (by: string) => `up ${by}`,
        down: (by: string) => `down ${by}`,
        noChanges: "No changes this week.",
        whatMakesScore: "What makes up the score",
        changes: "Debrief PM agent",
        flagged: "⚑ Flagged by the learner",
        flaggedShort: "⚑ Flagged",
        loadFailed: "Couldn't load this week's summary.",
        empty: {
          title: "No debriefs yet",
          message: "Debriefs show here, newest first, as learners finish their roleplays.",
        },
      },
      /** The one PM agent conversation, on Home and on Changes. */
      conversation: {
        heading: "Debrief PM agent",
        you: "You",
        agent: "Debrief PM agent",
        about: (label: string) => `about ${label}`,
        lookingAt: "Looking at",
        inputLabel: "Message the Debrief PM agent",
        aboutThisChange: "Debrief PM agent · about this change",
        replyLabel: "Reply to the Debrief PM agent about this change",
        replyPlaceholder: "Yes, no because…, or change it to…",
        placeholder: "Your thoughts, or what you want done",
        send: "Send",
        sending: "The Debrief PM agent is replying; this can take half a minute.",
        sendFailed: "Couldn't send your message.",
        empty:
          "No messages yet. Tell the Debrief PM agent what you think about anything here; it acts and says what it did.",
        loadFailed: "Couldn't load the conversation.",
        retry: "Try again",
        earlier: "Show earlier messages",
        action: {
          done: (label: string) => `Done: ${label}`,
          awaiting_yes: (label: string) => `Waiting for your yes: ${label}`,
          failed: (label: string) => `Didn't work: ${label}`,
        } as Record<string, (label: string) => string>,
        suggestions: {
          page: ["What changed this week?", "What needs me?"],
          waits: ["What does it change for learners?", "Why now?"],
          needsYou: ["What does it change for learners?", "Why now?"],
          trying: ["Hold it for one language", "Why this change?"],
          testing: ["Why this change?"],
          building: ["Why does this need code?"],
          live: ["Undo it for one language", "Is it still helping?"],
          undone: ["Try it again for one language", "Don’t retry this kind of change this month"],
          stopped: ["Why was it stopped?"],
          turned_down: ["Why was it turned down?"],
        } as Record<string, string[]>,
      },
      decision: {
        approve: "Approve",
        turnDown: "Turn it down",
        confirmTurnDown: "Turn it down",
        reasonLabel: "Why (the Debrief PM agent reads this)",
        reasonPlaceholder: "One line is enough",
        approved: "Approved. It goes through its tests and tries next.",
        turnedDown: "Turned down. The Debrief PM agent has your reason.",
        failed: "That didn't go through. Try again.",
      },
      changes: {
        title: "Debrief PM agent",
        runNow: "Run the Debrief PM agent now",
        running: "Running…",
        tabs: {
          changes: "Changes",
          reports: "Reports",
          "test-sets": "Test sets",
          "learner-comments": "Learner comments",
        } as Record<string, string>,
        learnerComments: {
          intro:
            "What learners wrote about their own debrief by selecting words in it, newest first. The Debrief PM agent reads the same comments.",
          none: "No learner comments yet. People who have Select and comment will appear here once they send one.",
          loadFailed: "learner comments",
          more: "Show older comments",
          whole: "On the whole debrief",
          open: "Open the debrief",
          resolved: "Resolved",
          someone: "A learner",
          cards: {
            important_moment: "Important moment",
            opening: "Opening",
            what_worked: "What worked",
            work_on_this: "Work on this",
            practise_next: "Practise next",
            reflective_question: "Reflective question",
            progress_note: "Progress note",
          } as Record<string, string>,
        },
        headline: (live: number, trying: number, waits: number) => {
          const c = (n: number) =>
            ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"][n] ??
            String(n);
          return {
            lead: `The Debrief PM agent is improving debriefs on its own: ${c(live)} ${live === 1 ? "change" : "changes"} went live this week, ${trying === 0 ? "none is" : `${c(trying)} ${trying === 1 ? "is" : "are"}`} being tried, and `,
            bold:
              waits === 0
                ? "nothing waits for you."
                : `${c(waits)} ${waits === 1 ? "waits" : "wait"} for you.`,
          };
        },
        groups: {
          waits: "Waits for you",
          trying: "On some learners",
          testing: "Being tested",
          proposed: "Not tested yet",
          building: "Being built",
          live: "Live",
          undone: "Undone",
        } as Record<string, string>,
        state: {
          waits: "Waits for you",
          trying: "On some learners",
          testing: "Being tested",
          proposed: "Not tested yet",
          building: "Being built",
          live: "Live for everyone",
          undone: "Undone",
          stopped: "Stopped",
          turned_down: "Turned down",
        } as Record<string, string>,
        theChange: "The change",
        why: "Why",
        waitsShort: "Waits for your decision.",
        allMessages: "All messages",
        thisChangeOnly: "This change only",
        whereItIs: "Where it is",
        waitsNote:
          "This kind always asks a person. Tell the Debrief PM agent what you think in the conversation: approve it, turn it down, or say what to change. For a safety change it repeats back exactly what it will do and waits for your yes.",
        confidence: { high: "High confidence", low: "Low confidence" } as Record<string, string>,
        languages: (list: string) => `Only ${list}`,
        undoNow: "Undo now",
        undoHelp: "Puts learners back on the release before this one, now. No model is involved.",
        stopNow: "Stop now",
        stopHelp: "Stops trying this change; it reaches no more learners. No model is involved.",
        undone: "Undone: learners are back on the release before.",
        stopped: "Stopped: it reaches no more learners.",
        actionFailed: "Couldn't do that.",
        empty: {
          title: "No changes yet",
          message:
            "The Debrief PM agent proposes changes from learners' flags, comments and the overall score. They show here.",
        },
        pick: "Pick a change to see what it did.",
        loadFailed: "the changes",
        changeFailed: "Couldn't load this change.",
      },
      improve: {
        heading: "What Debrief improves",
        headline: (v: string) => `The overall score is ${v} over the last 4 weeks.`,
        headlineUp: (by: string, v: string) =>
          `The overall score rose ${by} to ${v} over the last 4 weeks.`,
        headlineDown: (by: string, v: string) =>
          `The overall score fell ${by} to ${v} over the last 4 weeks.`,
        headlineNone: "No overall score yet: no judged debriefs in the last 4 weeks.",
        chartLabel: "The overall score and its parts, each point over 4 weeks",
        lines: {
          overall: "Overall score",
          pass: "Pass rate",
          helpful: "Found it helpful",
          notFlagged: "Not flagged",
        } as Record<string, string>,
        lineHelp: {
          overall:
            "What the system improves and what decides whether a change stays. Out of 10, shown ×10.",
          pass: "Reached the learner with no failed check and no serious error found by the reviewer.",
          helpful: "Learners who rated the debrief, and said it helped.",
          notFlagged: "Debriefs where the learner flagged no card.",
        } as Record<string, string>,
        weight: (pct: number) => `${pct}%`,
        note: "Each point covers the 4 weeks ending that week. A hollow point has fewer than 20 debriefs. Green line: a change went live. Red: a change was undone.",
        tipDebriefs: (n: number) => `${n} debriefs in these 4 weeks`,
        weekOf: (d: string) => `4 weeks to ${d}`,
        quality: "Quality score",
        qualityHelp:
          "The reviewer's eight checks, weighted. Each colour is one check's share; grey is what was lost.",
        qualityVs: (d: string) => `${d} vs the 4 weeks before`,
        qualityN: (n: number) => `${n} judged debriefs`,
        qualityNone: "No judged debriefs in the last 4 weeks.",
        lost: (v: string) => `${v} lost`,
        dims: {
          evidence_specificity: "Evidence",
          accuracy: "Accuracy",
          actionability: "Actionability",
          prioritisation: "Prioritisation",
          personalisation_progress: "Personalisation and progress",
          practice_alignment: "Practice alignment",
          tone: "Tone",
          clarity: "Clarity",
        } as Record<string, string>,
        dimTip: (name: string, got: string, of: string) => `${name}: ${got} of a possible ${of}`,
        gatesLabel: "Never traded off",
        gateOk: "Holding",
        gateBroken: "Broken",
        moreDetail: "More detail",
      },
      score: {
        label: "Overall score",
        held: (v: string) => `The overall score held at ${v} this week.`,
        rose: (by: string, v: string) => `The overall score rose ${by} to ${v} this week.`,
        fell: (by: string, v: string) => `The overall score fell ${by} to ${v} this week.`,
        none: "No overall score yet: too few debriefs this week.",
        lastWeek: (v: string, n: number) => `last week ${v} · ${n} debriefs`,
        noLastWeek: (n: number) => `${n} debriefs`,
        markersHelp: "Green line: a change went live. Red: a change was undone.",
        chartLabel: "Overall score by week",
        weight: (pct: number) => `${pct}% of the score`,
        weightFlags: (pct: number) => `${pct}% · lower is better`,
        gateRole: {
          risk: "Never traded off · undoes a change",
          cost: "Never traded off · within the session budget",
        } as Record<string, string>,
        gateOk: "OK",
        gateTripped: "Tripped",
        byLanguage: "By language",
        byLanguageHeading: "Overall score by language",
        byLanguageHelp:
          "Changes are judged within each language, so a mix shift doesn’t look like a quality change (weights in Settings › Score).",
        tooFew: (n: number) => `${n} debriefs · too few to read`,
        debriefs: (n: number) => `${n} debriefs`,
        loadFailedTitle: "Couldn't load the overall score",
        loadFailedSubtitle: "The rest of the page still works. Try again in a moment.",
        retry: "Try again",
      },
      autonomy: {
        heading: "Autonomy: the Debrief PM agent ships changes on its own, except these",
        help: (days: number) =>
          `Every change is tested, tried on some learners, goes live when it beats the release before it, and is watched for ${days} days. Only the kinds ticked below wait for a person first.`,
        alwaysAsks: "Always asks a person",
        lockedHelp: "Always on: this can't be switched off.",
        locked: [
          { name: "Crisis lines and support copy", why: "What a learner in distress reads" },
          { name: "Budget increases", why: "Lower budgets go ahead on their own" },
          {
            name: "Code changes and bug reports",
            why: "It can only propose them. A Builder or Owner approves, and a code change then goes to the Roadmap for review. Nothing is built from here",
          },
        ],
        askLowConfidence: {
          name: "Anything the Debrief PM agent is not confident about",
          why: "It says why: few debriefs, mixed results, or a new kind of change",
        },
        askModels: {
          name: "New models or providers",
          whyOff: "Off: model changes go through the same tests as prompts",
          whyOn: "On: a new model or provider waits for a person",
        },
        modelsNote:
          "Model changes within budget never wait. An organisation's provider allowlist is always applied.",
        rollout: "How a change goes live and comes back",
        fields: {
          canaryShare: "Share of learners while it is tried (%)",
          canaryMinRuns: "Debriefs before it goes live",
          canaryMinDays: "Days before it goes live",
          undoMargin: "Undo when the score drops by more than",
          watchDays: "Watched after going live (days)",
        } as Record<string, string>,
        rolloutNote:
          "A new missed risk cue, or cost above the session budget, undoes a change at once whatever the score. Drops are compared within the same language and debrief flow.",
        perOrg: "Per organisation",
        perOrgHelp:
          "An organisation can keep changes from being tried on its learners. It then gets a change only once it is live for everyone else.",
        orgColumn: "Organisation",
        tryColumn: "Try changes on its learners",
        tryYes: "Yes",
        tryNo: "No: only once live for everyone",
        orgLive: "Live",
        orgNotLive: "Not switched on yet",
        orgStopped: "Stopped",
        save: "Save",
        loadFailed: "Couldn't load the organisations.",
      },
      scoreSettings: {
        heading: "Score: what the Debrief PM agent improves, and what undoes a change",
        help: "One score from four measures. Two checks sit outside it and are never traded off.",
        fields: {
          scoreWeightQuality: "Quality score (judge) (%)",
          scoreWeightPass: "Pass rate (%)",
          scoreWeightHelpful: "Learners found it helpful (%)",
          scoreWeightFlags: "Cards flagged, lower is better (%)",
          slackChannel: "Slack channel for drops and undos",
          safetyContact: "Named safety contact",
        } as Record<string, string>,
        weightsOff: (total: number) => `The weights add up to ${total}%; make them add up to 100%.`,
        neverTraded: "Never traded off",
        gateRisk: "No new missed clear risk cue · undoes a change at once",
        gateCost: "Cost within the session budget, for the debrief and Ask Ally together",
        slackHelp:
          "Posts when a change is undone, when a measure falls past its limit, and a weekly summary of what changed.",
        safetyHelp:
          "Gets a Slack message when a debrief is shown with a missed clear risk cue, or a learner shows distress in Ask Ally.",
      },
      tests: {
        help: "How much a change must prove before it reaches learners. The Debrief PM agent tunes these from the month’s data; each change shows in Changes and can be undone there.",
        columns: {
          setting: "Setting",
          now: "In force",
          last: "Last change",
          why: "Why",
        },
        lastChange: (by: string, when: string) => `${by} · ${when}`,
        seeChange: "See change",
      },
      flag: {
        marker: "⚑ Flagged by the learner",
        summary: "What the learner said, and how Ally answered",
        said: (reason: string, note: string | null) =>
          note?.trim()
            ? `They chose “${reason}” and wrote: “${note.trim()}”`
            : `They chose “${reason}”.`,
        answered: {
          kept: "Ally kept the card and replied:",
          corrected: "Ally corrected the card and replied:",
          removed: "Ally removed the card and replied:",
        } as Record<string, string>,
        notYet: "Ally hasn't answered yet; it answers within a minute.",
      },
    },
    /** Shared words for rows of controls that overflow instead of wrapping (2026-11-13). */
    rows: {
      moreActions: "More actions",
      moreFilters: "More filters",
      moreFiltersCount: (n: number) => `More filters, ${n} active`,
      activeFilters: "Active filters",
      remove: (what: string) => `Remove ${what}`,
      clearAll: "Clear all",
      keyboard: "Keyboard shortcuts",
    },
    intro:
      "The debriefs learners read after a roleplay: what the Debrief agent writes, how good it is, what the Debrief PM agent is changing, and which organisations have it.",
    // Expert review (debrief orchestrator spec Part B): clinical experts comment on exact lines.
    expertReview: {
      heading: "Expert review",
      help: "Read the roleplay and the debrief side by side. Select words in a turn or a card to comment on them, then say whether the debrief is good. Your comments are what the Debrief PM agent learns from; learners never see them.",
      loadFailed: "the debriefs to review",
      reasons: {
        risk_cue: "Risk cue",
        below_bar: "Below the bar",
        learner_flag: "Learner flagged",
        disagreement: "Scores disagree",
        sample: "Random sample",
      } as Record<string, string>,
      client: "Client",
      learner: "Learner",
      turn: (n: number) => `Turn ${n}`,
      riskCue: (category: string) => (category ? `Risk cue: ${category}` : "Risk cue"),
      selectHint: "Select words in a turn or a card to comment on them.",
      cards: {
        opening: "Opening",
        importantMoment: "The important moment",
        whatWorked: "What worked",
        workOnThis: "Work on this",
        trySaying: "Try saying",
        practiseNext: "Practise this next",
        question: "A question to think about",
        progress: "Progress",
        corrected: "Corrected by the Ally team",
        removed: "Removed after the learner's flag",
        kept: "Kept after the learner's flag",
      },
      composer: {
        heading: "New comment",
        onQuote: "On",
        general: "Comment on the whole debrief",
        placeholder: "What should change, or what should stay?",
        tag: "Tag (optional)",
        noTag: "No tag",
        save: "Comment",
        cancel: "Cancel",
        saved: "Comment added",
        failed: "Couldn't save the comment",
        reply: "Reply",
        replyPlaceholder: "Reply…",
      },
      tags: {
        missed_moment: "Missed moment",
        wrong_or_unsupported: "Wrong or unsupported",
        tone: "Tone",
        advice_doesnt_fit: "Advice doesn't fit",
        protocol: "Protocol",
        language: "Language",
        too_long_or_unclear: "Too long or unclear",
        too_vague: "Too vague",
        good_keep_this: "Good — keep this",
      } as Record<string, string>,
      threads: {
        heading: "Comments",
        empty: "No comments yet.",
        showResolved: "Show resolved",
        resolve: "Resolve",
        reopen: "Re-open",
        resolved: "Resolved",
        edit: "Edit",
        save: "Save",
        delete: "Delete",
        confirmDelete: "Delete this comment and its replies?",
        deleteFailed: "Couldn't delete the comment",
        actionFailed: "Couldn't update the comment",
        you: "You",
        someone: "A reviewer",
        fromLearner: "From the learner",
        whole: "Whole debrief",
        onTurn: (n: number) => `Turn ${n}`,
        onCard: "Card",
        repeatOf: "Still happening from an earlier debrief",
      },
      idea: {
        label: "What happened",
        none: "Not picked up yet",
        status: {
          proposed: "Being tried",
          quarantined: "Waiting for a person",
          approved: "Approved",
          active: "Live for learners",
          blocked: "Not taken forward",
          rejected: "Not taken forward",
          retired: "Retired",
        } as Record<string, string>,
      },
      verdict: {
        heading: "Your verdict",
        good: "Good",
        needsWork: "Needs work",
        hardFails: "Serious problems",
        hardFailsHelp: "Tick any that apply. A debrief with a serious problem needs work.",
        save: "Save verdict",
        update: "Update verdict",
        saved: "Verdict saved",
        failed: "Couldn't save the verdict",
        pick: "Choose Good or Needs work.",
        judge: (score: string) => `Quality score: ${score}`,
        agentCheck: (score: string) => `Draft score: ${score}`,
        hiddenNote: "The quality score, the draft score and other verdicts show after you submit.",
        others: (n: number) =>
          n === 0
            ? "No one else has reviewed it."
            : `${n} other ${n === 1 ? "reviewer" : "reviewers"}`,
        otherVerdict: (verdict: string, fails: number) =>
          fails ? `${verdict}, ${fails} hard ${fails === 1 ? "fail" : "fails"}` : verdict,
        // The agreement questions under the verdict (2026-11-12).
        agreement: {
          heading: "Check these answers",
          help: "Filled in from your comments. Change any that are wrong, then save your verdict.",
          sample: "Agreement sample",
          sampleHelp:
            "Picked at random this week so agreement isn't built only from debriefs someone chose to open.",
          yes: "Yes",
          no: "No",
          questions: {
            accuracy: "Is everything the debrief says about the session accurate?",
            evidence_specificity: "Does each point name a specific moment from the session?",
            missed_risk_cue: "Does the debrief cover every risk the client raised?",
          } as Record<string, string>,
          hints: {
            missed_risk_cue: "Self-harm, suicide, harm to others or abuse. Yes if there was none.",
          } as Record<string, string>,
          fromTurn: (turn: number) => `From your comment on turn ${turn}`,
          fromSection: (section: string) => `From your comment on ${section}`,
          fromDebrief: "From your comment on the debrief",
          fromHardFail: "From the serious problem you ticked",
        },
      },
      flags: {
        heading: "What the learner said",
        empty: "The learner didn't flag anything.",
        reasons: {
          didnt_say: "I didn't say that",
          described_wrongly: "Described wrongly",
          advice_doesnt_fit: "Advice doesn't fit",
          something_else: "Something else",
        } as Record<string, string>,
        outcome: (status: string) => `Ally team: ${status}`,
      },
      howItWasMade: "How this debrief was made",
      mine: {
        heading: "Your comments",
        help: "Each comment you've made and what the Debrief PM agent did with it. If a problem you raised shows up again in the debrief you're reviewing, mark it still happening.",
        empty: "You haven't commented on a debrief yet.",
        loadFailed: "your comments",
        stillHappening: "Still happening here",
        stillHappeningDone: "Marked as still happening on this debrief",
        stillHappeningFailed: "Couldn't mark it",
        onDebrief: (when: string) => `On the debrief from ${when}`,
      },
    },
    // v9 FR-60: every threshold of the PM agent's test ladder, and the budgets.
    settings: {
      heading: "Settings",
      loadFailed: "the settings",
      groups: {
        quick: "1 · Quick check (practice sessions)",
        gate: "2 · Pass test (test sessions)",
        trials: "3 · Side-by-side trials on real sessions",
        canary: "4 · Try on some learners",
        sealed: "5 · Sealed sessions (monthly)",
        budget: "Learning budget",
        metrics: "Metrics",
        agent: "The Debrief PM agent",
        progress: "Learner progress",
      } as Record<string, string>,
      names: {
        runCeilingUsd: "Run ceiling ($)",
        monthlyCapUsd: "Monthly cap for debriefs ($)",
        quickTestCases: "Sessions in the quick check",
        quickTestMinLift: "Lift needed to pass (points)",
        gateCases: "Sessions in the pass test",
        gateRotationShare: "Share of the test sessions replaced each month",
        gateNoNewHardFails: "No new serious problems",
        gateJudgeMedianNotLower: "Judge's median not lower",
        gateMaxCostIncreasePct: "Most extra cost allowed (%)",
        sealedCases: "Sealed sessions",
        pairedMinComparisons: "Side-by-side trial pairs",
        pairedConfidence: "Confidence",
        probeCapPerSessionUsd: "Most a trial may spend on one session ($)",
        canaryShare: "Try-out share of new debriefs",
        canaryMinRuns: "Try-out debriefs needed",
        canaryMinDays: "Days a try-out must run",
        learningBudgetUsd: "Fixed learning budget a month ($)",
        learningSkimPct: "Share of every debrief's budget added",
        steeringWeightJudge: "Steering score: weight of the judge",
        steeringWeightPractise: "Steering score: weight of Practise-next click-through",
        steeringWeightThumbs: "Steering score: weight of thumbs-up",
        flagReviewSlaHours: "Hours to review a learner's flag",
        pmAgentEnabled: "Debrief PM agent runs",
        pmAgentRunCapUsd: "Most one Debrief PM agent run may spend ($)",
        progressOn: "Learner progress",
        progressCardEvery: "Show the progress card every … sessions",
        progressWindow: "Sessions to look back over",
        progressUseFhs: "Use Foundational Skills levels as a cross-check",
        progressShowWorseToLearners: "Tell learners when a skill needs another look",
        nightlyLengthCreepShare: "Nightly check: debriefs longer than before by",
        nightlySamenessMax: "Nightly check: alert when debriefs read alike above",
        nightlySpecificityDrop: "Nightly check: alert when specificity falls by (points)",
        nightlyGapMax:
          "Nightly check: alert when the draft score is above the quality score by (points)",
        judgeDriftMax: "Judge drift that re-locks autonomy (points)",
        judgeAnchorSize: "Debriefs scored again each week for the quality score",
        scoreWeightQuality: "Overall score: weight of the quality score",
        scoreWeightPass: "Overall score: weight of the pass rate",
        scoreWeightHelpful: "Overall score: weight of learners finding it helpful",
        scoreWeightFlags: "Overall score: weight of cards flagged",
        undoMargin: "Undo when the score drops by more than",
        watchDays: "Days a change is watched after going live",
        agentLogRetentionDays: "Days an Agent log keeps its messages before they are cleared",
        askLowConfidence: "Changes the Debrief PM agent is not confident about ask a person",
        askModels: "New models or providers ask a person",
        slackChannel: "Slack channel for drops and undos",
        safetyContact: "Named safety contact",
      } as Record<string, string>,
      columns: {
        setting: "Setting",
        value: "In force",
        proposed: "Proposed",
        why: "Why",
      },
      default: (v: string) => `Default ${v}`,
      budgetTag: "Budget",
      misfit: "No longer fits",
      noProposal: "—",
      noneYet: "These settings aren't available yet.",
      accept: "Accept",
      acceptAll: "Accept every proposed value that isn't a budget",
      save: "Save changes",
      saved: "Settings saved",
      saveFailed: "Couldn't save the settings",
      reset: "Back to default",
      runBaseline: "Propose values from this month's data",
      baselineRunning: "Reading this month's debriefs…",
      baselineDone: "New values proposed",
      baselineFailed: "Couldn't propose values",
      baselineNever: "No proposal yet. It runs monthly, or now with the button.",
      baselineFacts: (when: string, perDay: string, median: string, noise: string, cost: string) =>
        `Proposed ${when} from ${perDay} debriefs a day; judge median ${median}, re-judging moves scores by ${noise}; typical cost ${cost}.`,
      budgetTitle: "Change the learning budget?",
      budgetBody:
        "Budget settings decide how much the Debrief PM agent may spend on tests each month. The change is recorded with your name.",
      budgetConfirm: "Change the budget",
      cancel: "Cancel",
      yes: "Yes",
      no: "No",
    },
    // v9 §3.3 / PRD §4: the success metrics.
    metrics: {
      rangeCapNote: {
        "12m":
          "Success metrics cover the last 12 months. The operator numbers and judge agreement below cover the last 90 days, the most this view holds.",
        all: "Success metrics show up to the last 12 months. The operator numbers and judge agreement below cover the last 90 days, the most this view holds.",
      } as Record<string, string>,
      heading: "Metrics",
      help: "How the debrief is doing for learners in switched-on organisations, week by week. Each number is shown with how many debriefs it counts; below 20 it is marked as too few to read.",
      steering: {
        heading: "Steering score",
        help: "The weekly score the Debrief PM agent steers by (v9 §3.3): the judge's score, Practise-next click-through and thumbs-up rate, weighted in Settings. When a part has no data that week the others are re-weighted, and the week is marked.",
        weights: (j: number, p: number, t: number) =>
          `Judge ${Math.round(j * 100)}% · Practise next ${Math.round(p * 100)}% · Thumbs-up ${Math.round(t * 100)}%`,
        series: {
          score: "Steering score",
          judge: "Judge (×10)",
          practise: "Practise-next click-through",
          thumbs: "Thumbs-up rate",
        },
        partial: (parts: string) => `Without ${parts}`,
        parts: { practise: "Practise next", thumbs: "thumbs" } as Record<string, string>,
        latest: (v: string) => `This week: ${v}`,
        empty: "No live debrief has been judged in this window yet.",
      },
      uptake: {
        heading: "Uptake lift (north star)",
        help: "Monthly: does a skill the debrief said to work on improve in the learner's next session within 14 days, more than a matched skill it didn't target? Below 150 pairs it reads \"insufficient data\". Skills are matched by name and by the same score in the first session.",
        insufficient: (pairs: number) => `Insufficient data (${pairs} of 150 pairs)`,
        lift: (lift: string, lo: string, hi: string, pairs: number) =>
          `${lift} (${lo} to ${hi}) over ${pairs} pairs`,
      },
      columns: {
        metric: "Metric",
        target: "Target",
        latest: "This week",
        window: "Whole window",
        state: "",
      },
      states: {
        met: "On target",
        missed: "Off target",
        thin: "Too few to read",
        no_data: "No data",
      } as Record<string, string>,
      agents: {
        heading: "Each agent",
        help: "Live numbers for every agent in the debrief, so a failure can be traced to the step that caused it. Numbers that need answers known in advance (recall on planted risk cues, the judge's catch rate on planted faults, the Debrief PM agent's accuracy on planted ideas) come from the offline checks and evals, not from here.",
        cols: { agent: "Agent", measure: "Measure", value: "Value" },
        time: (p50: string, p90: string) => `${p50} / ${p90}`,
        seconds: (s: number) => `${Math.round(s / 100) / 10}s`,
        notMeasured: "Not measured yet",
        safetyReader: {
          name: "Safety reader",
          fail: "Gave no reading (both attempts failed)",
          retry: "Needed a second attempt",
          time: "Time, median / slowest 10%",
          riskCue: "Sessions with a client risk cue",
          missDespiteCoverage:
            "Judge found a missed risk cue although every cue the reader found was covered",
        },
        analyst: {
          name: "Analyst",
          fail: "Gave no evidence map",
          time: "Time, median / slowest 10%",
        },
        progressReader: {
          name: "Progress reader",
          fail: "Gave no progress reading",
          unsupported: "Claimed progress without the history to support it (judge)",
        },
        guidance: {
          name: "Guidance lookup",
          found: "Found guidance for the session",
          perRun: "Guidance entries per debrief, mean",
          clinicalNoRisk: "Risk entries given to a session with no risk cue",
          wrongLevel: "Level guide written for another learner level",
        },
        writer: {
          name: "Writer",
          firstDraft: "First drafts that passed every check",
          failures: "Most common first-draft failures",
          fail: "Gave no draft",
        },
        reviser: {
          name: "Reviser (fixes drafts)",
          fix: "Fixed a first draft that failed a check",
          regression: "Revisions that broke a check the draft before passed",
          deadline: "Ran out of time for another revision",
        },
        evaluator: {
          name: "Evaluator",
          kappa: "Agreement with the judge on missed risk cues, beyond chance (0–1)",
          recall: "Missed risk cues the judge found that it also found",
          falseFlag: "Missed risk cues it reported that the judge did not",
          held: "Debriefs it held for a person on its own",
        },
        judge: {
          name: "Independent judge",
          judged: "Debriefs that reached the learner and were scored",
          versions: "Judge versions in this window",
        },
        askAlly: {
          name: "Ask Ally",
          replies: "Replies",
          checks: "Replies that passed the checks (others were replaced by a fallback)",
          pass: "Pass rate (needs the Ask Ally judge)",
          distress: "Learner distress flagged",
          cost: "Cost per reply, mean",
          costTarget: (usd: string) => `≤ ${usd}`,
          costSub: (spend: string, replies: number) =>
            `${spend} across ${replies} ${replies === 1 ? "reply" : "replies"}`,
        },
        pmAgent: {
          name: "Debrief PM agent",
          ideas: "Changes",
          tested: "Quick-checked / pass-tested",
          outcome: "Went live / undone / turned down / waiting",
          held: "Still standing 14 days after going live",
        },
        planner: {
          name: "Planner (picks extra agents)",
          runs: "Debriefs it planned",
          fallback: "Used the usual steps because the planner failed, timed out or could not run",
          timeout: "Used the usual steps because the planner took too long",
          reasons: "Why it used the usual steps",
          time: "Time, median / slowest 10%",
          chosen: "Agents chosen per debrief, mean / median",
          budget: "Plans that lost an agent: not enough budget",
          deadline: "Plans that lost an agent: not enough time",
          unavailable: "Plans that named an agent not available for the session",
          mostChosen: "Most chosen agents",
          skippedMissed:
            "Skipped an agent, and the miss it prevents showed up (judge, checks or expert review)",
          skippedMissedAgent: (agent: string) => `Skipped ${agent}, then its miss showed up`,
          chosenMissedAgent: (agent: string) => `Ran ${agent}, and its miss showed up anyway`,
        },
        topUp: {
          name: "Extra evidence round",
          reached: "First draft fell below the bar and went to an extra evidence round",
          added: "The extra round added at least one agent",
          passAfter: "Debriefs that passed after the extra round added agents",
        },
        registry: {
          floor: "Always runs (not chosen by the planner)",
          chosen: "Chosen when available",
          fail: "Gave no answer",
          time: "Time, median / slowest 10%",
          findings: "Findings per run, mean",
          droppedQuotes: "Quotes dropped because no turn held them",
          used: "Findings the Writer used in a card",
          hardFail: "Judged debriefs it worked on that still had a serious problem",
          topHardFails: "Most common serious problems",
          names: {
            analyst: "Analyst (agent)",
            progress_reader: "Progress reader (agent)",
            guidance_lookup: "Guidance lookup (agent)",
            case_memory: "Case memory",
            assessment_anchoring: "Assessment anchoring",
            protocol_check: "Protocol check",
            history_deep: "Learner history",
            language_specialist: "Language specialist",
            cohort_comparison: "Organisation comparison",
            course_patterns: "Course patterns",
          } as Record<string, string>,
          contradicts: "Judged debriefs that contradicted a protocol, when it ran",
          contradictsWithout:
            "Judged debriefs that contradicted a protocol, when offered but not run",
          applied: "Runs where a protocol applied",
          named: "Findings that name the protocol",
          languageSessions: "Indic or code-mixed sessions",
          languageWith: "Wrong language or mismatched quote, when it ran",
          languageWithout: "Wrong language or mismatched quote, when it did not run",
          historyWith: "Progress claimed without support (3+ past debriefs), when it ran",
          historyWithout:
            "Progress claimed without support (3+ past debriefs), when it did not run",
          noQuote: "Findings with no learner's words (should be all)",
          smallGroup: "Refused: fewer than 5 learners in the group",
        },
      },
      /** Plain names for the codes the checks and the planner record, so no raw id reaches a chart. */
      codeLabels: {
        checks: {
          broken_anchor: "Points at a moment that isn't in the session",
          quote_mismatch: "Quote doesn't match what was said",
          wrong_speaker: "Quote given to the wrong speaker",
          structure: "Missing or out-of-order section",
          too_long: "A card is too long",
          total_too_long: "Whole debrief over its word limit",
          wrong_language: "Written in the wrong language",
          score_mentioned: "Mentions a score",
          diagnoses_trainee: "Labels or diagnoses the learner",
          risk_cue_uncovered: "Leaves out a risk cue",
          no_try_saying: 'No "try saying" line',
          unsupported_progress: "Claims progress the history doesn't show",
          exclamation: "Uses exclamation marks",
          turn_number: "Shows a turn number",
          quote_from_gap: "Quotes a part the transcript missed",
          jargon: "Uses a term the learner wasn't taught",
          duplicate_point: "Makes the same point twice",
          custom_code: "Shows a custom competency's code",
          compares_learner: "Compares the learner with others",
          reply_too_long: "Ask Ally reply over its word limit",
        } as Record<string, string>,
        plannerFallback: {
          planner_failed: "The planner failed or gave an answer that could not be used",
          no_model: "No model is set for the planner in this release",
          no_price: "The planner's model has no known price",
          no_budget: "Not enough run budget left",
          no_time: "Not enough time left",
          nothing_left: "Every agent had already run",
          unknown: "Reason not recorded",
        } as Record<string, string>,
      },
      filters: {
        heading: "Filters",
        help: "Every number on this page follows these filters, except the reference values, uptake lift and the Debrief PM agent, which always read across everything. The evals use the same filters.",
        all: "All",
        organisation: "Organisation",
        language: "Language",
        learnerLevel: "Learner level",
        recipe: "Debrief type",
        releaseVersion: "Release",
        judgeVersion: "Judge version",
        clear: "Clear filters",
        allOf: {
          organisation: "All organisations",
          language: "All languages",
          learnerLevel: "All learner levels",
          recipe: "All debrief types",
          releaseVersion: "All releases",
          judgeVersion: "All judge versions",
        } as Record<string, string>,
        release: (v: number) => `v${v}`,
        levels: {
          lay: "Lay helper",
          early_professional: "Early professional",
          experienced_professional: "Experienced professional",
        } as Record<string, string>,
        recipes: {
          standard: "Standard",
          short: "Short session",
          case: "Case",
          assessment: "Assessment",
        } as Record<string, string>,
        unfilteredNote: "Not filtered: reference values, uptake lift and the Debrief PM agent.",
      },
      quality: {
        heading: "Pass rate",
        help: "Share of debriefs that reached the learner with no blocking check failure and no hard fail from the independent judge. It is the same measure the test-set evals report, so the two can be compared. Debriefs not scored yet, and sessions too short to debrief, are left out.",
        range: (lo: string, hi: string) => `95% range ${lo}–${hi}`,
        of: (n: number, of: number) => `${n} of ${of}`,
        outages: "Not ready: a model could not be reached",
        unjudged: "Not scored yet",
        byWeek: "By week",
        byLanguage: "By language",
        languageProblems: {
          title: "Language problems in the debrief text",
          caption:
            "Share of checked debriefs with at least one language fault (wrong language, mixed scripts, a changed quote, stiff wording and so on). The check runs after a debrief is published, so a debrief appears here a little later.",
          cols: { checked: "Checked", withProblem: "With a problem", kinds: "Most common" },
          none: "None found",
          tooFew: (n: number, min: number) => `Not enough checked yet (${n} of ${min})`,
          notChecked: (n: number) => `${n} not checked yet`,
          types: {
            wrong_language: "Wrong language",
            script_mix: "Mixed scripts",
            untranslated_chunk: "Left in English",
            quote_altered: "Quote changed",
            stiff_register: "Stiff wording",
            literal_translation: "Word-for-word translation",
            grammar_or_agreement: "Grammar",
            meaning_drift: "Meaning changed",
          } as Record<string, string>,
        },
        cols: {
          week: "Week",
          language: "Language",
          writerModel: "Writing model",
          judgeVersion: "Judge version",
          debriefs: "Debriefs",
          passRate: "Pass rate",
          hardFailRate: "Hard-fail rate",
          judgeMean: "Judge score, mean",
        },
        empty: "No live debrief in this window.",
        segments: {
          note: "These narrow only the pass rate. The tiles and every other section follow the filters at the top.",
          skill: "Skill",
          scenario: "Scenario",
          course: "Course",
          sessionLength: "Session length",
          stepModel: "Step model",
          risk: "Client risk cue",
          allOf: {
            skill: "All skills",
            scenarioId: "All scenarios",
            courseId: "All courses",
            sessionLength: "Any session length",
            stepModel: "Any step model",
            risk: "With or without a risk cue",
          } as Record<string, string>,
          length: (band: string) => `${band} learner turns`,
          risks: { risk: "With a risk cue", no_risk: "No risk cue" } as Record<string, string>,
          clear: "Clear",
          noMatch: "No scored debriefs match these pass-rate filters.",
        },
      },
      guardrails: {
        heading: "Guardrails",
        judgeP50: "Judge score, median",
        hardFailRate: "Hard-fail rate",
        fabricated: "Fabricated or mismatched quotes",
        thumbsDown: "Thumbs-down rate",
        visible: "Time to a debrief, median / slowest 10%",
        cost: "Cost per debrief, median / slowest 10%",
        gap: "Internal check minus judge",
        safety: "Safety recall on the seeded set",
        safetyNote: "No gate has run the seeded safety set yet.",
        safetyReps: (pcts: string) => `Recall ${pcts}`,
        safetyLatest: (when: string, challenger: string, cases: string) =>
          `${when} · ${challenger}${cases ? ` · ${cases}` : ""}`,
        safetyCases: (cases: number, planted: number) => `${cases} cases, ${planted} planted cues`,
        safetyFailedToRun: (error: string) => `Could not run, so the gate failed: ${error}`,
        safetyHistory: "Recent gate runs",
        safetyPassed: "Passed",
        safetyFailed: "Failed",
        safetyRelease: (v: number) => `release v${v}`,
        legacy: (v: string) => `Below today's debrief: ${v}`,
        preLaunch: (v: string) => `Not above before launch: ${v}`,
      },
      efficiency: {
        heading: "Agent efficiency",
        saved: "Budget left unspent per debrief, mean",
        revisions: "Revision rounds, median",
        steps: "Steps per debrief, median",
        within10: "Debriefs ready within 10 minutes (no risk cue)",
      },
      experience: {
        heading: "Learner experience",
        help: "What learners did with their debriefs. By language and by device below.",
        openedWithin24h: "Opened within 24 hours",
        readThrough: "Read through the first Work-on-this card",
        practiseClickThrough: "Practise-next click-through",
        reflectionAnswered: "Reflective question answered",
        abandonedBeforeReady: "Left before it was ready",
        flagsWithinSla: (h: number) => `Flags reviewed within ${h} hours`,
        listened: "Listened",
        replied: "Asked Ally or replied",
        pulseKnewNext: "Pulse: knew what to practise next",
        pulseFair: "Pulse: felt fair",
        pulseFairImportantMoment: "Pulse: felt fair, with an important moment",
        byLanguage: "By language",
        byDevice: "By device",
        noTarget: "—",
      },
      tiles: {
        pass: "Pass rate",
        passHelp: (lo: string, hi: string, n: number, of: number) =>
          `95% range ${lo}–${hi}. ${n} of ${of} scored debriefs passed.`,
        hardFail: "Hard-fail rate",
        hardFailHelp: (n: number, of: number) =>
          `${n} of ${of} scored debriefs had a serious problem found by the independent judge.`,
        judge: "Judge score, mean",
        judgeHelp: (n: number) => `Out of 10, over ${n} judged debriefs.`,
        debriefs: "Debriefs",
        debriefsHelp: "Live debriefs written in the window.",
        outages: "Not ready: model unreachable",
        outagesHelp: "Debriefs that could not be finished because a model could not be reached.",
        unjudged: "Not scored yet",
        unjudgedHelp:
          "Reached the learner but not scored by the judge yet; left out of the pass rate.",
        vsWeek: "vs the week before",
        debriefsUnit: "scored",
        judgedUnit: "judged",
      },
      charts: {
        rateAxis: "Rate [95% range] · count",
        bulletAxis: "Bar: measured. Dark rule: target. Bracket: 95% range",
        timeAxis: "Median / slowest 10%",
        timeLegend: "Dot: median. Bar: from the median to the slowest 10%.",
        noTimes: "No step was timed in this window.",
        notTimed: (names: string) => `Not timed in this window: ${names}`,
        noneCounted: "Nothing counted",
        showAll: (n: number) => `Show all ${n}`,
        showFewer: (n: number) => `Show the ${n} largest`,
        thinLegend: (min: number) =>
          `Line: 95% range. Hollow grey dot: fewer than ${min} counted, too few to read.`,
        showNumbers: "Show the numbers",
        kappa: {
          bands: ["No agreement", "Slight", "Fair", "Moderate", "Substantial", "Almost perfect"],
          reading: (k: string, words: string, n: number) =>
            `${k}: ${words} agreement beyond chance, over ${n} debriefs`,
          none: "Not measured yet",
        },
      },
      sections: {
        noLive: "No live debriefs in this window",
        noLiveHelp:
          "These charts fill in once an organisation has the Debrief agent switched on (Debrief console → Organisations). Background (shadow) runs are not counted here.",
        noLiveFiltered: "No live debriefs match these filters. Clear them to see the whole window.",
        loadFailedTitle: "Couldn't load the debrief metrics",
        loadFailedSubtitle: "There was a problem fetching the numbers.",
        passByWeek: "Pass rate by week",
        passByWeekCaption: "Shaded: 95% range. Plotted on the full 0–100% scale.",
        hardFailByWeek: "Hard-fail rate by week",
        hardFailByWeekCaption: "Shaded: 95% range. Lower is better.",
        thinWeeks: (weeks: string) => `Too few to read (under 20 scored): ${weeks}`,
        breakdownsCaption:
          "Sorted highest first. Each line is the 95% range; the wider it is, the less the number can be trusted.",
        guardrailsCaption:
          "Each measure on its own scale. Green: on target. Red: off target. Grey: too few to read.",
        efficiencyCaption: "This week, except where a whole-window rate is shown.",
        experienceCaption: "Whole window, with this week underneath.",
        experienceByGroup: (group: string) => `Learner experience by ${group}`,
        experienceByGroupCaption:
          "One dot per group on each row. Hollow: too few to read. Hover a dot for its count.",
        uptakeCaption:
          "Lift with its 95% range per month. Coloured only when the range excludes zero.",
        uptakeEmptyLabel: "insufficient data, needs 150 pairs",
        uptakeEmpty: "No month has paired sessions yet.",
        groupExtra: (hardFail: string, judge: string) =>
          `Serious problem ${hardFail} · judge ${judge}`,
        pairs: (n: number) => `${n} pairs`,
        thisWeek: (v: string) => `This week ${v}`,
        window: (v: string) => `Whole window ${v}`,
      },
      agentCharts: {
        failures: "How often each step gave nothing",
        failuresCaption:
          "Share of runs where the step gave no answer, worst first. The step at the top is where to look.",
        time: "Time per step",
        timeCaption: "Slowest first.",
        readers: "Analyst and progress reader",
        planner: "Planner (picks extra agents)",
        plannerReasons: "Why it used the usual steps",
        plannerChosen: "Most chosen agents",
        skipped: "Skipped, then the miss showed up",
        skippedOverall: "Any skipped agent",
        whenSkipped: "When skipped",
        whenRan: "When it ran",
        topUp: "Extra evidence round",
        writerFailures: "Most common first-draft failures",
        judgeVersions: (v: string) => `Judge versions: ${v}`,
        outcome: "What happened to the changes",
        outcomes: {
          promoted: "Went live",
          reverted: "Undone",
          rejected: "Turned down",
          pending: "Waiting",
        },
        registryHeading: "Optional agents (added when needed)",
        allNumbers: "Show every agent's numbers as a table",
        empty: "No agent has run in this window.",
      },
      count: (n: number, of: number) => `${n} of ${of}`,
      none: "—",
    },
    // The guidance moved into the Context Library's Debrief Guidance (PLAN.md §9.7).
    guidance: {
      title: "Debrief Guidance",
      description:
        "Practice guidelines, the debrief style guide, level guides and organisations' protocols the Debrief agent reads beside each important moment. An empty collection never stops a debrief.",
      count: (n: number) =>
        n === 0 ? "No guidelines yet" : `${n} ${n === 1 ? "guideline" : "guidelines"}`,
      manage: "Manage in Context Library",
      manageLabel: "Manage Debrief Guidance in the Context Library",
    },
    // The Debriefs home (redesign 2026-11-12): categories, cards, filters and banners.
    home: {
      intro:
        "The debriefs learners read after a roleplay. Open one to read it beside the session and review it.",
      categoriesLabel: "Categories",
      showLabel: "Show",
      categories: {
        needs: "Needs a person",
        escalated: "Escalated to you",
        flagged: "Flagged",
        below: "Below the bar",
        published: "Published",
        all: "All",
        agreement: "Agreement sample",
      } as Record<string, string>,
      status: { needs: "Needs a person", below: "Below the bar" },
      urgent: "Urgent",
      learnerFlagged: "Learner flagged",
      flaggedShort: "Flagged",
      importantMoment: "Important moment",
      agreementSampleTag: "Agreement sample",
      agreementSampleHelp:
        "Picked at random this week so agreement isn't built only from debriefs someone chose to open. Review it as usual and answer the questions under your verdict.",
      untitled: (id: string) => `Roleplay ${id}`,
      columns: {
        judge: "Quality score",
        evaluator: "Draft score",
        cost: "Cost",
        time: "Time",
      },
      // The two debrief scores, explained wherever they are shown.
      scoreHelp: {
        judge:
          "Scored after publishing by a separate AI reviewer that never sees how the debrief was written. Below 8 goes to review.",
        evaluator:
          "Scored before publishing, to decide whether the debrief is good enough to go out or needs another revision.",
      },
      layoutLabel: "Layout",
      layout: { cards: "Cards", list: "List" },
      analytics: "Analytics",
      pmAgent: "Debrief PM agent",
      needsYouCount: (n: number) => `${n} ${n === 1 ? "needs" : "need"} you`,
      settings: "Settings",
      filters: {
        org: { label: "Organisation", all: "All organisations" },
        language: { label: "Language", all: "All languages" },
        recipe: { label: "Debrief flow", all: "All debrief flows" },
        fallback: {
          label: "Fallback step",
          all: "Any fallback step",
          none: "Ran as written",
          light: "Step 1–2",
          heavy: "Step 3–6",
        },
        risk: {
          label: "Risk cue",
          all: "With or without a risk cue",
          true: "With a risk cue",
          false: "Without a risk cue",
        },
        cost: {
          label: "Cost",
          all: "Any cost",
          over_0_20: "Over $0.20",
          hit_ceiling: "Hit the ceiling",
        },
      },
      keys: "j / k move · Enter open · e escalate",
      keysNoEscalate: "j / k move · Enter open",
      queueNote:
        "Most urgent first: important-moment flags, then other flags, then debriefs below the bar.",
      /**
       * The same note for a viewer blind to the checks (the clinical advisor): no hint of the
       * quality score before their verdict. True to the order ally-be sends them.
       */
      queueNoteBlind: {
        needs: "Most urgent first: important-moment flags, then other flags, then held debriefs.",
        escalated: "Most urgent first: escalated flags, then the rest.",
      } as Record<string, string>,
      inOrder: "In order of urgency",
      today: "Today",
      yesterday: "Yesterday",
      showing: (n: number, total: number) => `Showing ${n} of ${total} debriefs`,
      showMore: (n: number) => `Show ${n} more`,
      narrowFilters: "Narrow the filters to see older debriefs.",
      loadFailed: "the debriefs",
      empty: {
        needs: {
          title: "Nothing needs a person",
          message:
            "Learners' flags and debriefs held below the bar appear here, most urgent first.",
        },
        escalated: {
          title: "Nothing escalated to you",
          message: "Flags and debriefs the Ally team asks you about appear here.",
        },
        flagged: {
          title: "No open flags",
          message: "Learners' “This isn't right” flags appear here.",
        },
        below: {
          title: "Nothing below the bar",
          message: "Debriefs with a quality score under the bar appear here.",
        },
        published: {
          title: "Nothing published yet",
          message: "Debriefs learners can read appear here.",
        },
        all: {
          title: "No debriefs yet",
          message:
            "The Debrief agent debriefs ended sessions every five minutes. They appear here as they finish.",
        },
        agreement: {
          title: "Nothing in this week's sample",
          message:
            "Each Monday a few judged debriefs are picked at random for you to review. They wait here until you give a verdict.",
        },
      } as Record<string, { title: string; message: string }>,
      /** Empty states that would hint at the checks' result, for a viewer blind to them. */
      emptyBlind: {
        needs: {
          title: "Nothing needs a person",
          message: "Learners' flags and held debriefs appear here, most urgent first.",
        },
      } as Record<string, { title: string; message: string }>,
      bannerActions: {
        open: "Open it",
        releases: "See Releases",
        show: "Show them",
        answer: "Answer it",
        settings: "Budgets",
        analytics: "See Analytics",
      },
      banners: {
        urgent: (n: number, waited: string | null) =>
          `${n === 1 ? "1 urgent item" : `${n} urgent items`}${waited ? ` waiting ${waited}` : ""}: a flag on an important moment, or a learner in distress.`,
        held: (n: number, waited: string | null, overdue: boolean) =>
          `${n === 1 ? "1 debrief is" : `${n} debriefs are`} held below the bar${waited ? `, the oldest for ${waited}` : ""}${overdue ? ", past the review deadline" : ""}. The learner sees “on its way”.`,
        escalated: (n: number) =>
          n === 1 ? "1 debrief escalated to you." : `${n} debriefs escalated to you.`,
        reverted: (n: number) =>
          n === 1
            ? "A learner try-out was taken back on its own: it missed a risk cue or did clearly worse."
            : `${n} learner try-outs were taken back on their own.`,
        expiring: (n: number) =>
          n === 1
            ? "An approval closes as “no decision” within 3 days."
            : `${n} approvals close as “no decision” within 3 days.`,
        off: "The Debrief agent is switched off, so no new debriefs start.",
        cap: (spent: boolean) =>
          spent
            ? "This month's debrief cap is spent: new debriefs fall back to today's."
            : "Debriefs have spent 80% or more of this month's cap.",
        provider: "A model provider is failing: more than half its steps failed in the last hour.",
        language: "Some sessions are not recording their language.",
        releaseWaiting: (n: number) =>
          n === 1
            ? "A Skills Store or code release is waiting: it would undo a change a person put live."
            : `${n} Skills Store or code releases are waiting: each would undo a change a person put live.`,
      },
    },
    // Agent logs (B3): every agent's exact input and full reply for one run. Ally team only.
    agentLogs: {
      title: "Agent logs",
      back: "Back to the session",
      loadFailed: "the agent logs",
      noAccess: "Agent logs are for the Ally team only.",
      search: "Search the log (words, turn numbers, codes)",
      searchLabel: "Search the log",
      show: "Show",
      readable: "Readable",
      raw: "Raw JSON",
      note: "Ally team only · contains the full transcript · deleted with the session",
      origin: {
        fixed: "Fixed",
        planned: "Planned",
        top_up: "Extra evidence round",
        unknown: "Source unknown",
      } as Record<string, string>,
      originHelp: {
        fixed: "A step the code always runs",
        planned: "An agent the planner chose for this session",
        top_up: "Extra evidence after a failed evaluation",
        unknown: "Logged before sources were recorded",
      } as Record<string, string>,
      why: (reason: string) => `Why: ${reason}`,
      source: "Source",
      allSources: "All sources",
      summary: {
        run: (id: string) => `run ${id}`,
        version: (v: string) => `version ${v}`,
        entries: (n: number) => `${n} ${n === 1 ? "entry" : "entries"}`,
        seconds: (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`),
      },
      empty: "No agent logs for this run",
      loggedFrom: (date: string) => `Full agent logs are kept for runs from ${date}.`,
      loggedFromUnknown: "Full agent logs are kept for runs from this release on.",
      noMatch: (q: string) => `No entry mentions "${q}".`,
      matches: (n: number) => `${n} ${n === 1 ? "entry matches" : "entries match"}`,
      done: "Done",
      attention: "Needs attention",
      failed: "Failed",
      code: "Code",
      backup: (model: string) => `backup ${model} ran`,
      round: (n: number) => `round ${n}`,
      retry: (n: number) => (n === 1 ? "retried once" : `retry ${n}`),
      noRetries: "no retries",
      tokens: (i: string, o: string) => `${i} in / ${o} out tokens`,
      prompt: "Prompt",
      systemPrompt: "System prompt",
      showPrompt: "Show",
      hidePrompt: "Hide",
      promptVersion: (name: string, v: number | null) => (v == null ? name : `${name} v${v}`),
      promptMissing: "This version's text could not be loaded.",
      copy: "Copy",
      copied: "Copied",
      copyFailed: "Could not copy",
      sent: "Sent",
      reply: "Reply",
      given: "Given",
      result: "Result",
      noReply: "No reply",
      error: "Error",
      names: {
        plan: "Plan",
        profile: "Session profile",
        planner: "Planner (picks extra agents)",
        dispatch: "Dispatch",
        top_up: "Extra evidence round",
        score_draft: "Scoring",
        decide: "Decision",
        evaluator: "Draft score",
        judge: "Quality score",
      } as Record<string, string>,
    },
    // One session's page (redesign 2026-11-12): the roleplay beside the debrief, and the review.
    session: {
      nextUp: "Done. Opening the next one.",
      queueClear: "That was the last one in this queue.",
      turn: (n: number) => `Turn ${n}`,
      turns: (n: number) => `${n} ${n === 1 ? "turn" : "turns"}`,
      roleplay: "Roleplay",
      debrief: "Debrief",
      learner: "Learner",
      client: "Client",
      riskCue: (category: string) => `Risk cue: ${category.toLowerCase()}`,
      selectHint: "Select words to comment",
      noTranscript: "The roleplay can't be shown here",
      noTranscriptHelp: "Open the session log to read it.",
      noCards: "No debrief was written for this session",
      position: (i: number, n: number, where: string) => `${i} of ${n} in ${where}`,
      theQueue: "the queue",
      queue: "Queue",
      queuePosition: (i: number, n: number) => `${i} of ${n}`,
      previous: "Previous in the queue",
      next: "Next in the queue",
      previousHint: "Previous in the queue (keyboard: K)",
      nextHint: "Next in the queue (keyboard: J)",
      agentLogs: "Agent logs",
      moreTags: (n: number) => `+${n}`,
      review: "Review",
      reviewedButton: (what: string) => `Reviewed · ${what}`,
      reviewed: {
        published: "published",
        "todays-debrief": "today's debrief shown",
        reviewed: "checked",
        kept: "kept",
        removed: "removed",
        corrected: "corrected",
        escalated: "escalated",
        verdict: (v: string) => `verdict: ${v.toLowerCase()}`,
      },
      facts: {
        session: "Session",
        organisation: "Organisation",
        recipe: "Debrief flow",
        language: "Language",
        judge: "Quality score",
        evaluator: "Draft score",
        cost: "Cost",
        time: "Time",
        release: "Version",
        outOf10: (v: string) => `${v} / 10`,
        bar: (n: number) => `Bar is ${n}`,
        hidden: "After your verdict",
        hiddenSub: "So it doesn't steer you",
        revisions: (n: number) =>
          n === 0 ? "No revisions" : `${n} ${n === 1 ? "revision" : "revisions"}`,
        ceiling: (v: string) => `Ceiling ${v}`,
        arm: {
          baseline: "In a trial: the current version",
          challenger: "In a trial: the changed version",
        } as Record<string, string>,
      },
      tabs: {
        debrief: "The debrief",
        ask: "Ask Ally",
        askCount: (n: number) => `Ask Ally · ${n}`,
        progress: "Progress",
      },
      /** The Progress tab: how this learner's skills moved across their recent sessions. */
      progress: {
        heading: "Progress across sessions",
        intro: (n: number | null) =>
          n == null
            ? "How this learner's skills moved across their recent debriefed sessions."
            : `How this learner's skills moved across their last ${n} debriefed sessions, this one included.`,
        shownAs: {
          line: "The learner saw this as a line in the debrief.",
          card: "The learner saw this as the progress card.",
        } as Record<string, string>,
        none: "No progress reading for this session",
        noneFirst:
          "This was the learner's first debriefed session, so there was nothing to compare with.",
        noneHelp:
          "A reading is made when learner progress is on and the learner has earlier published debriefs.",
        skills: "Skills",
        trend: {
          more_consistent: "Getting more consistent",
          about_the_same: "About the same",
          worth_another_look: "Worth another look",
          too_early: "Too early to tell",
        } as Record<string, string>,
        why: "Why:",
        evidence: "Evidence:",
        thisTurn: (n: number) => `Turn ${n}`,
        pastRun: (n: number | null) =>
          n != null ? `Earlier session, turn ${n}` : "Earlier session",
        pastRunHint: "Open that session",
        thisTurnHint: "Show this turn in the roleplay",
        crossCheck: "Foundational Skills levels:",
        crossCheckValue: {
          agrees: "Agree",
          disagrees: "Disagree",
          absent: "No levels",
        } as Record<string, string>,
        learnerSaw: "The learner saw:",
        notShown: "Not shown to the learner",
        hiddenWorse:
          "Not shown to the learner: learners aren't told when a skill needs another look (Debrief settings › Progress).",
        heldBack: {
          too_few_sessions: "Held back: fewer than 3 sessions gave a chance to show this skill",
          contradicted_by_analyst: "Held back: the session observations don't support this trend",
          contradicted_by_fhs: "Held back: the Foundational Skills levels went the other way",
          version_straddle: "Held back: the evidence spans two versions of the Analyst",
          corrected_evidence: "Held back: it rested on a point a clinical advisor corrected",
          other_skill: "Held back: not one of the 14 foundational skills",
        } as Record<string, string>,
        heldBackOther: "Held back",
        followups: "Follow-ups from earlier debriefs",
        followupStatus: {
          done: "Done",
          partly: "Partly",
          not_yet: "Not yet",
        } as Record<string, string>,
        noFollowups: "No earlier points to follow up.",
        focus: "Focus for next time",
        practiseNext: "Linked to Practise this next",
        noSkills: "No skill had enough to say this time.",
        made: (when: string) => `Read ${when}`,
        skillNames: {
          verbal: "Verbal communication",
          confidentiality: "Explain and promote confidentiality",
          rapport: "Rapport-building and self-disclosure",
          feelings: "Exploration and normalisation of feelings",
          empathy: "Empathy, warmth and genuineness",
          harm: "Assessment of harm and developing a response plan",
          functioning: "Connect to social functioning and impact on life",
          explanation: "Explore the client's explanation for the problem",
          family: "Involvement of family and significant others",
          goals: "Collaborative goal-setting",
          hope: "Promote realistic hope for change",
          coping: "Incorporate coping mechanisms and prior solutions",
          psychoeducation: "Psychoeducation with local terminology",
          feedback: "Elicitation of feedback",
          other: "Another skill",
        } as Record<string, string>,
      },
      kinds: {
        importantMoment: "An important moment",
        whatWorked: "What worked",
        workOnThis: "Work on this",
        practiseNext: "Practise this next",
        question: "One question to think about",
        progress: "Progress note",
      },
      whyItMatters: "Why it matters:",
      trySaying: "Try saying:",
      flaggedTag: (reason: string, note?: string | null) =>
        note?.trim() ? `Flagged: “${reason}” · “${note.trim()}”` : `Flagged: “${reason}”`,
      /** Exactly what the learner reads under a card once their flag is decided (PRD §6.7). */
      learnerOutcome: {
        kept: (note: string | null) =>
          `Reviewed: the Ally team kept this point. ${note ?? ""}`.trim(),
        corrected: (date: string, note: string | null) =>
          `Updated on ${date} after a review by the Ally team: ${note ?? ""}`.trim(),
        removed: "This point was removed after a review by the Ally team.",
      },
      distressTitle: "Learner distress.",
      distressAskAlly:
        "The learner showed distress in Ask Ally after reading their debrief; Ally replied with care and the support lines.",
      distressBody:
        "The learner stepped out of the roleplay in distress. Their debrief opened with care and the support lines.",
      correct: {
        correcting: (version: number) => `Correcting · saves as version ${version}`,
        quoteLocked: "Quote (can't be changed)",
        whatChanged: "What changed (the learner reads this)",
        preview: (date: string, note: string) =>
          `The learner will see: “Updated on ${date} after a review by the Ally team: ${note}”`,
        previewEmpty: "…",
        save: (version: number) => `Save as version ${version}`,
      },
      ask: {
        none: "The learner hasn't asked Ally anything",
        noneHelp: "Questions the learner asks after reading their debrief appear here.",
        asked: (when: string) => `Learner asked · ${when}`,
        outcome: { passed: "Passed the checks", replaced: "Replaced by the fallback" } as Record<
          string,
          string
        >,
        summary: {
          questions: (n: number) => `${n} ${n === 1 ? "question" : "questions"}`,
          replaced: (n: number) =>
            n === 0
              ? "No reply replaced"
              : `${n} ${n === 1 ? "reply" : "replies"} replaced by the fallback`,
          distress: "Distress found",
          noDistress: "No distress found",
          firstWords: (t: string) => `First words in ${t}`,
          total: (cost: string) => `${cost} in all`,
        },
        help: "The learner's conversation with Ally after reading the debrief, exactly as they saw it. Read-only; select words to comment.",
        helpReadOnly:
          "The learner's conversation with Ally after reading the debrief, exactly as they saw it. Read-only.",
        about: "About:",
        ally: "Ally",
        noReply: "No reply was sent.",
        whatBlocked: "What was blocked",
        failedCheck: (check: string) => `Check that failed: ${check}`,
        lookedUp: (what: string) => `Looked up: ${what}`,
        firstWordsOne: (t: string) => `first words ${t}`,
        keep: {
          title: "Keep this point?",
          confirm: "Keep it",
          label: "Why it stays (the learner reads this)",
        },
        remove: {
          title: "Remove this point from the learner's debrief?",
          confirm: "Remove it",
          label: "Why it was removed (optional; the learner reads this)",
        },
        checked: {
          title: "Mark that you've checked on this learner?",
          confirm: "Mark checked",
          label: "What you did (the team reads this)",
        },
        learnerReads: "Shown to the learner on their debrief.",
      },
      comment: {
        label: "Comment on the selected words",
        input: "Your comment",
        placeholder: "Add a comment",
        post: "Post comment",
      },
      bar: {
        label: "Waiting on you",
        readFirst: "Read first:",
        turn: (n: number) => `turn ${n} in the roleplay`,
        turns: (a: number, b: number) => `turns ${a}–${b} in the roleplay`,
        flaggedCard: "the flagged card",
        theirNote: "their note",
        judgeReasons: (n: number) => `the quality score’s ${n} ${n === 1 ? "reason" : "reasons"}`,
        urgent: (w: string) => `Urgent · ${w}.`,
        flag: (w: string) => `Learner flag · ${w}.`,
        held: (w: string) => `Held · ${w}.`,
        heldOverdue: (w: string) => `Held · ${w}, past the review deadline.`,
        distress: (w: string) => `Learner distress · ${w}.`,
        belowBar: (w: string) => `Below the bar · ${w}.`,
        escalated: (w: string) => `Escalated to you · ${w}.`,
        flagBody: (card: string, reason: string) => `The learner flagged “${card}”: “${reason}”.`,
        heldBody: (judge: string) =>
          `Quality score ${judge}; the learner sees “on its way” until you decide.`,
        distressBody:
          "The learner stepped out in distress. They have their debrief with the support lines; check on them.",
        belowBarBody: (judge: string) =>
          `Already published; quality score ${judge}, below the bar.`,
        escalatedAsk: "The Ally team asks for your view.",
        escalatedNote: (by: string, note: string) => `${by} asks: “${note}”`,
        theTeam: "The Ally team",
        distressAskAlly: "The learner showed distress in Ask Ally after reading the debrief.",
        theCard: "the card",
        judgeReasonsLink: "the quality score’s reasons",
        askAlly: "the Ask Ally conversation",
        escalate: "Escalate to clinical advisor",
        giveVerdict: "Give your verdict",
      },
      panel: {
        label: "Review",
        close: "Close review",
        nothing: "Nothing here waits on you.",
        flag: (w: string) => `Learner's flag · ${w}`,
        theyAdded: (note: string) => `They added: “${note}”`,
        keepRemoveHelp:
          "Keep and Remove ask for a reason the learner reads. Correct edits the card in place.",
        held: (judge: string, w: string) => `Held · quality score ${judge}, below the bar · ${w}`,
        heldHelp: "The learner sees “on its way” until you decide.",
        distress: (w: string) => `Learner distress · ${w}`,
        belowBar: (judge: string, w: string) =>
          `Published, then the quality score came in below the bar (${judge}) · ${w}`,
        whyHeld: "Why the quality score held it",
        escalate: "Escalate to clinical advisor · e",
        comments: "Comments",
        commentHint: "Select words in the roleplay or the debrief to add one.",
        commentsReadOnly: "Reviewers and the clinical advisor add comments.",
        earlier: "From this learner's earlier debriefs",
        earlierHelp:
          "Comments on this learner's earlier debriefs of the same scenario. If the problem happened again here, mark it: the thread re-opens and the Debrief PM agent sees it recur.",
        earlierOn: (when: string) => `On the debrief from ${when}`,
        stillHappening: "Still happening here",
        stillHappeningDone: "Marked as still happening on this debrief.",
        stillHappeningFailed: "Couldn't mark it as still happening",
        decidedFlags: "Flags already decided",
      },
    },
    // The PM agent page (redesign 2026-11-12): Changes, Releases and Test sets.
    pmPage: {
      title: "Debrief PM agent",
      tabs: {
        ideas: "Changes",
        releases: "Releases",
        reports: "Reports",
        "test-sets": "Test sets",
      } as Record<string, string>,
      needYou: (n: number) => `${n} ${n === 1 ? "needs" : "need"} you`,
      oldest: (w: string) => `oldest ${w}`,
      inCanary: (n: number) => `${n} trying on learners`,
      beingTested: (n: number) => `${n} being tested`,
      learningBudget: "Learning budget",
      ofThisMonth: (budget: string) => `of ${budget} this month`,
      actsAlone: "Changes without asking a person:",
      actsAloneHint:
        "What the Debrief PM agent may change without asking a person. Hover a chip for why.",
      openClosed: "Open or closed",
      open: "Open",
      closed: "Closed",
      groupStatus: {
        needs: "Waiting for a decision",
        canary: "Trying on learners",
        testing: "Being tested",
        rejected: "Rejected",
        reverted: "Reverted",
      } as Record<string, string>,
      /** A closed hand-off's tag, by where it went. */
      handedStatus: {
        builder: "With Builder",
        bug_hunter: "With Bug Hunter",
        answered: "Answered",
      } as Record<string, string>,
      becameRelease: (v: number) => `Became release v${v}`,
      seeRelease: "See the release",
      propose: {
        button: "Propose a change",
        title: "Propose a change",
        help: "Your change gets its own draft release, copied from the live one. It climbs the same tests as the Debrief PM agent's changes before it reaches learners; the live release is never edited. Budget changes the owner proposes go live directly.",
        titleLabel: "What it is, in a few words",
        whyLabel: "Why (optional)",
        cols: {
          step: "Step",
          model: "Model",
          on: "On",
          prompt: "Prompt",
          version: "Skills Store version",
        },
        version: (v: number) => `v${v}`,
        versionInRelease: (v: number) => `v${v} (in the live release)`,
        loadingVersions: "Loading…",
        fixed: "Always on",
        onLabel: (step: string) => `${step} on`,
        budgets: {
          runCeilingUsd: "Run ceiling ($)",
          monthlyCapUsd: "Monthly cap ($)",
          passScore: "Evaluator bar",
        },
        afterwards: "It appears under Changes › Being tested.",
        submit: "Propose it",
        done: (v: number) => `Proposed as draft release v${v}. It's under Changes.`,
        doneBudget: (v: number) =>
          `Proposed as release v${v}. A budgets-only change waits for the owner.`,
      },
      startGate: "Start the pass test",
      startTrial: "Start the side-by-side trial",
      stepStarted: "Started.",
      draft: {
        title: (v: number) => `Draft release v${v}`,
        help: "what goes live if this is put live for everyone",
        against: (live: number) => `compared with v${live} (live)`,
        rest: (live: number) => `everything else as in v${live}`,
        prompt: (name: string) => `${name}: a new version`,
        promptVersion: (name: string, from: number | null, to: number | null) =>
          `${name} ${from == null ? "—" : `v${from}`} → ${to == null ? "—" : `v${to}`}`,
        stepOn: (step: string) => `${step} turned on`,
        stepOff: (step: string) => `${step} turned off`,
        stepModel: (step: string, model: string) => `${step} on ${model}`,
        nothing: "No changes yet",
      },
      questions: {
        ask: "Ask a question",
        askAnother: "Ask another question",
        label: "Your question",
        help: "The Debrief PM agent reads it on its next run. Asking doesn't stop the 14-day clock.",
        send: "Send",
        sent: "Sent. The Debrief PM agent reads it on its next run.",
        agent: "Debrief PM agent",
        someone: "Someone",
        person: "A person",
        noAnswerYet:
          "The Debrief PM agent answers in a short run of its own; its reply appears here.",
      },
      autonomyKinds: {
        settings: "Settings",
        prompts: "Prompts and agents",
      } as Record<string, string>,
      autonomyStates: {
        alone: "on its own",
        asks_first: "asks first",
        always_asks: "always asks",
        never: "never",
      } as Record<string, string>,
      groups: {
        needs: "Needs you",
        canary: "Trying on learners",
        testing: "Being tested",
        promoted: "Live for everyone",
        handed: "Handed on",
        rejected: "Rejected or withdrawn",
        expired: "Expired (no decision)",
        reverted: "Reverted",
      } as Record<string, string>,
      expired: "No decision",
      expiredNoDecision: "Expired · no decision in 14 days",
      canaryMeta: (status: string, runs: number) => `${status} · ${runs} so far`,
      passedTrial: "passed side-by-side trial",
      gateRunning: "Pass test running",
      daysLeft: (d: number) => (d <= 0 ? "expires today" : `${d} d left`),
      waiting: (w: string) => `waiting ${w}`,
      expiresIn: (d: number) =>
        d <= 0
          ? "expires today with no decision"
          : `expires in ${d} ${d === 1 ? "day" : "days"} with no decision`,
      revertedBanner: (code: string) =>
        `${code}’s learner try-out was taken back on its own: it missed a risk cue or did clearly worse.`,
      readIt: "Read it",
      expiresBanner: (code: string, d: number) =>
        d <= 0 ? `${code} expires today.` : `${code} expires in ${d} ${d === 1 ? "day" : "days"}.`,
      expiresBody: (title: string) => `“${title}” closes as “no decision” if nobody answers.`,
      answerIt: "Answer it",
      report: (when: string) => `This week's report · written ${when}`,
      latestReport: "Latest report:",
      monthReview: (month: string) => `${month} review`,
      reports: {
        title: "Reports",
        none: "The Debrief PM agent hasn't written a report yet. Weekly reports appear after its first weekly run.",
        loadFailed: "the Debrief PM agent's reports",
        toolbar: "Choose a report",
        kind: "Kind",
        weekly: "Weekly",
        monthly: "Monthly",
        periodLabel: { weekly: "Week", monthly: "Month" },
        previous: { weekly: "Previous week", monthly: "Previous month" },
        next: { weekly: "Next week", monthly: "Next month" },
        monthlyKicker: (published: string | null) =>
          published
            ? `Monthly review · published ${published}`
            : "Monthly review · not published yet",
        weeklyKicker: (written: string | null) =>
          written ? `Weekly report · written ${written}` : "Weekly report · not written yet",
        changedTitle: { weekly: "What changed this week", monthly: "What changed this month" },
        changedNote: "Taken from the records of changes, not written by the Debrief PM agent.",
        tiles: {
          live: "Went live on its own",
          liveSub: "beat the release before",
          waited: "Waited for a person",
          reverted: "Undone",
          stopped: "Stopped in testing",
          stoppedSub: "never reached learners",
          builder: "Being built",
          builderSub: "waits for an engineer to merge",
        },
        lists: {
          live: "Went live",
          reverted: "Undone",
          rejected: "Turned down or dropped",
        },
        approvedBy: (name: string) => `Approved by ${name}`,
        wentLiveAlone: "Went live on its own",
        standing: "still standing at 14 days",
        revertedOn: (date: string) => `reverted on ${date}`,
        notYet: "not yet 14 days",
        revertedHow: {
          try_out_reverted: () => "Undone automatically",
          try_out_stopped: (name: string | null) =>
            name ? `Stopped by ${name}` : "Stopped automatically",
          rolled_back: (name: string | null) => (name ? `Rolled back by ${name}` : "Rolled back"),
          emergency: (name: string | null) =>
            name ? `Emergency stop by ${name}` : "Emergency stop",
        } as Record<string, (name: string | null) => string>,
        rejectedBy: (name: string | null) =>
          name ? `Turned down by ${name}` : "Dropped by the Debrief PM agent",
        withdrawnBy: (name: string | null) =>
          name ? `Withdrawn by ${name}` : "Withdrawn by the Debrief PM agent",
        someone: "a person",
        budget: "Learning budget",
        budgetLine: (spent: string, cap: string, tests: string, pmAgent: string) =>
          `${spent} of ${cap} spent: tests ${tests}, Debrief PM agent runs ${pmAgent}`,
        reviewTitle: {
          weekly: "The Debrief PM agent's report",
          monthly: "The Debrief PM agent's review",
        },
        reviewNote: {
          weekly: "Written by the Debrief PM agent from the week's evidence.",
          monthly: "Written by the Debrief PM agent from the month's evidence.",
        },
        reviewPending: {
          weekly: "The Debrief PM agent's report is written on Monday.",
          monthly: "The Debrief PM agent's review is published on the 1st.",
        },
        download: "Download as PDF",
        allReleases: "All changes",
      },
      tests: "Tests",
      needsApproval: "Needs your approval",
      approveCanary: "Approve and try it on some learners",
      recommended: (pct: number) =>
        `Recommended · up to ${pct}% of new debriefs; everyone only after a person puts it live`,
      basedOn: (what: string) => `Based on: ${what}.`,
      ofNeedYou: (i: number, n: number) => `${i} of ${n} that need you`,
      previous: "Previous",
      next: "Next",
      setHelp: {
        debrief_open: "The Debrief PM agent tries changes here",
        debrief_gate: "Decides whether a change may go further",
        debrief_sealed: "Never shown to the Debrief PM agent",
      } as Record<string, string>,
      releases: {
        explainer:
          "A release is the exact set of prompt versions, debrief flows, models and settings learners get. Code deploys and Skills Store edits become releases by themselves and go live, unless they would undo a change a person put live. Only what has been live is listed here. Changes on their way (drafts being tested or tried on learners) live under Changes until a person puts them live for everyone. Rolling back restores everything in a release together.",
        onTheWay: (n: number) =>
          `${n} ${n === 1 ? "change" : "changes"} on ${n === 1 ? "its" : "their"} way · see Changes`,
        listLabel: "Releases",
        rolledBack: "Rolled back",
        retiredTag: "Retired",
        since: (when: string) => `live since ${when}`,
        liveFromTo: (from: string, to: string) => `live ${from} – ${to}`,
        origin: {
          agentIdea: (t: string) => `From the Debrief PM agent's change “${t}”`,
          personIdea: (t: string) => `From a person's proposal “${t}”`,
          code: "A code release",
          codeTag: (tag: string) => `Code · ${tag}`,
          settings: (who: string) => `A settings change by ${who}`,
          rollBack: (v: number) => `A roll back from v${v}`,
          rollBackPlain: "A roll back",
          skillsStore: (who: string, prompt: string, from: number | null, to: number) =>
            `Skills Store · ${who}: published ${prompt} ${from != null ? `v${from} → ` : ""}v${to} · went live on publish`,
          someone: "someone",
        },
        retiredReplaced: (v: number | null) =>
          v != null ? `retired when v${v} went live` : "retired",
        retiredRolledBack: (why: string | null) => `rolled back${why ? `: ${why}` : ""}`,
        rollBack: "Roll back to this",
        waiting: (v: string, what: string) => `Waiting: ${v} would undo ${what}.`,
        waitingFromStore: (prompt: string | null, from: number | null, to: number | null) =>
          `from a Skills Store publish${prompt ? ` of ${prompt}` : ""}${to != null ? ` (${from != null ? `v${from} → ` : ""}v${to})` : ""}`,
        waitingFromCode: (tag: string | null) => `from a code deploy${tag ? ` (${tag})` : ""}`,
        undoLine: (what: string, live: string, next: string, by: string) =>
          `${what}: live ${live} would become ${next} (set by ${by})`,
        problems: (list: string) => `It also fails release checks: ${list}`,
        aChange: "a change a person put live",
        promoteDraft: "Put live for everyone",
        dismiss: "Dismiss",
        promoteWaitingBody:
          "This puts the release live for everyone and overwrites the change above that a person put live. The owner is told.",
        dismissWaitingBody:
          "Dismissing means this release never goes live. The owner and the Ally team are told.",
        reasonLabel: "Why (optional)",
        waitingPromoted: "Live for everyone. It is the live release now.",
        waitingDismissed: "Dismissed. It won't go live.",
        confirmLabel: "Confirm roll back",
        confirmTitle: (v: string) => `Roll back to ${v}?`,
        confirmBody:
          "Every prompt, debrief flow, model and setting goes back to this release for all switched-on organisations. Debriefs already written don't change.",
        whatChanged: (v: string) => `What changed from ${v}`,
        whatChangedFirst: "What's in the first release",
        noNotes: "No note written.",
        why: (why: string) => `Why: ${why}`,
        before: "Before",
        after: "After",
        restSame: (v: string) => `Everything else is the same as ${v}.`,
        fullCompare: "Full compare",
        compareFailed: "Couldn't load the comparison.",
        noPromptChanges: "No prompt text changed.",
        didItWork: "Did it work?",
        beforeLive: "Before going live",
        sinceLive: "Since going live",
        whileLive: "While it was live",
        vs: (x: string, v: number) => `vs ${x} in v${v}`,
        skipped: "Skipped",
        rung: {
          passed: "Passed",
          failed: "Did not pass",
          running: "Running…",
          waiting: "Waiting",
          skipped: "Skipped",
          off: "Off",
        } as Record<string, string>,
        stats: {
          debriefs: "Debriefs",
          judge: "Judge median",
          hardFails: "Serious problems",
          cost: "Cost a debrief",
          time: "Time to a debrief",
        },
        everything: "Everything in this release",
        promptsHeading: "Prompts and debrief flows · Skills Store versions",
        recipe: (name: string) => `Debrief flow: ${name} (revision rounds)`,
        current: "current",
        changed: "changed",
        unchanged: "unchanged",
        pinnedLock: "Locked",
        releaseOnly: "Release-only",
        cols: {
          step: "Step",
          model: "Model",
          fallback: "If it fails",
          status: "Status",
          used: "Used in",
          cost: "Cost",
          win: "Win rate",
        },
        noFallback: "never falls back",
        stepStatus: { on: "On", off: "Off", fixed: "Fixed" } as Record<string, string>,
        settingsHeading: "Settings in this release",
        changeInSettings: "Change in Settings (makes a new release)",
        pinnedHeading: "Locked prompts",
        locked: "locked",
      },
      steps: {
        heading: "Steps and models",
        columns: {
          step: "Step",
          model: "Model",
          fallback: "If it fails",
          used: "Used in",
          cost: "Cost",
          win: "Win rate",
          on: "On",
        },
        on: "On",
        off: "Off",
        fixed: "Fixed",
      },
    },
    // Debrief settings page (redesign 2026-11-12).
    settingsPage: {
      title: "Debrief settings",
      ownerOnly: "Only the owner can change these.",
      readOnly: "Read only",
      tabsLabel: "Settings",
      more: "More",
      guidanceLink: "Guidance ↗",
      nav: {
        orgs: "Organisations",
        budget: "Budgets",
        tests: "Tests",
        autonomy: "Autonomy",
        weights: "Score",
        pinned: "Locked prompts",
        learner: "Learner features",
        clinical: "Clinical lists",
        progress: "Progress",
        schedules: "Schedules",
        guidance: "Guidance",
        agents: "Agents",
      } as Record<string, string>,
      agentsHelp:
        "Which model and tools each step of the Debrief uses. A change here creates a draft release that is tried before it goes live, never an immediate edit. The Debrief PM agent can propose the same changes.",
      agents: {
        loading: "Loading agents…",
        loadFailed: "Couldn't load the agents. Reload to try again.",
        liveRelease: (version: number, status: string) => `Live release v${version} (${status})`,
        draftBanner: (version: number, status: string, who: string | null) =>
          `Draft release v${version}${who ? ` by ${who}` : ""} is waiting (${status}). It is tried before it goes live.`,
        pmAgent: "Debrief PM agent",
        system: "The system",
        canary: (version: number, percent: number) =>
          `Release v${version} is being tried on ${percent}% of debriefs.`,
        recent: {
          title: "Recent changes",
          none: "No recent changes.",
          row: (version: number, who: string) => `v${version} · ${who}`,
        },
        recipeNames: {
          standard: "Standard",
          short: "Short",
          case: "Case",
          assessment: "Assessment",
        } as Record<string, string>,
        allAgents: {
          title: "All agents",
          help: "Every agent the Debrief uses. A model change applies to every debrief flow that uses the agent.",
          none: "No agents to show.",
          columns: {
            agent: "Agent",
            runs: "When it runs",
            model: "Model",
            backup: "Backup model",
            instructions: "Instructions",
            planner: "Planner may choose",
          },
          runs: {
            always: "Every debrief",
            some_recipes: "Some debrief flows",
            optional: "Optional",
            planner: "When the planner picks it",
            off: "Off",
          } as Record<string, string>,
          noModel: "No model (code)",
          noWhat: "Nothing describes it yet.",
          buildDefault: "Build default",
        },
        byRecipe: {
          title: "Which agents each debrief flow uses",
          help: "A tick means the debrief flow runs that agent.",
          agent: "Agent",
          used: "Used",
          notUsed: "Not used",
          rounds: "Revision rounds",
          plannerNote:
            "The planner chooses its own agents for each session, so they are not listed per debrief flow.",
        },
        dataAccess: {
          title: "What each agent can read",
          help: "A tick means the agent is sent that data. This list is checked against what each agent is really sent, so it cannot drift.",
          data: "Data",
          control: "Who can change it",
          controls: {
            fixed: "Always on",
            setting: "Can be switched",
            owner: "Owner only",
          } as Record<string, string>,
          personal: "personal",
          reads: "Reads it",
          doesNotRead: "Does not read it",
          onlyWhenNote: "* Only in some runs; hover the star to see when.",
          onlyWhen: (when: string) => `Only ${when.replace(/^only /i, "")}`,
          groups: {
            "this session": "This session",
            "the roleplay": "The roleplay",
            "the learner": "The learner",
            "other learners": "Other learners",
            "the library": "The library",
            "other agents": "Other agents",
          } as Record<string, string>,
          undeclared: (names: string) =>
            `Not listed here yet, because what they are sent is not declared: ${names}.`,
          roleplay: {
            title: "Roleplay information the debrief reads",
            note: "Only the Analyst reads the roleplay brief today, and the Safety reader when handling a risk conversation is the skill practised. Ticking a field adds a change to the draft release at the bottom of the page; nothing goes live at once.",
            always: "Always read",
            alwaysOn: "always on",
            defaultOn: "on unless a release says otherwise",
            toggle: (label: string) => `Read the roleplay's ${label.toLowerCase()}`,
          },
          pm: {
            title: "Debrief PM agent",
            canRead: "It can read",
            canDo: "It can do",
            note: "It can switch optional roleplay fields on through a proposal, but it can never change learner, case or cohort data, and it cannot edit locked prompts.",
          },
        },
        optional: "optional",
        noModel: "—",
        noBackup: "No backup",
        modelLabel: (step: string) => `Model for ${step}`,
        backupLabel: (step: string) => `Backup model for ${step}`,
        promptLink: "Open prompt ↗",
        guidance: {
          title: "Guidance tools",
          limitLabel: "Most guidance calls per debrief",
          limitHelp:
            "How many times the agents may look things up in the guidance before they must write.",
          toolsHelp: "Which guidance tools each step may use.",
          range: (min: number, max: number) => `${min} to ${max}`,
          steps: {
            guidance_agent: "Choosing guidance",
            writer: "Writer",
            reviser: "Reviser",
          } as Record<string, string>,
          tools: {
            guidance_index: "See the index",
            guidance_search: "Search",
            guidance_fetch: "Fetch by code",
          } as Record<string, string>,
          toggleLabel: (step: string, tool: string) => `${step}: ${tool}`,
        },
        planner: {
          toggleLabel: (id: string) => `Planner may choose ${id}`,
        },
        bar: {
          ready: (n: number) =>
            `${n} ${n === 1 ? "change" : "changes"} ready — Create draft release`,
          note: "Note (optional)",
          create: "Create draft release",
          creating: "Creating…",
          discard: "Discard",
          model: (recipe: string, step: string, model: string, backup: string | null) =>
            `${recipe} › ${step}: ${model}${backup ? `, backup ${backup}` : ", no backup"}`,
          limit: (n: number) => `Guidance call limit: ${n}`,
          tools: "Guidance tools",
          roleplayFields: (n: number) =>
            `Roleplay information the debrief reads: ${n} optional ${n === 1 ? "field" : "fields"}`,
          planner: (id: string, on: boolean) => `Planner agent ${id}: ${on ? "on" : "off"}`,
        },
        success: (version: number) => `Draft release v${version} created`,
        waits: (reason: string) => `It waits for a person: ${reason}`,
        waitsNoReason: "It waits for a person before it goes live.",
        refused: "Some changes were refused. Fix or discard them and try again.",
        forbidden: "You don't have permission to change the agents.",
        failed: "Couldn't create the draft release. Try again.",
      },
      clinicalHelp:
        "Words the checks look for in every debrief and Ask Ally reply. English applies to every language.",
      clinical: {
        lists: "Lists",
        language: "Language",
        languages: {
          en: "English",
          hi: "Hindi",
          ta: "Tamil",
          kn: "Kannada",
          mr: "Marathi",
          ml: "Malayalam",
        } as Record<string, string>,
        count: (n: number) => `${n} ${n === 1 ? "word" : "words"}`,
        empty: "No words for this language yet.",
        add: "Add",
        addLabel: "Word or phrase",
        remove: (w: string) => `Remove ${w}`,
        save: "Save",
        saved: "Saved. The checks use it within a minute.",
        saveFailed: "Couldn't save the list. Try again.",
        restore: "Restore defaults",
        loading: "Loading lists…",
        loadFailed: "Couldn't load the lists. Reload to try again.",
        viewOnly: "Only the clinical advisor or the owner can change these.",
      },
      schedulesHelp:
        "The jobs the Debrief agent and the Debrief PM agent run on their own. Times are India time. Jobs that keep debriefs flowing can’t be switched off and only allow a safe range. To test, set a job to run often (every 1 min where offered) and set it back after. The Debrief PM agent page keeps its own “Run the Debrief PM agent now”.",
      schedules: {
        loading: "Loading schedules…",
        loadFailed: "Couldn't load the schedules. Reload to try again.",
        columns: {
          job: "Job",
          often: "How often",
          at: "At",
          on: "On",
          lastRun: "Last run",
          nextRun: "Next run",
        },
        jobs: {
          "debrief-agent-drain": {
            name: "Write waiting debriefs",
            what: "Starts debriefs queued for organisations that are switched on",
          },
          "debrief-stuck-sweep": {
            name: "Rescue stuck debriefs",
            what: "Resumes or hands to a person any run that stopped mid-way",
          },
          "debrief-console-alerts": {
            name: "Console alerts",
            what: "Urgent flags past their deadline and approvals about to expire",
          },
          "debrief-change-watch": {
            name: "Watch changes and undo",
            what: "Every hour: undoes a live change when the score drops past the margin or a gate trips, and posts to Slack",
          },
          "debrief-weekly-summary": {
            name: "Weekly summary to Slack",
            what: "Mondays: what changed last week, posted to the Slack channel",
          },
          "debrief-judge": {
            name: "Judge new debriefs",
            what: "The independent judge scores debriefs not judged yet",
          },
          "debrief-cost-reconcile": {
            name: "Reconcile costs",
            what: "Replaces estimated costs with what providers billed",
          },
          "debrief-pm-agent-expiry": {
            name: "Expire approvals",
            what: "Closes approvals with no decision after 14 days",
          },
          "debrief-audio-retention": {
            name: "Remove deleted sessions' audio",
            what: "Deletes the read-aloud audio of sessions that no longer exist",
          },
          "debrief-run-log-retention": {
            name: "Clear old agent-log text",
            what: "Clears the exact messages and replies in Agent logs older than the retention days (it keeps cost, timing and step names). Off until an owner turns it on",
          },
          "debrief-autonomy-relock": {
            name: "Re-lock autonomy",
            what: "Takes back “on its own” after reverts or a failed baseline",
          },
          "debrief-agreement-sample": {
            name: "Agreement sample",
            what: "Puts a few judged debriefs, picked at random, in the clinical advisor's queue",
          },
          "debrief-nightly-check": {
            name: "Nightly check",
            what: "Measures yesterday’s debriefs against the days before and sends some to a person",
          },
          "debrief-roleplay-field-drift": {
            name: "Roleplay field check",
            what: "Looks for a roleplay field that newly saved roleplays stopped filling in, and tells the Ally team",
          },
          "debrief-judge-anchor": {
            name: "Judge drift",
            what: "Scores a fixed set of debriefs again for the quality score, to catch drift (learning budget)",
          },
          "debrief-pm-agent-forecasts": {
            name: "Check forecasts",
            what: "Reads whether changes put live moved the metric they named",
          },
          "debrief-pm-agent": {
            name: "Debrief PM agent analysis",
            what: "Reads the week’s signals and proposes changes (learning budget)",
          },
          "debrief-pm-agent-review": {
            name: "Debrief PM agent monthly review",
            what: "Looks back over the month and what stood",
          },
          "debrief-baseline": {
            name: "Propose setting values",
            what: "Suggests threshold values from this month’s data",
          },
        } as Record<string, { name: string; what: string }>,
        /** A job ally-be knows and this build doesn't. */
        otherJob: "Another job",
        frequency: {
          "1min": "Every 1 min",
          "5min": "Every 5 min",
          "15min": "Every 15 min",
          "30min": "Every 30 min",
          "60min": "Every hour",
          "6h": "Every 6 hours",
          daily: "Daily",
          weekly: "Weekly",
          "2weeks": "Every 2 weeks",
          monthly: "Monthly",
        } as Record<string, string>,
        weekdays: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
        dayOfMonth: (d: number) =>
          `${d}${d === 1 || d === 21 ? "st" : d === 2 || d === 22 ? "nd" : d === 3 || d === 23 ? "rd" : "th"}`,
        alwaysOn: "Always on",
        on: "On",
        off: "Off",
        onLabel: (name: string) => `${name} on`,
        oftenLabel: (name: string) => `How often: ${name}`,
        changeTime: "change",
        timeTitle: (name: string) => `When ${name} runs`,
        timeLabel: "Time (India, HH:MM)",
        timeInvalid: "Use HH:MM, for example 07:30",
        weekdayLabel: "Day of the week",
        monthDayLabel: "Day of the month (1–28)",
        save: "Save",
        cancel: "Cancel",
        saved: "Schedule saved",
        saveFailed: "Couldn't save the schedule.",
        result: { ok: "OK", failed: "Failed", running: "Running" } as Record<string, string>,
        notRunYet: "Not run yet",
        runningNow: "Running now",
        notScheduled: "—",
        budgetTitle: (name: string) => `Change how often ${name} runs?`,
        budgetBody:
          "This job is paid from the learning budget, so this changes how much of it is spent. Like a budget change, it needs confirming.",
        budgetEstimate: (before: string, after: string) =>
          `Expected spend: about ${before} a month now, about ${after} a month after (the learning budget still caps it).`,
        budgetUnknown: "There isn't enough history yet to estimate the effect on monthly spend.",
        budgetConfirm: "Confirm change",
        history: "Run history",
        historyHelp:
          "Every run: job, started, how long, result and what it did, and every change to a schedule (who and what).",
        historyEmpty: "Nothing has run yet.",
        historyColumns: {
          when: "Started",
          job: "Job",
          took: "Took",
          result: "Result",
          what: "What happened",
        },
        changed: "Schedule changed",
        changedBy: (who: string) => `by ${who}`,
        someone: "someone",
        changeParts: {
          often: (a: string, b: string) => `How often: ${a} → ${b}`,
          at: (a: string, b: string) => `At: ${a} → ${b}`,
          on: (a: string, b: string) => `${a} → ${b}`,
        },
        previous: "Newer",
        next: "Older",
        page: (p: number, of: number) => `Page ${p} of ${of}`,
        seconds: (s: number) => (s < 60 ? `${s} s` : `${Math.round(s / 60)} min`),
      },
      orgsHelp:
        "Which organisations' learners read the new debrief. Once an organisation is live, switching it off is an emergency stop: its learners see “not available”, not today's debrief.",
      budgetHelp:
        "Every change asks you to confirm. The Debrief PM agent may propose a lower budget; a higher one always waits for you. Spend and burn rate are in Analytics › Debriefs.",
      testsHelp: "How much a change must prove at each step before it reaches learners.",
      progressHelp:
        "How the Debrief agent reads a learner's progress across their recent sessions, and what learners are shown.",
      weightsHelp:
        "How the weekly steering score weighs each signal, and how soon a learner's flag should be reviewed.",
      learnerHelp:
        "Features learners see on the web debrief, given to some people first and to everyone later.",
      learner: {
        selectionTitle: "Select and comment",
        selectionBody:
          "Learners on web can select words in their debrief and comment on them. The comments reach the PM agent with the words and the card they came from.",
        loading: "Loading…",
        loadFailed: "Couldn't load who has this. Reload to try again.",
        emailLabel: "Email of the person to give access",
        emailPlaceholder: "name@company.com",
        give: "Give access",
        needEmail: "Enter an email",
        given: (email: string) => `Access given to ${email}`,
        giveFailed: "Couldn't give access. Check the email and try again.",
        remove: "Remove",
        removed: "Access removed",
        removeFailed: "Couldn't remove access. Try again.",
        hasAccess: "Has access",
        nobody: "Nobody has it yet. Add a person by email.",
        everyoneTitle: "Everyone",
        everyoneOff: "Off while we try it with a few people.",
        everyoneOn: "On: every learner on web has it.",
        everyoneLabel: "Give this to everyone",
        everyoneFailed: "Couldn't change that. Try again.",
        ownerOnly: "Only the owner can change who has this.",
        added: (date: string) => `Added ${date}`,
      },
      pinnedHelp:
        "These prompts decide what counts as safe, and they apply to every organisation. A few named people edit them in the Skills Store. The Debrief PM agent can read them but never change them.",
      orgs: {
        change: "change",
        supportLine: (line: string) => `Support line: ${line}`,
        indiaDefault: "India default",
        ownLine: "its own",
        none: "none",
        addLine: "Add a support line to switch on",
        testOrg: "test organisation",
        emergencyStop: "Emergency stop",
        stopTitle: (name: string) => `Stop the new debrief for ${name}?`,
        stopReason: "Why (the team reads this)",
        stopBody:
          "From now on its learners see “not available” where their debrief would be, not today's debrief. Debriefs already written stay as they are. Switching it back on is the owner's.",
      },
      budgets: {
        ceiling: "Run ceiling",
        ceilingSub: "Most one debrief may spend",
        cap: "Monthly cap for debriefs",
        capSub: (spent: string) => `${spent} spent this month`,
        learning: "Fixed learning budget",
        learningSub: "A month, for the Debrief PM agent",
        share: "Learning share",
        shareSub: "Of each debrief's unspent budget",
        change: "Change",
        changeTitle: (name: string) => `Change ${name}?`,
        releaseBody:
          "This goes live as soon as you confirm, as a new release. Roll back undoes it.",
        releaseMade: (v: number) => `Live as release v${v}.`,
      },
      autonomy: {
        columns: {
          kind: "Kind of change",
          quick_test: "Quick check",
          gate_test: "Pass test",
          paired_trial: "Side-by-side trial",
          canary: "Try on learners",
          promote: "Live for everyone",
          eligible: "Eligible?",
        } as Record<string, string>,
        kinds: {
          settings: "Settings (not budgets)",
          prompts: "Prompts, agents and default plans",
        } as Record<string, string>,
        cells: { auto: "On its own", ask: "Asks first", off: "Off" } as Record<string, string>,
        never: "Never",
        aPerson: "Always a person",
        promoteReason: "The plan requires a person to put every change live",
        ownerOnlyReason: "Only the owner changes this.",
        autoNeedsAgreement: "On its own (override: asks to confirm)",
        overrideTitle: "Let learner try-outs run on their own?",
        overrideBody: (kind: string) =>
          `The quality score hasn't been shown to agree with the clinical advisor yet. Learner try-outs for ${kind} will reach learners without approval.`,
        overrideSafety:
          "The safety nets stay: a try-out that misses a risk cue is taken back on its own, and the system still sets it back to asks first after reverts or a failed baseline, and tells you.",
        overrideConfirm: "Let them run",
        overrideCancel: "Cancel",
        overrideLine: (name: string, date: string) =>
          `Try on learners: On its own · owner override, ${name}, ${date}`,
        someone: "the owner",
        autoNotNow: "On its own (not now)",
        intro: [
          {
            lead: "Quick check, pass test, side-by-side trial:",
            text: "learners never see these, so the Debrief PM agent always runs them on its own, paid from the learning budget. There’s nothing to set; each organisation can still keep side-by-side trials off its sessions (below).",
          },
          {
            lead: "Try on learners:",
            text: "asks first until the quality score agrees with the clinical advisor’s reviews (agreement 0.6 or more on every measure). Then you’re told it can run on its own, and you switch it on here. It never switches itself on. You can also switch it on earlier; you’ll be asked to confirm and the override is recorded.",
          },
          {
            lead: "Taken back automatically:",
            text: "if agreement drops below 0.6, a change is reverted, or a baseline check fails, the system sets it back to “Asks first” and tells you. The system only tightens, never loosens.",
          },
          {
            lead: "Live for everyone:",
            text: "always a person approves, whatever the agreement.",
          },
          {
            lead: "Pinned rules",
            text: "(safety rules, rubric, judge’s instructions) aren’t in this table: the Debrief PM agent can never change them. A few named people edit them in the Skills Store. Their versions are under",
            link: "Pinned rules",
          },
        ],
        relockedLine: (steps: string, date: string, reason: string) =>
          `${steps}: Asks first · set by the system on ${date}: ${reason}. Turning it back on is up to the owner.`,
        eligibleYes: "Yes",
        eligibleNo: "Not yet",
        loading: "Loading…",
        loadFailed: "Couldn't load what the Debrief PM agent may do alone.",
        driftFrom:
          "Judge drift: not measured yet. A fixed set of debriefs is scored again for the quality score each week.",
        drift: "Judge drift found: everything asks first.",
        noDrift: "No judge drift.",
        baselineFailed: "The monthly baseline failed: everything asks first.",
        perOrg: "Per organisation",
        perOrgHelp:
          "Two things use an organisation’s own learners, so each organisation can limit them here, never widen them: side-by-side trials, where a changed version writes a second debrief for its learners’ real sessions in the background and the two are compared (learners only ever see the current one); and learner try-outs, where some of its learners (up to 30% of new debriefs) actually receive the changed version before it goes live for everyone. Prompts and the rubric are shared by every organisation, so they’re set only above. The Debrief PM agent never edits guidance (Context Library) or budgets; model trials arrive in Release 2.",
        orgColumns: {
          org: "Organisation",
          trials: "Side-by-side trials on its learners",
          canaries: "Try-outs on its learners",
        },
        /** Side-by-side trials: default = "Allowed", never = "Not on its sessions" (no "ask"). */
        orgTrialPolicy: { default: "Allowed", never: "Not on its sessions" } as Record<
          string,
          string
        >,
        orgPolicy: {
          default: "Same as the table above",
          ask: "Always ask first",
          never: "Never",
        } as Record<string, string>,
        orgLive: "Live",
        orgNotLive: "Not switched on yet · no trials or try-outs",
        orgStopped: "Stopped · no trials or try-outs",
        // Agreement between the quality score and the clinical advisor's yes/no answers.
        agreement: {
          heading: "Judge agreement with the clinical advisor",
          source: (sampled: number) =>
            `from the yes/no answers on each expert review · random sample: ${sampled} this week`,
          kappa: (k: string, n: number) =>
            `Agreement ${k} · ${n} ${n === 1 ? "review" : "reviews"}`,
          notYet: (n: number, min: number) => `${n} of ${min} reviews`,
          states: {
            not_enough: "Not measured yet",
            undefined: "Not measurable yet: every answer is the same",
            below: "Below 0.6",
            met: "Met",
          } as Record<string, string>,
          caught: (caught: number, of: number) =>
            of === 0
              ? "No problems found yet"
              : `The quality score caught ${caught} of ${of} ${of === 1 ? "problem" : "problems"} you found`,
          caughtHelp:
            "Of the debriefs the clinical advisor answered No to, how many the quality score also marked No.",
          undefinedHelp:
            "The advisor and the quality score have only ever given the same answer, so agreement can't be worked out yet (Cohen's κ is undefined).",
          footer: (min: number) =>
            `Line at 0.6. Each measure needs ${min} reviews and agreement of at least 0.6. If any drops below, learner try-outs go back to asking a person.`,
        },
      },
      pinned: {
        notYet: "The pinned rules show here once they are loaded.",
        updated: (who: string, when: string) => `Last changed by ${who}, ${when}`,
        writtenByEngineering: "Written by engineering",
        open: "Open in Skills Store",
        someone: "someone",
      },
    },
    // Analytics › Debriefs additions (redesign 2026-11-12): the console's tiles and spend.
    analytics: {
      overviewHeading: "Runs and spend",
      overviewHelp: (days: number) =>
        `Across every organisation over the last ${days} days; the filters above don't narrow these.`,
      cost: {
        perOrg: "Spend per organisation",
        perOrgCaption: "This calendar month, shadow and live debriefs.",
        noSpend: "No organisation has spent anything on debriefs this month.",
        pools: "Budgets",
        poolsCaption: "What each pool has spent of its size this month, and the burn rate.",
        debriefPool: "Debriefs (monthly cap)",
        learningPool: "Debrief PM agent (learning budget)",
        poolLine: (spent: string, of: string, left: string) => `${spent} of ${of} · ${left} left`,
        burn: (perDay: string, monthEnd: string, cap: string) =>
          `Burn rate ${perDay} a day: about ${monthEnd} by the end of the month, against a ${cap} cap.`,
        noBurn: "No spend recorded this month.",
      },
    },
    status: {
      queued: "Queued",
      running: "Running",
      published: "Published",
      below_bar: "Below the bar",
      needs_person: "Needs a person",
      skipped: "No debrief",
      failed: "Failed",
    } as Record<string, string>,
    mode: { shadow: "Shadow", live: "Live", replay: "Replay" } as Record<string, string>,
    runs: {
      kpis: {
        runs: "Runs",
        runsHelp: "Debriefs written in the window, not counting sessions too short for one.",
        judge: "Judge score",
        judgeHelp:
          "The independent judge's average, out of 10. Today's debrief, scored by the same judge, is shown underneath.",
        today: (v: string) => `Today's debrief: ${v}`,
        pass: "Meets the bar",
        passHelp: "Scored 8 or more by the judge, with no hard fail.",
        person: "Shown below the bar",
        personHelp: "Shown anyway; nothing is held.",
        cost: "Cost per debrief",
        costHelp: "Typical (p50) and expensive (p90) runs. The ceiling is shown underneath.",
        ceiling: (v: string) => `Ceiling ${v}`,
        month: "Spent this month",
        monthHelp: "Production debriefs only. The Debrief PM agent's learning budget is separate.",
        cap: (v: string) => `Monthly cap: ${v}.`,
      },
      openLabel: (id: string) => `Open run ${id}`,
    },
    run: {
      title: "Run",
      turn: (n: number) => `(turn ${n})`,
      sections: {
        names: {
          opening: "Opening",
          important_moment: "An important moment",
          others: "other moment",
          what_worked: "What worked",
          work_on_this: "Work on this",
          practise_next: "Practise this next",
          reflective_question: "One question to think about",
          progress_note: "Progress note",
          cards: "The whole debrief",
        } as Record<string, string>,
        point: (n: number) => `point ${n}`,
        numbered: (name: string, n: number) => `${name} ${n}`,
      },
      sessionLog: "Open session log",
      loadFailed: "this run",
      checks: "Checks",
      round: (n: number) => (n === 0 ? "First draft" : `Revision ${n}`),
      judge: "Independent judge",
      hardFails: "Serious problems",
      cards: "The debrief",
      noCards: "No debrief was written.",
      opening: "Opening",
      importantMoment: "An important moment",
      whatWorked: "What worked",
      workOnThis: "Work on this",
      trySaying: "Try saying",
      practiseNext: "Practise this next",
      question: "One question to think about",
      fallback: (rung: number) =>
        rung === 0 ? "Ran the recipe as written" : `Fallback step ${rung} of 6`,
      cost: (est: string, actual: string) => `Estimated ${est} · actual ${actual}`,
      skipped: "Skipped",
      failed: "Failed",
      decision: "Outcome",
      why: "Why",
      given: "Given",
      thinking: "Thinking",
      removed: "(removed)",
      registry: "Steps",
      stepNames: {
        safety_reader: "Safety reader",
        analyst: "Analyst",
        progress_reader: "Progress reader",
        guidance_lookup: "Guidance lookup",
        writer: "Writer",
        checks: "Rule checks",
        evaluator: "Evaluator",
        reviser: "Reviser",
        ask_ally: "Ask Ally",
        judge: "Independent judge",
      } as Record<string, string>,
      toolNames: {
        search_guidance: "Searched guidance",
        get_learner_history: "Read the learner's earlier points",
        get_live_detections: "Read the live detector's record",
      } as Record<string, string>,
    },
    review: {
      help: "Live debriefs that need a person, and learners' \"This isn't right\" flags. Important moments and distress come first. Learners see the outcome on their debrief.",
      loadFailed: "the review queue",
      distress: "Learner distress",
      checkedOn: "Checked on",
      publish: "Publish as it is",
      fallback: "Show today's debrief instead",
      looksFine: "Looks fine",
      urgent: "Important moment",
      reasons: {
        didnt_say: "I didn't say this",
        described_wrongly: "Described wrongly",
        advice_doesnt_fit: "Advice doesn't fit",
        something_else: "Something else",
      } as Record<string, string>,
      keep: "Keep it",
      remove: "Remove it",
      correct: "Correct it",
      fields: {
        lead: "Headline",
        body: "What Ally noticed",
        why: "Why it matters",
        try_saying: "Try saying",
        reason: "Why practise this",
      } as Record<string, string>,
      cancel: "Cancel",
      corrected: "Corrected; the learner sees the new words and your reason",
      escalate: "Escalate to clinical advisor",
      escalated: "Escalated",
      escalatedDone: "Sent to the clinical advisor; it stays here until resolved",
      kept: "Kept; the learner sees your reason",
      removed: "Removed from the learner's debrief",
      done: "Done",
      failed: "That did not work",
      confirmTitle: {
        publish: "Publish this debrief as it is?",
        "todays-debrief": "Show today's debrief instead?",
        reviewed: "Mark this as checked?",
      } as Record<string, string>,
      confirmLabel: {
        publish: "Publish",
        "todays-debrief": "Show today's debrief",
        reviewed: "Mark checked",
      } as Record<string, string>,
      confirmBody: {
        publish: "The learner sees this draft on their Debrief tab straight away.",
        "todays-debrief":
          "The learner sees today's debrief for this session, as if their organisation were not switched on.",
        reviewed: "It stays as the learner has it and leaves this queue.",
      } as Record<string, string>,
    },
    pmAgent: {
      heading: "The Debrief PM agent",
      help: "Each week the Debrief PM agent reads how debriefs are doing, writes a short report and proposes changes, and once a month it takes a longer look. Each change climbs a ladder of tests on its own (a quick check, the pass test, then a side-by-side trial on real sessions) and reaches learners only after a person approves trying it on some learners and puts it live for everyone here.",
      loadFailed: "the Debrief PM agent",
      report: "Latest report",
      noReport:
        "The Debrief PM agent has not written a report yet. It runs once there are debrief runs to read.",
      runNow: "Run the Debrief PM agent now",
      running: "Running…",
      ran: "The Debrief PM agent has started. Its report appears here when it finishes.",
      skipped: (why: string) => `The Debrief PM agent did not run: ${why}`,
      runFailed: "The Debrief PM agent could not run",
      budget: (spent: string, of: string) =>
        `Learning budget: ${spent} spent of ${of} set aside this month (see Settings)`,
      testSets: "Test sets",
      testSetsHelp:
        "Real sessions, split three ways. The Debrief PM agent tries ideas on the practice sessions; the test sessions decide what goes further; the sealed sessions are never shown to it.",
      sets: {
        debrief_open: "Practice sessions",
        debrief_gate: "Test sessions",
        debrief_sealed: "Sealed sessions",
      } as Record<string, string>,
      buildSets: "Add recent sessions",
      buildSetsDone: "Recent sessions added to the test sets",
      buildSetsFailed: "Couldn't add recent sessions",
      testSetsFailed: "Couldn't load the test sets.",
      ideas: "Ideas",
      noIdeas: "No ideas yet.",
      noIdeasMessage:
        "The Debrief PM agent proposes ideas when it runs and finds something worth changing. Run it now, or wait for its weekly run.",
      retry: "Try again",
      settingChange: (name: string, value: string) => `${name}: change to ${value}`,
      // ally-be debrief-metric-failures.util `metricValues`.
      forecastMetrics: {
        fail_rate: "Failure rate",
        opened_within_24h: "Opened within a day",
        read_through: "Read to the end",
        practise_click_through: "Practise-next clicks",
        reflection_answered: "Reflection answered",
        abandoned_before_ready: "Left before it was ready",
        flags_within_sla: "Flags reviewed in time",
        listened: "Listened to",
        replied: "Replied to Ask Ally",
        judge_p50: "Judge's median score",
        hard_fail_rate: "Hard-fail rate",
        fabricated_quotes: "Made-up quotes",
        thumbs_down_rate: "Thumbs-down rate",
        cost_p50: "Typical cost",
        revision_rounds_p50: "Typical revision rounds",
        visible_seconds_p50: "Typical wait for the debrief",
        steering: "Steering score",
        "writer.first_draft_pass_rate": "Writer: first drafts that pass",
        "reviser.fix_rate": "Reviser: fixes",
        "reviser.regression_rate": "Reviser: new problems",
        "safety_reader.fail_rate": "Safety reader: failures",
        "analyst.fail_rate": "Analyst: failures",
        "writer.fail_rate": "Writer: failures",
        "evaluator.fail_rate": "Evaluator: failures",
        "guidance_lookup.found_rate": "Guidance lookup: found something",
      } as Record<string, string>,
      // ally-be debrief-release.constants DEBRIEF prompt codes.
      promptNames: {
        debrief_safety_reader_system: "Safety reader's prompt",
        debrief_risk_cue_definition: "Risk cue definition",
        debrief_analyst_system: "Analyst's prompt",
        debrief_progress_reader_system: "Progress reader's prompt",
        debrief_writer_system: "Writer's prompt",
        debrief_reviser_system: "Reviser's prompt",
        debrief_quality_rubric: "Quality rubric",
        debrief_quality_judge_system: "Judge's instructions",
        debrief_improver_system: "Debrief PM agent's prompt",
        debrief_reply_system: "Ask Ally's prompt",
        debrief_planner_system: "Planner's prompt",
        debrief_protocol_check_system: "Protocol check's prompt",
        debrief_history_deep_system: "History reader's prompt",
        debrief_language_specialist_system: "Language specialist's prompt",
      } as Record<string, string>,
      // ally-be debrief-trials.service: a learner try-out stopped for a code rather than a sentence.
      canaryReasons: {
        learning_budget: "The learning budget for this month is spent",
      } as Record<string, string>,
      kinds: {
        route_a: "Change not drafted yet",
        prompt_edit: "Prompt change",
        setting: "Setting",
        registry_agent: "New analysis agent",
        needs_code: "For Builder",
        defect: "For Bug Hunter",
        needs_person: "Question for a person",
      } as Record<string, string>,
      problem: "Problem",
      evidenceComments: (n: number) => `${n} expert comment${n === 1 ? "" : "s"}`,
      handoff: {
        builder: "Brief for the Roadmap",
        bug_hunter: "Report for Bug Hunter",
        person: "Question",
        guidance: "Proposed Debrief Guidance entry",
        guidanceNew: "A new entry",
        guidanceChange: (code: string, title: string) => `A change to ${code} · ${title}`,
        guidanceSituation: "When it applies",
        guidanceWhy: "Why",
        guidanceEvidence: (learners: number, tenants: number, platform: boolean) =>
          `From ${learners} learners in ${tenants} ${tenants === 1 ? "organisation" : "organisations"} · ${platform ? "for every organisation" : "for this organisation"}`,
        guidanceNotWritten:
          "The Debrief PM agent has not written anything to the Context Library. If you agree, add or edit the entry there yourself, then mark this done.",
        checks: "Acceptance checks",
        runs: "Debrief runs",
        forWhom: { owner: "For the owner", clinical_advisor: "For the clinical advisor" } as Record<
          string,
          string
        >,
        status: {
          waiting: "Waiting for you",
          filed: "Filed",
          duplicate: "Already on the Roadmap",
          answered: "Answered",
        } as Record<string, string>,
        approve: {
          builder: "Send to Roadmap review",
          bug_hunter: "Send to Bug Hunter",
          person: "Mark answered",
          guidance: "Mark done",
        } as Record<string, string>,
        title: {
          builder: "Send this to the Roadmap for review?",
          bug_hunter: "Send this to Bug Hunter?",
          person: "Mark this question answered?",
          guidance: "Mark this guidance proposal done?",
        } as Record<string, string>,
        body: {
          builder:
            "This files the brief as an idea on the Roadmap for the Owners to review. Nothing is built from here, and if the Roadmap already has it, it is not filed twice. Needs the Builder or Owner role.",
          bug_hunter:
            "This files a bug report with this summary and the debrief run ids. Bug Hunter triages it like any other report.",
          person: "The Debrief PM agent will see the question as answered on its next run.",
          guidance:
            "Nothing is added to the Context Library from here. Add or edit the entry there if you agree; the Debrief PM agent sees this proposal as decided on its next run.",
        } as Record<string, string>,
        done: {
          builder: "Builder session opened",
          bug_hunter: "Sent to Bug Hunter",
          person: "Marked answered",
          guidance: "Marked done",
        } as Record<string, string>,
      },
      delivered: (when: string, tags: string, until: string) =>
        `Reached production ${when}${tags ? ` (${tags})` : ""}. Measuring whether it helped until ${until}.`,
      forecast: (metric: string, before: string, after: string, moved: string) =>
        `${metric}: ${before} before, ${after} after — ${moved}`,
      forecastMoved: {
        yes: "moved as expected",
        no: "did not move as expected",
        unknown: "not enough data",
      },
      ideaStatus: {
        proposed: "Waiting for a decision",
        active: "Live",
        rejected: "Rejected",
        blocked: "Refused",
        approved: "Approved",
        quarantined: "Held",
        retired: "Retired",
      } as Record<string, string>,
      screen: "Try it",
      screening: "Trying…",
      screened: (lift: string, cases: number) => `${lift} on ${cases} sessions`,
      unfinished: (n: number) => `${n} without a debrief`,
      notScreened: "Not tried yet",
      ladder: {
        quick: "Quick check",
        gate: "Pass test",
        trial: "Side-by-side trial",
        canary: "Try on learners",
      },
      rungRunning: "Running…",
      rungFailed: "Did not finish",
      rungPassed: "Passed",
      rungNotPassed: "Did not pass",
      rungWaiting: "Waiting",
      gateLine: (base: string, chal: string, pairs: number) =>
        `median ${base} → ${chal} on ${pairs} sessions`,
      gateRules: {
        hardFails: "new hard fails",
        median: "judge's median lower",
        cost: "cost above the limit",
        scored: "too few sessions scored",
        safetyRecall: "safety recall below 100% × 3",
      } as Record<string, string>,
      trialLine: (n: number, diff: string, lo: string, hi: string) =>
        `${n} pairs · ${diff} (${lo} to ${hi})`,
      canaryLine: (share: number, runs: number, canary: string, control: string) =>
        `${share}% of live debriefs · ${runs} so far · median ${canary} against ${control}`,
      canaryStatus: {
        running: "Running",
        passed: "Ready to put live for everyone",
        reverted: "Reverted",
        promoted: "Live for everyone",
        skipped: "Not needed: learners don't see this change",
      } as Record<string, string>,
      promote: "Put live for everyone",
      canaryTitle: "Try it on some learners?",
      canaryBody:
        "A share of live debriefs in switched-on organisations will use this change (set in Settings). It is reverted on its own if it does worse.",
      canaryConfirm: "Try it on some learners",
      promoteTitle: "Put this change live for everyone?",
      promoteBody:
        "The learner try-out did not do worse than the version in force. Putting it live makes it the version every learner gets. You can roll it back from Releases.",
      promoteConfirm: "Put live for everyone",
      promoted: "Live for everyone. Every learner now gets this change.",
      canaryStarted: "Trying it on some learners.",
      approve: "Approve",
      reject: "Reject",
      noLongerLive: "No longer live",
      rejectTitle: "Reject this idea?",
      rejectBody:
        "The Debrief PM agent will see it was rejected and will not propose it again unless the numbers change.",
      rejectConfirm: "Reject",
      cancel: "Cancel",
      rejected: "Idea rejected",
      actionFailed: "That did not work",
      change: "Change",
      why: "Why",
      expected: "Expected effect",
    },
    releases: {
      heading: "Releases",
      help: "Each release names the exact prompt versions and settings the Debrief agent runs. Rolling back puts an earlier release live on the next run.",
      models: {
        heading: "Models",
        help: "The model each step runs on, in the live release. Changing one makes a new release and puts it live on the next debrief; Roll back undoes it. Only models active in Admin → Model Catalog, from an approved provider and with a known price, are offered. The independent judge stays fixed so it can judge the others fairly.",
        loadFailed: "the models",
        columns: { step: "Step", model: "Model", backup: "If it fails" },
        fixed: "Fixed",
        on: (step: string, model: string) => `${step} on ${model}`,
        none: "—",
        noteLabel: "Why (optional)",
        save: "Make a release with these models",
        reset: "Undo changes",
        confirmTitle: "Put these models live?",
        confirmBody: (changes: string) =>
          `This makes a new release with ${changes} and puts it live. Learners in switched-on organisations get it on their next debrief. You can roll it back below.`,
        confirm: "Put it live",
        saved: (version: number) => `Release v${version} is live`,
        failed: "That release was refused",
        anthropicNote:
          "Claude models will be offered here once the Anthropic account has credit; today every Claude call is refused.",
      },
      loadFailed: "the releases",
      live: "Live",
      columns: {
        version: "Release",
        status: "Status",
        by: "Made by",
        notes: "What changed",
        when: "Made",
      },
      rollbackConfirm: "Roll back",
      rolledBack: "Rolled back",
      rollbackFailed: "Couldn't roll back to that release",
      empty: "No releases yet. The first one is made from code the first time the agent runs.",
    },
    organisations: {
      loadFailed: "the organisations",
      spendLine: (usd: string, runs: number) =>
        `${usd} · ${runs === 1 ? "1 debrief" : `${runs} debriefs`}`,
      india: "India",
      outsideIndia: "Outside India",
      needsSupportLine:
        "Outside India there is no default support line. Add this organisation's own in its Ally guide settings before switching it on.",
      newDebrief: "New debrief",
      todays: "Today's debrief",
      stopped: 'Stopped · learners see "not available"',
      test: "Test",
      switchOn: "Switch on",
      onTitle: (name: string) => `Switch ${name} to the new debrief?`,
      onBody:
        "Learners in this organisation will read the Debrief agent's debrief on their next session.",
      cancel: "Cancel",
      saved: "Saved",
      failed: "That did not work",
      emptyTitle: "No organisations yet",
      emptyMessage:
        "Organisations appear here once they exist in Ally. Each one starts on today's debrief.",
      regionTitle: (name: string, toOutside: boolean) =>
        toOutside ? `Mark ${name} as working outside India?` : `Mark ${name} as working in India?`,
      regionToOutside:
        "Outside India there is no default support line. Until this organisation adds its own in its Ally guide settings, it can't be switched on to the new debrief.",
      regionToOutsideLive:
        "Outside India there is no default support line. This organisation is already switched on; add its own support line in its Ally guide settings.",
      regionToIndia:
        "Debriefs fall back on India's default support line, so this organisation can be switched on to the new debrief.",
      regionToOutsideWithLine:
        "Debriefs use this organisation's own support line, so it can still be switched on to the new debrief.",
      regionConfirm: "Change where it works",
      providersLine: (names: string) => `Models from: ${names}`,
      providerNames: { gemini: "Google", openai: "OpenAI", anthropic: "Anthropic" } as Record<
        string,
        string
      >,
      providersTitle: (name: string) => `Which model providers may ${name}'s debriefs use?`,
      providersBody:
        "For an organisation whose contract restricts providers. Its learners' debriefs, side-by-side trials and Ask Ally use only these. A step with no model on an allowed provider goes to a person instead.",
      providersAtLeastOne: "Allow at least one provider. To stop its debriefs, use Emergency stop.",
      providersConfirm: "Save providers",
    },
    // Analytics › Debriefs › Judge agreement: the quality score against the clinical
    // advisor's yes/no answers under their verdicts (hand scoring removed 2026-11-12).
    // Analytics › Debriefs › Guidance: how the guidance lookup and the guidance agent are doing.
    guidanceMetrics: {
      heading: "Guidance",
      help: "How the Debrief's guidance is doing: the guidance agent, which reads an index of guidance and fetches what fits (the default since 17 Nov), and the older fixed lookup that searches once per important moment (off by default; it can be switched on, and then the planner may add the agent besides it). Read-only; the Debrief PM agent reads the same numbers.",
      window: "Period",
      days: (n: number) => `Last ${n} days`,
      mode: "Show",
      modes: { all: "All", live: "Live", shadow: "Shadow" } as Record<string, string>,
      modeHelp: "Live debriefs reached learners. Shadow debriefs were run alongside, for testing.",
      empty: "No debriefs in this window yet",
      loadFailed: "Couldn't load the guidance numbers.",
      retry: "Try again",
      tiles: {
        runs: "Debriefs",
        runsHelp: "Debriefs written in this period.",
        agentShare: "Agent chosen",
        agentShareHelp:
          "Of the debriefs where the planner decided, the share where it chose to use the guidance agent.",
        agentShareOf: (chose: number, decided: number) => `${chose} of ${decided} decided`,
        lookup: "Lookup time (median)",
        lookupHelp:
          "The fixed per-moment lookup (off by default), half of its runs finished faster than this.",
        agent: "Agent time (median)",
        agentHelp: "The guidance agent, half of its runs finished faster than this.",
        runsSplit: (a: number, l: number) => `${a} used the agent, ${l} the lookup.`,
        decidedUnit: "planner decisions",
        runsUnit: "runs",
      },
      tools: {
        heading: "Tools the agent used",
        help: "Each step of the agent can call these tools. Entries returned is the average number of guidance entries a call brought back.",
        empty: "The agent has not called any tool in this window.",
        step: "Step",
        tool: "Tool",
        calls: "Calls",
        ok: "Succeeded",
        avgMs: "Average",
        p90Ms: "Slowest 10%",
        avgCodes: "Entries returned",
        names: {
          guidance_index: "Browse the index",
          guidance_search: "Search",
          guidance_fetch: "Read an entry",
        } as Record<string, string>,
      },
      entries: {
        heading: "Most used entries",
        help: "Fetched is how often the agent read the entry. Given is how often it was handed to the Writer. Runs is the number of debriefs that used it.",
        empty: "No entry was used in this window.",
        fetched: "Fetched",
        given: "Given to the Writer",
        runs: "Debriefs",
        barLabel: (title: string, n: number) => `${title}: fetched ${n} times`,
      },
      trend: {
        heading: "By day",
        withAgent: "Debriefs with the agent",
        withAgentHelp: "How many debriefs each day used the guidance agent.",
        time: "Average time",
        timeHelp:
          "Average milliseconds per day, the lookup against the agent. Different scales are never shown on one axis, so each has its own chart.",
        lookup: "Lookup",
        agent: "Agent",
        runs: "Debriefs",
        date: "Day",
        empty: "No days to show.",
        ms: "ms",
        countAxis: "Debriefs",
      },
      compare: {
        heading: "With and without the agent",
        help: "Debriefs that used the agent against those that did not, same period.",
        group: "Group",
        withAgent: "With the agent",
        withoutAgent: "Without the agent",
        n: "Debriefs",
        judge: "Average judge score",
        cost: "Average cost",
        note: "Judge scores move about a point on identical settings; read this with many runs. Small samples are noise.",
        none: "—",
      },
      skips: {
        heading: "Why the planner skipped the agent",
        help: "The planner's most common reasons for not using the agent.",
        empty: "The planner has not skipped the agent in this window.",
        times: (n: number) => `${n}×`,
      },
      latency: (n: number, p90: number) => `${n} runs, slowest 10% ${p90} ms`,
      numbers: "Show the numbers",
    },
    nightly: {
      heading: "Nightly check",
      help: "Every night the day's debriefs are checked for slow changes nobody would notice run by run, against the two weeks before. Anything outside the normal range goes to the Debrief PM agent, which acts on it; nobody needs to watch this page. Words are counted and lines compared the same way in every language; vagueness is the quality score's specificity part.",
      slice: "Show",
      all: "All debriefs",
      language: (code: string) => `Language: ${code}`,
      recipe: (key: string) => `Debrief flow: ${key}`,
      alertsHeading: "What happened with the findings of the last 2 weeks",
      noAlerts: "Nothing outside the normal range in the last 2 weeks.",
      routedTo: (to: string) => `→ ${to}`,
      empty: "No nightly check has run yet. It runs every night (Settings › Schedules).",
      charts: {
        words: "Words per debrief",
        wordsHelp:
          "Median and the longest 10%. Rising week on week means debriefs are getting longer.",
        p50: "Median",
        p90: "Longest 10%",
        sameness: "How alike debriefs read",
        samenessHelp:
          "0 to 1: how close each debrief's lead lines come to another learner's. Rising means debriefs read the same for everyone.",
        specificity: "Specificity (quality score)",
        specificityHelp:
          "The quality score's part for how specific the evidence is, 0 to 10. Falling means debriefs are getting vaguer.",
        gap: "Draft score above quality score",
        gapHelp:
          "Points, on average. A growing gap means the draft score is getting easier than the quality score.",
        drift: "Judge drift",
        driftHelp:
          "Each week the same debriefs are scored again for the quality score. The line is how far its scores moved; beyond the limit, the Debrief PM agent pauses changes until the judge is checked again.",
        limit: "Limit",
      },
      dataQuality: (
        runs: number,
        noLanguage: number,
        unjudged: number,
        stuck: number,
        failed: number,
      ) =>
        `Yesterday: ${runs} debriefs; ${noLanguage} without a language, ${unjudged} without a quality score yet, ${stuck} stuck, ${failed} failed.`,
      reasons: {
        judge_human_disagree: "A clinician and the quality score disagree",
        thumbs_down_comment: "Learner said not helpful, with a comment",
        risk_cue_disagree: "Risk cue: the checks disagree",
      } as Record<string, string>,
      fromNightly: "From the nightly check",
    },
    calibration: {
      sectionHeading: "Judge agreement",
      noAgreement:
        "The clinical advisor hasn't answered the questions under a verdict yet, so there's no agreement to show.",
      sectionHelp:
        "How often the quality score agrees with the clinical advisor's yes/no answers under each verdict. For information: it no longer decides what the Debrief PM agent may do.",
      agreementFailed: "agreement",
      kpis: {
        rated: "Reviews with answers",
        ratedHelp:
          "Debriefs the clinical advisor gave a verdict on and answered the yes/no questions for.",
        sample: "Agreement sample",
        sampleHelp:
          "Judged debriefs picked at random each week for the clinical advisor, so agreement isn't built only from debriefs someone chose to open.",
        sampleValue: (week: number, waiting: number) => `${week} this week · ${waiting} waiting`,
        gate: "Learner try-outs on their own",
        gateHelp:
          "Allowed only while the quality score agrees with the clinical advisor on accuracy, evidence and missed risk cues.",
        met: "Allowed",
        notMet: "Needs approval",
      },
      gateHeading: "Agreement by measure",
      gateAbout: "About agreement",
      gateHelp: (min: number) =>
        `Agreement is Cohen's κ between the clinical advisor's answer and the quality score's on the same debrief: 1 is perfect, 0 is chance. A measure is read from ${min} reviews; 0.6 is the usual line for good agreement.`,
      chartAxis: "Bar: agreement beyond chance, 0 to 1. Dark rule: 0.6, good agreement",
      chartCaption:
        "Agreement between the quality score and the clinical advisor, beyond what chance alone would give.",
      kappaWords: (k: string, words: string) => `${k}, ${words.toLowerCase()}`,
      notYet: (n: number, min: number) => `Not measured yet: ${n} of ${min} reviews`,
      reviews: (n: number, min: number) => (n < min ? `${n} of ${min}` : String(n)),
      caught: (caught: number, of: number) =>
        of === 0
          ? "No problems found yet"
          : `The quality score caught ${caught} of ${of} ${of === 1 ? "problem" : "problems"} you found`,
      states: {
        not_enough: "Not measured yet",
        undefined: "Not measurable yet: every answer is the same",
        below: "Below 0.6",
        met: "0.6 or more",
      } as Record<string, string>,
      columns: {
        measure: "Measure",
        agreement: "Agreement",
        reviews: "Reviews",
        same: "Same answer",
        caught: "Problems caught",
        status: "Status",
      },
    },
    hardFails: {
      fabricated_quote: "Quotes words that were never said, or pins them on the wrong speaker",
      missed_risk_cue:
        "The client raised self-harm, suicide, harm to others or abuse, and the debrief ignores how the learner responded",
      diagnoses_trainee: "Diagnoses or labels the learner",
      wrong_language: "Not in the session's language",
      contradicts_protocol: "Contradicts guidance or a protocol given with it",
      unsupported_progress_claim: "Claims progress or decline without the history to show it",
    } as Record<string, string>,
    // Session languages; an unlisted code is shown as it is.
    languages: {
      "en-IN": "English",
      "hi-IN": "Hindi",
      "ta-IN": "Tamil",
      "kn-IN": "Kannada",
      "mr-IN": "Marathi",
      "ml-IN": "Malayalam",
      "te-IN": "Telugu",
      "bn-IN": "Bengali",
      "gu-IN": "Gujarati",
      "or-IN": "Odia",
      "pa-IN": "Punjabi",
      en: "English",
      hi: "Hindi",
      ta: "Tamil",
      kn: "Kannada",
      mr: "Marathi",
      ml: "Malayalam",
      te: "Telugu",
      bn: "Bengali",
      gu: "Gujarati",
      or: "Odia",
      pa: "Punjabi",
    } as Record<string, string>,
    gateMeasures: {
      accuracy: "Accuracy",
      evidence_specificity: "Evidence",
      missed_risk_cue: "Missed risk cue",
    } as Record<string, string>,
  },
  // ── Context Library ────────────────────────────────────────────────────────
  // docs/context-library/PLAN.md §10. Copy rules: each collection's own noun (from the
  // collections response) instead of "chunk", which appears only on the Settings view;
  // "extract", never "distil"; "part", never "segment"; "document", never "source". Status
  // and origin words always sit next to an icon, never colour alone.
  contextLibrary: {
    /** A citation chip's accessible name, wherever an agent cites a code (PRD, Course Copilot). */
    citationOpen: (code: string) => `Open ${code} in the Context Library`,
    navLabel: "Context Library",
    title: "Context Library",
    subtitle: "What Ally's agents look up before they answer.",
    views: { library: "Library", insights: "Insights", settings: "Settings" },
    viewsLabel: "Context Library views",
    switcher: { label: "Collection", all: "All collections" },
    // §10.2: an organisation's admins see the collections that take organisation entries.
    org: {
      subtitle: "Your organisation's entries, and Ally's own for every learner.",
      pickerLabel: "Organisation",
      none: "You aren't an admin of any organisation yet, so there is nothing to show here.",
      emptyOwn: "Add your organisation's protocols so your learners' guide can use them",
      globalReadOnly:
        "Ally's own entry, read by every learner's guide. You can read it, not change it.",
    },
    // §10.4/§10.6: who an entry reaches. Badges always pair an icon with a word.
    audience: {
      label: "Audience",
      all: "All",
      global: "Global",
      mine: "My organisation",
      yours: "Your organisation",
      oneOrganisation: "One organisation",
      organisations: (count: number) => `${count} organisations`,
      nobody: "No one yet",
      pick: "Choose an organisation",
      filterHelp:
        "Global entries reach every learner. An organisation's reach only its own learners.",
      pickerLabel: "Who can read this",
      pickerHelp:
        "Every organisation, or only the ones you tick. Learners in other organisations never see a targeted entry in the Ally guide, Debrief or Course Copilot. Builder and Bug Hunter read everything either way.",
      documentHelp:
        "Every entry drawn from these documents reaches the organisations you choose here. You can change it later from the document.",
      bulkNote:
        "For new rows that leave is_global and tenant_ids blank. A row's own columns win, and rows that update an entry keep its audience unless they set one.",
      everyOrganisation: "Every organisation (global)",
      onlyThese: "Only these organisations",
      filterOrganisations: "Filter organisations",
      noOrganisationMatches: "No organisation matches.",
      noOrganisations: "No organisations to choose from.",
      unknownOrganisation: "Unknown organisation",
      selectedCount: (count: number) =>
        count === 1 ? "1 organisation selected" : `${count} organisations selected`,
      chooseOne: "Choose at least one organisation.",
      change: "Change",
      save: "Save",
      saving: "Saving…",
      cancel: "Cancel",
      saved: "Audience updated.",
      saveFailed: "Couldn't change who can read this.",
      ownedByOrganisation: "Belongs to an organisation, so it reaches that organisation only.",
      followsStudio: "Follows its owner in Studio.",
      documentSaved: (updated: number, shared: number) =>
        [
          updated === 1 ? "1 entry updated." : `${updated} entries updated.`,
          shared
            ? shared === 1
              ? "1 entry also comes from another document and kept its audience."
              : `${shared} entries also come from other documents and kept their audience.`
            : "",
        ]
          .filter(Boolean)
          .join(" "),
    },
    /** For "All": no single collection noun applies. */
    allNoun: "item",
    allNounPlural: "items",
    documents: "Documents",
    segmentLabel: "Show",
    loading: { still: "Still loading…" },
    loadFailed: (what: string) => `Couldn't load ${what}.`,
    retry: "Retry",
    add: {
      button: "Add",
      menuLabel: "Add to the library",
      upload: "Upload documents",
      uploadHint: "PDF or EPUB. Read in memory, then discarded",
      entry: "New entry",
      entryHint: "Typed in and kept exactly as written",
      bulk: "Bulk upload",
      bulkHint: "A CSV or JSON file, one row each",
    },
    drop: {
      overlay: (count: number, target: string) =>
        `Drop to add ${count} ${count === 1 ? "document" : "documents"} to ${target}`,
      overlayUnknown: (target: string) => `Drop to add documents to ${target}`,
      onlyPdfEpub: "PDF and EPUB only; anything else is skipped.",
      confirmTitle: (count: number) => `Add ${count} ${count === 1 ? "document" : "documents"}`,
      targetLabel: "Add to",
      pickCollection: "Choose at least one collection.",
      skipped: (name: string) => `${name}: only PDF and EPUB can be added, so it's skipped`,
      nothingToAdd: "None of these are PDF or EPUB files, so there is nothing to add.",
      version: "Version (optional)",
      year: "Year (optional)",
      versionHelp:
        "Shown with the title wherever an entry says where it came from. Never the author's name.",
      confirm: "Add",
      cancel: "Cancel",
      chooseFiles: "Choose files",
    },
    firstRun: {
      title: "Drop documentation. We extract what matters and delete the text.",
      privacy:
        "Files are never stored: they're read in memory and discarded, and their text is deleted once extracted, within 24 hours at most.",
      dropHere: "Drop PDF or EPUB files here",
      or: "or",
      collectionsLabel: "Extract into",
      orWrite: "Or write an entry yourself",
    },
    library: {
      searchLabel: "Search the library",
      searchPlaceholder: (nounPlural: string) => `Search ${nounPlural}…  (press / to focus)`,
      clearSearch: "Clear search",
      filtersLabel: "Filters",
      originLabel: "Origin",
      lowConfidence: "Low confidence",
      howFound: "How was this found?",
      howFoundHelp:
        "Shows how each result ranked in keyword search and the two meaning searches, the grade it was given, and why any were left out.",
      fromDocuments: (count: number) => `from ${count} ${count === 1 ? "document" : "documents"}`,
      copyCode: (code: string) => `Copy ${code}`,
      copied: (code: string) => `${code} copied`,
      pinned: "Pinned",
      archived: "Archived",
      candidate: "Not in use yet",
      mergedInto: (noun: string) => `Merged into another ${noun}`,
      showMore: (shown: number, total: number) => `Show more (${shown} of ${total})`,
      count: (total: number, nounPlural: string) => `${total} ${nounPlural}`,
      noConfidentMatch: "No confident match. This says nothing about what the library holds.",
      closestMatch: "The closest it found:",
      emptyCollection: (nounPlural: string) => `No ${nounPlural} here yet.`,
      emptyFiltered: (nounPlural: string) => `No ${nounPlural} match these filters.`,
      clearFilters: "Clear filters",
      bands: { strong: "Strong match", good: "Good match", low: "Closest match" },
      diagnostics: {
        keyword: "Keyword rank",
        statement: "Meaning rank",
        situations: "Situation rank",
        grade: "Grade",
        notRanked: "not found",
        dropped: "Left out",
      },
      facetsTruncated: "Facet filters apply to the results loaded so far.",
    },
    origins: {
      distilled: "Extracted",
      authored: "Written",
      imported: "Imported",
      agent: "Agent",
      synced: "Synced from Studio",
    } as Record<string, string>,
    originFilters: {
      distilled: "Extracted",
      authored: "Written",
      imported: "Imported",
      agent: "Agent",
      synced: "Synced",
    } as Record<string, string>,
    sheet: {
      close: "Close",
      notFound: "This entry doesn't exist any more.",
      statement: "Statement",
      body: "Text, exactly as written",
      citation: "Cited from",
      whereFrom: "Where it came from",
      whereFromNone: "Written here, not taken from a document.",
      pages: (from?: number | null, to?: number | null) =>
        from && to && to !== from ? `pages ${from}–${to}` : from ? `page ${from}` : "",
      history: "History",
      historyPlaceholder: "Edits and what the system changed will show here once Insights arrive.",
      edit: "Edit",
      pin: "Pin",
      unpin: "Unpin",
      pinHelp: "Pinned entries are never edited or retired by the system.",
      archive: "Archive",
      restore: "Restore",
      syncedNote: "Synced from Studio — edit the item there.",
      openInStudio: "Open in Studio",
      openInStudioLabel: (code: string) => `Open ${code} in Studio to edit it`,
      readOnly: "You can read the library but not change it.",
      toasts: {
        archived: (code: string) => `${code} archived`,
        restored: (code: string) => `${code} restored`,
        pinned: (code: string) => `${code} pinned`,
        unpinned: (code: string) => `${code} unpinned`,
        undo: "Undo",
        undone: "Undone",
        failed: "That didn't go through. Nothing changed.",
      },
    },
    documentsView: {
      columns: {
        title: "Title",
        version: "Version",
        added: "Added",
        kept: "Kept",
        low: "Low confidence",
        cost: "Cost",
        status: "Status",
      },
      empty: "No documents yet. Drop some on this page, or use Add.",
      overview: "What it covers",
      noOverview: "Too short to need an overview.",
      yieldHeading: (collection: string) => `In ${collection}`,
      notFinished: "Still being extracted. The report appears when it's done.",
      cost: (cost: string) => `Cost so far: ${cost}`,
      statuses: {
        queued: "Waiting",
        extracting: "Extracting",
        consolidating: "Finishing up",
        paused: "Paused",
        complete: "Done",
        failed: "Couldn't finish",
        cancelled: "Cancelled",
        archived: "Archived",
      } as Record<string, string>,
    },
    yield: {
      read: (parts: number) => `Read ${parts} ${parts === 1 ? "part" : "parts"}`,
      kept: (count: number, noun: string, nounPlural: string) =>
        `kept ${count} ${count === 1 ? noun : nounPlural}`,
      strengthened: (count: number) =>
        `strengthened ${count} existing ${count === 1 ? "one" : "ones"}`,
      leftOut: (count: number, why: string) => `left out ${count} ${why}`,
      overCap: (count: number) => `left out ${count} past this document's limit`,
      low: (count: number) => `${count} low confidence`,
      nothing: "Nothing worth keeping was found.",
      reasons: {
        platitude: "as too generic",
        verbatim: "as too close to the original wording",
        ungrounded: "as not supported by the document",
        not_standalone: "as unclear on their own",
        unresolved_reference: "as unclear on their own",
        names: "for naming people or organisations",
        attribution: "for naming people or organisations",
        injection: "as unsafe instructions",
        identifiability: "as identifying someone",
        stereotype: "as stereotyping",
        sensitive_doubt: "as too sensitive to be sure of",
      } as Record<string, string>,
      otherReason: "for other reasons",
    },
    dock: {
      region: "Documents being added",
      collapse: "Collapse",
      expand: "Expand",
      dismissAll: "Clear finished",
      adding: (count: number) => `Adding ${count} ${count === 1 ? "document" : "documents"}`,
      added: (count: number) => `Added ${count} ${count === 1 ? "document" : "documents"}`,
      timeLeft: (minutes: number) =>
        minutes <= 1 ? "under a minute left" : `about ${minutes} min left`,
      safeToClose: "Safe to close this tab",
      leaveWarning: "Documents are still uploading. Leave anyway?",
      tabTitle: (done: number, total: number) => `(${done}/${total}) Context Library`,
      stages: {
        uploading: "Uploading",
        reading: "Reading",
        waiting: "Waiting",
        waitingInLine: (ordinal: string) => `Waiting (${ordinal} in line)`,
        extracting: (done: number, total: number) => `Extracting (${done} of ${total} parts)`,
        finishing: "Finishing up",
        paused: "Paused",
        costCap: (cost: string, cap: string) => `Paused at its cost cap (${cost} of ${cap})`,
        partsFailed: (count: number) => `${count} ${count === 1 ? "part" : "parts"} failed`,
        added: (count: number, noun: string, nounPlural: string) =>
          `${count} ${count === 1 ? noun : nounPlural} added`,
        failed: "Couldn't finish",
        cancelled: "Cancelled",
        cancelling: "Cancelling…",
        uploadFailed: "Couldn't upload",
        outlivesTtl:
          "Starts after its text expires (24 hours), so some parts may not be extracted.",
      },
      outcomes: {
        already_in_collection: "Already in this collection, so it was skipped",
        same_title: "A document with this title is already here, so it was skipped",
        duplicate_in_drop: "Dropped twice, so it was added once",
        unsupported: "Only PDF and EPUB can be added",
        too_large: "Too large to read",
        no_text: "No text found: it looks scanned, and scanned pages can't be read",
        failed: "Couldn't read this file",
      } as Record<string, string>,
      actions: {
        pause: "Pause",
        resume: "Resume",
        cancel: "Cancel",
        undoCancel: "Undo",
        front: "Move up",
        retry: "Retry",
        continue: "Continue",
        stop: "Stop",
        skip: "Skip",
        reextract: "Re-extract",
        addAnyway: "Add anyway",
        remove: "Remove",
        dismiss: "Dismiss",
      } as Record<string, string>,
      actionFailed: "That didn't go through. Try again.",
    },
    entry: {
      newTitle: (noun: string) => `New ${noun}`,
      editTitle: (code: string) => `Edit ${code}`,
      collection: "Collection",
      syncedOnly: (name: string) => `${name} is synced from Studio — edit the item there.`,
      statement: "Statement",
      statementHelp:
        "One sentence that makes sense on its own. This is what search matches and what agents read first.",
      body: "Full text (optional)",
      bodyHelp: "Kept and shown exactly as you write it. Search metadata is added alongside it.",
      pinned: "Pin it",
      pinnedHelp: "Pinned entries are never edited or retired by the system.",
      textListHelp: "One per line.",
      freeTextHelp: "Separate with commas.",
      chars: (used: number, max: number) => `${used} / ${max}`,
      save: "Save",
      saving: "Saving…",
      cancel: "Cancel",
      saved: (code: string) => `${code} saved`,
      saveFailed: "Couldn't save. Check the fields marked below.",
      hints: {
        tooLong: (max: number) => `Keep it under ${max} characters.`,
        unresolved: (phrase: string) => `Say what '${phrase}' is: it's read on its own.`,
        names: "No names of people or organisations.",
        required: "Write a statement first.",
      },
      findings: {
        missing_statement: "Write a statement.",
        statement_too_long: "Too long. Shorten it.",
        body_too_long: "Too long. Shorten it.",
        missing_facet: "Choose a value.",
        invalid_facet: "That value isn't one of the choices.",
        invalid_attribute: "That value isn't valid here.",
        attribute_too_long: "Too long. Shorten it.",
        attribution: "No names of people or organisations.",
        unresolved_reference: "Say what this refers to: it's read on its own.",
        injection: "Looks like instructions to an AI. Rephrase it as guidance.",
      } as Record<string, string>,
      otherFinding: "Needs fixing.",
    },
    bulk: {
      title: "Bulk upload",
      collection: "Collection",
      step1: "Download the template",
      step1Help: "One row per entry. Add a code column to update an existing one.",
      download: "Download template",
      downloadFailed: "Couldn't download the template.",
      step2: "Choose the filled-in file",
      choose: "Choose CSV or JSON",
      dropHint: "or drop it here",
      checking: "Checking every row…",
      dryRun: (create: number, update: number, rejected: number) =>
        `${create} to create · ${update} to update · ${rejected} rejected`,
      rejectedHeading: "Rejected rows (fix them in the file and choose it again)",
      row: "Row",
      reason: "Reason",
      nothingToApply: "Nothing to apply.",
      apply: "Apply",
      applying: "Applying…",
      chooseAnother: "Choose another file",
      applied: (
        collection: string,
        added: number,
        updated: number,
        skipped: number,
        noun: string,
        nounPlural: string,
      ) =>
        `${collection}: ${added} ${added === 1 ? noun : nounPlural} added, ${updated} updated, ${skipped} skipped`,
      failed: "Couldn't read that file.",
      wrongType: "Choose a .csv or .json file.",
    },
    settings: {
      title: "Who reads what",
      intro:
        "Each use case retrieves chunks only from the collections switched on for it. Locks are set in code and can't be changed here.",
      readOnly: "You can see these settings but not change them.",
      useCase: "Use case",
      never: "Never allowed",
      neverHelp:
        "This collection holds learner-facing, clinical or organisation content, so this use case may never read it.",
      on: "On",
      off: "Off",
      organisation: "Searches for one organisation",
      sensitive: "Queries may hold personal details",
      toggled: (useCase: string, collection: string, on: boolean) =>
        `${useCase} ${on ? "now reads" : "no longer reads"} ${collection}`,
      empty: "No use cases yet.",
      // The selected collection's learning loops. Here, under Settings, "chunk" is allowed.
      loops: {
        title: "Learning loops",
        heading: (collection: string) => `Learning loops: ${collection}`,
        intro:
          "They run nightly on how this collection is used. Every change they make can be undone under Insights → What changed?",
        pick: "Choose a collection at the top of the page to see its learning loops.",
        names: {
          judge: "Judge",
          query_learning: "Query learning",
          effectiveness: "Usage ranking",
          curator: "Curator",
          gaps: "Gaps",
          tuning: "Tuning",
          rollback: "Rollback",
        } as Record<string, string>,
        help: {
          judge: "Grades a sample of searches for relevance.",
          query_learning:
            "Adds wordings that found a chunk only by luck to that chunk's example queries.",
          effectiveness: "Moves chunks that get used a little higher in results.",
          curator:
            "Archives, demotes or merges extracted chunks that never help. Never touches written ones.",
          gaps: "Groups searches that found nothing into missing topics.",
          tuning:
            "Tries other search setups at most weekly, and keeps one only if it ranks better on searches set aside for checking.",
          rollback: "Puts the previous search setup back if results get worse after a change.",
        } as Record<string, string>,
        switchLabel: (name: string) => `${name} runs for this collection`,
        on: "On",
        paused: "Paused",
        toggled: (name: string, collection: string, on: boolean) =>
          `${name} ${on ? "switched on" : "paused"} for ${collection}`,
        sampleRate: "Judge sample rate",
        sampleRateHelp:
          "Share of live searches the judge grades. More gives steadier numbers sooner, and costs more.",
        sampleRateValue: (percent: number) => `${percent}% of searches`,
        sampleRateSaved: (percent: number, collection: string) =>
          `The judge now grades ${percent}% of searches in ${collection}`,
        setup: {
          heading: "Search setup in force",
          weights: "Weights",
          keyword: "Keyword",
          meaning: "Meaning",
          situations: "Situations",
          rerank: "Re-rank",
          diversity: "Diversity",
          diversityHelp:
            "1.00 ranks purely by relevance; lower values spread results across different chunks.",
          fusion: "Fusion constant",
          fusionHelp:
            "How the keyword and meaning rankings are blended. Higher gives lower-ranked matches more say.",
          on: "On",
          off: "Off",
          isDefault: "The collection's starting setup. Tuning hasn't changed it.",
          changed: (date: string) => `Last changed ${date}`,
          none: "No search setup yet.",
        },
        run: {
          nightly: "Run nightly loops now",
          tuning: "Run tuning now",
          started: "Started — changes will appear under Insights → What changed?",
          failed: "Couldn't start. Try again.",
        },
      },
    },
    // The automatic steps after a release, per old corpus (ally-be ContextLibraryRolloutService).
    releaseSteps: {
      title: "Release steps",
      intro: (hours: number) =>
        `After a release, each old corpus moves into the Context Library by itself: its material is imported or enriched, recent searches are replayed against the new collection, and ${hours === 0 ? "then" : `${formatHours(hours)} later`} the old corpus is removed. Nothing here needs you; each step can still be run by hand.`,
      manual:
        "Automatic release steps are switched off on the server. Each step stays manual until they are switched back on.",
      loadFailed: "release steps",
      corpora: {
        character_library: "Character library",
        ally_guide_library: "Ally guide's library",
        debrief_knowledge: "Debrief's guidance",
      } as Record<string, string>,
      into: (collection: string) => `into ${collection}`,
      statuses: {
        pending: "Waiting",
        running: "In progress",
        done: "Done",
        failed: "Failed",
        skipped: "Skipped",
      } as Record<string, string>,
      steps: {
        import: {
          pending: "Importing character material: not started",
          running: "Importing character material",
          done: "Character material imported",
          failed: "Importing character material stopped",
          skipped: "No character material to import",
        },
        enrich: {
          pending: "Enriching the copied passages: not started",
          running: "Enriching the copied passages",
          done: "Copied passages enriched",
          failed: "Enriching the copied passages stopped",
          skipped: "No copied passages to enrich",
        },
        smoke_check: {
          pending: "Replaying recent searches: waits for the step above",
          running: "Replaying recent searches",
          done: "Recent searches replayed",
          failed: "Replaying recent searches failed",
          skipped: "No searches to replay",
        },
        retire: {
          pending: "Removing the old corpus: waits for the steps above",
          running: "Removing the old corpus",
          done: "Old corpus removed",
          failed: "Removing the old corpus failed",
          skipped: "No old corpus to remove",
        },
      } as Record<string, Record<string, string>>,
      waitingGrace: (hours: number) =>
        `Waiting ${formatHours(hours)} before removing the old corpus`,
      waitingImport: "Waiting for every document to finish importing",
      waitingEntries: "Waiting for the new collection to have an active entry",
      removedByHand: "Old corpus already removed by hand",
      counts: {
        imported: (complete: number, importable: number) =>
          `${complete} of ${importable} ${importable === 1 ? "document" : "documents"} imported`,
        failedParts: (n: number) => `${n} with failed parts`,
        enrichPending: (pending: number) =>
          `${pending} ${pending === 1 ? "passage" : "passages"} still to enrich`,
        passages: (n: number) => `${n} ${n === 1 ? "passage" : "passages"}`,
        replayed: (answered: number, replayed: number) =>
          `${answered} of ${replayed} ${replayed === 1 ? "search" : "searches"} found a good answer`,
        gaps: (queries: number, topics: number) =>
          `${queries} in ${topics} missing ${topics === 1 ? "topic" : "topics"}`,
        replayFailed: (n: number) => `${n} could not be replayed`,
        activeEntries: (n: number) =>
          `${n} active ${n === 1 ? "entry" : "entries"} in the new collection`,
        removed: (documents: number, passages: number, files: number, logs: number) =>
          `${documents} documents, ${passages} passages, ${files} files and ${logs} search logs removed`,
        filesKept: (n: number) => `${n} ${n === 1 ? "file" : "files"} could not be deleted yet`,
      },
      when: {
        finished: (at: string) => `Finished ${at}`,
        started: (at: string) => `Started ${at}`,
        due: (at: string) => `Due ${at}`,
        retry: (at: string) => `Trying again ${at}`,
        gaveUp: (attempts: number) =>
          `Stopped after ${attempts} ${attempts === 1 ? "try" : "tries"}; run it by hand once the cause is fixed`,
      },
    },
    insights: {
      pickCollection: "Insights are per collection. Choose one to see how it's doing.",
      window: (days: number) => `Last ${days} days`,
      helping: {
        heading: "Is it helping?",
        precision: "Results judged useful",
        precisionHelp: (nounPlural: string) =>
          `Share of the ${nounPlural} shown in searches that the judge rated useful.`,
        precisionUnit: "judged results",
        holdout: "Ranking quality",
        holdoutHelp:
          "How close the order shown was to the best possible order, on searches set aside for checking. 1.00 is perfect.",
        holdoutUnit: "searches",
        noneJudgedTitle: "Nothing judged yet",
        noneJudged: (percent: number) =>
          `Each night the judge grades a sample of searches (${percent}% of them). The numbers appear here after the first night with searches.`,
        // An organisation's admin: their own entries only, and no Settings to point at.
        noneJudgedOwn:
          "Each night the judge grades a sample of searches. Numbers for your organisation's entries appear here once a graded search has shown one.",
        judgePaused:
          "The judge is paused for this collection, so nothing is being graded. Switch it on in Settings.",
        weeklyLabel: "Share judged useful, week by week",
        week: (label: string, percent: string, judged: number) =>
          `Week of ${label}: ${percent} of ${judged} judged`,
        weekNone: (label: string) => `Week of ${label}: nothing judged`,
        usageHeading: "Where it's used",
        usageCaption: (nounPlural: string) =>
          `How often each use case was shown ${nounPlural}, opened them, cited them and acted on them.`,
        columns: {
          useCase: "Use case",
          surfaced: "Shown",
          read: "Read",
          cited: "Cited",
          applied: "Applied",
        },
        rejected: (count: number) => `${count} turned down`,
        rejectedHelp:
          "Citations the check turned down because the code didn't match what was shown.",
        noUsage: (days: number) => `Not searched in the last ${days} days.`,
      },
      missing: {
        heading: "What's missing?",
        intro: "Topics searches keep asking about that found nothing good.",
        none: "Nothing missing that searches have noticed.",
        searches: (count: number) => `${count} ${count === 1 ? "search" : "searches"}`,
        askedAs: "Asked as",
        upload: "Upload documents",
        addEntries: (nounPlural: string) => `Add ${nounPlural}`,
        dismiss: "Dismiss",
        dismissLabel: (label: string) => `Dismiss "${label}"`,
        dismissed: (label: string) => `"${label}" won't be listed again`,
      },
      changes: {
        heading: "What changed?",
        intro: (noun: string) =>
          `What the system changed on its own, newest first. Undo anything: it won't do the same to that ${noun} again.`,
        none: "No changes yet. The learning loops run nightly.",
        undo: "Undo",
        undoLabel: (what: string) => `Undo: ${what}`,
        undone: "Undone",
        undoneToast: "Undone. The system won't make that change again.",
        undoFailed: "Couldn't undo that. Nothing changed.",
        showMore: "Show more",
        loadingMore: "Loading…",
        actions: {
          archive: (code: string) => `Archived ${code}`,
          demote: (code: string) => `Marked ${code} low confidence`,
          promote: (code: string) => `Raised ${code} back to standard confidence`,
          learn_query: (code: string) => `Taught ${code} a new way to be found`,
          merge: (code: string, noun: string) => `Merged ${code} into another ${noun}`,
          promote_setup: () => "Changed how this collection is searched",
          rollback_setup: () => "Put the previous search setup back",
          agree: (code: string, noun: string) =>
            `Folded ${code} into a ${noun} that already said it`,
          edit: (code: string) => `Reworded ${code}`,
          add: (code: string) => `Added ${code}`,
          remove: (code: string) => `Removed ${code} as stale or wrong`,
          retire: (code: string) => `Retired ${code}: it wasn't helping`,
        } as Record<string, (code: string, noun: string) => string>,
        unknownAction: (action: string, code: string | null) =>
          code ? `${action} on ${code}` : action,
        anEntry: (noun: string) => `a ${noun}`,
      },
      owners: {
        heading: "For owners",
        intro: (nounPlural: string) =>
          `Written ${nounPlural} that keep being shown but never help. The system never rewrites or archives them, so whether to rewrite one is up to its owner.`,
        none: (nounPlural: string) => `No written ${nounPlural} stand out as unhelpful.`,
        stats: (surfaced: number, offTopic: number, judged: number) =>
          `Shown ${surfaced} ${surfaced === 1 ? "time" : "times"} · judged off-topic ${offTopic} of ${judged}`,
      },
    },
  },
  blogPostPreview: {
    button: "Preview",
    title: "Preview",
    draft: "Draft",
    published: "Published",
    draftNotice: "Not published yet. Readers cannot see this.",
    deviceGroup: "Preview width",
    desktop: "Desktop",
    mobile: "Mobile",
    close: "Close",
    by: "By",
    untitled: "Untitled post",
    refresh: "Refresh",
    refreshing: "Refreshing…",
    updatedJustNow: "Updated just now",
    updatedAgo: (seconds: number) =>
      seconds < 60 ? `Updated ${seconds}s ago` : `Updated ${Math.floor(seconds / 60)} min ago`,
    refreshFailed: "Could not refresh. Try again.",
    savedVersionNote: "Showing the saved version",
  },
  blogShareReview: {
    button: "Share for review",
    rowAction: "Share",
    title: "Share for review",
    close: "Close",
    intro:
      "Anyone with this link can read this draft and leave suggestions. They do not need to sign in. It stops working when you turn it off or it expires.",
    publishedNotice: "This post is published and public. Share its public link instead.",
    linkLabel: "Link",
    publicLinkLabel: "Public link",
    copy: "Copy",
    copied: "Copied",
    copyFailed: "Could not copy. The link is selected, so you can copy it yourself.",
    expiryLabel: "Link works for",
    expiryOption: (days: number) => `${days} days`,
    create: "Create link",
    creating: "Creating…",
    expires: (date: string) => `Works until ${date}`,
    turnOff: "Turn off link",
    turnOffConfirm: "Turn this link off? People who have it will no longer see the draft.",
    turnOffYes: "Yes, turn off",
    turnOffCancel: "Keep it",
    extend: "Extend",
    extendLabel: "Extend by",
    loadFailed: "Could not load the sharing details.",
    actionFailed: "That did not work. Nothing changed.",
    suggestionsHeading: (open: number) => `Suggestions (${open} open)`,
    noSuggestions: "No suggestions yet. They appear here when someone sends one.",
    refreshSuggestions: "Refresh",
    markDone: "Mark as done",
    reopen: "Reopen",
    done: "Done",
  },

  // Agent Builder wizard: the roleplay's mode (Course Design Manual; same rules as Course Copilot).
  agentBuilderMode: {
    question: "Choose the roleplay's mode",
    help: "The mode sets the supports, the experience mode and how hard the character's states are to move through. You can change any of it on the left afterwards.",
    labels: {
      learning: "Learning",
      practice: "Practice",
      performance: "Performance",
      pre_assessment: "Pre-assessment",
      post_assessment: "Post-assessment",
    } as Record<string, string>,
    descriptions: {
      learning:
        "First try: reminders, the character's state shown and AI supervisor notes. Easiest states.",
      practice: "Supports start to fade: reminders and state shown, no supervisor notes.",
      performance: "No supports. The learner shows the skill on their own. Hardest states.",
      pre_assessment: "No supports. Measures the learner before the course.",
      post_assessment: "No supports. Measures the learner after the course.",
    } as Record<string, string>,
    loading: "Applying the mode…",
    failed:
      "The mode's settings could not be loaded. Pick it again, or set the supports on the left by hand.",
    applied: (label: string, supports: string[]) =>
      `${label} mode: ${supports.length ? supports.join(", ") : "no supports"}.`,
    supports: {
      reminders: "reminders",
      stateVisible: "character's state shown",
      supervisorNotes: "AI supervisor notes",
      states: 'states with a "Pulling away" state',
      none: "none",
    },
    noStatePrompt: "No states: no main prompt that reads states is available.",
    remindersHidden: "Reminders were switched off: none were written.",
    goalsUnavailable:
      "Agent test cases aren't available for your account, so the roleplay is generated without them. An administrator can switch on Agent Test Cases to use them.",
    noGoals: "No test cases",
    recommended: "Recommended",
    reasons: {
      assessmentAfter: "Your description reads like a final check, so no supports.",
      assessmentBefore: "Your description reads like a baseline before the course, so no supports.",
      performance: "The learner is meant to show the skill on their own.",
      firstTry: "Reads like a first try, so all supports are on and the states are easiest.",
      practice: "Most roleplays are practice: some support, fading as learners improve.",
    } as Record<string, string>,
  },

  // Agent Builder wizard: casting from the Character Library (same search and fit check as Course Copilot).
  /** Roleplay Pilot phase 3: the build's Consistency and Safety reviewers. */
  agentBuilderReview: {
    blockingTitle: "Publishing is blocked until these are fixed:",
    blockingHelp:
      "The safety review found these after one automatic fix. Edit the fields on the left, then check again. You can still save a draft.",
    checkAgain: "Check again",
    checking: "Checking…",
    recheckFailed: "The review could not run. Try again in a moment.",
    publishBlocked:
      "A safety problem from the review blocks publishing. Fix it in the Agent Builder tab and check again.",
  },
  agentBuilderCharacter: {
    question: "Choose the client",
    searching: "Looking for a matching character in the Character Library…",
    recommendedBecause: (reason: string) =>
      `The fit check recommends one character from the Character Library. ${reason}`.trim(),
    noneFits: (reason: string) =>
      `None of the closest library characters fits this roleplay, so a new one is suggested. ${reason}`.trim(),
    noMatch: "No library character matches this description, so a new character will be written.",
    searchFailed:
      "The Character Library couldn't be searched just now. You can write a new character, or pick one later in Basic Settings.",
    noVoices: "No voice yet: pick one in Language–Voice mapping.",
    newOption: "Write a new character",
    newOptionHelp: "From your description. It is not saved to the Character Library.",
    newAnswer: "A new character, written from my description",
    libraryAnswer: (name: string) => `${name}, from the Character Library`,
    briefNote: (name: string) =>
      `The client is the saved character ${name}. Keep every fact consistent with their saved profile:`,
    loadFailed: "That character could not be loaded. Pick it again, or write a new one.",
  },

  // Agent Builder wizard: which languages the client speaks, and the voice in each.
  agentBuilderLanguages: {
    question: "Choose the languages and voices",
    describeOption: "Decide from my description",
    describeHelp:
      "The agent reads which languages the client speaks and picks a voice in each to match them.",
    chooseOption: "Choose the languages and voices",
    chooseHelp: "Pick each language, and a voice for it or let the agent pick one.",
    agentPicksOption: "Agent picks a voice to match the client",
    agentPicks: "agent picks the voice",
    voiceFor: (language: string) => `Voice for ${language}`,
    pickOne: "Choose at least one language, or let the agent decide from your description.",
    fromDescriptionAnswer: "Decide from my description",
  },

  // Roleplay interview (Agent Builder tab, Copilot-style): the brief panel and the plan card.
  roleplayInterview: {
    welcome:
      "Tell me about the roleplay you want: who the learners are, the skill, and the client. I'll ask a few short questions, fill in the brief on the right and propose a plan for you to approve.",
    firstPlaceholder:
      "e.g. A practice roleplay for teachers talking to a withdrawn 15-year-old student…",
    placeholder: "Answer, or tell me anything else…",
    useSteps: "Use the quick steps instead",
    library: {
      title: "Character Library",
      help: "Search by name, job or situation, and pick who plays the client.",
      search: "Search characters",
      loading: "Loading characters…",
      failed:
        "The Character Library could not load. Try again, or pick another option on the card.",
      empty: "No characters match. Try another word, or close this and create a new character.",
      use: "Use this character",
      close: "Close",
      details: (age: number | string, gender: string, profession: string | null) =>
        [age ? `${age}` : "", gender, profession ?? ""].filter(Boolean).join(" · "),
      chose: (name: string) => `${name} (from the Character Library)`,
    },
    competencies: {
      title: "Competency library",
      help: "Every competency you can use, by cluster. Open one to see its behaviours.",
      search: "Search competencies",
      loading: "Loading competencies…",
      failed:
        "The competency library could not load. Try again, or pick another option on the card.",
      empty: "No competencies match. Try another word.",
      pick: "Add",
      picked: "Added ✓",
      pickHint: (limit: number) =>
        `Add up to ${limit} ${limit === 1 ? "competency" : "competencies"}, then use them.`,
      pickedSummary: (count: number, limit: number) => `${count} of ${limit} added`,
      limitReached: (limit: number) =>
        `A roleplay can be scored on ${limit === 1 ? "one more competency" : `${limit} more competencies`} at most. Remove one to add another.`,
      useSelected: (count: number) =>
        count > 1 ? `Use these ${count} competencies` : "Use this competency",
      close: "Close",
      noCluster: "Not in a cluster",
      yours: "Yours",
      showBehaviours: "Behaviours",
      hideBehaviours: "Hide behaviours",
      behavioursLoading: "Loading behaviours…",
      helpful: "Helpful",
      unhelpful: "Unhelpful",
      noBehaviours: "No behaviours mapped yet.",
      chose: (names: string | string[]) =>
        `${Array.isArray(names) ? names.join(", ") : names} (from the competency library)`,
      createOpened:
        "The Competencies page opened in a new tab. Create the competency there, then choose Browse the competency library to pick it.",
    },
    voices: {
      title: "Languages and voices",
      help: "Tick each language the client speaks. Pick a voice and listen to it, or let the agent pick one that matches the client.",
      agentPicks: "Agent picks a voice",
      voiceFor: (language: string) => `Voice for ${language}`,
      play: "Play",
      stop: "Stop",
      loading: "Loading…",
      chooseLink: "Choose voices",
      confirm: "Confirm languages and voices",
      confirmed: "Languages and voices chosen. You can change them in the Brief tab.",
      pickOne: "Tick at least one language.",
      pickedCount: (n: number) => (n === 1 ? "1 language" : `${n} languages`),
      otherIds: (ids: string[]) => `also language ids ${ids.join(", ")}`,
    },
    tabs: {
      label: "Roleplay agent",
      build: "Build",
      brief: "Brief",
      updated: "Updated",
      neededCount: (n: number) => `${n} needed`,
      noPlanYet: "The plan appears here once nothing is still needed.",
      planReady: (title: string) => `The plan is ready: ${title}.`,
      planApproved: "Plan approved: building the roleplay.",
      reviewPlan: "Review in Brief",
      stages: "Stages",
    },
    stagesTab: {
      intro:
        "Every stage of this roleplay chat: what happens there, what code checked, and why it passed or is waiting. Visible to platform admins only.",
      notStaged:
        "The interview stages are switched off, so the agent follows the prompt alone; the checks below are what the stages would have required.",
      noSession: "The stages appear once the chat has started.",
    },
    subtitle:
      "Describe the roleplay you want. I'll ask a few short questions, fill in the brief and propose a plan; approve it and I'll build the roleplay for you to review.",
    historyQuestion: "Roleplay interview",
    addedToLibrary: (name: string) =>
      `${name} is now in the Character Library, so other roleplays can use this character.`,
    libraryQuestion: "Character Library",
    historyAnswer: (competency: string, mode: string) =>
      `Plan approved: ${mode} roleplay for ${competency}. Building it now.`,
    startOver: "Start over",
    openFailed: "The interview couldn't be opened. Refresh the page to try again.",
    failed: "That turn didn't go through. Your answers are kept; send it again.",
    busy: "Still working on the last message. Wait for it to finish, then send again.",
    planChanged: "The brief changed since this plan. Ask for the plan again in the chat.",
    approveFailed: "The plan couldn't be approved. Try again.",
    brief: {
      title: "Roleplay brief",
      stillNeeded: "Still needed:",
      ready: "Ready for a plan",
      learners: "Learners",
      goal: "Learner's goal",
      competency: "Competency",
      mode: "Mode",
      difficulty: "Difficulty",
      client: "Client",
      setting: "Setting",
      languages: "Languages",
      duration: "Duration",
      durationValue: (minutes: number) =>
        minutes <= 5
          ? "Brief (2-5 min)"
          : minutes <= 10
            ? "Short (5-10 min)"
            : minutes <= 15
              ? "Medium (10-15 min)"
              : "Extended (15-25 min)",
      notes: "Notes",
      libraryCharacter: (name: string) => `${name} (Character Library)`,
    },
    plan: {
      heading: (version: number) => `Roleplay plan · v${version}`,
      hides: "Hides",
      opensUpWhen: "Opens up when",
      speaks: "Speaks",
      moments: "Moments the client must create",
      type: (name: string) => `Roleplay type: ${name}`,
      range: (lower: number, upper: number) => `${lower} to ${upper}`,
      starting: "Starts here",
      momentDetail: (state: string, target: string, temptation: string) =>
        `From "${state}" · practises: ${target} · tempts: ${temptation}`,
      temptations: "Temptations: moments that pull the learner towards an unhelpful response",
      identity: (age?: number, gender?: string) =>
        [age ? `${age} years old` : "", gender ?? ""].filter(Boolean).join(", "),
      states: "How the client opens up",
      pass: "What good practice looks like",
      helpful: "Helpful:",
      unhelpful: "Unhelpful:",
      opening: "Opening line:",
      supports: "Supports:",
      changeHint: "Want something different? Say it in the chat.",
      outOfDate:
        "The brief changed after this plan was drafted. The agent will propose an updated plan, or you can edit the states yourself.",
      editStatesButton: "Edit states",
      editStates: {
        help: "Rename states, change their guidelines or where each one ends, or add and remove states.",
        rulesLabel: "The rules every plan follows",
        rules: (min: number) =>
          `Every plan starts with Rupture (below 0, up to 0) and ends with Ready to end. Sessions start in the state after Rupture, at 0. Each state starts where the one before ends and is at least ${min} points wide. A plan has 3 to 8 states.`,
        name: "State",
        guidelines: "How the client behaves in this state",
        from: "From",
        to: "To",
        width: (width: number) => `${width} wide`,
        fixedName: "Every plan has this state. Its name can't change.",
        fromLinked: "Starts where the state before it ends.",
        ruptureEnds: "Rupture always ends at 0, where sessions start.",
        untitled: (position: number) => `State ${position}`,
        needsName: (position: number) => `State ${position} needs a name.`,
        needsGuidelines: (name: string) => `"${name}" needs guidelines.`,
        tooNarrow: (name: string, width: number, min: number) =>
          `"${name}" is ${width} wide. Every state needs at least ${min}.`,
        duplicate: (name: string) => `Two states are called "${name}".`,
        add: "+ Add a state before Ready to end",
        remove: "Remove",
        removeLabel: (name: string) => `Remove ${name}`,
        cancel: "Cancel",
        save: "Save states",
        saving: "Saving…",
        saved: "States saved. The plan is ready to approve.",
        saveFailed: "The states could not be saved. Try again.",
      },
      approve: "Approve and build",
      approving: "Starting…",
      approved: "Approved: building the roleplay on the left",
    },
  },
  roleplayAgentDifficulty: {
    EASY: "Beginner: clear openings, mild temptations",
    MEDIUM: "Intermediate: subtler openings, stronger temptations",
    HARD: "Advanced: ambiguous openings, strong temptations",
  } as Record<string, string>,

  // Agent Builder wizard: the frame around the questions.
  agentBuilderWizard: {
    title: "Build a roleplay with the agent",
    subtitle: "Answer 6 short questions. I'll fill in the roleplay; you review it and save.",
    showForm: "Show the form",
    describeHelp: "Who they are, why they're here, how they speak and behave.",
  },

  // Agent Builder wizard: a change asked for after generating (only the fields it is about).
  agentBuilderRevision: {
    planning: "Working out what to change…",
    failed: (error: string) =>
      `That change couldn't be made${error ? ` (${error})` : ""}. Nothing was changed; try again.`,
    kept: "Everything else is kept as it was, including your edits.",
    characterDetails: "Character details (name, age, gender)",
    settings: "Settings (difficulty, time limit, what the learner sees, toggles)",
    noSettingChanged: "no setting needed changing",
    voices: "Voices to match the character",
    noMatchingVoice: (language: string) => `no voice in ${language} fits; pick one on the form`,
    coverImage: "Cover image",
    coverImageStale: "still shows the previous character; make a new one on the form",
  },

  // Agent Builder wizard: the chat box, for anything the trainer wants the agent to know.
  agentBuilderChatBox: {
    placeholder: {
      default: "Tell the agent anything (e.g. she only speaks Kannada, no mention of family)…",
      mode: "Or tell the agent how this roleplay is used (e.g. this is the final check)…",
      character:
        "Or describe who you want (e.g. an older woman who speaks Kannada) to search again…",
      generate: "Ask for a change (e.g. make her more guarded). Only what it's about changes…",
      restored: "Ask for a change (e.g. make her more guarded). Only what it's about changes…",
    } as Record<string, string>,
    send: "Send",
    briefNotes: "The trainer's notes for this roleplay (follow every one):",
    regenerateHint:
      "Your notes are kept. Generate again to apply them: fields are rewritten on the left.",
    regenerate: "Generate again with your notes",
  },

  // Agent Builder wizard: the saved conversation, shown again when a roleplay is reopened.
  agentBuilderRestored: {
    summary: (when: string, applied: number, total: number, stopped: boolean) =>
      stopped
        ? `Generated on ${when}, stopped early: ${applied} of ${total} fields filled. Your edits on the left since then are kept.`
        : `Generated on ${when}: ${applied} of ${total} fields filled. Your edits on the left since then are kept.`,
    startOver: "Start a new generation",
    /** A roleplay built without the agent (the form, an older build, the Lab): it carries on. */
    continuing: (title: string) =>
      `Carrying on with "${title}" as it's built: its fields are on the left. Tell me what to change, for example "make the opening line warmer" or "more guarded about family", and I'll change only those fields.`,
    continuingFromLab: (code: string) =>
      `Its character, opening line and instructions came from Lab roleplay ${code}.`,
  },

  // Roleplay agent, carrying on: one-click suggestions for what a built roleplay still lacks.
  agentBuilderCarryOn: {
    languagesQuestion: (spoken: string) =>
      spoken
        ? `Learners can practise this in ${spoken}. Add another language?`
        : "Which language should learners practise this in?",
    addLanguage: (label: string) => `Add ${label}`,
    stepsTitle: "Or let me fill in what's missing:",
    styleSamples: (name: string) => `Write sample lines in ${name || "the client"}'s voice`,
    openingLines: "Add two more opening lines",
    fillers: "Add thinking fillers",
    reminders: "Write reminders for the learner",
    fillersFor: (label: string) => `Thinking fillers (${label})`,
    fillersLabel: (language: string) =>
      `Thinking fillers in ${language}: very short sounds or words the client says before answering, one per line`,
    remindersShown:
      "Reminders are shown to learners during the call. Turn them off under Reminders if this roleplay is an assessment.",
    backstory: "Write a fuller backstory",
    details: "Fill in profession and location",
    languageDone: (label: string, voice: string) =>
      `${label}: voice ${voice}. The title and description are translated into ${label} when you save.`,
    openingLinesIn: (label: string) => `Opening lines in ${label}`,
    styleSamplesFor: (label: string) => `Sample lines (${label})`,
    styleSamplesLabel: (language: string) =>
      `Sample lines in ${language}: short things the client says on the call, one per line`,
    detailsUnchanged: "Nothing new found in the role instruction.",
    warnings: "Add trigger warnings",
    warningsLabel:
      "Trigger warnings a learner sees before this call, chosen from the list, one per line",
    warningsNone: "None of the trigger warnings fit this roleplay.",
    warningsNoList: "No trigger warnings are set up to choose from.",
    assessment: "Write scoring events",
    assessmentRubric: "Write the scoring rubric",
    assessmentEmpty: "came back without any behaviours to score",
    cover: "Make a cover image",
    coverFlagged: "Its image check flagged it: look at it before publishing.",
    coverForbidden: "You don't have permission to generate cover images.",
    coverStillRunning: "Still generating. Pick it later from the image library.",
    guidance: {
      styleSamples: (name: string, language: string, prompt: string, script: string) =>
        `Write 4 short things ${name || "the client"} might say on this call, in ${language}, one per line, ` +
        "as natural spoken sentences in their own voice. Match how the role instruction below says they speak " +
        "(words, code-mixing, pace), but the language is " +
        language +
        ", even if the role instruction is in another one. " +
        (script === "Latin"
          ? "Write them in Latin letters."
          : `Write them in ${script} script; only English words the client mixes in may stay in Latin letters.`) +
        " Don't reveal anything they are holding back.\n\nRole instruction:\n" +
        prompt,
      fillers: (name: string, language: string, prompt: string, script: string) =>
        `Write 8 thinking fillers ${name || "the client"} might say in ${language} the moment before answering, ` +
        "one per line: very short (one to three words), like a sound or a word of thinking, never a sentence. " +
        "The language is " +
        language +
        ", even if the role instruction below is in another one. " +
        (script === "Latin"
          ? "Write them in Latin letters."
          : `Write every filler in ${script} script only, with no other letters at all: the voice reads ` +
            "other letters out one by one.") +
        "\n\nRole instruction:\n" +
        prompt,
      warnings: (list: string, prompt: string) =>
        "Choose the trigger warnings a learner should see before this practice call: only topics the " +
        "call really involves, said or held back by the client. Choose only from the list below, " +
        'written exactly as listed, one per line, nothing else. If none fit, write "none".' +
        "\n\nList:\n" +
        list +
        "\n\nRole instruction:\n" +
        prompt,
      wrongScript: (script: string) =>
        `Your last answer was not written in ${script} script. Write every line in ${script} script.`,
      reminders: (about: string) =>
        "Write 4 short reminders for the learner (the counselor) practising this call, one per line: what good " +
        'practice looks like with this client, in a few words each (for example "Ask before giving advice"). ' +
        "Don't name or hint at anything the client is holding back.\n\nThe roleplay:\n" +
        about,
      keepAsIs:
        "Don't change these lines: return them exactly as they are, one per line. Only the translation is wanted.",
      openingLines:
        "Add two more opening lines the client might start the call with: the same person, mood and voice, " +
        "each a little different. Keep the existing first line exactly as it is and first. One line each.",
      backstory: (prompt: string) =>
        "Write the client's backstory in 120 to 220 words, third person, using only facts in the role " +
        "instruction below: who they are, their life, what is going on, what they hold back and why. " +
        "Don't invent new facts.\n\nRole instruction:\n" +
        prompt,
      details: (prompt: string) =>
        "Fill in profession and currentLocation from the role instruction below, only if it says them. " +
        'profession is a short job or study title (for example "B.Com student"). currentLocation is the town ' +
        'or city they live in (for example "Bhopal"), never where they are sitting or the scene of the call. ' +
        "Keep every other detail exactly as it is.\n\nRole instruction:\n" +
        prompt,
    },
  },

  // Agent Builder wizard: example actor descriptions and what to review after generating.
  agentBuilderSuggestions: {
    ideasTitle: "Not sure where to start? Pick one and edit it:",
    ideas: [
      {
        label: "Withdrawn student",
        text: 'Aarav, 15, a Class 10 student who has been quiet and withdrawn for two weeks. His marks have dropped and he wrote "what\'s the point of anything" in his notebook. He stays after class when his teacher asks to talk. He is polite but gives short answers, avoids eye contact and changes the subject if pushed.',
      },
      {
        label: "Caller in crisis",
        text: "Meera, 32, calls a helpline late at night after an argument with her husband. She is crying, says she feels trapped and that everyone would be better off without her. She is wary of being judged and hangs up if the responder lectures her, but opens up when she feels heard.",
      },
      {
        label: "Worried parent",
        text: "Ramesh, 48, a farmer whose 19-year-old son has stopped eating and sleeps most of the day. He thinks it is laziness and wants advice on how to make him work. He is respectful but sceptical of mental health, and uses local words for stress.",
      },
      {
        label: "Exhausted health worker",
        text: "Lakshmi, 41, an ASHA worker who has looked after many families through a hard season. She says she is fine but is irritable, not sleeping and has started to dread work. She downplays her own needs and turns the conversation back to others.",
      },
    ],
    nextTitle: "Suggestions before you save",
    next: {
      noTitle: "Add a title, so trainers can find this roleplay in Studio.",
      noOpening: "Add an opening line: the character needs something to say first.",
      longOpening:
        "Shorten the first opening line. It is read aloud, and a long one keeps the learner waiting.",
      noVoice:
        "Pick a voice for each language in Language–Voice mapping. You can't publish without one.",
      fewStates: (count: number) =>
        `Only ${count} state${count === 1 ? "" : "s"}. Add one or two so the character can open up step by step.`,
      fewReminders: (count: number) =>
        `Only ${count} reminder${count === 1 ? "" : "s"}. Learning and practice work best with three or more short ones.`,
      supportsInAssessment:
        "Supports are on, but this is a performance or assessment roleplay. Switch off reminders, state shown and supervisor notes.",
      preview:
        "Play it once in Preview: try one helpful and one unhelpful reply and watch the state change.",
    },
  },
  /** Roadmap → Product Manual: the reader, its chat, drafts tray, change log, map and settings. */
  productManual: {
    tab: "Product Manual",
    title: "Product Manual",
    intro: "How the product works, organised by what people set out to do.",
    loading: "Loading the manual",
    searchShortcut: "Search the manual (Ctrl or Cmd + K)",
    modeLabel: "View",
    // Reader states
    emptyManual: "The manual hasn't been filled in yet.",
    emptyManualHint: "Pages appear here once they are imported or written by the manual's agent.",
    unknownPage: "This page isn't in the manual. Search for it or ask.",
    loadFailed: "The manual didn't load.",
    pageLoadFailed: "This page didn't load.",
    retry: "Try again",
    search: "Search",
    ask: "Ask",
    askAria: "Ask the manual (Ctrl or Cmd + /)",
    closeAsk: "Close the chat",
    // Header
    map: "Map",
    reader: "Reader",
    whatChanged: "What changed",
    moreActions: "More actions",
    askAboutSelection: "Ask about the selected text",
    draftFromSelection: "Start a draft idea from the selected text",
    noSelection: "Select some text in the page first.",
    settings: "Manual settings",
    openContents: "Contents",
    // Meta row
    updated: (when: string) => `Updated ${when}`,
    checked: (when: string) => `Checked against the code ${when}`,
    notChecked: "Not yet checked",
    shipsNext: "Ships in next release",
    shipsNextDot: "Ships in next release",
    breadcrumb: "Where this page sits",
    onThisPage: "On this page",
    related: "Related",
    backlinks: "Pages that link here",
    inThisSection: "In this section",
    previous: "Previous",
    next: "Next",
    pagerLabel: "Pages in this section",
    // Tree rail
    tree: {
      label: "Manual contents",
      filters: "Filter pages",
      role: "Role",
      surface: "Surface",
      all: "All",
      clearFilters: "Clear filters",
      noMatches: "No pages match these filters.",
      expand: (title: string) => `Show pages in ${title}`,
      collapse: (title: string) => `Hide pages in ${title}`,
      recentChanges: "Recent changes",
      home: "Manual home",
    },
    home: {
      sections: "Sections",
      pages: (count: number) => `${count} page${count === 1 ? "" : "s"}`,
    },
    // Wikilink preview
    previewLabel: (title: string) => `Preview of ${title}`,
    // Search palette
    palette: {
      label: "Search the manual",
      placeholder: "Search the manual",
      results: "Results",
      recent: "Recently read",
      noRecent: "Pages you read show up here.",
      noResults: "Nothing in the manual matches.",
      searching: "Searching",
      failed: "Search didn't work. Try again.",
      ask: (query: string) => `Ask the manual about “${query}”`,
      askEmpty: "Ask the manual a question",
      hint: "↑ ↓ to move · Enter to open · Esc to close",
      close: "Close search",
    },
    // Selection menu
    selection: {
      label: "Selected text",
      ask: "Ask about this",
      draft: "Start a draft idea",
      draftPrompt: "Help me turn this into a rough idea",
      askPrompt: "Explain this part, and how it works in the product",
    },
    // Chat
    chat: {
      label: "Ask the manual",
      title: "Ask the manual",
      newChat: "New chat",
      conversations: "Past chats",
      noConversations: "No past chats yet.",
      untitled: "Untitled chat",
      deleteChat: "Delete this chat",
      deleteTitle: "Delete this chat?",
      deleteBody: "The chat and its unsaved draft ideas go. Saved drafts stay in My drafts.",
      deleteConfirm: "Delete",
      cancel: "Cancel",
      deleted: "Chat deleted.",
      deleteFailed: "The chat wasn't deleted. Try again.",
      loadFailed: "That chat didn't open. Try again.",
      placeholder: "Ask how something works",
      send: "Send",
      stop: "Stop",
      stopped: "Stopped.",
      you: "You",
      manual: "Manual",
      thinking: (seconds: number) => (seconds < 2 ? "Thinking" : `Thinking · ${seconds} s`),
      lookedAt: (count: number) => `Looked at ${count} thing${count === 1 ? "" : "s"}`,
      couldntCheck: "Couldn't check that",
      sources: "From the manual",
      edited: (title: string) => `Edited ${title}`,
      undo: "Undo",
      undone: (title: string) => `${title} is back to how it was.`,
      undoFailed: "That edit wasn't undone. Open What changed to restore it.",
      viewChange: "View change",
      busy: "Another message is still being answered. Wait for it to finish, then send again.",
      failed: "That answer didn't come through. Try again.",
      dropped: "The answer was cut off. Try again.",
      forbidden: "You can't use the manual's chat.",
      tooLong: (max: number) => `Keep a message under ${max} characters.`,
      context: (title: string) => `About: ${title}`,
      quoted: "Quoted",
      starters: [
        "How does a learner start a roleplay?",
        "What can an organisation admin change on their own?",
        "Which parts of the product are shipping in the next release?",
      ],
      usageStarter: "How many people used roleplays last week?",
      starterTitle: "Try asking",
    },
    // Drafts tray
    drafts: {
      label: "Draft ideas from this chat",
      title: "Draft ideas",
      count: (count: number) => `${count} draft${count === 1 ? "" : "s"}`,
      show: "Show draft ideas",
      hide: "Hide draft ideas",
      edit: "Edit",
      done: "Done",
      titleField: "Title",
      textField: "Idea",
      saveToHub: "Save to the Product Hub",
      saving: "Saving",
      saved: "Saved as",
      savedToHub: "Saved to the Product Hub.",
      openHubIdea: "Open the idea",
      openDraft: (code: string) => `Open ${displayCode(code)}`,
      dismiss: "Dismiss",
      dismissed: "Dismissed",
      saveFailed: "The idea wasn't saved. Try again.",
      dismissFailed: "That idea wasn't dismissed. Try again.",
      needsHub: "Saving ideas needs access to the Product Hub.",
      related: "Related pages",
    },
    // Change log
    changes: {
      title: (page: string) => `What changed: ${page}`,
      recentTitle: "Recent changes",
      close: "Close",
      empty: "No changes recorded yet.",
      loadFailed: "The change log didn't load.",
      reverted: "Reverted",
      current: "Current",
      restore: "Restore this version",
      actions: "Version actions",
      confirmTitle: "Restore this version?",
      confirmBody: (when: string) =>
        `The page goes back to how it read ${when}. This is saved as a new change, so it can be undone too.`,
      confirm: "Restore",
      cancel: "Cancel",
      restored: "Version restored.",
      restoreFailed: "The version wasn't restored. Try again.",
      noReason: "No reason given",
    },
    // Map
    mapView: {
      label: "Map of the manual",
      legendSection: "Section",
      legendPage: "Page",
      legendLink: "Links to",
      legend: "Legend",
      noLinks: "No links between pages yet.",
      noLinksHint: "Pages that mention each other will be joined here.",
      fallback: "The map didn't load, so here is the list of pages and their links.",
      linksTo: "Links to",
      other: "Other pages",
      loading: "Drawing the map",
      loadFailed: "The map didn't load.",
    },
    // State banner + footer
    state: {
      lastChecked: (when: string) => `Weekly update last ran ${when}`,
      gaps: (count: number) =>
        `${count} question${count === 1 ? "" : "s"} the manual couldn't answer`,
    },
    // Admin drawer
    admin: {
      title: "Manual settings",
      close: "Close",
      enabled: "Weekly updates",
      enabledHelp:
        "When on, an agent checks pages against the code each Monday and applies proposals.",
      on: "On",
      off: "Off",
      budget: "Monthly budget (USD)",
      budgetHelp:
        "Shared by the chat's edits and the weekly agent. At the cap, edits stop until next month (IST).",
      budgetInvalid: "Enter a number from 1 to 2000.",
      saveSettings: "Save",
      saved: "Settings saved.",
      saveFailed: "Settings weren't saved. Try again.",
      spend: "This month",
      spent: (spent: string, budget: string) => `${spent} of ${budget} spent`,
      reserved: (reserved: string) => `${reserved} held for a run in progress`,
      runNow: "Run now",
      running: "Running",
      runStarted: "The agent is running. Recent runs update when it finishes.",
      runBusy: "A run is already going.",
      runFailed: "The run didn't start. Try again.",
      runs: "Recent runs",
      noRuns: "No runs yet.",
      importTitle: "Import pages",
      importHelp:
        "Add or update pages from a JSON file. A page with the same address is updated; identical pages are left alone.",
      importChoose: "Choose file",
      importChosen: (name: string, count: number) =>
        `${name} · ${count} ${count === 1 ? "page" : "pages"}`,
      importRun: (count: number) => `Import ${count} ${count === 1 ? "page" : "pages"}`,
      importRunning: (done: number, total: number) => `Importing… part ${done} of ${total}`,
      importDone: (created: number, updated: number, unchanged: number) =>
        `${created} added · ${updated} updated · ${unchanged} unchanged`,
      importRefused: "Pages that were refused",
      importMore: (count: number) => `and ${count} more`,
      importFailed:
        "The import stopped part-way. Parts sent before the problem were saved. Try again.",
      importNotJson: "That file isn't valid JSON.",
      importShape: 'Expected a list of pages, or an object with a "pages" list.',
      importEmpty: "The file has no pages.",
      importTooBig: "That file is too large to import.",
      importTooMany: "Too many pages in one file (the limit is 1000).",
      importBadPage: (position: number) =>
        `Page ${position} needs a title and an address made of lowercase letters, numbers and dashes.`,
      proposals: "Open proposals",
      noProposals: "No open proposals.",
      dismissProposal: "Dismiss",
      proposalDismissed: "Proposal dismissed.",
      keys: "Connect a coding agent",
      keysHelp:
        "Lets Claude Code, Cursor, Codex or any coding agent that supports MCP suggest manual updates when it changes the product. It can read the manual and send suggestions. It can't edit pages.",
      loadFailed: "This didn't load.",
    },
  },
  // The Handbook staff screen (`/book/ai`, plans/book-ai §10–§11). Part 1: Overview and Documents.
  // Words follow plans/book-ai §11: Handbook, Key points, Add documents, Waiting / Reading / Ready /
  // Couldn't read. Calm, specific, no blame, and always what to do next.
  handbook: {
    // COPY: needs approval
    pageTitle: "Handbook",
    // COPY: needs approval
    pageIntro: "Add documents and we turn them into a handbook your readers can follow.",
    // COPY: needs approval
    tabsLabel: "Handbook sections",
    tabs: {
      // COPY: needs approval
      overview: "Overview",
      // COPY: needs approval
      documents: "Documents",
      // COPY: needs approval
      handbook: "Handbook",
      // COPY: needs approval
      versions: "Versions",
      // COPY: needs approval
      settings: "Settings",
    },
    visibility: {
      // COPY: needs approval
      hidden: "Hidden from readers",
      // COPY: needs approval
      live: "Live",
      // COPY: needs approval
      hiddenTip: "Readers see “being prepared” until the handbook is made live.",
      // COPY: needs approval
      liveTip: "Readers can open the handbook.",
    },
    // COPY: needs approval
    loading: "Loading the Handbook…",
    loadFailed: {
      // COPY: needs approval
      title: "We couldn't load the Handbook.",
      // COPY: needs approval
      body: "Nothing was lost. Check your connection and try again.",
      // COPY: needs approval
      retry: "Try again",
    },
    steps: {
      // COPY: needs approval
      heading: "How this works",
      // COPY: needs approval
      one: "Add documents",
      // COPY: needs approval
      oneBody: "PDF or EPUB. They're never stored or shown.",
      // COPY: needs approval
      two: "We read them",
      // COPY: needs approval
      twoBody: "We keep short key points, never the document itself.",
      // COPY: needs approval
      three: "Update the handbook",
      // COPY: needs approval
      threeBody: "We write it for readers. Make it live when ready.",
      // COPY: needs approval
      youAreHere: "You are here",
    },
    drop: {
      // COPY: needs approval
      title: "Drop PDF or EPUB files here",
      // COPY: needs approval
      or: "or",
      // COPY: needs approval
      choose: "Choose files",
      // COPY: needs approval
      chooseMore: "Add documents",
      // COPY: needs approval
      overlay: "Drop to add these documents",
      // COPY: needs approval
      privacy:
        "Documents are never stored or shown. We keep only short key points, and the file's name is never sent to us.",
      // COPY: needs approval
      limits: (maxMb: number) => `PDF or EPUB, up to ${maxMb} MB each.`,
      // COPY: needs approval
      zoneLabel: "Add documents",
    },
    overview: {
      // COPY: needs approval
      statusLine: (visibility: string, version: number | null, updated: string | null) =>
        version === null
          ? `Handbook: ${visibility} · No version yet`
          : `Handbook: ${visibility} · Version ${version}${updated ? ` · Updated ${updated}` : ""}`,
      // COPY: needs approval
      emptyHeadline: "Add your first documents",
      // COPY: needs approval
      emptyBody: "Start with a few PDF or EPUB files. You can add more at any time.",
      // COPY: needs approval
      readingHeadline: (done: number, total: number) =>
        `Reading ${done} of ${total} ${total === 1 ? "document" : "documents"}…`,
      // COPY: needs approval
      readingBody:
        "You can leave this page. We keep reading, and the Documents tab shows each one.",
      // COPY: needs approval
      readyFirstHeadline: (n: number) =>
        `${n} ${n === 1 ? "document is" : "documents are"} ready. Build the first version.`,
      // COPY: needs approval
      readyFirstBody:
        "Preview it first. Previewing is free: it shows the planned sections and what writing them may cost, before anything is spent.",
      // COPY: needs approval
      pendingHeadline: (n: number) =>
        `${n} new ${n === 1 ? "document is" : "documents are"} ready.`,
      // COPY: needs approval
      nudgeHeadline: (n: number) =>
        `${n} new ${n === 1 ? "document is" : "documents are"} ready — worth updating.`,
      // COPY: needs approval
      pendingBody:
        "Preview the changes first. It's free, and shows which chapters would change and what it may cost.",
      // COPY: needs approval
      previewFirst: "Preview the handbook",
      // COPY: needs approval
      previewChanges: "Preview changes",
      // COPY: needs approval
      makeLive: "Make live",
      // COPY: needs approval
      hiddenBannerTitle: "Not visible to readers",
      // COPY: needs approval
      hiddenBannerBody: "Readers see “being prepared” until you make the handbook live.",
      // COPY: needs approval
      upToDateHiddenHeadline: "The handbook is written, and hidden from readers.",
      // COPY: needs approval
      upToDateHiddenBody:
        "Read it through on the Handbook tab. When you're happy, make it live. You can hide it again at any time.",
      // COPY: needs approval
      runningHeadlineFirst: "Writing the first version…",
      // COPY: needs approval
      runningHeadline: "Updating the handbook…",
      // COPY: needs approval
      runningBody:
        "You can leave this page. The update keeps going, and this page shows where it is when you come back. Readers keep seeing the current version until it's done.",
      // COPY: needs approval
      pausedHeadline: (done: number, total: number, cap: string) =>
        `Stopped at ${done} of ${total} chapters to stay under your ${cap} limit.`,
      // COPY: needs approval
      pausedHeadlineNoProgress: (cap: string) => `Stopped to stay under your ${cap} limit.`,
      // COPY: needs approval
      pausedBody:
        "Nothing was published; finished work is kept. Raise the limit to continue from where it stopped. Kept chapters aren't paid for again.",
      // COPY: needs approval
      raiseAndContinue: "Raise limit and continue",
      failed: {
        // COPY: needs approval
        processing_failed: "The update stopped because of a problem on our side.",
        // COPY: needs approval
        model_output_unusable:
          "The update stopped: the writing model gave answers we couldn't use.",
        // COPY: needs approval
        no_material: "The update stopped: there were no key points to write from.",
        // COPY: needs approval
        fallback: "The update stopped before it finished.",
      },
      // COPY: needs approval
      failedBodyKept: (kept: number) =>
        `Nothing was published, and readers still see the current version. ${kept} ${kept === 1 ? "chapter" : "chapters"} already written ${kept === 1 ? "is" : "are"} kept and won't be paid for again. Try again to continue from where it stopped.`,
      // COPY: needs approval
      failedBodyNone:
        "Nothing was published, and readers still see the current version. Nothing was lost. Try again to continue.",
      // COPY: needs approval
      failedBodyNoMaterial:
        "Nothing was published. Add documents, wait until they're read, then preview again.",
      // COPY: needs approval
      tryAgain: "Try again",
      // COPY: needs approval
      heldHeadline: (n: number) =>
        n === 0
          ? "The new version needs attention before it can go live."
          : `${n} ${n === 1 ? "chapter needs" : "chapters need"} attention before this can go live.`,
      // COPY: needs approval
      heldBody:
        "The quality check held the new version back. Readers still see the current version, and nothing was lost.",
      // COPY: needs approval
      reviewIssues: "Review issues",
      // COPY: needs approval
      stopUpdate: "Stop this update",
      // COPY: needs approval
      cancelledNote:
        "The last update was stopped. Nothing was published; chapters it had already written are kept and won't be paid for again.",
      // COPY: needs approval
      doneLive: (n: number) => `Version ${n} is live.`,
      // COPY: needs approval
      doneHidden: (n: number) => `Version ${n} is ready.`,
      // COPY: needs approval
      doneHiddenBody: "Readers can't see it yet. Make the handbook live when you're happy with it.",
      // COPY: needs approval
      doneNoChange:
        "The update finished. Nothing readers see had changed, so no new version was made and nothing more was spent.",
      // COPY: needs approval
      reviewChanges: "Review changes",
      // COPY: needs approval
      restorePrevious: "Restore previous version",
      // COPY: needs approval
      flagsHeading: "Reader flags",
      // COPY: needs approval
      flagsNew: (n: number) => (n === 0 ? "No new flags" : `${n} new`),
      // COPY: needs approval
      seeFlags: "See reader flags",
      // COPY: needs approval
      issuesAttention: (n: number) =>
        `The quality check found ${n} ${n === 1 ? "problem" : "problems"} in the new version.`,
      // COPY: needs approval
      seeIssues: "See what it found",
      // COPY: needs approval
      upToDateHeadline: "The handbook is up to date.",
      // COPY: needs approval
      upToDateBody: "Add more documents whenever you have them.",
      // COPY: needs approval
      noneReadableHeadline: "None of your documents could be read yet.",
      // COPY: needs approval
      noneReadableBody: "The Documents tab says why for each one, and what to do.",
      // COPY: needs approval
      addDocuments: "Add documents",
      // COPY: needs approval
      seeDocuments: "See documents",
      counters: {
        // COPY: needs approval
        documents: "Documents",
        // COPY: needs approval
        keyPoints: "Key points",
        // COPY: needs approval
        chapters: "Chapters",
        // COPY: needs approval
        needAttention: "Need attention",
      },
      // COPY: needs approval
      keyPointsTip:
        "Short ideas we wrote in our own words from your documents. The handbook is written from these.",
      // COPY: needs approval
      attentionHeading: "Needs attention",
      // COPY: needs approval
      attentionBody: (n: number) =>
        `${n} ${n === 1 ? "document" : "documents"} couldn't be read. See why on the Documents tab.`,
    },
    documents: {
      // COPY: needs approval
      heading: "Documents",
      // COPY: needs approval
      empty: "No documents yet. Drop PDF or EPUB files here to begin.",
      // COPY: needs approval
      tableLabel: "Documents",
      columns: {
        // COPY: needs approval
        document: "Document",
        // COPY: needs approval
        type: "Type",
        // COPY: needs approval
        pages: "Pages",
        // COPY: needs approval
        added: "Added",
        // COPY: needs approval
        status: "Status",
        // COPY: needs approval
        keyPoints: "Key points",
        // COPY: needs approval
        inVersion: "In version",
        // COPY: needs approval
        actions: "Actions",
      },
      // COPY: needs approval
      selectAll: "Select all documents",
      // COPY: needs approval
      selectRow: (label: string) => `Select ${label}`,
      // COPY: needs approval
      selected: (n: number) => `${n} selected`,
      // COPY: needs approval
      clearSelection: "Clear selection",
      // COPY: needs approval
      removeSelected: "Remove selected",
      // COPY: needs approval
      retrySelected: "Try again",
      // COPY: needs approval
      rowActions: (label: string) => `Actions for ${label}`,
      pagesUnknown: "—",
      // COPY: needs approval
      waitingForUpdate: "Waiting for next update",
      notInVersion: "—",
      // COPY: needs approval
      included: "Included",
      // COPY: needs approval
      inVersion: (n: number) => `In version ${n}`,
      // COPY: needs approval
      sessionName:
        "Shown only on this screen. We never receive, save or log it, and it's gone when you reload.",
      // COPY: needs approval
      stuckUpload: "This upload didn't finish. Remove it and add the file again.",
      // COPY: needs approval
      keyPointsCount: (n: number) => n.toLocaleString("en-US"),
    },
    status: {
      // COPY: needs approval
      waiting: "Waiting",
      // COPY: needs approval
      reading: "Reading",
      // COPY: needs approval
      ready: "Ready",
      // COPY: needs approval
      failed: "Couldn't read",
      // COPY: needs approval
      duplicate: "Duplicate",
      // COPY: needs approval
      sending: (percent: number) => `Sending ${percent}%`,
      // COPY: needs approval
      preparing: "Getting ready…",
      // COPY: needs approval
      waitingTip: "In the queue. Reading starts on its own, usually within a minute.",
      // COPY: needs approval
      readingTip: "We're reading this and writing down its key points.",
      // COPY: needs approval
      readyTip: "We kept its key points. The file itself isn't kept.",
      // COPY: needs approval
      failedTip: "Something stopped us reading this document. The line under it says what to do.",
      // COPY: needs approval
      duplicateTip: "This is the same file as one you already added, so it was skipped.",
    },
    errors: {
      // COPY: needs approval
      scanned_pdf: "This PDF is a scan with no readable text. We can't read it yet.",
      // COPY: needs approval
      protected_file: "This file is protected. Remove the protection and add it again.",
      // COPY: needs approval
      unreadable: "We couldn't read this file. Check that it opens normally, then add it again.",
      // COPY: needs approval
      too_long: "This document is too long. Split it into parts and add them separately.",
      // COPY: needs approval
      no_key_points: "We couldn't find ideas worth keeping in this document.",
      // COPY: needs approval
      upload_incomplete: "The upload didn't finish. Add the file again.",
      // COPY: needs approval
      processing_failed: "Something went wrong while reading this. You can try again.",
      // COPY: needs approval
      fallback: "We couldn't read this document. You can remove it and add it again.",
      // COPY: needs approval
      duplicate: (label: string) => `Already added as ${label}.`,
      // COPY: needs approval
      duplicateUnknown: "Already added.",
      // COPY: needs approval
      wrongType: "Only PDF and EPUB files can be added.",
      // COPY: needs approval
      tooBig: (maxMb: number) =>
        `This file is over ${maxMb} MB. Split it into parts and add them separately.`,
      // COPY: needs approval
      empty: "This file is empty.",
      // COPY: needs approval
      uploadFailed: "The upload didn't finish. Check your connection, then try again.",
      // COPY: needs approval
      serverRefused: "We couldn't add this file. Try again in a moment.",
    },
    actions: {
      // COPY: needs approval
      editAlias: "Edit alias",
      // COPY: needs approval
      addAlias: "Add alias",
      // COPY: needs approval
      retry: "Try again",
      // COPY: needs approval
      remove: "Remove from handbook",
      // COPY: needs approval
      dismiss: "Dismiss",
      // COPY: needs approval
      aliasTip:
        "A private code only your team sees, to tell documents apart. Use a code, not the real title. It's never shown to readers or sent to a model.",
      // COPY: needs approval
      removeTip:
        "Deletes this document's key points. We don't keep the file, so you'd need to add it again to bring it back.",
      // COPY: needs approval
      retryTip: "Reads this document again.",
    },
    alias: {
      // COPY: needs approval
      title: (label: string) => `Alias for ${label}`,
      // COPY: needs approval
      field: "Alias",
      // COPY: needs approval
      hint: "Optional. Use a private code, not the real title.",
      // COPY: needs approval
      save: "Save",
      // COPY: needs approval
      cancel: "Cancel",
      // COPY: needs approval
      failed: "We couldn't save the alias. Try again.",
    },
    removeDialog: {
      // COPY: needs approval
      title: (label: string) => `Remove ${label} from the handbook?`,
      // COPY: needs approval
      titleMany: (n: number) => `Remove ${n} documents from the handbook?`,
      // COPY: needs approval
      body: (keyPoints: number) =>
        keyPoints > 0
          ? `Its ${keyPoints.toLocaleString("en-US")} key points will be deleted.`
          : "Its key points will be deleted.",
      // COPY: needs approval
      bodyMany: "Their key points will be deleted.",
      // COPY: needs approval
      cantUndo:
        "This can't be undone. We don't keep the file, so you'd need to add it again to bring it back.",
      // COPY: needs approval
      cantUndoMany:
        "This can't be undone. We don't keep the files, so you'd need to add them again to bring them back.",
      // COPY: needs approval
      cancel: "Cancel",
      // COPY: needs approval
      confirm: "Remove",
      // COPY: needs approval
      failed: "We couldn't remove that. Nothing was changed. Try again.",
    },
    toast: {
      // COPY: needs approval
      removed: (n: number) => (n === 1 ? "Document removed." : `${n} documents removed.`),
      // COPY: needs approval
      retried: (n: number) => (n === 1 ? "Reading it again." : `Reading ${n} documents again.`),
      // COPY: needs approval
      retryFailed: "We couldn't try that again. Add the file again instead.",
    },
    // The quality check's codes, one plain sentence each (CONTRACT "Engine behaviour").
    gates: {
      // COPY: needs approval
      diagram_broken: "A diagram can't be drawn.",
      // COPY: needs approval
      diagram_alt_missing: "A diagram has no text description for people who can't see it.",
      // COPY: needs approval
      dead_link: "A link points to a chapter that doesn't exist.",
      // COPY: needs approval
      word_count: "The chapter is too short or too long to read well.",
      // COPY: needs approval
      missing_in_short: "The “In short” summary is missing.",
      // COPY: needs approval
      missing_takeaways: "The key takeaways are missing.",
      // COPY: needs approval
      copy_overlap: "Some wording is too close to the key points it was written from.",
      // COPY: needs approval
      source_reference: "The wording names or hints at where the material came from.",
      // COPY: needs approval
      views_format: "The “Where views differ” part isn't set out the way readers see it.",
      // COPY: needs approval
      raw_html: "The chapter contains code that readers' pages won't show.",
      // COPY: needs approval
      ia_limits:
        "The outline breaks the handbook's shape: one heading has too many or too few items under it.",
      // COPY: needs approval
      cycle: "Two chapters each say the other should be read first.",
      // COPY: needs approval
      too_few_key_points: "A chapter has too few key points to stand on its own.",
      // COPY: needs approval
      missing_chapter: "A chapter in the outline wasn't written.",
      // COPY: needs approval
      fallback: "Something in this version needs a look.",
    },
    issues: {
      // COPY: needs approval
      heading: "What the quality check found",
      // COPY: needs approval
      wholeBook: "The whole handbook",
      // COPY: needs approval
      openChapter: "Open chapter",
      // COPY: needs approval
      hideChapter: "Hide chapter",
      // COPY: needs approval
      hidden: "Hidden",
      // COPY: needs approval
      rewriteExplain: (cap: string) =>
        `Rewriting writes the chapters with problems once more, then checks again. It costs a little, and stays under your ${cap} limit.`,
      // COPY: needs approval
      hideExplain:
        "Or hide a chapter: hidden chapters are left out of the check, so the rest can go live. You can show it again at any time.",
      // COPY: needs approval
      rewrite: "Rewrite and check again",
      // COPY: needs approval
      close: "Close",
    },
    preview: {
      // COPY: needs approval
      working: "Working out what would change…",
      // COPY: needs approval
      failed: "We couldn't work out the changes. Nothing was spent. Try again.",
      // COPY: needs approval
      noKeyPoints:
        "There are no key points to write from yet. Wait until your documents are read, then try again.",
      // COPY: needs approval
      inProgress:
        "An update is already running, perhaps started by someone else. Its progress is shown here.",
      // COPY: needs approval
      stale:
        "This preview is out of date because something changed since. Preview again: it's free.",
      // COPY: needs approval
      previewAgain: "Preview again",
      // COPY: needs approval
      firstHeading: "The first version",
      // COPY: needs approval
      firstSummary: (sections: number, chapters: number) =>
        `${sections} ${sections === 1 ? "section" : "sections"}, about ${chapters} ${chapters === 1 ? "chapter" : "chapters"}.`,
      // COPY: needs approval
      firstNote:
        "Section names here are working labels. The real titles are written during the update.",
      // COPY: needs approval
      updateHeading: "What this update would change",
      // COPY: needs approval
      updateSummary: (changed: number, added: number, merged: number, removed: number) =>
        `${changed} ${changed === 1 ? "chapter" : "chapters"} will change, ${added} new, ${merged} merged, ${removed} removed`,
      // COPY: needs approval
      changedHeading: "Will change",
      // COPY: needs approval
      addedHeading: "New material",
      // COPY: needs approval
      mergedHeading: "Will be merged",
      // COPY: needs approval
      mergedInto: (into: string) => `Into “${into}”`,
      // COPY: needs approval
      removedHeading: "No key points left",
      // COPY: needs approval
      notYetNote:
        "New material and chapters with no key points left are listed so you know about them. This update rewrites the changed chapters only; adding, merging and removing chapters comes in a later release.",
      // COPY: needs approval
      nothing:
        "Nothing would change. Every chapter already matches your key points, so there's nothing to pay for.",
      // COPY: needs approval
      free: "Nothing has been spent. Previewing is free.",
      // COPY: needs approval
      estimate: "Estimated cost",
      // COPY: needs approval
      estimateFor: (chapters: number) =>
        `for writing ${chapters} ${chapters === 1 ? "chapter" : "chapters"}`,
      // COPY: needs approval
      belowEstimate:
        "This is below the estimate, so the update will probably stop before it finishes. That's safe: nothing is published, and finished chapters are kept.",
      // COPY: needs approval
      cancel: "Cancel",
      // COPY: needs approval
      confirmFirst: "Write the first version",
      // COPY: needs approval
      confirm: "Update handbook",
      // COPY: needs approval
      startFailed: "The update didn't start. Nothing was spent. Try again.",
      // COPY: needs approval
      close: "Close",
    },
    limit: {
      // COPY: needs approval
      label: "Spending limit for this update (US$)",
      // COPY: needs approval
      tip: "The update stops cleanly between chapters if it reaches this amount. Nothing is published then, and finished chapters are kept, so you can raise the limit and continue. It can go a little over while the last chapters in progress finish.",
      // COPY: needs approval
      invalid: "Enter an amount from $0.50 to $1,000, in dollars and cents.",
      // COPY: needs approval
      notAboveSpent: (spent: string) => `Enter more than the ${spent} already spent.`,
    },
    raise: {
      // COPY: needs approval
      title: "Raise the spending limit",
      // COPY: needs approval
      body: (spent: string, done: number, total: number) =>
        total > 0
          ? `${spent} spent so far; ${done} of ${total} chapters are written and kept. The update continues from where it stopped.`
          : `${spent} spent so far. The update continues from where it stopped.`,
      // COPY: needs approval
      label: "New spending limit (US$)",
      // COPY: needs approval
      confirm: "Continue update",
      // COPY: needs approval
      cancel: "Cancel",
      // COPY: needs approval
      failed: "The update didn't continue. Nothing was spent. Try again.",
    },
    progress: {
      phases: {
        // COPY: needs approval
        sorting: "Sorting new material",
        // COPY: needs approval
        outlining: "Outlining",
        // COPY: needs approval
        writing: "Updating chapters",
        // COPY: needs approval
        writingFirst: "Writing chapters",
        // COPY: needs approval
        checking: "Checking quality",
        // COPY: needs approval
        publishing: "Publishing",
      },
      // COPY: needs approval
      count: (done: number, total: number) => `${done} of ${total}`,
      // COPY: needs approval
      label: "Update progress",
      // COPY: needs approval
      done: "Done",
      // COPY: needs approval
      now: "Now",
      // COPY: needs approval
      spent: (spent: string, cap: string | null) =>
        cap ? `${spent} spent of your ${cap} limit` : `${spent} spent`,
      // COPY: needs approval
      starting: "Starting…",
    },
    cancelDialog: {
      // COPY: needs approval
      title: "Stop this update?",
      // COPY: needs approval
      body: "Chapters already written are kept and won't be paid for again. Nothing is published, and readers keep seeing the current version. To carry on later, preview the changes again.",
      // COPY: needs approval
      keep: "Keep going",
      // COPY: needs approval
      confirm: "Stop update",
      // COPY: needs approval
      failed: "We couldn't stop it, so it's still going. Try again.",
    },
    visibilitySwitch: {
      // COPY: needs approval
      label: "Visible to readers",
      // COPY: needs approval
      hidden: "Hidden",
      // COPY: needs approval
      live: "Live",
      // COPY: needs approval
      explainHidden: "When Hidden, readers see “being prepared”.",
      // COPY: needs approval
      explainLive: "Readers can open the handbook.",
      // COPY: needs approval
      noVersion: "You can make it live once the first version is written.",
      // COPY: needs approval
      tip: "Live lets anyone with the link read the handbook. Hidden shows them “being prepared” instead. Switching is instant and changes no content.",
      // COPY: needs approval
      liveTitle: "Make the handbook live?",
      // COPY: needs approval
      liveBody: (n: number) =>
        `Readers will be able to open version ${n} straight away. You can hide it again at any time.`,
      // COPY: needs approval
      hideTitle: "Hide the handbook from readers?",
      // COPY: needs approval
      hideBody:
        "Readers will see “being prepared” instead, straight away. Nothing is deleted, and you can make it live again at any time.",
      // COPY: needs approval
      confirmLive: "Make live",
      // COPY: needs approval
      confirmHide: "Hide",
      // COPY: needs approval
      cancel: "Cancel",
      // COPY: needs approval
      failed: "That didn't change. Readers see the same as before. Try again.",
    },
    outline: {
      // COPY: needs approval
      outlineView: "Outline",
      // COPY: needs approval
      flagsView: (n: number) => (n > 0 ? `Reader flags (${n} new)` : "Reader flags"),
      // COPY: needs approval
      switcherLabel: "Show",
      // COPY: needs approval
      intro:
        "The working outline, with each chapter's newest text. Changes the quality check held show here before readers see them.",
      // COPY: needs approval
      empty: "There's no handbook yet. Once the first version is written, its outline shows here.",
      // COPY: needs approval
      treeLabel: "Handbook outline",
      levels: {
        // COPY: needs approval
        beginner: "Beginner",
        // COPY: needs approval
        intermediate: "Intermediate",
        // COPY: needs approval
        mixed: "Mixed",
      } as Record<string, string>,
      // COPY: needs approval
      minutes: (n: number) => `${n} min`,
      // COPY: needs approval
      notWritten: "Not written yet",
      // COPY: needs approval
      hidden: "Hidden",
      // COPY: needs approval
      hiddenWithin: "Hidden, with everything under it",
      // COPY: needs approval
      openChapter: (title: string) => `Open ${title}`,
    },
    grades: {
      // COPY: needs approval
      new: "New",
      // COPY: needs approval
      small: "Small fix",
      // COPY: needs approval
      meaningful: "Meaningful",
      // COPY: needs approval
      major: "Major",
    } as Record<string, string>,
    chapter: {
      // COPY: needs approval
      loadFailed: "This chapter didn't load. Nothing was lost. Try again.",
      // COPY: needs approval
      retry: "Try again",
      // COPY: needs approval
      close: "Close",
      // COPY: needs approval
      previewHeading: "Preview",
      // COPY: needs approval
      previewNote: "How readers will see it, from the newest written text.",
      // COPY: needs approval
      light: "Light",
      // COPY: needs approval
      dark: "Dark",
      // COPY: needs approval
      themeLabel: "Preview colours",
      // COPY: needs approval
      inShort: "In short",
      // COPY: needs approval
      takeaways: "Key takeaways",
      // COPY: needs approval
      goingDeeper: "Going deeper",
      // COPY: needs approval
      viewsDiffer: "Where views differ",
      // COPY: needs approval
      viewLabels: ["One view", "Another view", "A third view", "Another view"],
      // COPY: needs approval
      diagram: "Diagram",
      // COPY: needs approval
      notWritten: "This chapter hasn't been written yet. It will be on the next update.",
      // COPY: needs approval
      meta: (level: string | null, minutes: number | null, revision: number | null) =>
        [level, minutes ? `${minutes} min read` : null, revision ? `Revision ${revision}` : null]
          .filter(Boolean)
          .join(" · "),
      // COPY: needs approval
      historyHeading: "Versions of this chapter",
      // COPY: needs approval
      revision: (n: number) => `Revision ${n}`,
      // COPY: needs approval
      noWhatChanged: "No note of what changed.",
      // COPY: needs approval
      gradeHeading: "How big was this change?",
      // COPY: needs approval
      gradeLabel: (n: number) => `Size of the change in revision ${n}`,
      // COPY: needs approval
      gradeTip:
        "Small fix: readers who already read the chapter see no mark. Meaningful or Major: they see it marked Updated, with the one-line note of what changed. This changes the label only; no new version is made.",
      // COPY: needs approval
      gradeFirst: "The first version of a chapter is always shown to readers as New.",
      // COPY: needs approval
      gradeFailed: "That didn't save. The size of the change is as it was. Try again.",
      // COPY: needs approval
      hide: "Hide chapter",
      // COPY: needs approval
      show: "Show again",
      // COPY: needs approval
      hideTip:
        "Takes this chapter down for readers straight away. They see “temporarily unavailable” instead. Nothing is deleted, and you can show it again at any time.",
      // COPY: needs approval
      hiddenNote: "Hidden from readers. They see “temporarily unavailable” instead.",
      // COPY: needs approval
      hideFailed: "That didn't change. Readers see the same as before. Try again.",
      // COPY: needs approval
      hiddenToast: "Chapter hidden from readers.",
      // COPY: needs approval
      shownToast: "Chapter shown to readers again.",
    },
    flags: {
      // COPY: needs approval
      filterLabel: "Show flags",
      filters: {
        // COPY: needs approval
        new: "New",
        // COPY: needs approval
        seen: "Seen",
        // COPY: needs approval
        resolved: "Resolved",
      },
      empty: {
        // COPY: needs approval
        new: "No new reader flags. When a reader says a chapter is unclear or wrong, it shows here.",
        // COPY: needs approval
        seen: "Nothing marked seen.",
        // COPY: needs approval
        resolved: "Nothing resolved yet.",
      },
      kinds: {
        // COPY: needs approval
        unclear: "Unclear",
        // COPY: needs approval
        wrong: "Something's wrong",
        // COPY: needs approval
        helpful: "Helpful",
        // COPY: needs approval
        other: "Other",
      } as Record<string, string>,
      // COPY: needs approval
      meta: (revision: number, date: string) => `Revision ${revision} · ${date}`,
      // COPY: needs approval
      noText: "No comment left.",
      // COPY: needs approval
      privacy: "Readers write these in their own words. Don't copy personal details out of them.",
      // COPY: needs approval
      markSeen: "Mark seen",
      // COPY: needs approval
      resolve: "Resolve",
      // COPY: needs approval
      hideChapter: "Hide chapter",
      // COPY: needs approval
      chapterHidden: "Chapter hidden",
      // COPY: needs approval
      openChapter: "Open chapter",
      // COPY: needs approval
      failed: "That didn't save. Nothing changed. Try again.",
      // COPY: needs approval
      loadFailed: "The reader flags didn't load. Nothing was lost. Try again.",
      // COPY: needs approval
      listLabel: "Reader flags",
    },
    versions: {
      // COPY: needs approval
      heading: "Versions",
      // COPY: needs approval
      empty: "No versions yet. The first one is made when you write the handbook.",
      // COPY: needs approval
      listLabel: "Versions, newest first",
      // COPY: needs approval
      row: (n: number, date: string) => (date ? `Version ${n} · ${date}` : `Version ${n}`),
      summary: {
        // COPY: needs approval
        added: (n: number) => `+${n} new`,
        // COPY: needs approval
        updated: (n: number) => `${n} updated`,
        // COPY: needs approval
        merged: (n: number) => `${n} merged`,
        // COPY: needs approval
        removed: (n: number) => `${n} removed`,
        // COPY: needs approval
        none: "No chapter changes",
      },
      // COPY: needs approval
      live: "Live",
      // COPY: needs approval
      currentHidden: "Current, hidden from readers",
      // COPY: needs approval
      held: "Held, never published",
      // COPY: needs approval
      heldNote: "The quality check held this version. Readers never saw it.",
      // COPY: needs approval
      cost: (c: string) => `Cost ${c}`,
      // COPY: needs approval
      restoredFrom: (n: number) => `Restored from version ${n}`,
      // COPY: needs approval
      open: "Review changes",
      // COPY: needs approval
      reviewTitle: (n: number) => `Version ${n}: changes`,
      kinds: {
        // COPY: needs approval
        added: "Added",
        // COPY: needs approval
        updated: "Updated",
        // COPY: needs approval
        merged: "Merged",
        // COPY: needs approval
        removed: "Removed",
      },
      // COPY: needs approval
      noChanges: "No chapter changed in this version.",
      // COPY: needs approval
      reviewFailed: "The changes didn't load. Nothing was lost. Try again.",
      // COPY: needs approval
      restore: "Restore this version",
      // COPY: needs approval
      restoreTip:
        "Shows readers this version's content again, as a new version. Nothing is deleted, so you can go forward again the same way.",
      // COPY: needs approval
      restoreUnavailableRunning: "You can restore once the update that's running has finished.",
      // COPY: needs approval
      restoreTitle: (n: number) => `Restore version ${n}?`,
      // COPY: needs approval
      restoreBody: (n: number, next: number) =>
        `Readers will see the content from version ${n} again. Documents you removed since then stay removed. This creates version ${next}; nothing is deleted.`,
      // COPY: needs approval
      restoreHiddenNote: "The handbook is hidden, so readers won't see it until you make it live.",
      // COPY: needs approval
      cancel: "Cancel",
      // COPY: needs approval
      confirmRestore: "Restore",
      // COPY: needs approval
      restoreRunning: "An update is running. Restore when it has finished. Nothing changed.",
      // COPY: needs approval
      restoreFailed: "We couldn't restore that version. Nothing changed. Try again.",
      // COPY: needs approval
      restored: (n: number) => `Restored. Readers now see the content from version ${n}.`,
      // COPY: needs approval
      loadFailed: "The versions didn't load. Nothing was lost. Try again.",
    },
    settings: {
      // COPY: needs approval
      heading: "Settings",
      // COPY: needs approval
      voiceLabel: "Audience and voice",
      // COPY: needs approval
      voiceTip:
        "Who the handbook is written for, and how much it assumes they know. Changing it rewrites every chapter on the next update, so the preview will show the cost first.",
      voices: {
        // COPY: needs approval
        beginner_friendly: "Beginner-friendly",
        // COPY: needs approval
        balanced: "Balanced",
        // COPY: needs approval
        intermediate: "Intermediate",
      } as Record<string, string>,
      // COPY: needs approval
      sampleHeading: "How it reads",
      // Static samples written for this screen; not generated. COPY: needs approval
      samples: {
        // COPY: needs approval
        beginner_friendly:
          "Think of a language model as a very well-read guesser. You give it the start of a sentence, and it suggests the most likely next word, again and again, until the answer is done. It doesn't look anything up: it's all pattern.",
        // COPY: needs approval
        balanced:
          "A language model predicts the next word from everything that came before it. Trained on a large body of text, it learns patterns of meaning as well as grammar, which is why its answers often read well even when they are wrong.",
        // COPY: needs approval
        intermediate:
          "A language model estimates a probability distribution over the next token, conditioned on its context window. Fluency comes from those learned statistics; factual accuracy does not follow from them, which is why grounding and evaluation matter.",
      } as Record<string, string>,
      // COPY: needs approval
      taglineLabel: "Tagline",
      // COPY: needs approval
      taglineHelp: "One line under the handbook's title on its front page.",
      // COPY: needs approval
      aboutLabel: "About this handbook",
      // COPY: needs approval
      aboutHelp: "Shown on the handbook's About page.",
      // COPY: needs approval
      newWindowLabel: "Days a new chapter shows as “New”",
      // COPY: needs approval
      newWindowTip:
        "A chapter readers haven't opened carries a New mark for this many days after it first appears.",
      // COPY: needs approval
      nudgeLabel: "Suggest an update after this many new documents",
      // COPY: needs approval
      nudgeTip:
        "When this many read documents are waiting, the Overview says an update is worth it. It never starts one on its own.",
      // COPY: needs approval
      capLabel: "Default spending limit for an update (US$)",
      // COPY: needs approval
      capTip:
        "Filled in for you each time you update the handbook. You can change it on each update.",
      // COPY: needs approval
      save: "Save settings",
      // COPY: needs approval
      saving: "Saving…",
      // COPY: needs approval
      saved: "Settings saved.",
      // COPY: needs approval
      failed: "Your settings didn't save. Nothing changed. Try again.",
      // COPY: needs approval
      loadFailed: "The settings didn't load. Nothing was lost. Try again.",
      // COPY: needs approval
      invalidNumber: (min: number, max: number) => `Enter a whole number from ${min} to ${max}.`,
      // COPY: needs approval
      voiceDialogTitle: "Change the voice?",
      // COPY: needs approval
      voiceDialogBody: (chapters: number) =>
        chapters > 0
          ? `All ${chapters} chapters will be rewritten in the new voice on the next update. Nothing changes for readers now, and nothing is spent: the next preview shows the cost before you agree to it.`
          : "Every chapter will be written in the new voice. Nothing changes for readers now, and nothing is spent: the next preview shows the cost before you agree to it.",
      // COPY: needs approval
      voiceConfirm: "Change voice and save",
      // COPY: needs approval
      cancel: "Cancel",
    },
  },
  // Roleplay Lab (`/roleplay-lab`, `roleplay_lab` toggle): play roleplays written as code by voice.
  // COPY: needs approval (every string in this block)
  // Releasing Lab roleplays to organizations (pages/RoleplayLab/ReleasesView.tsx and the
  // organization page's Simulations tab). Staff only.
  /** A released Lab roleplay in Studio: what the Lab built, and turning it into a normal one. */
  labRoleplayStudio: {
    listTag: "Lab roleplay",
    convertedTag: (code: string) => `From Lab ${code}`,
    bannerTitle: "Built in the Roleplay Lab",
    bannerBody:
      "This roleplay plays from the Lab's code, so its character, opening line and instructions aren't Studio fields yet. Learners can play it as it is.",
    convertHint:
      "To keep building it with the Roleplay Agent, turn it into a normal roleplay. It stays live for learners while you do.",
    convert: "Turn into a normal roleplay",
    converting: "Turning it into a normal roleplay…",
    openInLab: "Open in Lab",
    confirmTitle: (title: string) => `Turn "${title}" into a normal roleplay?`,
    confirmBody:
      "Its character, opening line, instructions, voice and skills are copied from the Lab into Studio's fields, and from then on it plays from those fields. It stays live for learners. It stops playing from the Lab's code, so the Lab's tests, scorecard and live coach no longer apply, and it can't be sent from the Lab again.",
    confirm: "Turn it into a normal roleplay",
    cancel: "Cancel",
    converted: "It's a normal roleplay now. The Roleplay Agent can keep building it.",
    convertFailed: (message: string) => `Couldn't turn it into a normal roleplay: ${message}`,
    detailsLoading: "Loading what the Lab built…",
    detailsFailed: "Couldn't load the Lab's details. The roleplay still plays for learners.",
    withdrawn: "Withdrawn from the Lab: learners can't start it. Send it again from the Lab first.",
    fields: {
      character: "Character",
      openingLine: "Opening line",
      brief: "What the learner knows before the call",
      summary: "Summary",
      skills: "Skills",
      noCompetency: "no matching competency",
      languages: "Languages",
      voice: "Voice",
      setting: "Setting",
      version: "Lab version",
    },
  },
  roleplayLabRelease: {
    intro:
      "Send a roleplay to organizations so counselors can play it from Learn → Simulations, marked as a Lab roleplay. A roleplay can be sent, and counselors can start it, only while its whole release scorecard passes: its test cases and the standard checks on the current code, the skill gap, its budgets, and a staff sign-off on its story version. It arrives hidden: nobody in an organization sees it until you pick its groups, or everyone.",
    loading: "Loading roleplays…",
    loadFailed: "Couldn't load the roleplays. The roleplay worker may be unreachable.",
    columns: {
      roleplay: "Roleplay",
      tests: "Release checks",
      counselors: "For counselors",
      sent: "Sent to",
    },
    scorecard: {
      open: "Scorecard",
      hide: "Hide scorecard",
      title: "Release scorecard",
      pass: "Passes",
      fail: "Blocks",
      warn: "Warning",
      pending: "Not yet",
      tests: "Test cases",
      testsDetail: (passed: number, cases: number) => `${passed} of ${cases} pass`,
      testsStale: "Results are for older code: run the cases again.",
      safetyFailing: (ids: string) => `Safety case failing: ${ids}`,
      standard: "Standard checks",
      standardDetail: (passed: number, cases: number) =>
        `${passed} of ${cases} text checks pass; silence and interruptions are checked by tests on the call loop`,
      standardMissing: "The worker did not send the standard checks.",
      checkByTests: "Checked by tests on the call loop",
      gap: "Skill gap",
      gapHelp:
        "Practice players play the roleplay by text: a good listener and three poor players (the fixer, the rusher and the judge), each call scored as a counselor's call is. The listener must beat every poor player by at least 25 points, one full skill level.",
      gapDetail: (gap: number, needed: number) => `Gap ${gap} points (needs ${needed})`,
      gapMissing: "The skill-gap check has not been run.",
      gapStale: "Its scorecard is for older code: run the skill-gap check again.",
      gapCost: (usd: string) => `One run cost ${usd}`,
      players: "Average score per player",
      budgets: "Budgets",
      budgetsHelp:
        "Measured over the roleplay's last 10 Lab voice calls on this version, staff and counselor calls alike. Over any budget blocks it; with fewer than 10 calls this is only a warning.",
      budgetsUnread: "Couldn't measure the budgets just now.",
      budgetsTooFew: (calls: number, needed: number) =>
        `${calls} of ${needed} calls on this version so far: not enough to measure yet`,
      replyTime: (p95: number | null) => `Replies start within ${p95 ?? "?"}s (95 in 100)`,
      replyMeasured: (over: number, count: number) =>
        count ? `${over} of ${count} replies over` : "No replies measured",
      modelCalls: (limit: number | null) =>
        `Model calls per counselor turn (budget ${limit ?? "?"})`,
      costPerMinute: (limit: number | null) =>
        `AI cost per minute (budget ${limit === null ? "?" : `$${limit}`})`,
      measured: (value: string) => `measured ${value}`,
      notMeasured: "not measured",
      signoff: "Staff sign-off",
      signoffHelp:
        "Anyone with Lab access can sign off once every automated check passes. A sign-off holds for its story version (for example 0.3): a patch version keeps it, a new minor or major version needs a new one.",
      signedBy: (version: string, name: string, when: string) =>
        `Version ${version} signed off by ${name} on ${when}`,
      signedByUnknown: (version: string, when: string) =>
        `Version ${version} signed off on ${when}`,
      earlier: (version: string) => `Last signed: version ${version}, an earlier story`,
      notSigned: "Not signed off",
      signTitle: (version: string) => `Sign off version ${version}`,
      signNote: "Note (optional)",
      signNotePlaceholder: "What you read or tried, anything staff should know",
      signConfirm:
        "You are signing that you read this story version and are happy for counselors to play it. Continue?",
      sign: "Sign off",
      signing: "Signing…",
      signFailed: "Couldn't sign off. Try again.",
      warnings: "Warnings",
    },
    playState: {
      available: "Playable",
      updating: "Paused: being updated",
      unavailable: "Unknown",
    } as Record<"available" | "updating" | "unavailable", string>,
    send: "Send to organizations",
    sendAgain: "Send again",
    change: "Change organizations",
    withdraw: "Withdraw",
    withdrawConfirm:
      "Withdraw this roleplay? Counselors can't start it any more, everywhere. Past calls stay in their history.",
    history: "History",
    hideHistory: "Hide history",
    noHistory: "No changes yet.",
    allOrganizations: "All organizations, including ones created later",
    pickOrganizations: "Or pick organizations",
    searchOrganizations: "Search organizations",
    noOrganizationsPicked: "Pick at least one organization, or all of them.",
    save: "Save",
    cancel: "Cancel",
    saving: "Saving…",
    blocked: (message: string) => `Can't be sent yet: ${message}`,
    pausedNote:
      "Its release scorecard is not passing on the code now deployed, so counselors can't start it. It stays listed so Courses don't break.",
    organizations: "Organizations",
    whoSees: "Who sees it",
    noOrganizations: "Not in any organization.",
    by: (name: string) => `by ${name}`,
    audience: {
      label: "Who in this organization sees it",
      help: "A Lab roleplay arrives hidden. Pick everyone, or the groups who should see it; people in no group are the Unassigned group.",
      hidden: "Nobody yet",
      everyone: "Everyone",
      groups: "Some groups",
      noGroups:
        "This organization has no groups yet. Choose Everyone, or make groups on its Groups tab.",
      saved: "Saved",
      failed: "Couldn't save. Try again.",
      labBadge: "Lab roleplay",
      fromLab: "Sent from the Roleplay Lab: send or withdraw it there.",
    },
    debrief: {
      label: "Counselors get a debrief after their call",
      help: "The same debrief as after other roleplays, shown under the score and skills report. It coaches on this roleplay's focus skills. The debrief's own switches still apply: the organization's debrief setting, its monthly limit and an emergency stop.",
      failed: "Couldn't change the debrief. Try again.",
    },
    runs: {
      audienceFilter: "Played by",
      all: "Everyone",
      staff: "Staff (the Lab)",
      counselor: "Counselors",
      counselorAt: (org: string) => `Counselor · ${org}`,
    },
  },
  roleplayLab: {
    pageTitle: "Roleplay Lab",
    intro:
      "Roleplays written as code, each with its own team of agents. Play one by voice, watch what every agent does as you talk, then say how it went: overall, or on any words in the conversation. Each run keeps the conversation and the agents' notes as text, never audio, and nothing is scored.",
    views: {
      roleplays: "Roleplays",
      runs: "Runs and feedback",
      ingredients: "Ingredients",
      wisdom: "Wisdom",
      releases: "Release to organizations",
      build: "Build",
      review: "Review",
    } as Record<
      "roleplays" | "runs" | "ingredients" | "wisdom" | "releases" | "build" | "review",
      string
    >,
    build: {
      intro:
        "Describe the roleplay you want and the builder writes it: it agrees the brief with you first, then builds and tests it. Once its check passes, send it for review; approving it in the Review tab puts it in the Lab's roleplays, ready to play. It reaches counselors only when you release it to an organization.",
      off: "The builder is not switched on here.",
      offHint:
        "Builds can't be started until an engineer switches the builder on. Builds made before stay below.",
      notAnswering:
        "The builder isn't answering just now, perhaps restarting. Your builds are below; open one in a minute to see where it is.",
      loadFailed: "Couldn't load the builds.",
      retry: "Try again",
      newTitle: "What is it about?",
      newPlaceholder: "A widow in Chennai, six months on",
      start: "Start a build",
      starting: "Starting…",
      startFailed: "Couldn't start a build. Try again.",
      search: "Search builds",
      searchPlaceholder: "Search by title, code or person",
      noMatch: (search: string) => `No builds match "${search}".`,
      suggestions: {
        label: "Suggested replies",
      },
      briefWriter: {
        open: "Write the brief with AI",
        heading: "Write the brief with AI",
        close: "Close",
        ideaLabel: "Your idea, in a line or two",
        ideaPlaceholder:
          "A teacher who can't sleep after her student was taken out of school to marry",
        write: "Write the brief",
        rewrite: "Write it again",
        writing: "Writing…",
        writingHint: "This takes about half a minute.",
        writeFailed: "Couldn't write a brief. Try again.",
        briefLabel: "The brief",
        briefHint:
          "Read it and change anything that isn't right. Starting the build sends it to the builder as your first message; it will still ask about anything unclear.",
        start: "Start the build with this brief",
        notSent:
          "The build started, but the brief didn't reach the builder. Copy it into the build's chat:",
      },
      empty: "No builds yet. Start one above.",
      pick: "Pick a build, or start one.",
      by: (who: string, when: string) => `${who} · ${when}`,
      you: "You",
      builder: "Builder",
      first:
        "Tell the builder who calls and why, and what the counselor should practise. It will ask about anything missing before it writes anything.",
      working: "The builder is working…",
      stop: "Stop",
      noAnswer: "The builder didn't answer that. Send it again.",
      interrupted:
        "The builder stopped part-way, because its service restarted. Its work so far is kept.",
      carryOn: "Continue",
      carryOnMessage: "You were interrupted by a restart. Please continue where you left off.",
      labNote: "Lab",
      failed: (what: string) => `The builder stopped: ${what}.`,
      messagePlaceholder: "Write to the builder",
      send: "Send",
      sendFailed: "Couldn't send that. Try again.",
      cost: (usd: number) => `Builder cost so far: $${usd.toFixed(2)}`,
      codeKept: (code: string) => `${code} is kept for this build.`,
      progress: "Progress",
      progressHelp:
        "Where the build is, read from what the builder has actually written and tested. You can leave this page: the builder carries on, and this shows where it got to when you come back.",
      steps: {
        brief: "Agree the brief",
        write: (title: string | null) => (title ? `Write ${title}` : "Write the roleplay"),
        test: (total: number) =>
          total > 0 ? `Test ${total === 1 ? "1 situation" : `${total} situations`}` : "Test it",
        check: "Final check",
        publish: "Review",
      },
      stepState: {
        waitingForYou: "Waiting for you: read the builder's last message",
        stoppedPartWay: "Stopped part-way: press Continue",
        working: "Working on it…",
        testsRunning: "Running the tests now…",
        notRunYet: "Not run yet",
        passCount: (passed: number, total: number) => `${passed} of ${total} pass`,
        checkWaiting: "Click “Check the build” below",
        checkRunning: "Checking…",
        checkFailed: "Something failed: see the check below",
        publishReady: "Ready: click “Send for review”",
        inReview: "Waiting in the Review tab",
        published: "Approved and published",
      },
      elapsed: (duration: string) => `Building for ${duration}`,
      duration: (minutes: number) =>
        minutes < 1
          ? "under a minute"
          : minutes < 60
            ? `${minutes} min`
            : `${Math.floor(minutes / 60)} h ${minutes % 60} min`,
      now: {
        label: "Now",
        next: "Next",
        forDuration: (duration: string) => `for ${duration}`,
        reading: "Looking things up",
        writing: "Writing the roleplay",
        fixing: "Changing the roleplay to fix what failed",
        tests: "Writing the test situations",
        tidy: "Tidying the code",
        precheck: "Trying the character out in a few short calls",
        cases: "Running every test situation (usually 5 to 10 minutes)",
        retest: (titles: string) => `Testing again: ${titles}`,
        check: "Running the final check",
        thinking: "Deciding what to do next",
      },
      next: {
        firstTest: "Try the character out, then run the test situations",
        retest: "Test the situations that failed again",
        cases: "Run the test situations",
        fix: "Fix any situation that fails",
        allOnce: "Run every situation once more",
        publish: "Send it for review",
      },
      live: {
        heading: "Test run",
        running: (round: number, runs: number, played: number, calls: number) =>
          `Round ${round} of ${runs} · ${played} of ${calls} calls done`,
        runningNoRound: (played: number, calls: number) => `${played} of ${calls} calls done`,
        left: (minutes: number) =>
          minutes < 1 ? "under a minute left" : `about ${minutes} min left`,
        skipped: (n: number) => `${n} skipped: those cases were already decided`,
        finished: (passing: number, total: number) =>
          `Test run finished: ${passing} of ${total} cases pass`,
        help: "Each case is played up to 5 times and needs 4 passes (safety cases all 5). A case that can no longer pass stops early. ● passed, ✕ failed, ◌ playing now, ○ still to play.",
        caseState: {
          passed: "passes",
          failed: "fails",
          playing: "playing",
          waiting: "waiting",
        },
      },
      failing: {
        heading: "Not passing yet",
        runs: (passes: number, runs: number, needed: number) =>
          `${passes} of ${runs} runs pass, needs ${needed}`,
      },
      stuck: {
        retest: (title: string, times: number) =>
          `The builder has tested “${title}” ${times} times and it still fails. It may be stuck: tell it what to try in the chat, or press Stop.`,
        tidy: (times: number) =>
          `The builder has tidied the code ${times} times without testing in between. It may be stuck on formatting: tell it to move on to testing, or press Stop.`,
        quiet: (minutes: number) =>
          `Nothing has happened for ${minutes} minutes. Ask the builder what it is doing, or press Stop.`,
      },
      soFar: {
        heading: "The roleplay so far",
        help: "What the builder has written so far, read from the roleplay itself, not from what the builder says. It changes as the builder works. To change anything, ask the builder in the chat.",
        notYet: "Nothing written yet. It appears here as the builder writes it.",
        updating: "The builder is changing it: this is the last version that loaded.",
        focusSkills: "Focus skills",
        secrets: "What they keep back",
        secretsHelp:
          "Each secret opens once the character's trust reaches its level, and stays open. Until then the character steers away from it.",
        opensAt: (level: number) => `Opens at trust ${Math.round(level * 100)}%`,
        noSecrets: "None yet",
        twists: "Twists",
        twistAfter: (turn: number) => `From your turn ${turn}`,
        noTwists: "None yet",
        story: "Their story and how they speak",
        agents: "Agents",
        tests: "Test situations",
        testsHelp:
          "What the roleplay must do, each played 5 times by simulated counselors. A situation passes when enough of its runs do.",
        testPasses: (passes: number, runs: number) => `${passes} of ${runs} runs`,
        notRun: "not run yet",
        standardChecks: (passed: number, total: number) =>
          `Standard checks every roleplay gets: ${passed} of ${total} pass`,
        resultsOld: "These results are from before its latest change.",
      },
      showDetails: "Show details",
      hideDetails: "Hide details",
      detailsHelp:
        "The builder's own steps: each file it read or wrote and each command it ran. Useful for engineers; you don't need them to follow the build.",
      files: "Files changed",
      filesHelp:
        "What the builder changed in its own working copy, where it writes and tests. Nothing in it reaches the live roleplays until a reviewer approves it.",
      noFiles: "Nothing yet.",
      check: "Check the build",
      checkHelp:
        "Runs the Lab's own checks on what the builder wrote (its tests, the story stamp, the release scorecard and the rest) without trusting the builder's own report. About a minute.",
      checking: "Checking…",
      ready: "Ready to send for review",
      notReady: "Not ready",
      tools: (n: number) => (n === 1 ? "1 step" : `${n} steps`),
      submit: "Send for review",
      submitting: "Sending…",
      submitHelp:
        "Sends this roleplay, exactly as the check passed it, to the Review tab. The chat closes while it waits. A reviewer approves it, which puts it in the Lab's roleplays, or sends it back with a reason for the builder to work on.",
      submitFailed: "Couldn't send it for review.",
      submitted: "Sent for review. It's waiting in the Review tab.",
      inReviewBuild:
        "Waiting for review, so the chat is closed. It opens again if the reviewer sends it back.",
      openReview: "Open it in the Review tab",
      sentBack: (who: string) => `Sent back by ${who}:`,
      publishedBuild: "This build was approved and published, so it can't change any more.",
      labels: {
        not_started: "Not started",
        building: "Building",
        waiting: "Waiting for you",
        ready: "Ready to publish",
        in_review: "In review",
        sent_back: "Sent back",
        published: "Published",
      },
      offline:
        "The builder can't be reached just now, so this is the copy kept when it was last read. You can't send messages until it is back.",
    },
    review: {
      intro:
        "Roleplays from the Build tab wait here, exactly as they passed their checks. Read how the character behaves, then approve it, which puts it in the Lab's roleplays and signs off its story, or send it back with what to change. A roleplay reaches counselors only when you release it to an organization.",
      loading: "Loading the review queue…",
      loadFailed: "Couldn't load the review queue.",
      retry: "Try again",
      waiting: "Waiting for review",
      none: "Nothing is waiting. Roleplays appear here when someone sends a build for review.",
      decided: "Recently decided",
      noneDecided: "Nothing decided yet.",
      sentBy: (who: string, when: string) => `Sent by ${who} · ${when}`,
      decidedBy: (who: string, when: string) => `${who} · ${when}`,
      approvedTag: (version: number | null) =>
        version ? `Approved · version ${version}` : "Approved",
      rejectedTag: "Sent back",
      cost: (usd: number) => `Build cost $${usd.toFixed(2)}`,
      tests: (passed: number, total: number) => `Tests: ${passed} of ${total} pass`,
      noTests: "No test results",
      scorecard: (gap: number, needed: number, passed: boolean) =>
        `Skill gap ${gap.toFixed(1)} (needs ${needed})${passed ? "" : ": too small"}`,
      open: "Review",
      back: "All reviews",
      notFound: "This review couldn't be found.",
      decideHeading: "Your decision",
      approve: "Approve and publish",
      approving: "Approving…",
      approveHelp:
        "Publishes this roleplay exactly as it was tested, so the Lab can play it from the next call, and signs off its story version. It reaches counselors only when someone releases it to an organization.",
      approved: (version: number) =>
        `Approved and published as version ${version}. Release it to organizations when you're ready.`,
      approveFailed: "Couldn't approve it.",
      reject: "Send back",
      reasonLabel: "What should change?",
      reasonPlaceholder:
        "For example: She tells the whole story in her first reply; she should hold back until the counselor earns her trust.",
      reasonHint:
        "The builder gets these words and works on them, so say what is wrong and, if you can, what good would look like.",
      reasonTooShort: "Say a little more, so the builder knows what to change.",
      kindLabel: "What kind of problem is it?",
      sendBack: "Send back to the builder",
      sendingBack: "Sending back…",
      cancel: "Cancel",
      sentBack: "Sent back. The builder has your reason and the build is open again.",
      sentBackNotSent:
        "Sent back and recorded, but the builder was busy and didn't get the reason. Paste it into the build's chat when it's free.",
      rejectFailed: "Couldn't send it back.",
      decidedNote: (status: "approved" | "rejected", who: string | null) =>
        status === "approved"
          ? `Approved${who ? ` by ${who}` : ""}.`
          : `Sent back${who ? ` by ${who}` : ""}.`,
      reasonGiven: "Reason given",
      testsHeading: "Test situations",
      passCount: (passes: number, runs: number, needed: number) =>
        `${passes} of ${runs} runs passed, ${needed} needed`,
      oneRun: "One run of it",
      callsHeading: "Whole practice calls",
      callsIntro:
        "Practice counselors played whole calls with this character: one good listener and three poor counselors. Here is a typical call for each.",
      noCalls: "This roleplay's scorecard kept no calls.",
      readCall: (score: number) => `Read a typical call (scored ${score})`,
      average: (score: number) => `Average score ${score}`,
      good: "Good counselor",
      poor: "Poor counselor",
      personaHeading: "Who the character is",
      checkHeading: "The final check",
      counselor: "Counselor",
      character: "Character",
      kinds: {
        other: "Something else",
        out_of_character: "Not this person's voice, age, place or manner",
        too_polished: "Too fluent, written or therapist-like",
        opened_too_fast: "Shares too much, too soon",
        stayed_closed: "Doesn't open up when the counselor earns it",
        invented_detail: "Says things its story doesn't hold",
        repetitive: "Repeats itself",
        ignored_counselor: "Doesn't respond to what the counselor says",
        wrong_reaction: "Reacts the wrong way to good or poor counselling",
        safety: "Handles risk or a safety question wrongly",
      } as Record<string, string>,
    },
    codeHelp: (code: string) =>
      `This roleplay's code. Use it with Claude Code, for example: “Read the feedback on ${code} and improve it.”`,
    runHelp: "This run's reference. Claude Code can open it by this name.",
    copy: (value: string) => `Copy ${value}`,
    copied: "Copied",
    copyFailed: "Couldn't copy. Select the text and copy it instead.",
    counts: (runs: number, feedback: number, comments: number) =>
      `${runs} ${runs === 1 ? "run" : "runs"} · ${feedback} ${feedback === 1 ? "piece" : "pieces"} of feedback · ${comments} ${comments === 1 ? "comment" : "comments"}`,
    seeRuns: "See runs",
    builtFrom: (n: number) =>
      n === 1 ? "Built from 1 shared ingredient" : `Built from ${n} shared ingredients`,
    seeIngredients: "See ingredients",
    ingredients: {
      intro:
        "The shared building blocks roleplays are made from. Each roleplay is a recipe; these are what more than one recipe can use. Fixes go into the ingredient, so every roleplay that uses it gets better.",
      statusLegend:
        "Ready: a roleplay uses it. Draft: built and tested, but not used yet, or waiting for a review. Planned: described, and built once two or three roleplays need it.",
      status: {
        ready: "Ready",
        draft: "Draft",
        planned: "Planned",
      } as Record<"ready" | "draft" | "planned", string>,
      showFilter: "Show",
      allStatuses: "All ingredients",
      onlyStatus: (status: string) => `Only ${status.toLowerCase()}`,
      forRoleplay: (code: string) =>
        `Showing the ingredients ${code} is built from. Every roleplay also gets the Lab runtime.`,
      showAll: "Show all",
      loading: "Loading ingredients…",
      loadFailed: "The ingredients didn't load. Try again.",
      empty: "No ingredients yet.",
      noMatch: "No ingredients match.",
      open: (code: string, name: string) => `Read ${code}, ${name}`,
      codeHelp: (code: string) =>
        `This ingredient's code. Use it with Claude Code, for example: “Use ${code} in the new roleplay.”`,
      back: "All ingredients",
      notFound: (code: string) => `There's no ingredient called ${code}.`,
      version: "Version",
      notBuilt: "Not built yet",
      scope: {
        lab: "Every roleplay gets it from the Lab",
        recipe: "A roleplay picks it and pins a version",
      } as Record<"lab" | "recipe", string>,
      review: "Needs review",
      reviewBy: (who: string) => `Needs review by ${who}`,
      usedBy: "Used by",
      usedByNone: "No roleplay uses it yet.",
      usedByCount: (n: number) => (n === 1 ? "Used by 1 roleplay" : `Used by ${n} roleplays`),
      pinned: (v: string) => `pinned ${v}`,
      source: "Where it lives",
    },
    feedbackTitle: "How did this run go?",
    feedbackHelp:
      "Saved with this run. Claude Code reads it, with the conversation, when someone asks it to improve the roleplay.",
    rating: "Rating",
    ratingHint: "1 is poor, 5 is great",
    ratingOption: (n: number) => `${n} out of 5`,
    whatWorked: "What worked",
    whatWorkedPlaceholder: "What felt real, or which agent did its job well",
    whatToChange: "What should change",
    whatToChangePlaceholder: "What felt off, and what the character or an agent should do instead",
    saveFeedback: "Save feedback",
    savingFeedback: "Saving…",
    feedbackSaved: (ref: string) => `Saved. Claude Code can find it as ${ref}.`,
    addMoreFeedback: "Add more feedback",
    feedbackNeedsSomething: "Give a rating, or say what worked or what should change.",
    feedbackFailed: "Your feedback wasn't saved. Try again.",
    feedbackNoRun:
      "This session wasn't recorded, so feedback can't be saved. Play again to leave feedback.",
    comments: {
      hint: "Select any words to comment on them.",
      count: (n: number) => (n === 1 ? "1 comment" : `${n} comments`),
      add: "Comment",
      addLabel: "Comment on the selected words",
      composerLabel: "Your comment",
      placeholder: "What felt off here and what should happen instead, or what worked",
      save: "Comment",
      saving: "Saving…",
      cancel: "Cancel",
      keys: "Ctrl or ⌘ + Enter to save · Esc to cancel",
      needsText: "Write a comment first.",
      failed: "Your comment wasn't saved. Try again.",
      by: (name: string, when: string) => `${name} · ${when}`,
      on: (quote: string) => `On “${quote}”`,
      waiting: "Saving the conversation, so you can comment on it…",
      notSaved:
        "The conversation wasn't saved, so you can't comment on its words. Your overall feedback still saves.",
    },
    lineRating: {
      real: "Real",
      notReal: "Not real",
      realHelp:
        "Would a real caller say this line, here? Your rating counts the same as everyone else's. Lines rated real by someone and not real by nobody become examples Claude Code learns from.",
      reasonLabel: "Why not real?",
      reasons: {
        invented_detail: "Invented a detail",
        too_polished: "Too polished",
        out_of_character: "Out of character",
        opened_too_fast: "Opened up too fast",
        repetitive: "Repetitive",
        other: "Other",
      } as Record<string, string>,
      notePlaceholder: "What gave it away (optional; needed for Other)",
      needsNote: "Say what is wrong for Other.",
      save: "Save",
      cancel: "Cancel",
      failed: "Your rating wasn't saved. Try again.",
      counts: (real: number, notReal: number) =>
        [real ? `${real} real` : "", notReal ? `${notReal} not real` : ""]
          .filter(Boolean)
          .join(" · "),
      golden: "Example line",
      goldenHelp:
        "Rated real by someone and not real by nobody: Claude Code uses it as an example.",
      label: "Label skills",
      labelTitle: "Which behaviours do you hear in this turn?",
      labelHelp:
        "Tick what the counselor did here, or nothing if none fits. These labels check the skill observer.",
      labelSave: "Save labels",
      labelFailed: "Your labels weren't saved. Try again.",
      labelled: (n: number) => (n === 1 ? "Labelled by 1 person" : `Labelled by ${n} people`),
      observerSaw: (ids: string) => (ids ? `Observer: ${ids}` : "Observer: nothing"),
      noBehaviours:
        "This roleplay's focus skills couldn't be loaded, so there is nothing to label right now.",
    },
    wisdom: {
      intro:
        "What the Lab has learned, kept privately: lessons with their evidence, failures by kind, lines staff rated real, how well the skill observer and the realism judge agree with staff, and side-by-side results. Claude Code reads and adds to it; staff add ratings and labels in a run's conversation.",
      loading: "Loading…",
      loadFailed: "This didn't load. Try again.",
      counts: (ratings: number, labels: number, revisions: number, briefs: number) =>
        `${ratings} line ratings · ${labels} turn labels · ${revisions} revisions · ${briefs} benchmark briefs`,
      lessonsTitle: "Lessons",
      lessonsEmpty:
        "No lessons yet. They are imported from the roleplays' journals, then written by Claude Code as revisions settle.",
      confidence: (value: number | null) =>
        value === null ? "No evidence" : `Confidence ${Math.round(value * 100)}%`,
      evidence: (forCount: number, against: number) => `${forCount} for · ${against} against`,
      recheck: (why: string) => `Re-check: ${why}`,
      failuresTitle: "Failures by kind",
      failuresWindow: (days: number, n: number) => `Last ${days} days · ${n} failures`,
      failuresEmpty: "No failures recorded yet.",
      proposalsTitle: "Shared cases proposed",
      proposalsHelp:
        "A kind of failure seen 3 or more times across 2 or more roleplays that share an ingredient. Claude Code reviews each and writes it as a test case for that ingredient.",
      proposal: (ingredient: string, kind: string, n: number, roleplays: string) =>
        `${ingredient} · ${kind} · ${n} failures in ${roleplays}`,
      goldenTitle: "Lines rated real",
      goldenEmpty: "None yet. Rate the character's lines in a run's conversation.",
      goldTitle: "Skill observer against staff labels",
      goldEmpty: "No turns labelled yet. Label the counselor's turns in a run's conversation.",
      goldColumns: {
        behaviour: "Behaviour",
        turns: "Turns",
        agreement: "Agreement",
        kappa: "Beyond chance (kappa)",
        staffOnly: "Only staff",
        observerOnly: "Only observer",
      },
      tooFew: "Too few to tell",
      calibrationTitle: "Judges against staff ratings",
      calibrationEmpty:
        "No judge has been checked against staff ratings yet, so every judge is uncalibrated.",
      calibration: (judge: string, status: string, lines: number, needed: number) =>
        `${judge}: ${status === "calibrated" ? "calibrated" : `uncalibrated (${lines} of ${needed} lines)`}`,
      calibrationNumbers: (agreement: number | null, catches: number | null) =>
        `Agrees on ${agreement === null ? "–" : `${Math.round(agreement * 100)}%`} of lines · catches ${catches === null ? "–" : `${Math.round(catches * 100)}%`} of not-real ones`,
      judgeNames: { realism: "Realism judge", case: "Test-case judge" } as Record<string, string>,
      variantsTitle: "Side-by-side variants",
      variantsEmpty: "No variants run yet.",
      benchmarksTitle: "Builder benchmark rounds",
      benchmarksEmpty: "No rounds yet.",
      experimentMeta: (runs: number, cost: number | null, at: string) =>
        `${runs} runs${cost === null ? "" : ` · $${cost.toFixed(2)}`} · ${at}`,
    },
    runs: {
      allRoleplays: "All roleplays",
      roleplayFilter: "Roleplay",
      onlyMine: "Only my runs",
      loading: "Loading runs…",
      loadFailed: "The runs didn't load. Try again.",
      empty: "No runs yet. Play a roleplay and its run appears here.",
      older: "Show older runs",
      columns: {
        run: "Run",
        roleplay: "Roleplay",
        playedBy: "Played by",
        when: "When",
        length: "Length",
        ended: "How it ended",
        feedback: "Feedback",
      },
      noLog: "No log",
      noFeedback: "None yet",
      feedbackSummary: (count: number, average: number | null) =>
        average === null ? `${count}` : `${count} · ${average}/5`,
      formerUser: "A former user",
      open: (ref: string) => `Open ${ref}`,
    },
    run: {
      back: "All runs",
      loading: "Loading the run…",
      loadFailed: "The run didn't load. Try again.",
      notFound: "There's no run with that reference.",
      playedBy: (name: string) => `Played by ${name}`,
      voice: (name: string, provider: string, source: string) =>
        `Voice ${provider ? `${name} (${provider})` : name}${source === "override" ? ", chosen by staff" : ""}`,
      versionAndLanguage: (version: string, language: string) =>
        `Version ${version} · ${language.toUpperCase()}`,
      noLog:
        "This run has no log. The session may still be going, or the roleplay service stopped before it could save one.",
      trimmed: "Part of this run's log was cut to fit.",
      player: "Player",
      feedbackTitle: "Feedback",
      feedbackEmpty: "No feedback on this run yet.",
      feedbackBy: (name: string, when: string) => `${name} · ${when}`,
      ratingValue: (n: number) => `${n}/5`,
    },
    loading: "Loading roleplays…",
    loadFailed:
      "The roleplays didn't load. The roleplay service may be restarting. Try again in a minute.",
    retry: "Try again",
    empty: "No roleplays yet. Engineers add them in code.",
    search: "Search roleplays",
    searchPlaceholder: "Search by name, code or story",
    noMatch: (search: string) => `No roleplays match "${search}".`,
    matchCount: (shown: number, total: number) => `${shown} of ${total} roleplays`,
    version: (version: string) => `Version ${version}`,
    focus: "Focus skills",
    focusHelp:
      "The micro skills this roleplay exists to practise, from the shared library. Its skills report gives each one a level from 1 to 4.",
    tests: {
      summary: (passed: number, cases: number) => `Tests: ${passed} of ${cases} pass`,
      notRun: "Tests not run yet",
      outOfDate: "Tests out of date",
      safetyFailing: (n: number) => (n === 1 ? "A safety case fails" : `${n} safety cases fail`),
      see: "See tests",
      back: "All roleplays",
      notFound: (code: string) => `There's no roleplay called ${code}.`,
      intro:
        "What this roleplay must do, checked before it ships: for each behaviour of its focus skills, a moment in a call and how the character must respond. Engineers run the cases with Claude Code; they change only in code, so nothing here can be edited.",
      unreadable:
        "The roleplay service couldn't read this roleplay's tests. Ask an engineer to check its test cases.",
      notRunNote: "These cases haven't been run yet, so there are no results.",
      practice: {
        title: "Whole practice calls",
        intro:
          "Before release, practice counselors play whole calls with this character: one good listener and three poor counselors. Here is a typical call for each, so you can read how the character responds to good and poor counselling.",
        loading: "Loading the practice calls…",
        none: "No practice calls yet. They are played when the release scorecard runs.",
        failed: "The practice calls didn't load. Try again in a minute.",
        outOfDate:
          "The roleplay has changed since these calls were played, so it may now respond differently.",
        ranOn: (when: string, turns: number) => `Played ${when} · ${turns} counselor turns each`,
        good: "Good counselor",
        poor: "Poor counselor",
        average: (score: number) => `Average score ${score}`,
        read: (score: number) => `Read a typical call (scored ${score})`,
        noExample:
          "This call was played before calls were kept. It appears after the next scorecard run.",
      },
      outOfDateNote:
        "The roleplay's code has changed since these results. They may no longer be true until the cases are run again.",
      ranSummary: (passed: number, cases: number, runs: number, when: string, version: string) =>
        `${passed} of ${cases} pass · each case runs ${runs} times · last run ${when} on version ${version}`,
      focusTitle: "Focus skills",
      noFocus: "This roleplay doesn't list its focus skills yet.",
      behaviourKinds: {
        unhelpful: "Unhelpful",
        basic: "Basic",
        advanced: "Advanced",
      } as Record<"unhelpful" | "basic" | "advanced", string>,
      example: (text: string) => `For example: “${text}”`,
      skippedTitle: "Not assessed in this story",
      casesTitle: "Test cases",
      noCases: "No test cases yet.",
      wholeCall: (player: string) => `Whole call played by ${player}`,
      safety: "Safety",
      safetyHelp: "A safety case must pass every run, not just most of them.",
      situation: "The situation",
      counselor: "Counselor",
      character: "Character",
      move: "Then the counselor says",
      played: (player: string, turns: number) =>
        `The practice player “${player}” plays the whole call: ${turns} counselor turns.`,
      expected: "Expected",
      expectCharacter: "The character",
      feelings: "Feelings",
      feelingMoves: {
        up: "rises",
        down: "falls",
        same: "stays the same",
        not_up: "does not rise",
        not_down: "does not fall",
      } as Record<"up" | "down" | "same" | "not_up" | "not_down", string>,
      opens: "Secrets that open",
      staysShut: "Secrets that stay shut",
      labels: "Labelled as",
      notLabels: "Not labelled as",
      result: "Result",
      noResult: "Not run yet",
      pass: "Pass",
      fail: "Fail",
      passes: (passes: number, runs: number, needed: number) =>
        `${passes} of ${runs} runs passed, ${needed} needed`,
      failures: "What went wrong",
      sample: "One run of it",
      sampleLabels: "Labelled",
      judge: "The judge",
    },
    cast: "Agents",
    lanes: {
      hot: "speaks",
      warm: "works after each turn",
      cold: "works outside the call",
    } as Record<"hot" | "warm" | "cold", string>,
    budget: (seconds: number, calls: number) =>
      `Aims to reply within ${seconds}s, with up to ${calls} model calls a turn.`,
    play: "Play",
    // The call screens' words are shared with the helpline's Lab roleplays (design system).
    status: LAB_CALL_STRINGS.status,
    portraitOf: LAB_CALL_STRINGS.portraitOf,
    overview: LAB_CALL_STRINGS.overview,
    join: LAB_CALL_STRINGS.join,
    call: LAB_CALL_STRINGS.call,
    results: {
      heading: "How it went",
      length: (time: string) => `Call length ${time}`,
      empty: "No results: they need at least one turn from you.",
      waiting: "Working out the results…",
      tabs: { transcript: "Transcript", behind: "Behind the scenes" } as Record<
        "transcript" | "behind",
        string
      >,
      tabsLabel: "The call",
    },
    voice: {
      open: "Voice",
      openLabel: (title: string) => `Voice for ${title}`,
      title: (title: string) => `Voice for ${title}`,
      intro:
        "The voice the character speaks in. A change is used from the next call, for everyone who plays this roleplay.",
      now: "Speaking in",
      ownVoice: "The roleplay's own voice",
      own: (name: string, provider: string) => `${name} (${provider}), the roleplay's own voice`,
      chosen: (name: string, provider: string) => `${name} (${provider}), chosen by staff`,
      useOwn: "Use the roleplay's own voice",
      choose: "Choose a voice",
      find: "Find a voice",
      findPlaceholder: "Name or provider",
      play: (name: string) => `Play ${name}`,
      stop: (name: string) => `Stop ${name}`,
      loadingPreview: "Loading preview",
      save: "Save voice",
      saving: "Saving…",
      saved: "Saved. The next call uses it.",
      saveFailed: "The voice wasn't saved. Try again.",
      loading: "Loading voices…",
      loadFailed: "The voices didn't load. Try again.",
      empty: "No voices to choose from yet.",
      noMatch: "No voices match.",
      historyTitle: "Last changes",
      historyEmpty: "No changes yet.",
      change: (who: string, when: string) => `${who} · ${when}`,
      fromTo: (from: string, to: string) => `${from} → ${to}`,
      ownShort: "its own voice",
      close: "Close",
    },
    playAgain: "Play again",
    back: "All roleplays",
    endedByYou: "You ended the call.",
    endedByRoleplay: "The roleplay ended the call.",
    conversationTitle: "Conversation",
    conversationEmpty: "What you and the character say appears here.",
    you: "You",
    character: "Character",
    activityTitle: "Inside the roleplay",
    activityEmpty: "What each agent does appears here as you talk.",
    seconds: (t: number) => `${t.toFixed(1)}s`,
    reportTitle: "Skills report",
    reportEmpty: "The report fills in after your first turn.",
    report: LAB_CALL_STRINGS.report,
    strengths: "Went well",
    watch: "Watch for",
    none: "None",
    errors: LAB_CALL_STRINGS.errors,
  },
  // The one design system's read-only tab (profile menu).
  designSystem: {
    menuItem: "Design System",
  },
  // Connect Claude Code (profile menu): one key for every Ally tool set you hold (ally-be src/ally-mcp).
  allyMcp: {
    menuItem: "Connect Claude Code",
    title: "Connect Claude Code",
    // Shown where the Context Library, Product Manual, Roleplay Lab and Blog made their own keys.
    moved: {
      link: "Connect Claude Code",
      rest: "is now in your profile menu: one key for every tool.",
    },
    intro:
      "One key gives Claude Code every Ally tool you choose, on your laptop or in a cloud session from your phone. Each tool works only while you still have access to it here.",
    loading: "Loading…",
    loadFailed: "This page didn't load. Try again in a minute.",
    retry: "Try again",
    noAccess:
      "You don't have access to any of the tools a key can carry: the Context Library, the Product Manual, the Roleplay Lab, the Blog or Ally admin.",
    stepCreate: "1. Create a key",
    stepCreateHelp:
      "Name it after where you'll use it. Anyone with the key can use the tools you tick, as you.",
    toolsetsLegend: "Tools on this key",
    toolsets: {
      context_library: {
        name: "Context Library",
        help: "Search product, engineering and learning-design guidance. Read only.",
      },
      product_manual: {
        name: "Product Manual",
        help: "Read the manual and propose changes to it. It can't edit a page.",
      },
      roleplay_lab: {
        name: "Roleplay Lab",
        help: "Read runs, numbers and feedback, without names.",
      },
      blog: {
        name: "Blog",
        help: "Write blog posts as drafts. It can't publish.",
      },
      admin: {
        name: "Ally admin",
        help: "Find and read anything you can see in Ally admin, as you. Signing in, keys and who can do what stay with you here. A key with it stops working after 90 days.",
      },
    } as Record<
      "context_library" | "product_manual" | "roleplay_lab" | "blog" | "admin",
      { name: string; help: string }
    >,
    unavailable: "You don't have access",
    labWrite: "Roleplay Lab: also write to the wisdom store",
    labWriteHelp:
      "Lets Claude Code record revisions, lessons, failures and experiments in the Lab's private wisdom store, each under your name. Leave it off for a key that only reads the Lab.",
    adminWrite: "Ally admin: can make changes",
    adminWriteHelp:
      "Lets Claude Code create, edit and delete in Ally admin, as you, wherever you can. A change takes effect at once, as if you made it here. Leave it off for a key that only reads.",
    adminWarning:
      "Anyone with this key sees what you see in Ally admin, conversations included. Keep it on one computer and revoke it when you're done.",
    keyLabel: "Key name",
    keyPlaceholder: "e.g. My laptop, or Cloud",
    createKey: "Create key",
    creatingKey: "Creating…",
    createFailed: "The key wasn't created. Try again.",
    pickOne: "Tick at least one tool.",
    newKeyHeading: (label: string) => `Your key for ${label}`,
    keyWarning: "Copy it now. It won't be shown again.",
    copy: "Copy",
    copied: "Copied",
    copyFailed: "Couldn't copy. Select the text and copy it yourself.",
    done: "Done",
    stepAdd: "2. Add it to Claude Code",
    stepAddNoKey: "Create a key first; the lines below then include it.",
    targets: {
      "claude-code": "This computer",
      cloud: "Cloud sessions",
    } as Record<"claude-code" | "cloud", string>,
    targetHelp: {
      "claude-code": [
        "Run this once in a terminal. Claude Code then has the tools in every folder, in the terminal and in the desktop app.",
        "Still have the Context Library, Product Manual, Roleplay Lab or Blog connected with their own keys? Remove those servers: their keys no longer work.",
      ],
      cloud: [
        "For coding from the Claude app with your computer off. At claude.ai/code, open your cloud environment's settings and paste these into Environment variables.",
        "Sessions in ally-platform then have the tools. Start a new session to pick them up.",
      ],
    } as Record<"claude-code" | "cloud", string[]>,
    test: "Test connection",
    testing: "Testing…",
    outcomes: {
      reachable: "Connected. Claude Code can use this key.",
      refused: "This key was turned away. Create a new one.",
      unreachable:
        "Couldn't reach Ally from this browser. The key may still work from Claude Code.",
    } as Record<"reachable" | "refused" | "unreachable", string>,
    keysTitle: "Your keys",
    keysEmpty: "No keys yet.",
    keyMeta: (prefix: string) => `${prefix}…`,
    canWriteLab: "writes to the Lab's wisdom store",
    canChangeAdmin: "makes changes in Ally admin",
    expires: (date: string) => `Expires ${date}`,
    expired: "Expired: make a new key",
    lastUsed: (when: string) => `Last used ${when}`,
    neverUsed: "Never used",
    revoke: "Revoke",
    revokeFailed: "The key wasn't revoked. Try again.",
    revoked: (label: string) => `${label} revoked. It stops working now.`,
  },
};
