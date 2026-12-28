import type { HubNoteJourney, HubNoteStatus, HubNoteStep } from "@api/productHubNotes";

/** What happened to a note (12-24): every word of it, for its label on Home and for its page. */
const some = (name: string | null) => name ?? "Someone";

export const noteJourneyCopy = {
  title: "What happened to this note",
  /** Where the note stands. */
  status: {
    unread: "Not read yet",
    read: "Read, not used yet",
    watching: "Watching for more",
    bug: "Looks like a bug",
    bug_reported: "Reported as a bug",
    shortlisted: "Possible opportunity",
    with_owner: "Waiting for a decision",
    declined: "Not taken forward",
    roadmap: "On the Roadmap",
    building: "Being built",
    released: "Released",
  } satisfies Record<HubNoteStatus, string>,
  posted: (who: string) => `${who} posted this note`,
  /** 12-28: an idea from the old Roadmap. */
  suggested: (who: string) => `${who} suggested this on the old Roadmap`,
  read: "The Hub agent read it",
  grouped: (others: number) =>
    others === 0
      ? "Put under a topic: "
      : `Grouped with ${others} similar ${others === 1 ? "note" : "notes"}: `,
  others: (n: number) => (n === 1 ? "The other note" : `The other ${n} notes`),
  notEnough: "Not suggested as an opportunity at the time",
  /** Until 12-28 a note waited for a second person: only older runs say this. */
  waited: "Only one person had raised it then. A note no longer has to wait for a second one.",
  bug: "It reads like a bug, not an opportunity",
  bugReported: (by: string | null) => `${some(by)} reported it as a bug.`,
  openReport: "See the report",
  notABug: (by: string | null) =>
    `${some(by)} said it isn't a bug, so it's back with the other notes`,
  passed: "Looked at, but not suggested as an opportunity this time",
  /** The agent wrote it up and its checks refused it. It never says it will try again: it may not. */
  triedTo: (problem: string) => `The agent tried to write this up, but ${problem}`,
  /** The agent read it and left it out (12-25). */
  leftOut: (problem: string) => `The agent read this, but ${problem}`,
  problems: {
    unsourced: "couldn't back up everything it said",
    already_there: "there's already an opportunity for it",
    turned_down: "a product owner turned down something similar",
    too_little: "there wasn't enough behind it yet",
    not_good: "it didn't meet our definition of a good opportunity",
    off_strategy: "it didn't fit our strategy",
    shipped: "it has already been released",
    not_doing: "it's something our strategy says we won't do",
    strategy_question: "it's a strategy question, which is answered on the Strategy page",
    unfinished: "couldn't finish it",
  } satisfies Record<StepOf<"not_written" | "left_out">["why"], string>,
  /** 12-25: asked before the idea was written up or left out. */
  asked: "The agent needs to know more before it goes on",
  noAnswer: "Nobody could say what was missing, so the idea was set aside",
  notAProblem: (by: string | null) => `${some(by)} said it isn't a real problem`,
  sameAs: (by: string | null) => `${some(by)} said it's the same as `,
  shortlisted: "Picked as a possible opportunity: ",
  proposed: "Used in a proposed opportunity: ",
  sources: (mine: boolean, n: number) => {
    const note = mine ? "Your note" : "This note";
    return n <= 1
      ? `${note} is the source it's based on.`
      : `${note} is 1 of the ${n} sources it's based on.`;
  },
  accepted: (by: string | null) => `${some(by)} accepted it.`,
  onRoadmap: " It's on the Roadmap as ",
  moved: (by: string | null) => `${some(by)} moved it to the Roadmap as `,
  building: "Building started",
  ledBy: (name: string) => `Led by ${name}`,
  released: "Released",
  declined: (by: string | null) => `${some(by)} decided not to take it forward`,
  reasonPrivate: (mine: boolean) =>
    mine
      ? "Only you and the product owners see this reason."
      : "Only the note's author and the product owners see this reason.",
  answerPrivate: (mine: boolean) =>
    mine
      ? "Only you and the product owners see this answer."
      : "Only the note's author and the product owners see this answer.",
  stopped: "Taken off the Roadmap",
  next: "Next",
  /** What to expect now; nothing once it is released. */
  comes: (
    { status, reads, steps, bugAsked }: HubNoteJourney,
    mine: boolean,
    /** Brought over from the old Roadmap: read a few at a time, so rarely on the very next run. */
    fromOld = false,
  ): string | null => {
    const now = steps[steps.length - 1]?.kind;
    switch (status) {
      case "unread":
        return reads === "off"
          ? "The Hub agent isn't reading notes right now. It will read this one when it's switched back on."
          : fromOld
            ? "The Hub agent reads old Roadmap ideas a few at a time. This one is still in line."
            : reads === "daily"
              ? "The Hub agent reads new notes every day. It will read this one on its next run."
              : "The Hub agent reads new notes once a week. It will read this one on its next run.";
      case "read":
      case "watching":
        // 12-25: left out for good, so more notes alone wouldn't change it.
        if (status === "read" && now === "same_as")
          return "The note is kept. You can follow that item on the Roadmap.";
        if (status === "read" && (now === "left_out" || now === "not_a_problem"))
          return "The note is kept. If you don't agree, talk to a product owner.";
        return reads === "off"
          ? "New notes about this count towards it once the Hub agent is switched back on."
          : "New notes about this count towards it. The Hub agent looks again when one comes in.";
      case "bug":
        switch (bugAsked?.who) {
          case "you":
            return "You're asked in Decisions whether to report it as a bug.";
          case "writer":
            return `${some(bugAsked.name)} is asked whether to report it as a bug.`;
          case "owners":
            return "A product owner is asked whether to report it as a bug.";
          default:
            return "To get it fixed, report it as a bug from Home.";
        }
      case "bug_reported":
        return "Bug Hunter looks into it. You can follow it on the bug's page.";
      case "shortlisted":
        if (now === "asked")
          return "Someone who may know is asked. The Hub agent goes on with the idea once they answer.";
        return "If it's chosen, the Hub agent writes it up as a proposal.";
      case "with_owner":
        return "A product owner decides whether to take it forward.";
      case "roadmap":
        return "You'll see it here when building starts.";
      case "building":
        return "You'll see it here when it's released.";
      case "declined": {
        // 12-24 (owner): its writer can take it up with whoever decided, or post a corrected note.
        const last = steps[steps.length - 1];
        if (mine && last?.kind === "declined")
          return `Talk to ${last.by ?? "the product owner"} about it, or post a new note that answers the reason. This one is kept, and new evidence can bring it back.`;
        return "The note is kept. If new evidence comes up, the Hub agent can suggest it again.";
      }
      default:
        return null;
    }
  },
};

export type StepOf<K extends HubNoteStep["kind"]> = Extract<HubNoteStep, { kind: K }>;
