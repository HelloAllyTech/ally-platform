import type { SceneChange } from './chat-change';
import { oneSpaced } from './script';
import type { Storyboard } from './types';

/**
 * Sample mode's stand-in for the chat agent: a handful of plain patterns, no model called.
 * It understands a few requests and says so when it does not. Like the real agent it only
 * names changes; code applies them to a copy and the person decides.
 */
export const SAMPLE_CHAT_HELP =
  'Sample mode understands a few requests: "make the child laugh in scene 2", "give the person in scene 1 a book", "change the caption of scene 3 to "Read with us"", "move scene 4 to 2", "remove scene 5". For anything else, use the form.';

const EXPRESSIONS: [RegExp, 'laugh' | 'smile' | 'calm' | 'surprised'][] = [
  [/\blaugh/i, 'laugh'],
  [/\bsmil/i, 'smile'],
  [/\bcalm/i, 'calm'],
  [/\bsurpris/i, 'surprised'],
];

export function sampleChat(
  storyboard: Storyboard,
  message: string,
): { reply: string; changes: SceneChange[] } {
  const request = oneSpaced(message);
  const named = request.match(/\bscene\s+(\d{1,2})\b/i);
  const n = named ? Number(named[1]) : 0;
  const scene = n ? storyboard.scenes[n - 1] : undefined;
  if (!named) return { reply: `Which scene? ${SAMPLE_CHAT_HELP}`, changes: [] };
  if (!scene) {
    return {
      reply: `There is no scene ${n}. This video has ${storyboard.scenes.length} scenes.`,
      changes: [],
    };
  }

  if (/\b(remove|delete|take out|drop)\b/i.test(request)) {
    return {
      reply: `I would remove scene ${n}.`,
      changes: [{ op: 'remove', scene: n }],
    };
  }

  const move = request.match(
    /\bmove\b.*\bto\s+(?:position\s+|scene\s+)?(\d{1,2}|first|last)\b/i,
  );
  if (move) {
    const to =
      move[1].toLowerCase() === 'first'
        ? 1
        : move[1].toLowerCase() === 'last'
          ? storyboard.scenes.length
          : Number(move[1]);
    return {
      reply: `I would move scene ${n} to position ${to}.`,
      changes: [{ op: 'move', scene: n, to }],
    };
  }

  const caption = request.match(
    /\bcaption\b.*?["\u201C]([^"\u201D]{1,70})["\u201D]/i,
  );
  if (caption) {
    return {
      reply: `I would change the caption of scene ${n}.`,
      changes: [{ op: 'update', scene: n, look: { caption: caption[1] } }],
    };
  }

  const expression = EXPRESSIONS.find(([pattern]) =>
    pattern.test(request),
  )?.[1];
  const book = /\bwithout (a |the )?book\b|\bno book\b/i.test(request)
    ? 'none'
    : /\bbook\b/i.test(request)
      ? 'book'
      : undefined;
  if (expression || book) {
    const patch = {
      ...(expression ? { expression } : {}),
      ...(book ? { holds: book } : {}),
    };
    if (scene.type === 'oneCharacter') {
      return {
        reply: `I would change the person in scene ${n}.`,
        changes: [{ op: 'update', scene: n, look: { character: patch } }],
      };
    }
    if (scene.type === 'twoCharacters') {
      // "the child" or "the adult" picks one of the two; otherwise both change.
      const wants = /\b(child|kid|girl|boy)\b/i.test(request)
        ? 'child'
        : /\b(adult|grown|parent|teacher|volunteer)\b/i.test(request)
          ? 'adult'
          : null;
      const look = {
        ...(!wants || scene.left.kind === wants ? { left: patch } : {}),
        ...(!wants || scene.right.kind === wants ? { right: patch } : {}),
      };
      if (Object.keys(look).length) {
        return {
          reply: `I would change ${wants ? `the ${wants}` : 'both people'} in scene ${n}.`,
          changes: [{ op: 'update', scene: n, look }],
        };
      }
    }
    return {
      reply: `Scene ${n} has no drawn person to change. You can change what the scene shows in the form.`,
      changes: [],
    };
  }
  return {
    reply: `I did not understand that. ${SAMPLE_CHAT_HELP}`,
    changes: [],
  };
}
