import type { LabCallFocusSkill, LabCallRoleplay } from "./types";

/**
 * Pure helpers for the Lab's call screens (join, call, results): names and initials, the call
 * clock, the keyboard shortcuts and what the overview shows. Kept apart so each is unit-tested.
 */

/** The character's name: a roleplay's title starts with it ("Priya, the night before…"). */
export const characterName = (title: string): string => title.split(",")[0].trim() || title;

/** Up to two initials: "Priya" → "P", "Asha Rao" → "AR". "" for no name. */
export const initialsOf = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => word.charAt(0).toUpperCase())
    .join("");

const two = (n: number) => String(n).padStart(2, "0");

/** `04:05` for the call clock; `1:02:03` past an hour. */
export const formatElapsed = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours ? `${hours}:${two(minutes)}:${two(seconds)}` : `${two(minutes)}:${two(seconds)}`;
};

/**
 * The call's clock, in `Date.now()` milliseconds: when the character joined, when a pause began,
 * the time spent paused before it, and when the call ended. It counts up and stops while paused.
 */
export interface CallClock {
  liveSince: number | null;
  pausedAt: number | null;
  pausedMs: number;
  endedAt: number | null;
}

export const IDLE_CLOCK: CallClock = {
  liveSince: null,
  pausedAt: null,
  pausedMs: 0,
  endedAt: null,
};

export const clockElapsedMs = (clock: CallClock, now: number): number => {
  if (clock.liveSince === null) return 0;
  const until = clock.endedAt ?? clock.pausedAt ?? now;
  return Math.max(0, until - clock.liveSince - clock.pausedMs);
};

export const clockLive = (now: number): CallClock => ({ ...IDLE_CLOCK, liveSince: now });

export const clockPause = (clock: CallClock, now: number): CallClock =>
  clock.liveSince === null || clock.pausedAt !== null || clock.endedAt !== null
    ? clock
    : { ...clock, pausedAt: now };

export const clockResume = (clock: CallClock, now: number): CallClock =>
  clock.pausedAt === null
    ? clock
    : { ...clock, pausedAt: null, pausedMs: clock.pausedMs + (now - clock.pausedAt) };

export const clockEnd = (clock: CallClock, now: number): CallClock =>
  clock.liveSince === null || clock.endedAt !== null
    ? clock
    : { ...clockResume(clock, now), endedAt: now };

/** The call's keyboard shortcuts. */
export type CallShortcut = "mute" | "pause" | "transcript";

const SHORTCUT_KEYS: Record<string, CallShortcut> = { m: "mute", p: "pause", t: "transcript" };

/** Somewhere a key types text, so it must never trigger a shortcut. */
export const isTypingTarget = (target: EventTarget | null): boolean => {
  if (!target || typeof (target as HTMLElement).tagName !== "string") return false;
  const element = target as HTMLElement;
  const tag = element.tagName.toLowerCase();
  return (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    element.isContentEditable ||
    element.getAttribute("role") === "textbox"
  );
};

/** M mutes, P pauses, T opens the transcript: never with a modifier, a repeat or while typing. */
export const callShortcut = (
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "repeat" | "target">,
): CallShortcut | null => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return null;
  if (isTypingTarget(event.target)) return null;
  return SHORTCUT_KEYS[event.key.toLowerCase()] ?? null;
};

/** A focus skill in plain words: its name, what it means and the helpful behaviours to aim for. */
export interface OverviewSkill {
  code: string;
  name: string;
  definition: string;
  aimFor: string[];
}

/**
 * What the overview says about each focus skill. Only the helpful behaviours (basic, then
 * advanced): the unhelpful ones are what not to do, and the report covers them afterwards. An
 * older worker sends only codes, so a skill may have no name or behaviours.
 */
export const overviewSkills = (roleplay: LabCallRoleplay): OverviewSkill[] => {
  if (roleplay.focusSkills?.length) {
    return roleplay.focusSkills.map((skill: LabCallFocusSkill) => ({
      code: skill.code,
      name: skill.name || skill.code,
      definition: skill.definition ?? "",
      aimFor: [
        ...(skill.behaviours ?? []).filter(b => b.kind === "basic"),
        ...(skill.behaviours ?? []).filter(b => b.kind === "advanced"),
      ].map(b => b.text),
    }));
  }
  return (roleplay.focus ?? []).map(focus => ({
    code: focus.skill,
    name: focus.skill,
    definition: "",
    aimFor: [],
  }));
};
