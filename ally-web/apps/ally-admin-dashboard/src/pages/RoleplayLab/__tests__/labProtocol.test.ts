import { describe, expect, it } from "vitest";

import {
  addActivity,
  humanize,
  MAX_ACTIVITY,
  parseLabPacket,
  reportView,
  upsertCaption,
  type LabActivity,
} from "../labProtocol";

const bytes = (value: unknown) =>
  new TextEncoder().encode(typeof value === "string" ? value : JSON.stringify(value));

const entry = (seq: number, overrides: Partial<LabActivity> = {}): LabActivity => ({
  seq,
  t: seq,
  agent: "mind",
  kind: "appraisal",
  text: `entry ${seq}`,
  data: {},
  ...overrides,
});

describe("parseLabPacket", () => {
  it("reads the three message types", () => {
    expect(parseLabPacket(bytes({ type: "hello", roleplay: { id: "p" }, language: "en" }))).toEqual(
      { type: "hello", roleplay: { id: "p" }, language: "en" },
    );
    expect(
      parseLabPacket(
        bytes({
          type: "activity",
          seq: 3,
          t: 1.5,
          agent: "observer",
          kind: "skill",
          text: "Reflection",
          data: { skill: "reflection" },
        }),
      ),
    ).toEqual({
      type: "activity",
      seq: 3,
      t: 1.5,
      agent: "observer",
      kind: "skill",
      text: "Reflection",
      data: { skill: "reflection" },
    });
    expect(parseLabPacket(bytes({ type: "report", data: { trust: 0.4 } }))).toEqual({
      type: "report",
      data: { trust: 0.4 },
    });
  });

  it.each([
    "not json",
    "[]",
    JSON.stringify({ type: "other" }),
    JSON.stringify({ type: "activity" }),
    JSON.stringify({ type: "report", data: [] }),
    JSON.stringify({ type: "hello" }),
  ])("ignores %s", raw => {
    expect(parseLabPacket(bytes(raw))).toBeNull();
  });

  it("fills an activity entry's missing fields", () => {
    expect(parseLabPacket(bytes({ type: "activity", seq: 1 }))).toEqual({
      type: "activity",
      seq: 1,
      t: 0,
      agent: "",
      kind: "",
      text: "",
      data: {},
    });
  });
});

describe("addActivity", () => {
  it("keeps entries in order and never twice", () => {
    let entries = addActivity([], entry(2));
    entries = addActivity(entries, entry(1));
    entries = addActivity(entries, entry(2, { text: "resent" }));
    expect(entries.map(e => [e.seq, e.text])).toEqual([
      [1, "entry 1"],
      [2, "entry 2"],
    ]);
  });

  it("keeps only the newest entries", () => {
    let entries: LabActivity[] = [];
    for (let seq = 1; seq <= MAX_ACTIVITY + 3; seq += 1) entries = addActivity(entries, entry(seq));
    expect(entries).toHaveLength(MAX_ACTIVITY);
    expect(entries[0].seq).toBe(4);
  });
});

describe("upsertCaption", () => {
  it("appends the character's pieces to its segment", () => {
    let lines = upsertCaption([], { id: "a", speaker: "character", text: "Hello", mode: "append" });
    lines = upsertCaption(lines, { id: "a", speaker: "character", text: "?", mode: "append" });
    expect(lines).toEqual([{ id: "a", speaker: "character", text: "Hello?" }]);
  });

  it("replaces the player's guesses in place", () => {
    let lines = upsertCaption([], { id: "u", speaker: "you", text: "how are", mode: "replace" });
    lines = upsertCaption(lines, { id: "c", speaker: "character", text: "Hi", mode: "append" });
    lines = upsertCaption(lines, {
      id: "u",
      speaker: "you",
      text: "How are you?",
      mode: "replace",
    });
    expect(lines.map(l => l.text)).toEqual(["How are you?", "Hi"]);
  });

  it("does not start a line with no text", () => {
    expect(upsertCaption([], { id: "x", speaker: "you", text: "", mode: "replace" })).toEqual([]);
  });
});

describe("reportView", () => {
  it("lists strengths and watch, and every other key as a fact", () => {
    const view = reportView({
      learnerTurns: 4,
      skills: { open_question: 2, reflection: 1 },
      trust: 0.351,
      stage: "opening up",
      secretsUnlocked: [],
      strengths: ["Asked about safety."],
      watch: ["Advice came twice."],
    });
    expect(view.strengths).toEqual(["Asked about safety."]);
    expect(view.watch).toEqual(["Advice came twice."]);
    expect(view.facts.map(f => [f.label, f.value])).toEqual([
      ["Learner turns", "4"],
      ["Skills", "open question 2 · reflection 1"],
      ["Trust", "0.35"],
      ["Stage", "opening up"],
      ["Secrets unlocked", "None"],
    ]);
  });

  it("is empty with no report", () => {
    expect(reportView(null)).toEqual({ facts: [], strengths: [], watch: [] });
  });
});

describe("humanize", () => {
  it.each([
    ["learnerTurns", "Learner turns"],
    ["first_audio_p95_s", "First audio p95 s"],
    ["mind", "Mind"],
    ["skill-observer", "Skill observer"],
  ])("%s → %s", (key, label) => {
    expect(humanize(key)).toBe(label);
  });
});
