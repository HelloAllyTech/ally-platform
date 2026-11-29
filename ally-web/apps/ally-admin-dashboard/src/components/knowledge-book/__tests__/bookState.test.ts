import { describe, expect, it } from "vitest";

import {
  chunkBadges,
  currentStep,
  excerpt,
  isBusy,
  latestSummary,
  newChapterIds,
  sourceKind,
  sourceName,
  sourceState,
  stepsOf,
  summaryLines,
  workingOf,
} from "../bookState";
import { source } from "./fixtures";

const reading = (over = {}) => source({ id: "r", status: "extracting", step: "reading", ...over });

describe("sourceState", () => {
  it("tells ready, reading, paused, failed, review and archived apart", () => {
    expect(sourceState(source())).toBe("ready");
    expect(sourceState(reading())).toBe("reading");
    expect(sourceState(reading({ step: null, status: "pending" }))).toBe("reading");
    expect(
      sourceState(
        reading({ status: "pending", statusMessage: "Paused: out of credits. It will be read…" }),
      ),
    ).toBe("paused");
    expect(sourceState(source({ status: "failed", step: "failed" }))).toBe("failed");
    expect(sourceState(source({ status: "needs_review", step: null }))).toBe("review");
    expect(sourceState(source({ archived: true }))).toBe("archived");
  });

  it("a failed source is failed even when its step was lost", () => {
    expect(sourceState(source({ status: "failed", step: null }))).toBe("failed");
  });
});

describe("stepsOf", () => {
  it("marks steps before the current one done, the current one now, the rest next", () => {
    const steps = stepsOf(reading({ step: "chaptering", status: "chunking" }));
    expect(steps.map(s => s.state)).toEqual(["done", "now", "next", "next"]);
    expect(steps.map(s => s.label)).toEqual([
      "Reading",
      "Organising into chapters",
      "Getting it ready to answer",
      "Ready",
    ]);
  });

  it("shows a paused source as paused at its step, never as working", () => {
    const steps = stepsOf(
      source({ status: "pending", step: "indexing", statusMessage: "Paused: out of credits." }),
    );
    expect(steps.map(s => s.state)).toEqual(["done", "done", "paused", "next"]);
  });

  it("starts at reading when no step was saved yet", () => {
    expect(currentStep(source({ status: "pending", step: null }))).toBe("reading");
    expect(currentStep(source({ status: "indexing", step: null }))).toBe("indexing");
  });
});

describe("workingOf", () => {
  it("lists what is being read, in the plain step names", () => {
    const w = workingOf([
      reading({
        id: "a",
        sourceType: "url",
        sourceUrl: "https://www.yourcharity.org/help",
        title: "",
      }),
      reading({ id: "b", step: "chaptering" }),
      reading({ id: "c", step: "indexing" }),
      source({ id: "d" }),
    ]);
    expect(w.active.map(a => a.label)).toEqual([
      "Reading yourcharity.org",
      "Organising into chapters",
      "Getting it ready to answer",
    ]);
  });

  it("counts paused and held-for-review sources apart from working ones", () => {
    const w = workingOf([
      reading({
        id: "p",
        status: "pending",
        step: "indexing",
        statusMessage: "Paused: out of credits.",
      }),
      source({ id: "v", status: "needs_review", step: null }),
    ]);
    expect(w).toEqual({ active: [], paused: 1, review: 1 });
  });

  it("never counts a shared source as this assistant's work", () => {
    expect(workingOf([reading({ shared: true })]).active).toEqual([]);
  });

  it("isBusy is true only while something is being read", () => {
    expect(isBusy(undefined)).toBe(false);
    expect(isBusy([source()])).toBe(false);
    expect(isBusy([reading()])).toBe(true);
    expect(
      isBusy([source({ status: "pending", step: "indexing", statusMessage: "Paused: x" })]),
    ).toBe(false);
  });
});

