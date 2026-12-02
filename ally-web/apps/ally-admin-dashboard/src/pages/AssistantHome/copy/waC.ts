/**
 * WA-C: every new label on Share → Campaigns, in one place for approval with
 * `docs/agents-v2/TEXTS-WA-C.md`. Kept out of `HOME` until it's added to ONBOARDING-COPY.md.
 *
 * COPY: needs approval (TEXTS-WA-C.md).
 */
export const WA_C = {
  part: "Campaigns",

  list: {
    title: "Campaigns",
    hint: "Send one WhatsApp message to the people who agreed to hear from you. When they reply, your assistant answers with the campaign in mind.",
    add: "New campaign",
    describe: "Describe it",
    empty: "No campaigns yet. Start one, or describe what you want to say and who to.",
    loadFailed: "Couldn't load the campaigns.",
    columns: { name: "Campaign", status: "Status", when: "When", reach: "Read" },
    /** In the Read column: "12 of 40". */
    readOf: "{read} of {sent}",
    open: "Open",
  },

  /** The one status set. */
  status: {
    draft: "Draft",
    scheduled: "Scheduled",
    sending: "Sending",
    paused: "Paused",
    done: "Done",
    cancelled: "Cancelled",
  } as Record<string, string>,

  paused: {
    failures:
      "Paused by Ally: more than 1 in 10 messages failed. Check the reasons below, then resume.",
    quality:
      "Paused by Ally: WhatsApp warned about this number's quality. Wait a day before you resume.",
    owner: "Paused by you.",
  } as Record<string, string>,

  describe: {
    title: "Describe your campaign",
    label: "What should it say, and who to?",
    placeholder: "Remind everyone registered for Saturday's drive that it starts at 9 am",
    hint: "Ally drafts it for you to check. Nothing is sent until you press Send.",
    go: "Draft it",
    going: "Drafting…",
    failed: "Couldn't draft it. Try again, or build it yourself.",
    suggested:
      "None of your approved templates fits. Here's a message you could send to Meta as a new Marketing template:",
  },

  form: {
    newTitle: "New campaign",
    editTitle: "Edit {name}",
    name: "Name",
    nameHint: "Only you see this.",
    audienceTitle: "Who gets it",
    audienceHint:
      "Only people who agreed to campaigns and news, and haven't opted out. You'll see how many before you send.",
    tags: "With these tags",
    tagsHint: "People with every tag you pick.",
    list: "With an entry in a list",
    anyList: "Any list",
    statuses: "With these statuses",
    startsOn: "On this day",
    lastChat: "Who wrote in the last",
    days: "days",
    everyone: "Everyone who agreed",
    templateTitle: "What it says",
    templateHint:
      "Outside 24 hours, WhatsApp allows only a template Meta approved. Campaigns use Marketing templates.",
    template: "Template",
    chooseTemplate: "Choose a template",
    noTemplates:
      "No approved Marketing template yet. Write one on WhatsApp templates and send it to Meta.",
    /** Followed by the detail: "Fill {{2}} with". */
    fillPrefix: "Fill",
    fillSuffix: "with",
    sources: {
      text: "These words",
      person_name: "Their name",
      assistant_name: "The assistant's name",
      organisation_name: "Your organisation's name",
    } as Record<string, string>,
    save: "Save draft",
    saving: "Saving…",
    saved: "Saved",
    saveFailed: "Couldn't save. Try again.",
    remove: "Delete draft",
    next: "Check who gets it",
  },

  preview: {
    title: "Before you send",
    checking: "Checking who gets it…",
    willSend: "{n} people will get it",
    willSendOne: "1 person will get it",
    nobody: "Nobody in this audience can get it yet.",
    waiting: "{n} will get it at {time}, when quiet hours end.",
    skippedTitle: "Won't get it",
    skipped: {
      opted_out: "Opted out",
      no_opt_in: "Haven't agreed to campaigns",
      at_risk: "Flagged at risk in the last 24 hours",
      no_whatsapp_address: "Not on WhatsApp with this number",
      blocked: "Blocked by you",
      duplicate: "Same number twice",
      no_credits: "No credits left",
      template_not_approved: "The template isn't approved",
      window_closed_no_template: "No approved template",
      failed_check: "Couldn't be checked",
    } as Record<string, string>,
    category: "Type: Marketing",
    cost: "Estimated cost: about ₹{inr}",
    costUsd: "Estimated cost: about US${usd}",
    costNote: "Meta's price for Marketing messages to these numbers. The bill can differ slightly.",
    creditsOk: "Your credits cover this.",
    creditsShort: "Not enough credits for this. Ask your Ally contact to add credits.",
    overLimit:
      "{n} go out tomorrow: this number can start {limit} conversations a day for now, and WhatsApp raises it as you send.",
    templateProblem: {
      not_chosen: "Choose a template first.",
      not_approved: "The template isn't approved by Meta.",
      not_marketing: "Campaigns need a Marketing template.",
    } as Record<string, string>,
    test: "Send a test to my number (+{code} ••••{last4})",
    testing: "Sending a test…",
    testSent: "Sent. Check your WhatsApp.",
    testWaiting: "It will go when quiet hours end.",
    testNotSent: "Not sent: {reason}",
    noPhone:
      "To send yourself a test, add your phone number to your profile (your name, top right → Profile).",
    when: "When",
    now: "Now",
    later: "At a time",
    at: "Date and time",
    zoneNote: "In the assistant's time zone ({zone}).",
    send: "Send to {n} people",
    sendOne: "Send to 1 person",
    schedule: "Schedule for {n} people",
    sending: "Sending…",
    sendFailed: "Couldn't send. Try again.",
    back: "Back to the message",
  },

  results: {
    title: "Results",
    sent: "Sent",
    delivered: "Delivered",
    read: "Read",
    replied: "Replied",
    optedOut: "Opted out",
    failed: "Failed",
    waiting: "Waiting",
    skipped: "Not sent",
    failedTitle: "Why some failed",
    peopleTitle: "Each person",
    state: {
      queued: "Waiting",
      sent: "Sent",
      delivered: "Delivered",
      read: "Read",
      failed: "Failed",
      skipped: "Not sent",
    } as Record<string, string>,
    /** Shown for a person: "•••• 3210". */
    number: "•••• {last4}",
    resend: "Send again to people who didn't read it",
    resendNote: "Makes a new draft for the {n} who haven't read it yet.",
    pause: "Pause",
    resume: "Resume",
    cancel: "Stop for good",
    cancelConfirm: "Stop this campaign? People who haven't got it yet won't.",
    loadFailed: "Couldn't load the results.",
    scheduledFor: "Goes out {when}.",
  },

  noNumber:
    "Connect a WhatsApp number first (Share → Link, QR and bubble). Campaigns go from the assistant's number.",

  /** WA-C §4: inviting by phone, with sign-in by WhatsApp on the chat page. */
  invite: {
    label: "Add their email or phone",
    placeholder: "name@example.com or Rohan 98111 12222, one per line or separated by commas",
    hint: "People added by email get a code by email. People added by phone sign in with one WhatsApp message.",
    invalid: (value: string) => `"${value}" doesn't look like an email or a phone number.`,
    phoneKind: "Phone · signs in with WhatsApp",
    whatsappNote:
      "People added by phone tap Continue with WhatsApp on the chat page and send the ready message. Nothing is sent by Ally.",
    shareInvite: "Share invite on WhatsApp",
    copyLink: "Copy link",
    copied: "Copied",
    /** The message the owner's own WhatsApp opens with, to that person. */
    message: (name: string | null, assistant: string, link: string) =>
      `Hi${name ? ` ${name}` : ""}, you can now chat with ${assistant}: ${link}`,
  },
} as const;
