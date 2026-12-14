/**
 * The words on the Lab call screens, shared by the admin Roleplay Lab and the helpline's Lab
 * roleplays. English only, as the roleplays are. No imports: the admin's `en.roleplayLab` reads
 * these at load, so this file must stay free of side effects.
 */
export const LAB_CALL_STRINGS = {
  status: {
    idle: "Not started",
    starting: "Starting…",
    connecting: "Connecting…",
    waiting: "Waiting for the roleplay to join…",
    live: "Live",
    ended: "Ended",
  } as Record<"idle" | "starting" | "connecting" | "waiting" | "live" | "ended", string>,
  portraitOf: (name: string) => `${name}'s portrait`,
  overview: {
    whoIsCalling: "Who is calling",
    noBrief: (name: string) => `${name} is calling.`,
    focusTitle: "What to practise",
    aimFor: "Aim to",
    safetyTitle: "Safety",
    safety: "Ask about safety if you sense risk.",
    voice: (name: string, provider: string) =>
      provider ? `Voice: ${name} (${provider})` : `Voice: ${name}`,
  },
  join: {
    heading: "Ready to join?",
    microphone: "Microphone",
    micDefault: "Default microphone",
    /** A microphone the browser lists without a name. */
    micNumber: (n: number) => `Microphone ${n}`,
    micLevel: "Microphone level",
    micBlocked: "Allow microphone access in your browser, then join.",
    micUnavailable: "No microphone found. Plug one in, or check your browser's settings.",
    hint: "Use headphones, so the character doesn't hear its own voice. The character speaks only once you join.",
    joinCall: "Join call",
    cancel: "Cancel",
  },
  call: {
    label: (name: string) => `Call with ${name}`,
    timer: (time: string) => `Call time ${time}`,
    you: "You",
    micOff: "Microphone off",
    paused: "Paused",
    controls: "Call controls",
    mute: "Mute",
    pause: "Pause",
    resume: "Resume",
    transcript: "Transcript",
    coach: "Coach",
    coachUnread: "new notes",
    overview: "Overview",
    behind: "Behind the scenes",
    end: "End call",
    keys: "Keys: M mute · P pause · T transcript",
    endTitle: "End the call?",
    endBody: "It can't be picked up again, but you can play the roleplay again from the results.",
    endConfirm: "End call",
    keepTalking: "Keep talking",
    closePanel: "Close panel",
    coachEmpty:
      "The coach is listening. Now and then it leaves a short note about your focus skills.",
    coachLabel: "AI coach",
    coachTooltip:
      "An AI coach, not a person. It hears only what you say and knows only the focus skills, never the character's private matters.",
    coachHidden: "Coach hidden. It makes no notes until you show it again.",
    behindHelp:
      "What each agent does as you talk: feelings, secrets, labels. Never a level or a score.",
    coachMark: "Coach",
    coachNoteLabel: "Coach note",
  },
  conversationEmpty: "What you and the character say appears here.",
  you: "You",
  character: "Character",
  activityEmpty: "What each agent does appears here as you talk.",
  seconds: (t: number) => `${t.toFixed(1)}s`,
  report: {
    level: (level: number, name: string) => `Level ${level} of 4 · ${name}`,
    levels: {
      1: "Unhelpful",
      2: "Some basic skills",
      3: "All basic skills",
      4: "Basic and advanced skills",
    } as Record<number, string>,
    noLevel: "No level yet",
    shown: "Shown",
    missing: "Basic skills still missing",
    unhelpful: "Unhelpful",
    quote: (words: string) => `You said: “${words}”`,
    safety: "Safety",
  },
  errors: {
    start: "The session didn't start. Try again.",
    microphone: "Allow microphone access in your browser, then try again.",
    noShow: "The roleplay didn't join. Try again in a minute.",
    connection: "Couldn't connect to the session. Try again.",
  } as Record<"start" | "microphone" | "noShow" | "connection", string>,
};

export type LabCallStrings = typeof LAB_CALL_STRINGS;
