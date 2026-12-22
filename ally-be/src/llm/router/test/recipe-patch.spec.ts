import { BadRequestException } from '@nestjs/common';
import { patchRecipe, recipePatchBetween } from '../recipe/recipe-patch';

// FX17 F3 (T16-1): a recipe edit names only what changes; everything else stays equal.

const MODELS = [
  'openai/gpt-5.4',
  'openai/gpt-5.4-mini',
  'anthropic/claude-sonnet-5.5',
];
const REFS = [
  'knowledge',
  'bot',
  'memory',
  'procedures:session',
  'tables:fees',
];
const WHENS = ['always', 'hard', 'asked'] as const;

/** A small seeded random source, so a failure can be replayed. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const pick = <T>(r: () => number, xs: readonly T[]): T =>
  xs[Math.floor(r() * xs.length)];

function randomPart(r: () => number): Record<string, unknown> {
  const part: Record<string, unknown> = {};
  if (r() < 0.6) part.model = pick(r, MODELS);
  if (r() < 0.5) part.when = pick(r, WHENS);
  if (r() < 0.5) part.steps = 1 + Math.floor(r() * 6);
  if (!Object.keys(part).length) part.steps = 3;
  return part;
}

function randomRecipe(r: () => number) {
  const parts: Record<string, unknown> = {};
  for (const ref of REFS) if (r() < 0.6) parts[ref] = randomPart(r);
  return r() < 0.5
    ? { parts, bot: { time_s: 20 + Math.floor(r() * 30) } }
    : { parts };
}

function randomPatch(r: () => number) {
  const ref = pick(r, REFS);
  const roll = r();
  if (roll < 0.15) return { ref, patch: { parts: { [ref]: null } } };
  const change: Record<string, unknown> = {};
  if (r() < 0.5) change.model = r() < 0.2 ? null : pick(r, MODELS);
  if (r() < 0.5) change.when = r() < 0.2 ? null : pick(r, WHENS);
  if (r() < 0.5) change.steps = r() < 0.2 ? null : 1 + Math.floor(r() * 6);
  if (!Object.keys(change).length) change.steps = 2;
  return { ref, patch: { parts: { [ref]: change } } };
}

describe('FX17 F3 patchRecipe', () => {
  it('property: any edit to one part leaves every other part and the limits equal', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const r = rng(seed);
      const current = randomRecipe(r);
      const { ref, patch } = randomPatch(r);
      const before = patchRecipe(current, {});
      const after = patchRecipe(current, patch);
      for (const other of REFS) {
        if (other === ref) continue;
        expect({ seed, other, part: after.parts[other] }).toEqual({
          seed,
          other,
          part: before.parts[other],
        });
      }
      expect({ seed, bot: after.bot }).toEqual({ seed, bot: before.bot });
    }
  });

  it('property: the edited part changes only the keys the patch names', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const r = rng(seed);
      const current = randomRecipe(r);
      const { ref, patch } = randomPatch(r);
      const change = patch.parts[ref];
      if (change === null) continue;
      const was = (patchRecipe(current, {}).parts[ref] ?? {}) as Record<
        string,
        unknown
      >;
      const now = (patchRecipe(current, patch).parts[ref] ?? {}) as Record<
        string,
        unknown
      >;
      for (const key of ['model', 'when', 'steps']) {
        if (key in change) {
          expect(now[key]).toEqual(change[key] ?? undefined);
        } else {
          expect({ seed, key, v: now[key] }).toEqual({
            seed,
            key,
            v: was[key],
          });
        }
      }
    }
  });

  it('T16-1: a model for Knowledge keeps the pending "Up to 3 steps" on the session', () => {
    const staged = {
      parts: {
        knowledge: { model: 'openai/gpt-5.4-mini' },
        'procedures:session': { steps: 3 },
      },
    };
    expect(
      patchRecipe(staged, {
        parts: { knowledge: { model: 'anthropic/claude-sonnet-5.5' } },
      }),
    ).toEqual({
      parts: {
        knowledge: { model: 'anthropic/claude-sonnet-5.5' },
        'procedures:session': { steps: 3 },
      },
    });
  });

  it('a whole value from an older caller adds, never removes, a part it leaves out', () => {
    const staged = {
      parts: { knowledge: { model: 'openai/gpt-5.4' }, memory: { steps: 2 } },
    };
    expect(
      patchRecipe(staged, { parts: { knowledge: { when: 'hard' } } }).parts,
    ).toEqual({
      knowledge: { model: 'openai/gpt-5.4', when: 'hard' },
      memory: { steps: 2 },
    });
  });

  it('null puts a part, or one key of it, back to the bot’s default', () => {
    const staged = {
      parts: {
        knowledge: { model: 'openai/gpt-5.4', steps: 4 },
        memory: { steps: 2 },
      },
    };
    expect(patchRecipe(staged, { parts: { memory: null } }).parts).toEqual({
      knowledge: { model: 'openai/gpt-5.4', steps: 4 },
    });
    expect(
      patchRecipe(staged, { parts: { knowledge: { model: null } } }).parts,
    ).toEqual({ knowledge: { steps: 4 }, memory: { steps: 2 } });
  });

  it('refuses a safety part and a model that is not on the list; keeps an untouched old model', () => {
    expect(() =>
      patchRecipe(
        {},
        {
          parts: { 'safety:chatbot-crisis-check': { model: 'openai/gpt-5.4' } },
        },
      ),
    ).toThrow(BadRequestException);
    expect(() =>
      patchRecipe({}, { parts: { knowledge: { model: 'someone/else' } } }),
    ).toThrow(BadRequestException);
    expect(() => patchRecipe({}, 'knowledge')).toThrow(BadRequestException);
    // An untouched part keeps a model that has since left the list (Apply drops it, as before).
    expect(
      patchRecipe(
        { parts: { memory: { model: 'gone/model' }, knowledge: { steps: 2 } } },
        { parts: { knowledge: { steps: 3 } } },
        ['openai/gpt-5.4'],
      ).parts,
    ).toEqual({ memory: { model: 'gone/model' }, knowledge: { steps: 3 } });
  });

  it('the bot limits patch key by key; null takes them away', () => {
    const staged = { parts: {}, bot: { time_s: 30 } };
    expect(patchRecipe(staged, { bot: { steps: 4 } }).bot).toEqual({
      time_s: 30,
      steps: 4,
    });
    expect(patchRecipe(staged, { bot: null }).bot).toBeUndefined();
  });

  it('recipePatchBetween names only what differs, and applying it gives the after', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const r = rng(seed);
      const a = patchRecipe(randomRecipe(r), {});
      const b = patchRecipe(randomRecipe(r), {});
      expect({ seed, v: patchRecipe(a, recipePatchBetween(a, b)) }).toEqual({
        seed,
        v: b,
      });
    }
  });
});
