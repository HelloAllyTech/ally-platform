import {
  CHARACTER_KINDS,
  EXPRESSIONS,
  LANGUAGES,
  MAX_VIDEO_MS,
  MIN_SCENE_MS,
  MIN_VIDEO_MS,
  SCENE_TYPES,
  STYLE_IDS,
  type Scene,
  type Storyboard,
} from "./types";

/**
 * Checks that something is a storyboard before anything draws or saves it.
 * The agent's answer is only ever data: it passes this check or it is refused.
 * Unknown fields are refused too, so nothing unexpected rides along.
 */
export type ValidationResult =
  | { ok: true; storyboard: Storyboard }
  | { ok: false; errors: string[] };

const HEX = /^#[0-9a-fA-F]{6}$/;
// A picture is an https address, a PNG, JPEG or WebP data address, or one of the organisation's
// own image ingredients by id (`ingredient:<uuid>`), which is swapped for the picture itself
// just before drawing. Never SVG.
const IMAGE_SRC =
  /^(https:\/\/[^\s"'<>]+|data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+|ingredient:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const MAX_SCENES = 12;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

export interface ValidateOptions {
  /**
   * A storyboard still being worked on: the whole-video length (15 to 40 seconds) is not
   * checked, so someone can save a draft that is still too long or too short. Everything else
   * is. Approving and making the final video always check without this.
   */
  draft?: boolean;
}

export function validateStoryboard(
  input: unknown,
  options: ValidateOptions = {},
): ValidationResult {
  const errors: string[] = [];
  const err = (where: string, what: string): void => {
    errors.push(`${where}: ${what}`);
  };

  const str = (o: Rec, key: string, where: string, max: number, optional = false): void => {
    const v = o[key];
    if (v === undefined && optional) return;
    if (typeof v !== "string") return err(`${where}.${key}`, "must be text");
    if (!optional && !v.trim()) return err(`${where}.${key}`, "must not be empty");
    if (v.length > max) err(`${where}.${key}`, `must be ${max} characters or fewer`);
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(v))
      err(`${where}.${key}`, "has characters that can't be shown");
  };
  const oneOf = (o: Rec, key: string, where: string, allowed: readonly string[]): void => {
    if (typeof o[key] !== "string" || !allowed.includes(o[key] as string))
      err(`${where}.${key}`, `must be one of ${allowed.join(", ")}`);
  };
  const onlyKeys = (o: Rec, where: string, keys: string[]): void => {
    for (const k of Object.keys(o))
      if (!keys.includes(k)) err(`${where}.${k}`, "is not a known field");
  };
  const character = (v: unknown, where: string): void => {
    if (!isRec(v)) return err(where, "must be a character");
    onlyKeys(v, where, ["kind", "expression", "holds"]);
    oneOf(v, "kind", where, CHARACTER_KINDS);
    oneOf(v, "expression", where, EXPRESSIONS);
    oneOf(v, "holds", where, ["book", "none"]);
  };

  if (!isRec(input)) return { ok: false, errors: ["storyboard: must be an object"] };
  onlyKeys(input, "storyboard", ["version", "title", "style", "language", "colors", "scenes"]);
  if (input.version !== 1) err("storyboard.version", "must be 1");
  str(input, "title", "storyboard", 120);
  oneOf(input, "style", "storyboard", STYLE_IDS);
  oneOf(input, "language", "storyboard", LANGUAGES);
  if (input.colors !== undefined) {
    if (!isRec(input.colors)) err("storyboard.colors", "must be an object");
    else {
      onlyKeys(input.colors, "storyboard.colors", ["primary", "secondary", "accent"]);
      for (const key of ["primary", "secondary", "accent"]) {
        const c = input.colors[key];
        if (c !== undefined && (typeof c !== "string" || !HEX.test(c)))
          err(`storyboard.colors.${key}`, "must be a colour like #C4502D");
      }
    }
  }

  const scenes = input.scenes;
  if (!Array.isArray(scenes) || scenes.length === 0) {
    err("storyboard.scenes", "must have at least one scene");
    return { ok: false, errors };
  }
  if (scenes.length > MAX_SCENES)
    err("storyboard.scenes", `must have ${MAX_SCENES} scenes or fewer`);

  const ids = new Set<string>();
  let total = 0;
  scenes.forEach((raw: unknown, i: number) => {
    const where = `scenes[${i}]`;
    if (!isRec(raw)) return err(where, "must be an object");
    const base = ["id", "type", "durationMs", "narration", "caption"];
    str(raw, "id", where, 40);
    if (typeof raw.id === "string") {
      if (ids.has(raw.id)) err(`${where}.id`, "is used by another scene");
      ids.add(raw.id);
    }
    const d = raw.durationMs;
    if (typeof d !== "number" || !Number.isFinite(d) || d < MIN_SCENE_MS || d > MAX_VIDEO_MS)
      err(`${where}.durationMs`, `must be between ${MIN_SCENE_MS} and ${MAX_VIDEO_MS}`);
    else total += d;
    str(raw, "narration", where, 600, true);
    if (typeof raw.narration !== "string") err(`${where}.narration`, "must be text");
    str(raw, "caption", where, 70);

    const type = raw.type as Scene["type"];
    switch (type) {
      case "bigNumber":
        onlyKeys(raw, where, [...base, "value", "unit", "icon"]);
        str(raw, "value", where, 10);
        str(raw, "unit", where, 20, true);
        oneOf(raw, "icon", where, ["clock", "none"]);
        break;
      case "oneCharacter":
        onlyKeys(raw, where, [...base, "character"]);
        character(raw.character, `${where}.character`);
        break;
      case "twoCharacters":
        onlyKeys(raw, where, [...base, "left", "right"]);
        character(raw.left, `${where}.left`);
        character(raw.right, `${where}.right`);
        break;
      case "list":
        onlyKeys(raw, where, [...base, "title", "items"]);
        str(raw, "title", where, 60);
        if (!Array.isArray(raw.items) || raw.items.length < 2 || raw.items.length > 4)
          err(`${where}.items`, "must have 2 to 4 items");
        else
          raw.items.forEach((item: unknown, k: number) => {
            if (typeof item !== "string" || !item.trim() || item.length > 60)
              err(`${where}.items[${k}]`, "must be text of 60 characters or fewer");
          });
        break;
      case "quote":
        onlyKeys(raw, where, [...base, "text", "attribution"]);
        str(raw, "text", where, 180);
        str(raw, "attribution", where, 50, true);
        break;
      case "image":
        onlyKeys(raw, where, [...base, "src", "alt", "headline"]);
        if (typeof raw.src !== "string" || !IMAGE_SRC.test(raw.src))
          err(`${where}.src`, "must be an https address or a PNG, JPEG or WebP image");
        str(raw, "alt", where, 200);
        str(raw, "headline", where, 60, true);
        break;
      case "calendar":
        onlyKeys(raw, where, [...base, "day", "headline"]);
        str(raw, "day", where, 6);
        str(raw, "headline", where, 40);
        break;
      case "callToAction":
        onlyKeys(raw, where, [...base, "headline", "action", "detail"]);
        str(raw, "headline", where, 50);
        str(raw, "action", where, 28);
        str(raw, "detail", where, 70, true);
        break;
      default:
        err(`${where}.type`, `must be one of ${SCENE_TYPES.join(", ")}`);
    }
  });

  if (!options.draft && errors.length === 0 && (total < MIN_VIDEO_MS || total > MAX_VIDEO_MS))
    err(
      "storyboard",
      `must last ${MIN_VIDEO_MS / 1000} to ${MAX_VIDEO_MS / 1000} seconds; this one lasts ${Math.round(total / 100) / 10}`,
    );

  return errors.length
    ? { ok: false, errors }
    : { ok: true, storyboard: input as unknown as Storyboard };
}
