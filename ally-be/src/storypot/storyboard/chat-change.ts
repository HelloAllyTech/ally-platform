import { shortLine } from './scene-plan';
import { MAX_SCENES, oneSpaced, speakingMs } from './script';
import {
  CHARACTER_KINDS,
  EXPRESSIONS,
  SCENE_TYPES,
  type CharacterSpec,
  type Scene,
  type SceneType,
  type Storyboard,
} from './types';

/**
 * Changes asked for in the chat, applied to a COPY of the storyboard by code. The agent
 * only names changes (rule 5: it returns data, never code); nothing here saves. The person
 * is shown what would change, before and after, and the proposal is saved only if they
 * accept, through the same path as the form (rule 6).
 */
export interface CharacterLook {
  kind?: string | null;
  expression?: string | null;
  holds?: string | null;
}

export interface SceneLook {
  type?: string | null;
  caption?: string | null;
  value?: string | null;
  unit?: string | null;
  icon?: string | null;
  character?: CharacterLook | null;
  left?: CharacterLook | null;
  right?: CharacterLook | null;
  title?: string | null;
  items?: string[] | null;
  text?: string | null;
  attribution?: string | null;
  image_id?: string | null;
  alt?: string | null;
  headline?: string | null;
  day?: string | null;
  action?: string | null;
  detail?: string | null;
}

export interface SceneChange {
  op: 'update' | 'add' | 'remove' | 'move';
  /** The scene's number as the person sees it, from 1. For add: the scene it goes after (0: first). */
  scene: number;
  to?: number | null;
  narration?: string | null;
  look?: SceneLook | null;
}

export interface ChangeLine {
  /** "Scene 2", "New scene" and so on. */
  where: string;
  what: string;
  before: string | null;
  after: string | null;
}

const MAX_CHANGES = 10;
const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? oneSpaced(value).slice(0, max) : '';
const has = (value: unknown): value is string =>
  typeof value === 'string' && oneSpaced(value).length > 0;

function person(
  now: CharacterSpec | undefined,
  look: CharacterLook | null | undefined,
  fallback: CharacterSpec,
): CharacterSpec {
  const base = now ?? fallback;
  const pick = <T extends string>(
    value: unknown,
    allowed: readonly T[],
    or: T,
  ): T =>
    typeof value === 'string' && (allowed as readonly string[]).includes(value)
      ? (value as T)
      : or;
  return {
    kind: pick(look?.kind, CHARACTER_KINDS, base.kind),
    expression: pick(look?.expression, EXPRESSIONS, base.expression),
    holds: pick(look?.holds, ['book', 'none'] as const, base.holds),
  };
}

const ADULT: CharacterSpec = {
  kind: 'adult',
  expression: 'smile',
  holds: 'none',
};
const CHILD: CharacterSpec = {
  kind: 'child',
  expression: 'smile',
  holds: 'none',
};

