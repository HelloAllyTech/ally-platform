import { describe, expect, it } from "vitest";

import { roleplayCompletenessProblems } from "../roleplayCompleteness";

const sentence = "She keeps her eyes down and answers in short sentences.";

const complete = () => ({
  title: "Meera after the layoff",
  description: `<p>${sentence}</p>`,
  prompt: sentence,
  characterProfileText: sentence,
  name: "Meera",
  age: 34,
  gender: "female",
  knowledgeSources: [{ title: "Job", content: "Engineer" }],
  states: [
    { name: "Guarded", guidelines: "g" },
    { name: "Opening up", guidelines: "o" },
    { name: "Ready to end", guidelines: "r" },
  ],
  reminders: "Reflect feelings",
  languageVoices: { "1": "v1", "2": "v2" },
  openingStatements: "Hi\nHello\nHey",
  translationOpeningStatements: { "2": ["नमस्ते", "हाँ", "जी"] },
  linguisticStyleSamples: { "1": ["a", "b", "c"], "2": ["a", "b", "c"] },
  allowedFillerWords: { "1": ["um", "uh", "like"], "2": ["अ", "हम्म", "मतलब"] },
});

const languages = [
  { languageId: "1", label: "English" },
  { languageId: "2", label: "Hindi" },
];

const check = (values: Record<string, unknown>, over: Record<string, unknown> = {}) =>
  roleplayCompletenessProblems({
    values,
    languages,
    primaryLanguageId: 1,
    expectStates: true,
    approvedOpening: false,
    ...over,
  });

describe("roleplayCompletenessProblems", () => {
  it("finds nothing wrong with a complete roleplay", () => {
    expect(check(complete())).toEqual([]);
  });

  it("names empty, cut-off and missing fields", () => {
    const values = {
      ...complete(),
      title: "",
      prompt: "She looks at the",
      gender: "",
      knowledgeSources: [],
    };
    expect(check(values)).toEqual([
      "Title: empty",
      "Role instruction: ends mid-sentence",
      "Character: missing gender",
      "Knowledge sources: none",
    ]);
  });

  it("takes a role instruction ending on a list item as complete", () => {
    const listed =
      "You are Arjun.\n\nMoments you must create in this conversation:\n- Admit the pesticide is in the shed\n- Agree to call your brother";
    expect(check({ ...complete(), prompt: listed })).toEqual([]);
    expect(
      check({ ...complete(), prompt: "<p>You are Arjun.</p><ul><li>Admit it</li></ul>" }),
    ).toEqual([]);
    expect(check({ ...complete(), prompt: "You are Arjun.\n\nYou look at the" })).toEqual([
      "Role instruction: ends mid-sentence",
    ]);
  });

  it("checks every language: voice, opening lines, samples and fillers", () => {
    const values = {
      ...complete(),
      languageVoices: { "1": "v1" },
      translationOpeningStatements: { "2": ["नमस्ते"] },
      linguisticStyleSamples: { "1": ["a", "b", "c"] },
    };
    expect(check(values)).toEqual([
      "Voice (Hindi): none",
      "Opening dialogues (Hindi): 1 of 3",
      "Style samples (Hindi): 0 of 3",
    ]);
  });

  it("expects both kinds of scored behaviour and the timer when the plan set them", () => {
    const values = {
      ...complete(),
      behaviorInstructions: [{ category: "SHOULD_DO", behaviors: [{ id: "b1" }] }],
      timerMode: false,
    };
    expect(check(values, { expectScoring: true, expectTimer: true })).toEqual([
      "Scoring: no should-not-do behaviour",
      "Timer: not set",
    ]);
    expect(
      check(
        {
          ...values,
          behaviorInstructions: [
            { category: "SHOULD_DO", behaviors: [{ id: "b1" }] },
            { category: "SHOULD_NOT_DO", behaviors: [{ id: "b2" }] },
          ],
          timerMode: true,
          maxTimeValue: "00:12:00",
        },
        { expectScoring: true, expectTimer: true },
      ),
    ).toEqual([]);
  });

  it("asks one opening line when the plan's line is the only one, and skips what is off", () => {
    const values = {
      ...complete(),
      openingStatements: "Hi",
      translationOpeningStatements: { "2": ["नमस्ते"] },
      states: [],
      reminders: "",
      remindersEnabled: false,
      fillerEnabled: false,
      allowedFillerWords: {},
    };
    expect(check(values, { approvedOpening: true, expectStates: false })).toEqual([]);
  });
});
