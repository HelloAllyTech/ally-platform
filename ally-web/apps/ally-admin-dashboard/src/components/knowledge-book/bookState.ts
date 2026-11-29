import type { BookChunk, BookSource } from "@api";

import { BOOK, fill, plural } from "./copy";

/**
 * The pure rules behind the knowledge screens: which plain step a source is at, what the "Working"
 * indicator says, how the after-upload summary reads. No React here, so each rule has a unit test.
 */

/** Where a source is, in words a person uses. */
export type SourceState = "ready" | "reading" | "paused" | "failed" | "review" | "archived";

/** ally-be writes "Paused: …" into the status message while a source waits for credits. */
const PAUSED_PREFIX = "Paused:";

export const isPaused = (source: Pick<BookSource, "statusMessage">): boolean =>
  Boolean(source.statusMessage?.startsWith(PAUSED_PREFIX));

export const sourceState = (
  source: Pick<BookSource, "status" | "step" | "statusMessage" | "archived">,
): SourceState => {
  if (source.archived) return "archived";
  if (source.status === "needs_review") return "review";
  if (source.status === "failed" || source.step === "failed") return "failed";
  if (isPaused(source)) return "paused";
  if (source.status === "indexed" || source.step === "ready") return "ready";
  return "reading";
};

export type StepKey = "reading" | "chaptering" | "indexing" | "ready";
export const STEP_ORDER: readonly StepKey[] = ["reading", "chaptering", "indexing", "ready"];

/** The step a source is at now. A source with no saved step yet is still being read. */
export const currentStep = (source: Pick<BookSource, "status" | "step">): StepKey => {
  if (source.step && source.step !== "failed") return source.step;
  if (source.status === "indexing") return "indexing";
  if (source.status === "indexed") return "ready";
  return "reading";
};

export type StepState = "done" | "now" | "next" | "paused";

export interface StepView {
  key: StepKey;
  label: string;
  state: StepState;
}

/**
 * The four steps with where this source is. Not shown for a failed source (the failure carries its
 * own message and Retry) or an archived one.
 */
export const stepsOf = (
  source: Pick<BookSource, "status" | "step" | "statusMessage" | "archived">,
): StepView[] => {
  const state = sourceState(source);
  const at = state === "ready" ? STEP_ORDER.length - 1 : STEP_ORDER.indexOf(currentStep(source));
  return STEP_ORDER.map((key, index) => ({
    key,
    label: BOOK.steps[key],
    state:
      state === "ready"
        ? "done"
        : index < at
          ? "done"
          : index === at
            ? state === "paused"
              ? "paused"
              : "now"
            : "next",
  }));
};

/** "yourcharity.org" from a web address; the whole text when it isn't one. */
export const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** What to call a source: the file name or site, else its title. */
export const sourceName = (
  source: Pick<BookSource, "title" | "sourceType" | "sourceUrl" | "fileName">,
): string => {
  if (source.title?.trim()) return source.title.trim();
  if (source.sourceType === "url" && source.sourceUrl) return hostOf(source.sourceUrl);
  return source.fileName ?? BOOK.sources.type.text;
};

export type SourceKind = keyof typeof BOOK.sources.type;

export const sourceKind = (source: Pick<BookSource, "sourceType">): SourceKind => {
  if (source.sourceType === "url") return "website";
  if (source.sourceType === "manual") return "manual";
  if (source.sourceType === "paste") return "text";
  return "file";
};

/** One line the "Working" indicator shows for a source that is being read (state-copy §5). */
export const workingLabel = (source: BookSource): string => {
  const step = currentStep(source);
  if (step === "chaptering") return BOOK.working.chaptering;
  if (step === "indexing") return BOOK.working.indexing;
  const name =
    source.sourceType === "url" && source.sourceUrl ? hostOf(source.sourceUrl) : sourceName(source);
  return fill(BOOK.working.reading, { name });
};

