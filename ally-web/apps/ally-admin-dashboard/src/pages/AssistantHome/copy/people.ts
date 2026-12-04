/**
 * Stage 1b: roles as a set, leaving, handing over, invites by email, the invite page and the
 * responder agreement. New strings live here, not in `HOME` (which `copy.test.ts` holds to the
 * onboarding deck). Every line below is new wording. // COPY: needs approval
 */
export const PEOPLE = {
  title: "People who help run this assistant",
  hint: "Each person has one role.",
  roles: {
    owner: "Author",
    editor: "Editor",
    responder: "Responder",
    viewer: "Viewer",
  },
  // UX2: from most to least access; each includes what the ones below can do.
  roleHelp: {
    owner: "Runs everything, including the team and removing the assistant.",
    editor: "Changes what it knows and how it answers.",
    responder: "Reads chats and replies to people.",
    viewer: "Can look and try it. Changes nothing.",
  },
  rolesLabel: "Roles for {name}",
  you: "You",
  creator: "Made this assistant",
  readOnly: "Only an author can change the team.",
  oneRole: "Choose what they can do.",
  saveFailed: "Couldn't save that change. Try again.",
  loadFailed: "We couldn't load your team. Try again.",
  retry: "Try again",
  remove: "Remove {name}",
  removeQuestion: "Take {name} off this assistant?",
  removeConfirm: "Remove",
  keep: "Keep",
  leave: "Leave this assistant",
  leaveQuestion: "Leave this assistant? You'll lose access until someone invites you again.",
  leaveConfirm: "Leave",
  left: "You left this assistant.",
  /** UX2: shown instead of Leave when you are its only author. */
  onlyAuthor: "You're the only author. Make someone else the author before you leave.",
  transfer: "Make someone else the author",
  transferHint: "They'll be able to change everything, including removing you.",
  transferChoose: "Who becomes the author",
  transferConfirm: "Make them the author",
  transferQuestion: "Make {name} the author of this assistant?",
  transferDone: "{name} is now the author.",
  transferNobody: "Add someone first, then you can make them the author.",
  errors: {
    last_owner: "This is the only author. Make someone else the author first.",
    last_owner_leave: "You're the only author. Make someone else the author before you leave.",
    creator_must_transfer:
      "This person made the assistant. They need to make someone else the author first.",
    creator_must_transfer_leave:
      "You made this assistant. Make someone else the author before you leave.",
    only_creator_can_transfer: "Only the person who made this assistant can choose a new author.",
    invalid_roles: "Choose what they can do.",
    not_a_member: "That person isn't helping run this assistant any more.",
  },
  invite: {
    title: "Invite someone",
    // UX2 stop 3: only Ally admins create logins, so a team invite needs one already.
    hint: "They need an Ally login already. We email them a link that works only for their address, for 7 days.",
    emailLabel: "Their email address",
    rolesLabel: "What they can do",
    /** UX2: no role is chosen for them; the button waits for a choice. */
    chooseRole: "Choose what they can do, then send the invite.",
    send: "Send invite",
    sent: "Invite sent to {email}.",
    notSent: "The invite is saved, but we couldn't send the email. Ask them to try again later.",
    pendingTitle: "Waiting to accept",
    none: "No invites waiting.",
    revoke: "Revoke invite for {email}",
    revokeButton: "Revoke",
    revoked: "Invite withdrawn.",
    expires: "Expires {when}",
    failed: "Couldn't send the invite. Try again.",
    revokeFailed: "Couldn't withdraw that invite. Try again.",
    errors: {
      invite_platform_admin:
        "That's an Ally staff account. Staff can't be invited to an assistant.",
      already_member: "They already help run this assistant.",
      too_many_invites: "Too many invites are waiting. Withdraw some first.",
      invalid_roles: "Choose what they can do.",
      invite_no_account:
        "There's no Ally login for this email yet. Ask your Ally contact to add them, then invite them again.",
      // FX2 M9 (TEXTS-FX2 T42): the server's one answer for anyone who can't be invited.
      invite_not_possible:
        "This person can't be invited. If they should help, ask your Ally contact to add them, then invite them again.",
    },
  },
  invitePage: {
    title: "You're invited",
    loading: "Checking your invite…",
    summary: "You've been invited to {name} as {roles}.",
    sentTo: "Sent to {email}.",
    accept: "Accept invite",
    accepting: "Accepting…",
    emailLabel: "Your email address",
    emailHint: "Enter the address this invite was sent to. We'll email you a sign-in code next.",
    signedInAs: "You're signed in. Accept to join this chatbot.",
    useCode: "Accept with the email address instead",
    accepted: "You're on the team for {name}.",
    signInNext: "Next, sign in with {email}. We'll email you a code.",
    signIn: "Sign in",
    openIt: "Open {name}",
    gone: "This invite has expired or was withdrawn. Ask for a new one.",
    noToken: "This invite link is incomplete. Open the link from your email again.",
    wrongEmail:
      "This invite was sent to a different email address. Sign in with that address to accept it.",
    platformAdmin: "That's an Ally staff account. Staff can't be invited to a chatbot.",
    noAccount:
      "There's no Ally login for this email yet. Ask the person who invited you to ask Ally to add you.",
    failed: "Couldn't accept the invite. Try again.",
  },
  agreement: {
    title: "Before you reply to people",
    intro: "Read this and accept it once. We'll ask again if it changes.",
    version: "Version {version}",
    accept: "I agree",
    accepting: "Saving…",
    failed: "Couldn't save that. Try again.",
    stale: "The agreement changed. Read the new version, then accept it.",
    loadFailed: "We couldn't load the agreement. Try again.",
    close: "Not now",
    required: "You need to accept the responder agreement before you reply to people.",
    // COPY: needs approval — shown only if the server sends no text.
    fallbackText: "Treat what people tell you as private, and hand the chat back when you're done.",
  },
} as const;
