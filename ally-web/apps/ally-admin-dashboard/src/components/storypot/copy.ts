/** Every word Ally Storypot's organisation screens show. Plain words, short sentences. */
export const STORYPOT_COPY = {
  name: "Ally Storypot",
  tagline: "Your ingredients in, your story out.",
  sampleMode: "Sample mode",
  sampleFiles:
    "Sample mode: files are kept on this computer, not in Ally's storage. Fine for trying things out.",
  stopped:
    "Ally has paused making and sharing videos for a short while. You can still work on your ingredients.",
  nav: {
    home: "Home",
    ingredients: "Ingredients",
    accounts: "Accounts",
    team: "Team",
    credits: "Credits",
  },
  navLabel: "Storypot sections",
  account: { menu: "Account menu", signOut: "Sign out" },
  loading: "Opening Storypot",
  tryAgain: "Try again",
  error: {
    title: "Storypot couldn't load",
    body: "Check your connection and try again. Nothing you made is lost.",
  },
  notOnTeam: {
    title: "You're not on a Storypot team yet",
    body: "Storypot is by invitation. Ask your organisation's Owner to invite you, or ask Ally to set your organisation up.",
  },
  notEnabled: {
    title: "Storypot is switched off for your organisation",
    body: "Your videos and ingredients are safe. Ask Ally to switch it back on.",
  },
  login: {
    emailLabel: "Email",
    emailHint: "Use the email address your invitation was sent to.",
    sendCode: "Send code",
    codeLabel: "Code from your email",
    codeHint: (email: string) => `We sent a code to ${email}. It works for a few minutes.`,
    signIn: "Sign in",
    newCode: "Send a new code",
    otherEmail: "Use a different email",
    ownPage: "Storypot has its own sign-in page.",
    errors: {
      noAccount:
        "We couldn't find a Storypot invitation for this email. Check the address, or ask your Owner to invite you.",
      emailFailed: "We couldn't send the email. Please try again in a minute.",
      tooMany: "Too many tries. Please wait a few minutes and try again.",
      wrongCode: "That code didn't work. Check it, or send a new one.",
      generic: "Something went wrong. Please try again.",
      emailNeeded: "Enter your email address.",
      codeNeeded: "Enter the code from your email.",
    },
  },
  roles: {
    owner: { name: "Owner", does: "Runs the space and connects accounts" },
    editor: { name: "Editor", does: "Makes and changes videos" },
    approver: { name: "Approver", does: "Checks, approves and shares" },
    viewer: { name: "Viewer", does: "Can only watch" },
  },
} as const;