/** One scene with a look applied: only the fields the look names change. */
function withLook(
  scene: Scene,
  look: SceneLook,
  images: Map<string, string>,
): Scene | string {
  const type = (
    has(look.type) && (SCENE_TYPES as readonly string[]).includes(look.type)
      ? look.type
      : scene.type
  ) as SceneType;
  const base = {
    id: scene.id,
    durationMs: scene.durationMs,
    narration: scene.narration,
    caption: has(look.caption) ? text(look.caption, 70) : scene.caption,
  };
  // What the scene already has of this type is kept; a new type starts from plain values.
  const was = <T extends SceneType>(t: T) =>
    scene.type === t ? (scene as Extract<Scene, { type: T }>) : undefined;

  switch (type) {
    case 'bigNumber': {
      const now = was('bigNumber');
      const value = has(look.value) ? text(look.value, 10) : now?.value;
      if (!value) return 'A big number scene needs a number.';
      const unit = has(look.unit) ? text(look.unit, 20) : now?.unit;
      return {
        ...base,
        type,
        value,
        ...(unit ? { unit } : {}),
        icon:
          look.icon === 'clock' || look.icon === 'none'
            ? look.icon
            : (now?.icon ?? 'none'),
      };
    }
    case 'oneCharacter':
      return {
        ...base,
        type,
        character: person(
          was('oneCharacter')?.character,
          look.character,
          ADULT,
        ),
      };
    case 'twoCharacters': {
      const now = was('twoCharacters');
      return {
        ...base,
        type,
        left: person(now?.left, look.left, ADULT),
        right: person(now?.right, look.right, CHILD),
      };
    }
    case 'list': {
      const now = was('list');
      const items = Array.isArray(look.items)
        ? look.items
            .map((item) => text(item, 60))
            .filter(Boolean)
            .slice(0, 4)
        : (now?.items ?? []);
      if (items.length < 2) return 'A list scene needs two to four items.';
      return {
        ...base,
        type,
        title: has(look.title)
          ? text(look.title, 60)
          : (now?.title ?? base.caption),
        items,
      };
    }
    case 'quote': {
      const now = was('quote');
      const words = has(look.text) ? text(look.text, 180) : now?.text;
      if (!words) return 'A quote scene needs the quoted words.';
      const attribution = has(look.attribution)
        ? text(look.attribution, 50)
        : now?.attribution;
      return {
        ...base,
        type,
        text: words,
        ...(attribution ? { attribution } : {}),
      };
    }
    case 'image': {
      const now = was('image');
      const id = has(look.image_id) ? look.image_id.trim() : '';
      if (id && !images.has(id))
        return 'That picture is not in your ingredients.';
      const src = id ? `ingredient:${id}` : now?.src;
      if (!src) return 'A picture scene needs one of your pictures.';
      const headline = has(look.headline)
        ? text(look.headline, 60)
        : now?.headline;
      return {
        ...base,
        type,
        src,
        alt: has(look.alt)
          ? text(look.alt, 200)
          : id
            ? (images.get(id) ?? 'Picture')
            : (now?.alt ?? 'Picture'),
        ...(headline ? { headline } : {}),
      };
    }
    case 'calendar': {
      const now = was('calendar');
      const day = has(look.day) ? text(look.day, 6).toUpperCase() : now?.day;
      if (!day) return 'A calendar scene needs a day.';
      return {
        ...base,
        type,
        day,
        headline: has(look.headline)
          ? text(look.headline, 40)
          : (now?.headline ?? base.caption.slice(0, 40)),
      };
    }
    case 'callToAction': {
      const now = was('callToAction');
      const detail = has(look.detail) ? text(look.detail, 80) : now?.detail;
      return {
        ...base,
        type,
        headline: has(look.headline)
          ? text(look.headline, 60)
          : (now?.headline ?? base.caption),
        action: has(look.action)
          ? text(look.action, 30)
          : (now?.action ?? shortLine(base.narration, 3, 30)),
        ...(detail ? { detail } : {}),
      };
    }
  }
}

/**
 * Applies the changes to a copy. Scene numbers always mean the scenes as the person saw
 * them when they asked, however many changes come before. Returns a plain reason when a
 * change cannot be made; then nothing is proposed.
 */
export function applyChanges(
  storyboard: Storyboard,
  changes: SceneChange[],
  images: Map<string, string>,
): { storyboard: Storyboard } | { problem: string } {
  if (!changes.length) return { problem: 'No changes were named.' };
  if (changes.length > MAX_CHANGES)
    return {
      problem: 'That is too many changes at once. Ask for a few at a time.',
    };
  const original = storyboard.scenes;
  let scenes: Scene[] = structuredClone(original);
  const idOf = (n: unknown): string | undefined =>
    Number.isInteger(n) ? original[(n as number) - 1]?.id : undefined;
  let next = scenes.length;
  const newId = (): string => {
    do next += 1;
    while (scenes.some((s) => s.id === `scene-${next}`));
    return `scene-${next}`;
  };

  for (const change of changes) {
    if (change.op === 'add') {
      if (scenes.length >= MAX_SCENES)
        return { problem: `A video has at most ${MAX_SCENES} scenes.` };
      const narration = text(change.narration, 600);
      const made = withLook(
        {
          id: newId(),
          type: 'oneCharacter',
          durationMs: speakingMs(
            narration || 'one two three',
            storyboard.language,
          ),
          narration,
          caption: shortLine(
            narration || text(change.look?.caption, 70) || '…',
          ),
          character: ADULT,
        },
        change.look ?? {},
        images,
      );
      if (typeof made === 'string') return { problem: made };
      const after =
        change.scene === 0
          ? -1
          : scenes.findIndex((s) => s.id === idOf(change.scene));
      if (change.scene !== 0 && after < 0)
        return { problem: `There is no scene ${change.scene}.` };
      scenes.splice(after + 1, 0, made);
      continue;
    }
    const id = idOf(change.scene);
    const at = scenes.findIndex((s) => s.id === id);
    if (!id || at < 0) return { problem: `There is no scene ${change.scene}.` };
    if (change.op === 'remove') {
      if (scenes.length <= 1)
        return { problem: 'A video needs at least one scene.' };
      scenes = scenes.filter((s) => s.id !== id);
    } else if (change.op === 'move') {
      const to = Number(change.to);
      if (!Number.isInteger(to) || to < 1 || to > scenes.length)
        return { problem: `Scene ${change.scene} cannot move there.` };
      const [moved] = scenes.splice(at, 1);
      scenes.splice(to - 1, 0, moved);
    } else {
      let scene = scenes[at];
      if (has(change.narration)) {
        const narration = text(change.narration, 600);
        scene = {
          ...scene,
          narration,
          durationMs: speakingMs(narration, storyboard.language),
        };
      }
      const made = withLook(scene, change.look ?? {}, images);
      if (typeof made === 'string') return { problem: made };
      scenes[at] = made;
    }
  }
  return { storyboard: { ...storyboard, scenes } };
}