describe("summaryLines", () => {
  const summary = {
    chunks: 41,
    newChapters: [
      { id: "n1", title: "A", chunks: 20 },
      { id: "n2", title: "B", chunks: 10 },
    ],
    reusedChapters: [
      { id: "r1", title: "C", chunks: 5 },
      { id: "r2", title: "D", chunks: 4 },
      { id: "r3", title: "E", chunks: 2 },
      { id: "r4", title: "F", chunks: 1 },
    ],
    at: "2026-11-29T09:30:00Z",
  };

  it("reads like the story: passages added, chapters sorted into, how many are new", () => {
    const lines = summaryLines(
      source({ sourceType: "url", sourceUrl: "https://yourcharity.org", summary }),
    );
    expect(lines).toEqual([
      "Added 41 passages from yourcharity.org.",
      "Sorted into 6 chapters (2 new).",
    ]);
  });

  it("leaves out '(n new)' when nothing is new, and says when it all went into one chapter", () => {
    expect(summaryLines(source({ summary: { ...summary, newChapters: [] } }))?.[1]).toBe(
      "Sorted into 4 chapters.",
    );
    expect(summaryLines(source({ summary: { ...summary, fallback: true } }))?.[1]).toBe(
      "They went into one chapter for now.",
    );
  });

  it("says 'Added 1 passage', not '1 passages' (book P8 polish)", () => {
    expect(
      summaryLines(
        source({
          sourceType: "url",
          sourceUrl: "https://yourcharity.org",
          summary: { chunks: 1, newChapters: [], reusedChapters: [] },
        }),
      )?.[0],
    ).toBe("Added 1 passage from yourcharity.org.");
  });

  it("says '1 chapter', not '1 chapters'", () => {
    expect(
      summaryLines(
        source({
          summary: {
            chunks: 12,
            newChapters: [],
            reusedChapters: [{ id: "r", title: "C", chunks: 12 }],
          },
        }),
      )?.[1],
    ).toBe("Sorted into 1 chapter.");
  });

  it("is null before the source has been sorted", () => {
    expect(summaryLines(source({ summary: null }))).toBeNull();
  });

  it("the card shows the most recent finished summary of this assistant's own sources", () => {
    const older = source({ id: "old", summary: { ...summary, at: "2026-11-01T00:00:00Z" } });
    const newer = source({ id: "new", summary });
    const shared = source({
      id: "sh",
      shared: true,
      summary: { ...summary, at: "2026-12-01T00:00:00Z" },
    });
    expect(latestSummary([older, newer, shared])?.id).toBe("new");
    expect(latestSummary([source()])).toBeNull();
  });
});

describe("newChapterIds", () => {
  const withNew = (at: string) =>
    source({
      summary: {
        chunks: 1,
        newChapters: [{ id: "n", title: "T", chunks: 1 }],
        reusedChapters: [],
        at,
      },
    });

  it("marks chapters made recently as New", () => {
    const now = new Date("2026-11-29T12:00:00Z");
    expect(newChapterIds([withNew("2026-11-28T00:00:00Z")], now).has("n")).toBe(true);
    expect(newChapterIds([withNew("2026-09-01T00:00:00Z")], now).has("n")).toBe(false);
  });
});

describe("chunkBadges", () => {
  it("says where a passage came from and whether it is ready, always in words", () => {
    expect(chunkBadges({ origin: "system", indexing: "indexed" })).toEqual([]);
    expect(chunkBadges({ origin: "author", indexing: "indexed" })).toEqual(["byHand"]);
    expect(chunkBadges({ origin: "edited", indexing: "indexed" })).toEqual(["edited"]);
  });

  it("a hand passage that is waiting is waiting for credits; a cut one is only getting ready", () => {
    expect(chunkBadges({ origin: "edited", indexing: "waiting" })).toEqual([
      "edited",
      "waitingForCredits",
    ]);
    expect(chunkBadges({ origin: "system", indexing: "waiting" })).toEqual(["gettingReady"]);
    expect(chunkBadges({ origin: "system", indexing: "failed" })).toEqual(["failed"]);
  });
});

describe("names", () => {
  it("names a source by its title, then its site, then its file", () => {
    expect(sourceName(source())).toBe("Volunteer guide");
    expect(
      sourceName(source({ title: "", sourceType: "url", sourceUrl: "https://www.a.org/x" })),
    ).toBe("a.org");
    expect(sourceName(source({ title: "", fileName: "f.pdf" }))).toBe("f.pdf");
  });

  it("sorts sources into file, website, text and typed by hand", () => {
    expect(sourceKind(source({ sourceType: "docx" }))).toBe("file");
    expect(sourceKind(source({ sourceType: "url" }))).toBe("website");
    expect(sourceKind(source({ sourceType: "paste" }))).toBe("text");
    expect(sourceKind(source({ sourceType: "manual" }))).toBe("manual");
  });

  it("shortens a passage to a few words for a button's name", () => {
    expect(excerpt("a  b\nc")).toBe("a b c");
    expect(excerpt("x".repeat(100), 10)).toBe("xxxxxxxxx…");
  });
});