export interface Working {
  /** Sources being read right now (not paused, failed or finished). */
  active: Array<{ id: string; label: string }>;
  /** Sources paused for credits. */
  paused: number;
  /** Sources held for the author's privacy review. */
  review: number;
}

/** A shared or archived source is not this assistant's work, so it never shows as working. */
export const workingOf = (sources: readonly BookSource[]): Working => {
  const own = sources.filter(s => !s.shared);
  return {
    active: own
      .filter(s => sourceState(s) === "reading")
      .map(s => ({ id: s.id, label: workingLabel(s) })),
    paused: own.filter(s => sourceState(s) === "paused").length,
    review: own.filter(s => sourceState(s) === "review").length,
  };
};

/** True while anything is moving, so the screen should keep asking. */
export const isBusy = (sources: readonly BookSource[] | undefined): boolean =>
  Boolean(sources && workingOf(sources).active.length);

/**
 * The after-upload summary (K3): "Added 41 passages from yourcharity.org. Sorted into 6 chapters
 * (2 new)." Null until the source has been sorted.
 */
export const summaryLines = (source: BookSource): string[] | null => {
  const s = source.summary;
  if (!s) return null;
  const chapters = s.newChapters.length + s.reusedChapters.length;
  const name =
    source.sourceType === "url" && source.sourceUrl ? hostOf(source.sourceUrl) : sourceName(source);
  const lines = [fill(BOOK.summary.added, { passages: s.chunks, name })];
  if (s.fallback) {
    lines.push(BOOK.summary.fallback);
  } else if (chapters > 0) {
    lines.push(
      fill(s.newChapters.length ? BOOK.summary.sorted : BOOK.summary.sortedNone, {
        chapters: plural(chapters, BOOK.summary.chapters),
        fresh: s.newChapters.length,
      }),
    );
  }
  return lines;
};

/** The sources with a summary worth showing, newest first (the card shows the latest). */
export const latestSummary = (sources: readonly BookSource[]): BookSource | null => {
  const withSummary = sources.filter(s => !s.shared && s.summary && sourceState(s) === "ready");
  withSummary.sort(
    (a, b) =>
      new Date(b.summary?.at ?? b.lastSyncedAt ?? 0).getTime() -
      new Date(a.summary?.at ?? a.lastSyncedAt ?? 0).getTime(),
  );
  return withSummary[0] ?? null;
};

/** A chapter is "New" for this long after the system made it, unless it has been looked at sooner. */
export const NEW_FOR_DAYS = 14;

/** Chapter ids the system recently created, from every source's summary. */
export const newChapterIds = (
  sources: readonly BookSource[],
  now: Date = new Date(),
): Set<string> => {
  const since = now.getTime() - NEW_FOR_DAYS * 86_400_000;
  return new Set(
    sources
      .filter(s => !s.summary?.at || new Date(s.summary.at).getTime() >= since)
      .flatMap(s => (s.summary?.newChapters ?? []).map(c => c.id)),
  );
};

/** A passage's longest text (ally-be `HAND_CHUNK_MAX_CHARS`). */
export const PASSAGE_MAX = 4000;

/** What a passage's badge says: typed by hand, edited, or waiting for credits. */
export type ChunkBadge = "byHand" | "edited" | "waitingForCredits" | "gettingReady" | "failed";

export const chunkBadges = (chunk: Pick<BookChunk, "origin" | "indexing">): ChunkBadge[] => {
  const badges: ChunkBadge[] = [];
  if (chunk.origin === "author") badges.push("byHand");
  if (chunk.origin === "edited") badges.push("edited");
  if (chunk.indexing === "waiting") {
    // A passage typed or edited by hand is saved at once and waits only for credits; one cut from
    // a source is simply still being prepared.
    badges.push(chunk.origin === "system" ? "gettingReady" : "waitingForCredits");
  }
  if (chunk.indexing === "failed") badges.push("failed");
  return badges;
};

/** The first words of a passage, for a button's name ("Edit passage: …"). */
export const excerpt = (text: string, max = 60): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};