const LABELS: Record<string, string> = {
  type: 'What it shows',
  narration: 'Words spoken',
  caption: 'Caption',
  value: 'Number',
  unit: 'Word after the number',
  icon: 'Icon',
  'character.kind': 'Person',
  'character.expression': 'Expression',
  'character.holds': 'Holding',
  'left.kind': 'Person on the left',
  'left.expression': 'Expression on the left',
  'left.holds': 'Left person holding',
  'right.kind': 'Person on the right',
  'right.expression': 'Expression on the right',
  'right.holds': 'Right person holding',
  title: 'Heading',
  items: 'List',
  text: 'Quote',
  attribution: 'Who said it',
  src: 'Picture',
  alt: 'Picture description',
  headline: 'Headline',
  day: 'Day',
  action: 'Button words',
  detail: 'Small print',
};
const TYPE_NAMES: Record<string, string> = {
  bigNumber: 'A big number',
  oneCharacter: 'One person',
  twoCharacters: 'Two people',
  list: 'A list',
  quote: 'A quote',
  image: 'A picture',
  calendar: 'A calendar day',
  callToAction: 'A closing ask',
};

function flat(
  scene: Scene,
  images: Map<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(scene)) {
    if (key === 'id' || key === 'durationMs') continue;
    if (key === 'type') out.type = TYPE_NAMES[String(value)] ?? String(value);
    else if (key === 'src')
      out.src =
        images.get(String(value).replace(/^ingredient:/, '')) ?? 'A picture';
    else if (Array.isArray(value)) out[key] = value.join('; ');
    else if (value && typeof value === 'object')
      for (const [inner, v] of Object.entries(value))
        out[`${key}.${inner}`] = String(v);
    else out[key] = String(value ?? '');
  }
  return out;
}

/** What would change, in plain lines with before and after, for the person to accept or not. */
export function describeChanges(
  before: Storyboard,
  after: Storyboard,
  images: Map<string, string>,
): ChangeLine[] {
  const lines: ChangeLine[] = [];
  const number = (board: Storyboard, id: string) =>
    board.scenes.findIndex((s) => s.id === id) + 1;
  for (const scene of before.scenes) {
    if (!after.scenes.some((s) => s.id === scene.id)) {
      lines.push({
        where: `Scene ${number(before, scene.id)}`,
        what: 'Removed',
        before: scene.narration || scene.caption,
        after: null,
      });
    }
  }
  for (const scene of after.scenes) {
    const was = before.scenes.find((s) => s.id === scene.id);
    if (!was) {
      lines.push({
        where: `New scene ${number(after, scene.id)}`,
        what: TYPE_NAMES[scene.type] ?? 'Added',
        before: null,
        after: scene.narration || scene.caption,
      });
      continue;
    }
    const a = flat(was, images);
    const b = flat(scene, images);
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if ((a[key] ?? '') === (b[key] ?? '')) continue;
      lines.push({
        where: `Scene ${number(before, scene.id)}`,
        what: LABELS[key] ?? key,
        before: a[key] || null,
        after: b[key] || null,
      });
    }
  }
  const kept = (board: Storyboard, other: Storyboard) =>
    board.scenes
      .map((s) => s.id)
      .filter((id) => other.scenes.some((o) => o.id === id));
  const was = kept(before, after);
  const now = kept(after, before);
  if (was.join() !== now.join()) {
    lines.push({
      where: 'Order',
      what: 'Scenes move',
      before: was.map((id) => number(before, id)).join(', '),
      after: now.map((id) => number(before, id)).join(', '),
    });
  }
  return lines;
}

/** One scene as one line, for the agent to read. Words only: no ids, nothing about people. */
export function sceneLine(scene: Scene, images: Map<string, string>): string {
  const parts = Object.entries(flat(scene, images)).map(
    ([key, value]) => `${key}=${JSON.stringify(value)}`,
  );
  return parts.join('; ');
}
