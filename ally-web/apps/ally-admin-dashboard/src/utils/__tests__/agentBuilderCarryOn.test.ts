import { describe, expect, it } from "vitest";

import { CarryOnLanguage, scriptOf, suggestCarryOn, writtenIn } from "../agentBuilderCarryOn";

const catalog: CarryOnLanguage[] = [
  {
    language_id: 1,
    value: "en-IN",
    label: "English (India)",
    voices: [{ id: "en-f", gender: "female" }],
  },
  {
    language_id: 2,
    value: "hi-IN",
    label: "Hindi (India)",
    voices: [{ id: "hi-m", name: "Hindi M", gender: "male" }],
  },
  {
    language_id: 3,
    value: "bn-IN",
    label: "Bengali (India)",
    voices: [{ id: "bn-f", gender: "female" }],
  },
  {
    language_id: 5,
    value: "mr-IN",
    label: "Marathi (India)",
    voices: [{ id: "mr-m", gender: "male" }],
  },
  {
    language_id: 6,
    value: "ta-IN",
    label: "Tamil (India)",
    voices: [{ id: "ta-m", gender: "male" }],
  },
  {
    language_id: 8,
    value: "kn-IN",
    label: "Kannada (India)",
    voices: [{ id: "kn-m", gender: "male" }],
  },
  {
    language_id: 4,
    value: "te-IN",
    label: "Telugu (India)",
    voices: [{ id: "te-m", gender: "male" }],
  },
  {
    language_id: 12,
    value: "en-GB",
    label: "English (UK)",
    voices: [{ id: "gb-f", gender: "female" }],
  },
];

const converted = {
  name: "Rohan",
  gender: "male",
  prompt: "You are Rohan, 34, a software engineer in Bengaluru…",
  characterProfileText: "Rohan, a 34-year-old software engineer",
  // The form holds opening lines as one newline-joined text.
  openingStatements: "Hello? I can't sleep.",
  languageVoices: { "1": "en-f" },
  linguisticStyleSamples: {},
  profession: "",
  currentLocation: "",
};

