/**
 * The storyboard: plain data that says what a Storypot video shows.
 * The agent proposes it as JSON, `validateStoryboard` checks it, and the
 * player draws it. Nothing in here is code, and nothing in here is run.
 */

export const VIDEO_WIDTH = 1080;
export const VIDEO_HEIGHT = 1920;
export const VIDEO_FPS = 30;
export const MIN_VIDEO_MS = 15_000;
export const MAX_VIDEO_MS = 40_000;
export const MIN_SCENE_MS = 2_500;

export type StyleId = "paper" | "blocks";
export type Language = "en" | "hi";
export type Expression = "calm" | "smile" | "laugh" | "surprised";
export type CharacterKind = "child" | "adult";

export const STYLE_IDS: readonly StyleId[] = ["paper", "blocks"];
export const LANGUAGES: readonly Language[] = ["en", "hi"];
export const EXPRESSIONS: readonly Expression[] = ["calm", "smile", "laugh", "surprised"];
export const CHARACTER_KINDS: readonly CharacterKind[] = ["child", "adult"];
export const SCENE_TYPES = [
  "bigNumber",
  "oneCharacter",
  "twoCharacters",
  "list",
  "quote",
  "image",
  "calendar",
  "callToAction",
] as const;
export type SceneType = (typeof SCENE_TYPES)[number];

export interface CharacterSpec {
  kind: CharacterKind;
  expression: Expression;
  holds: "book" | "none";
}

interface SceneBase {
  /** Stable within one storyboard, so an edit can name the scene it changes. */
  id: string;
  /** How long the scene lasts. It follows the voice for this scene. */
  durationMs: number;
  /** The words spoken during this scene. Never drawn. */
  narration: string;
  /** The short line shown at the bottom. */
  caption: string;
}

export interface BigNumberScene extends SceneBase {
  type: "bigNumber";
  value: string;
  unit?: string;
  icon: "clock" | "none";
}
export interface OneCharacterScene extends SceneBase {
  type: "oneCharacter";
  character: CharacterSpec;
}
export interface TwoCharactersScene extends SceneBase {
  type: "twoCharacters";
  left: CharacterSpec;
  right: CharacterSpec;
}
export interface ListScene extends SceneBase {
  type: "list";
  title: string;
  items: string[];
}
export interface QuoteScene extends SceneBase {
  type: "quote";
  text: string;
  attribution?: string;
}
export interface ImageScene extends SceneBase {
  type: "image";
  /** An https address or a PNG, JPEG or WebP data address. Never SVG. */
  src: string;
  alt: string;
  headline?: string;
}
export interface CalendarScene extends SceneBase {
  type: "calendar";
  /** The short label on the page, such as SAT. */
  day: string;
  headline: string;
}
export interface CallToActionScene extends SceneBase {
  type: "callToAction";
  headline: string;
  action: string;
  detail?: string;
}

export type Scene =
  | BigNumberScene
  | OneCharacterScene
  | TwoCharactersScene
  | ListScene
  | QuoteScene
  | ImageScene
  | CalendarScene
  | CallToActionScene;

/** The organisation's three theme colours, as #RRGGBB. Each style gives them a job. */
export interface StoryboardColors {
  primary?: string;
  secondary?: string;
  accent?: string;
}

export interface Storyboard {
  version: 1;
  title: string;
  style: StyleId;
  language: Language;
  colors?: StoryboardColors;
  scenes: Scene[];
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
