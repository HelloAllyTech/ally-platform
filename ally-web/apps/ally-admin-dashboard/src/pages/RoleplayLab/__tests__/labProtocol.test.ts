import { describe, expect, it } from "vitest";

import {
  addActivity,
  behindTheScenes,
  coachNotes,
  encodeControl,
  humanize,
  MAX_ACTIVITY,
  parseLabPacket,
  placeCoachNotes,
  quotesForBehaviours,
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

describe("hello", () => {
  it("reads the brief, the voice and the coach a newer worker sends", () => {
    expect(
      parseLabPacket(
        bytes({
          type: "hello",
          roleplay: { id: "p" },
          language: "en",
          brief: "A student calls the night before a test.",
          voice: { name: "Asha", provider: "elevenlabs", source: "override" },
          coach: { enabled: true, maxNotes: 10 },
        }),
      ),
    ).toEqual({
      type: "hello",
      roleplay: { id: "p" },
      language: "en",
      brief: "A student calls the night before a test.",
      voice: { name: "Asha", provider: "elevenlabs", source: "override" },
      coach: { enabled: true, maxNotes: 10 },
    });
  });

  it("finds a brief inside the roleplay, and leaves out what it can't read", () => {
    expect(
      parseLabPacket(
        bytes({
          type: "hello",
          roleplay: { id: "p", brief: "She calls." },
          language: "en",
          voice: { provider: "deepgram" },
          coach: "on",
        }),
      ),
    ).toEqual({
      type: "hello",
      roleplay: { id: "p", brief: "She calls." },
      language: "en",
      brief: "She calls.",
    });
    expect(
      parseLabPacket(bytes({ type: "hello", roleplay: { id: "p" }, coach: { enabled: false } })),
    ).toMatchObject({ coach: { enabled: false, maxNotes: 0 } });
  });
});

describe("encodeControl", () => {
  const decode = (payload: Uint8Array) => JSON.parse(new TextDecoder().decode(payload));

  it("pauses, resumes, and hides or shows the coach", () => {
    expect(decode(encodeControl({ action: "pause" }))).toEqual({
      type: "control",
      action: "pause",
    });
    expect(decode(encodeControl({ action: "resume" }))).toEqual({
      type: "control",
      action: "resume",
    });
    expect(decode(encodeControl({ action: "coach", enabled: false }))).toEqual({
      type: "control",
      action: "coach",
      enabled: false,
    });
  });
});

describe("coachNotes and behindTheScenes", () => {
  const feed = [
    entry(1, { agent: "mind", kind: "appraisal", text: "Felt heard" }),
    entry(2, {
      agent: "coach",
      kind: "note",
      text: "Ask what tonight is like.",
      data: { turn: 2 },
    }),
    entry(3, { agent: "coach", kind: "note", text: "Slow down.", data: { turn: "two" } }),
    entry(4, { agent: "session", kind: "paused", text: "Paused", data: { t: 4 } }),
    entry(5, { agent: "observer", kind: "level", text: "Level 2" }),
    entry(6, { agent: "coach", kind: "started", text: "Coach is listening" }),
  ];

  it("reads each coach note with the turn it followed", () => {
    expect(coachNotes(feed)).toEqual([
      { seq: 2, t: 2, turn: 2, text: "Ask what tonight is like." },
      { seq: 3, t: 3, turn: null, text: "Slow down." },
    ]);
  });

  it("keeps the coach's notes, levels and scores out of the agents' feed", () => {
    expect(behindTheScenes(feed).map(e => e.seq)).toEqual([1, 4, 6]);
  });
});

describe("placeCoachNotes", () => {
  const lines = [
    { speaker: "character", t: 1 },
    { speaker: "player", t: 3 },
    { speaker: "character", t: 5 },
    { speaker: "player", t: 8 },
    { speaker: "character", t: 9 },
  ];
  const note = (seq: number, turn: number | null, t: number) => ({ seq, t, turn, text: `n${seq}` });

  it("puts each note after the counselor's turn it followed", () => {
    const placed = placeCoachNotes(lines, [note(1, 1, 4), note(2, 2, 8.5), note(3, 2, 8.6)]);
    expect(placed.after.get(1)?.map(n => n.seq)).toEqual([1]);
    expect(placed.after.get(3)?.map(n => n.seq)).toEqual([2, 3]);
    expect(placed.end).toEqual([]);
  });

  it("places a note without a known turn by time, or at the end", () => {
    const placed = placeCoachNotes(lines, [note(1, null, 6), note(2, 9, 0.5)]);
    expect(placed.after.get(2)?.map(n => n.seq)).toEqual([1]);
    expect(placed.end.map(n => n.seq)).toEqual([2]);
    // Live captions have no times: past the counselor's last turn, a note waits at the end.
    expect(placeCoachNotes([{ speaker: "you" }], [note(3, 2, 1)]).end).toHaveLength(1);
    expect(placeCoachNotes([{ speaker: "you" }], [note(4, 1, 1)]).after.get(0)).toHaveLength(1);
  });
});

describe("quotesForBehaviours", () => {
  it("finds the counselor's words the observer quoted for each behaviour shown", () => {
    const feed = [
      entry(1, { agent: "observer", kind: "skill", text: 'Asks open questions: "What happened?"' }),
      entry(2, { agent: "observer", kind: "skill", text: 'Asks open questions: "And then?"' }),
      entry(3, { agent: "mind", kind: "appraisal", text: 'Reflects feelings: "You sound tired"' }),
      entry(4, { agent: "observer", kind: "skill", text: "Reflects feelings, no quote" }),
    ];
    expect(
      quotesForBehaviours(feed, ["Asks open questions", "Reflects feelings", "Names a plan"]),
    ).toEqual({ "Asks open questions": "What happened?" });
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
  it("reads each focus skill's level, what was shown and missing, and each unhelpful moment", () => {
    const view = reportView({
      learnerTurns: 9,
      focus: [
        {
          skill: "MS-02",
          name: "Talking with the person",
          level: 1,
          levelName: "Unhelpful",
          shown: ["Asks open questions"],
          missing: ["Reflects what the person said"],
          unhelpful: [
            {
              behaviour: "Corrects the person or blames them",
              quote: "You should have read the policy.",
              note: "Vikram went quiet.",
            },
            { behaviour: "Asks leading questions" },
            { quote: "no behaviour" },
          ],
        },
        { name: "No code" },
      ],
      safety: "No one asked Vikram about their safety.",
      stage: "guarded",
      secretsUnlocked: 0,
      secretsTotal: 1,
    });
    expect(view.focus).toEqual([
      {
        skill: "MS-02",
        name: "Talking with the person",
        level: 1,
        levelName: "Unhelpful",
        shown: ["Asks open questions"],
        missing: ["Reflects what the person said"],
        unhelpful: [
          {
            behaviour: "Corrects the person or blames them",
            quote: "You should have read the policy.",
            note: "Vikram went quiet.",
          },
          { behaviour: "Asks leading questions", quote: "", note: "" },
        ],
      },
    ]);
    expect(view.safety).toBe("No one asked Vikram about their safety.");
    expect(view.facts.map(f => f.label)).toEqual([
      "Learner turns",
      "Stage",
      "Secrets unlocked",
      "Secrets total",
    ]);
    expect(view.strengths).toEqual([]);
  });

  it("keeps a level it can read, and drops one it can't", () => {
    const levelOf = (level: unknown) =>
      reportView({ focus: [{ skill: "MS-02", level }] }).focus[0].level;
    expect(levelOf(4)).toBe(4);
    expect(levelOf(5)).toBeNull();
    expect(levelOf("3")).toBeNull();
  });

  it("still reads a run saved before focus skills: strengths and watch, and every other key as a fact", () => {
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
    expect(reportView(null)).toEqual({
      focus: [],
      safety: null,
      facts: [],
      strengths: [],
      watch: [],
    });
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