describe("suggestCarryOn", () => {
  it("offers the app's languages first, each with a voice of the character's gender", () => {
    const { languages } = suggestCarryOn(converted, catalog);
    expect(languages.map(s => s.kind === "language" && [s.label, s.voice.id])).toEqual([
      ["Hindi (India)", "hi-m"],
      ["Marathi (India)", "mr-m"],
      ["Tamil (India)", "ta-m"],
      ["Kannada (India)", "kn-m"],
    ]);
  });

  it("skips a language with no voice of that gender, and other Englishes", () => {
    const { languages } = suggestCarryOn({ ...converted, gender: "female" }, catalog);
    expect(languages.map(s => s.kind === "language" && s.label)).toEqual(["Bengali (India)"]);
  });

  it("gives a non-binary character a voice with no gender recorded, else any", () => {
    const withUnrecorded: CarryOnLanguage[] = [
      catalog[0],
      { ...catalog[1], voices: [{ id: "hi-m", gender: "male" }, { id: "hi-x" }] },
      catalog[3],
    ];
    const { languages } = suggestCarryOn({ ...converted, gender: "non-binary" }, withUnrecorded);
    expect(languages.map(s => s.kind === "language" && s.voice.id)).toEqual(["hi-x", "mr-m"]);
  });

  it("offers to fill what a Lab roleplay arrives without", () => {
    const { steps } = suggestCarryOn(converted, catalog);
    expect(steps.map(s => s.kind)).toEqual([
      "styleSamples",
      "fillers",
      "openingLines",
      "reminders",
      "backstory",
      "details",
      "warnings",
    ]);
    expect(steps[0]).toMatchObject({ languageIds: ["1"] });
  });

  it("offers scoring with a competency, once the events are loaded, while events or rubric are missing", () => {
    const withCompetency = { ...converted, competencies: [{ id: "c-1", name: "Empathy" }] };
    const scored = {
      ...withCompetency,
      behaviorInstructions: [{ id: "r-1", behaviors: [{ id: "b-1", name: "Listens" }] }],
    };
    const kinds = (values: Record<string, unknown>, events?: number) =>
      suggestCarryOn(values, catalog, events).steps.map(s => s.kind);
    expect(kinds(withCompetency, 0)).toContain("assessment");
    expect(kinds(scored, 0)).toContain("assessment");
    // Events mapped but the rubric still empty (Mrs Mathew after conversion): still offered.
    expect(kinds(withCompetency, 5)).toContain("assessment");
    expect(kinds({ ...withCompetency, behaviorInstructions: [] }, 5)).toContain("assessment");
    // The table's seeded blank row is not a rubric.
    const blankRow = { id: "temp-1", category: "", behaviors: [], instructions: [] };
    expect(kinds({ ...withCompetency, behaviorInstructions: [blankRow] }, 5)).toContain(
      "assessment",
    );
    // Not yet loaded, or both halves there: not offered.
    expect(kinds(withCompetency)).not.toContain("assessment");
    expect(kinds(scored, 2)).not.toContain("assessment");
    // Nothing to score against.
    expect(kinds(converted, 0)).not.toContain("assessment");
  });

  it("stops offering what is already filled", () => {
    const done = suggestCarryOn(
      {
        ...converted,
        languageVoices: { "1": "en-f", "2": "hi-m" },
        linguisticStyleSamples: { "1": ["Arre, I just can't sleep"], "2": ["neend nahi aa rahi"] },
        allowedFillerWords: { "1": ["Hmm"], "2": ["हम्म"] },
        reminders: "Ask before giving advice",
        openingStatements: "one\ntwo\nthree",
        characterProfileText: "x".repeat(400),
        profession: "Software engineer",
        currentLocation: "Bengaluru",
        triggerWarningIds: [{ id: "tw-1", name: "Financial hardship" }],
      },
      catalog,
    );
    expect(done.steps).toEqual([]);
    expect(done.languages.map(s => s.kind === "language" && s.label)).not.toContain(
      "Hindi (India)",
    );
  });

  it("adds a language's samples once it has a voice", () => {
    const { steps } = suggestCarryOn(
      {
        ...converted,
        languageVoices: { "1": "en-f", "2": "hi-m" },
        linguisticStyleSamples: { "1": ["Arre, I just can't sleep"] },
      },
      catalog,
    );
    expect(steps[0]).toMatchObject({ kind: "styleSamples", languageIds: ["2"] });
  });
});

describe("the cover step", () => {
  const voiced = { languageVoices: { "1": "en-f" }, linguisticStyleSamples: { "1": ["a"] } };
  const kinds = (values: Record<string, unknown>) =>
    suggestCarryOn({ ...voiced, ...values }, catalog).steps.map(s => s.kind);

  it("is offered last, once there is a title and no cover", () => {
    // The upload field's empty value is an object, not a URL.
    const steps = kinds({ title: "Deepa", coverImageUrl: {} });
    expect(steps[steps.length - 1]).toBe("cover");
  });

  it("is not offered with a cover, or before there is a title", () => {
    expect(kinds({ title: "Deepa", coverImageUrl: "https://img/cover.png" })).not.toContain(
      "cover",
    );
    expect(kinds({ title: "" })).not.toContain("cover");
  });
});

describe("writtenIn", () => {
  it("knows each voiced language's script", () => {
    expect(scriptOf("bn-IN")).toBe("Bengali");
    expect(scriptOf("mr-IN")).toBe("Devanagari");
    expect(scriptOf("en-GB")).toBe("Latin");
    expect(scriptOf("xx")).toBeUndefined();
  });

  it("keeps a filler only when every letter is in the language's script", () => {
    expect(writtenIn("হুম", "Bengali")).toBe(true);
    // Hindi's script for a Bengali voice, or Latin for any Indian one, would be spelled out.
    expect(writtenIn("हूं", "Bengali")).toBe(false);
    expect(writtenIn("hmm", "Bengali")).toBe(false);
    expect(writtenIn("Hmm", "Latin")).toBe(true);
    expect(writtenIn("...", "Latin")).toBe(false);
  });

  it("lets sample lines mix in English words, but not another language's script", () => {
    expect(writtenIn("আমি খুব stress এ আছি", "Bengali", true)).toBe(true);
    expect(writtenIn("I am so stressed", "Bengali", true)).toBe(false);
    expect(writtenIn("मैं stress में हूँ", "Bengali", true)).toBe(false);
  });
});
