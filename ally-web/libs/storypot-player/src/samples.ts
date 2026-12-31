import type { Storyboard, StyleId } from "./types";

/**
 * The sample from the design pictures: Asha Reading Club's Saturday reading
 * invitation. All names and numbers are samples.
 */
export const SAMPLE_SCRIPT =
  "Two hours can change a child\u2019s week. Every Saturday, children come to our library to read with someone who has time for them. You don\u2019t need to be a teacher. Just open a book and listen. Come and read with us this Saturday.";

export function saturdayReadingSample(style: StyleId): Storyboard {
  return {
    version: 1,
    title: "Saturday reading invitation",
    style,
    language: "en",
    scenes: [
      {
        id: "scene-1",
        type: "bigNumber",
        durationMs: 4000,
        narration: "Two hours can change a child\u2019s week.",
        caption: "change a child\u2019s week",
        value: "2",
        unit: "hours",
        icon: "clock",
      },
      {
        id: "scene-2",
        type: "oneCharacter",
        durationMs: 7000,
        narration:
          "Every Saturday, children come to our library to read with someone who has time for them.",
        caption: "Every Saturday",
        character: { kind: "child", expression: "laugh", holds: "book" },
      },
      {
        id: "scene-3",
        type: "twoCharacters",
        durationMs: 5000,
        narration: "You don\u2019t need to be a teacher. Just open a book and listen.",
        caption: "Open a book and listen",
        left: { kind: "adult", expression: "smile", holds: "none" },
        right: { kind: "child", expression: "laugh", holds: "book" },
      },
      {
        id: "scene-4",
        type: "calendar",
        durationMs: 4000,
        narration: "Come and read with us this Saturday.",
        caption: "This Saturday",
        day: "SAT",
        headline: "Read with us",
      },
    ],
  };
}
