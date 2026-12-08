/**
 * MM1: "What it knows → What it can send", word for word from `docs/agents-v2/TEXTS-MM1.md`
 * (approved 7 Dec 2026). Refusal lines come from the server (§2b) and are shown as sent.
 * // COPY: needs approval for any change
 */
export const MEDIA = {
  part: "What it can send",
  library: {
    intro:
      "Photos, videos, recordings and PDFs your assistant can send with a reply. It sends one only when the conversation matches its “Send this when…” line, and never with a safety reply.",
    storage: "{used} of 200 MB used",
    add: "Add a file",
    fromDocs: "Choose from your documents",
    sendWhen: "Send this when:",
    allLanguages: "All languages",
    on: "On",
    off: "Off",
    edit: "Edit",
    switchLabel: "On: {title}",
    kinds: { image: "Photo", video: "Video", audio: "Recording", document: "PDF" },
    status: {
      live: "Live",
      new: "Not published yet",
      changed: "Changes not published",
      removed: "Removed when you publish",
      off: "Off",
    },
    footnote: "Changes reach people when you publish them.",
    viewerNote: "You can see what your assistant sends. Editors and owners can change it.",
  },
  mismatch: {
    several: "Sent {n} times when it may not have fitted.",
    once: "Sent once when it may not have fitted.",
    show: "See examples",
    hide: "Hide examples",
    example: "Asked: “{question}”",
    advice: "If these were wrong, make “Send this when…” more specific.",
  },
  empty: {
    title: "Nothing to send yet",
    body: "Add a file and say when to send it. Your assistant picks the right moment. For example:",
    examples: [
      "A map of how to find you, sent when someone asks where you are",
      "A welcome recording in Hindi, sent when someone first writes in Hindi",
      "Your price list as a PDF, sent when someone asks about fees",
    ],
  },
  /** §1e: one line per pending change (the header counts them). */
  pending: {
    added: "Added to what it can send: {title}",
    changed: "Changed in what it can send: {title}",
    turnedOn: "Turned on: {title}",
    turnedOff: "Turned off: {title}",
    removed: "Removed from what it can send: {title}",
  },
  add: {
    title: "Add a file",
    drop: "Drop a file here",
    or: "or",
    choose: "Choose a file",
    chooseAgain: "Choose another file",
    limits: [
      ["Photos", "JPG, PNG or WebP, up to 5 MB"],
      ["Videos", "MP4 or MOV, up to 3 minutes"],
      ["Recordings", "MP3, M4A, OGG, WAV or AMR, up to 16 MB"],
      ["PDFs", "up to 25 MB"],
    ] as const,
    preparing: "Preparing “{name}” so it plays on every phone…",
    preparingVideo: "Videos can take up to a minute.",
    /** When the server sent no line of its own (a dropped connection). */
    failed: [
      "We couldn't open this file.",
      "It may be damaged. Try saving it again, or choose another file.",
    ] as const,
  },
  pick: {
    title: "Choose from your documents",
    sub: "PDFs your assistant already reads from. It will send the file itself.",
    add: "Add to what it can send",
    already: "Already added",
    notPdf: "Only PDFs can be sent",
    cancel: "Cancel",
  },
  edit: {
    title: "Edit",
    newTitle: "Add details",
    saved: "Saved",
    replace: "Replace file",
    required: "Required",
    close: "Close",
    fields: {
      title: ["Title", "What you and your team call it."],
      sendWhen: [
        "Send this when…",
        "One line about the moment it helps. For example: when someone asks where we are.",
      ],
      caption: ["Caption", "Shown with it. Optional."],
      captionAudio: [
        "Caption",
        "Shown with it on your page. WhatsApp doesn't show captions on recordings, so there it goes in the reply instead. Optional.",
      ],
      alt: ["Describe the photo", "For people who can't see it. Required for photos."],
      languages: [
        "Languages it suits",
        "Your assistant only sends it in a conversation in these languages.",
      ],
      on: ["Send it", "Turn off to keep it without sending it."],
    },
    requiredSendWhen: "Say when to send it, so your assistant knows the right moment.",
    requiredAlt: "Describe the photo, so everyone can follow your reply.",
    try: {
      title: "Try it",
      sub: "Ask something that should send this.",
      draftNote: "Uses your unpublished changes.",
      placeholder: "Where is the clinic?",
      run: "Try it",
      yes: "Attached: {title}",
      no: "Not attached",
      noHint:
        "Your assistant didn't think this fitted. Try making “Send this when…” closer to how people ask.",
      other:
        "It attached “{other}” instead. If that's wrong, make the two “Send this when…” lines more different.",
    },
    remove: "Remove from what it can send",
    removeNote: "People stop getting it when you publish. You can undo until then.",
    undoToast: "Removed.",
    undo: "Undo",
  },
};

/** The languages an owner can choose for an item, as in the approved mock (codes the server takes). */
export const MEDIA_LANGUAGES: [string, string][] = [
  ["en", "English"],
  ["hi", "Hindi"],
  ["mr", "Marathi"],
];

export const fillMedia = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
