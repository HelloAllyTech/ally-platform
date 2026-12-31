import type { CharacterSpec, Scene, SceneType } from "@ally-ui-mono/storypot-player";

export const MAX_SCENES = 12;
export const DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;

const ADULT: CharacterSpec = { kind: "adult", expression: "smile", holds: "none" };
const CHILD: CharacterSpec = { kind: "child", expression: "smile", holds: "none" };

/** What an error from the API says, in its own words when it has them. */
export const apiMessage = (error: unknown, fallback: string): string => {
  const message = (error as { data?: { message?: string | string[] } })?.data?.message;
  if (Array.isArray(message)) return message[0] ?? fallback;
  return message || fallback;
};

/**
 * The same scene as another kind. Its words, caption and place stay; the fields of the new kind
 * start from plain values the person then fills in. `pictureId` is their first picture, if any.
 */
export function convertScene(scene: Scene, type: SceneType, pictureId?: string): Scene {
  const base = {
    id: scene.id,
    durationMs: scene.durationMs,
    narration: scene.narration,
    caption: scene.caption,
  };
  switch (type) {
    case "bigNumber":
      return { ...base, type, value: "1", icon: "none" };
    case "oneCharacter":
      return { ...base, type, character: ADULT };
    case "twoCharacters":
      return { ...base, type, left: ADULT, right: CHILD };
    case "list":
      return { ...base, type, title: scene.caption.slice(0, 60), items: ["First", "Second"] };
    case "quote":
      return { ...base, type, text: scene.narration.slice(0, 180) || scene.caption };
    case "image":
      return { ...base, type, src: pictureId ? `ingredient:${pictureId}` : "", alt: "" };
    case "calendar":
      return { ...base, type, day: "SAT", headline: scene.caption.slice(0, 40) };
    case "callToAction":
      return {
        ...base,
        type,
        headline: scene.caption.slice(0, 50),
        action: scene.caption.slice(0, 28),
      };
  }
}

/** A new scene with an id no other scene uses. */
export function newScene(existing: Scene[], caption: string): Scene {
  const ids = new Set(existing.map(scene => scene.id));
  let n = existing.length + 1;
  while (ids.has(`scene-${n}`)) n += 1;
  return {
    id: `scene-${n}`,
    type: "oneCharacter",
    durationMs: 3000,
    narration: "",
    caption,
    character: ADULT,
  };
}
